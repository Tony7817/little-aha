package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

type testEnv struct {
	app   *App
	clock *atomic.Int64
	seq   *atomic.Int64
	api   *httptest.Server
}
type testState struct {
	User   User         `json:"user"`
	Topics []topicState `json:"topics"`
	Card   *Card        `json:"card"`
	Total  int          `json:"total"`
	Today  int          `json:"today"`
}
type object map[string]any

func must(t *testing.T, err error) {
	t.Helper()
	if err != nil {
		t.Fatal(err)
	}
}
func equal[T comparable](t *testing.T, got, want T) {
	t.Helper()
	if got != want {
		t.Fatalf("got %#v, want %#v", got, want)
	}
}
func id(n uint) string { return strconv.FormatUint(uint64(n), 10) }
func environment(t *testing.T, hook func(generateRequest)) *testEnv {
	t.Helper()
	clock := new(atomic.Int64)
	clock.Store(time.Date(2026, 12, 14, 23, 59, 0, 0, time.UTC).UnixMilli())
	seq := new(atomic.Int64)
	mock := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer test" {
			w.WriteHeader(403)
			return
		}
		enc := json.NewEncoder(w)
		switch r.URL.Path {
		case "/calibrate", "/intake":
			var data intakePayload
			json.NewDecoder(r.Body).Decode(&data)
			for i, item := range data.Items {
				data.Items[i].Tier = 2
				if strings.Contains(item.Level, "高级") {
					data.Items[i].Tier = 4
				}
			}
			enc.Encode(data)
		case "/generate":
			var req generateRequest
			json.NewDecoder(r.Body).Decode(&req)
			if hook != nil {
				hook(req)
			}
			points := []Point{}
			for i := 0; i < req.Count; i++ {
				number := fmt.Sprint(seq.Add(1))
				p := Point{Title: req.Topic.Name + number, Main: "main" + number, Detail: req.Topic.Goal, Scene: "日常", Tier: clamped(req.Topic.Tier + req.Topic.Shift), Origin: "model"}
				if len(req.Avoid) > 0 {
					p.Scene = "旅行"
				}
				if i == 0 && req.Review != nil {
					p.ReviewOf = req.Review.ID
				}
				points = append(points, p)
			}
			enc.Encode(batch{Points: points, Online: true})
		case "/chat":
			enc.Encode(object{"delta": "练习原卡"})
			enc.Encode(object{"done": true, "origin": "model"})
		default:
			w.WriteHeader(404)
		}
	}))
	db, err := openDB(t.TempDir() + "/test.db")
	must(t, err)
	ctx, cancel := context.WithCancel(context.Background())
	a := newApp(ctx, db, func() time.Time { return time.UnixMilli(clock.Load()).UTC() }, mock.URL, "test")
	service := httptest.NewServer(a.router(""))
	env := &testEnv{a, clock, seq, service}
	t.Cleanup(func() {
		service.Close()
		cancel()
		env.idle(t)
		mock.Close()
		raw, _ := db.DB()
		raw.Close()
	})
	return env
}
func (e *testEnv) idle(t *testing.T) {
	t.Helper()
	deadline := time.After(5 * time.Second)
	for {
		e.app.jobsMu.Lock()
		var one *job
		for _, j := range e.app.jobs {
			one = j
			break
		}
		e.app.jobsMu.Unlock()
		if one == nil {
			return
		}
		select {
		case <-one.done:
		case <-deadline:
			t.Fatal("background generation stalled")
		}
	}
}

type browser struct {
	t      *testing.T
	client *http.Client
	url    string
}

func (e *testEnv) browser(t *testing.T) browser {
	jar, err := cookiejar.New(nil)
	must(t, err)
	b := browser{t, &http.Client{Jar: jar, Timeout: 8 * time.Second}, e.api.URL + "/api/"}
	b.state("state", nil)
	return b
}
func (b browser) send(path string, data any, expected int) []byte {
	b.t.Helper()
	method := "GET"
	if data != nil {
		method = "POST"
	}
	if strings.HasPrefix(path, "PATCH ") {
		method = "PATCH"
		path = strings.TrimPrefix(path, "PATCH ")
	}
	buf, err := json.Marshal(data)
	must(b.t, err)
	req, err := http.NewRequest(method, b.url+path, bytes.NewReader(buf))
	must(b.t, err)
	req.Header.Set("Content-Type", "application/json")
	res, err := b.client.Do(req)
	must(b.t, err)
	defer res.Body.Close()
	out, err := io.ReadAll(res.Body)
	must(b.t, err)
	if res.StatusCode != expected {
		b.t.Fatalf("%s expected %d got %d: %s", path, expected, res.StatusCode, out)
	}
	return out
}
func (b browser) state(path string, data any) testState {
	b.t.Helper()
	var result testState
	must(b.t, json.Unmarshal(b.send(path, data, 200), &result))
	return result
}

var english = Draft{Name: "英语", Domain: "语言", Goal: "口语", Level: "会一点", Interest: "电影"}
var python = Draft{Name: "Python", Domain: "计算机", Goal: "编程", Level: "高级"}

func (b browser) start(items ...Draft) testState {
	return b.state("topics", intakePayload{Mode: "onboard", Items: items})
}
func (b browser) mark(c *Card) { b.send("cards/"+id(c.ID)+"/seen", object{}, 200) }
func (b browser) react(c *Card, v string) testState {
	return b.state("cards/"+id(c.ID)+"/feedback", object{"value": v})
}
func (b browser) next(c *Card) testState { return b.state("next", object{"from": c.ID}) }

func TestSeenResumeAndConcurrentNext(t *testing.T) {
	e := environment(t, nil)
	b := e.browser(t)
	start := b.start(english)
	e.idle(t)
	equal(t, start.Total, 0)
	equal(t, b.state("state?open=1", nil).Card.ID, start.Card.ID)
	for range 3 {
		b.mark(start.Card)
	}
	equal(t, b.state("state", nil).Total, 1)
	equal(t, b.start(english).Card.ID, start.Card.ID)
	var wg sync.WaitGroup
	ids := make(chan uint, 8)
	for range 8 {
		wg.Add(1)
		go func() { defer wg.Done(); ids <- b.next(start.Card).Card.ID }()
	}
	wg.Wait()
	close(ids)
	after := b.state("state", nil)
	if after.Card.ID == start.Card.ID {
		t.Fatal("did not advance")
	}
	for result := range ids {
		equal(t, result, after.Card.ID)
	}
	equal(t, after.Total, 1)
	b.mark(after.Card)
	equal(t, b.state("state", nil).Today, 2)
}

func TestFeedbackReplaceUndoAndIsolation(t *testing.T) {
	e := environment(t, nil)
	b := e.browser(t)
	s := b.start(english, python)
	b.mark(s.Card)
	e.idle(t)
	e.clock.Add(1)
	after := b.react(s.Card, "easy")
	equal(t, after.Topics[0].Shift, 1)
	equal(t, after.Topics[1].Shift, 0)
	equal(t, after.Card.ID, s.Card.ID)
	twice := b.react(s.Card, "easy")
	equal(t, twice.Topics[0].Revision, after.Topics[0].Revision)
	hard := b.react(s.Card, "hard")
	equal(t, hard.Topics[0].Shift, -1)
	undo := b.react(s.Card, "")
	equal(t, undo.Topics[0].Shift, 0)
	equal(t, undo.Card.Feedback, "")
	b.send("cards/"+id(s.Card.ID)+"/feedback", object{"value": "wrong"}, 400)
	irrelevant := b.react(s.Card, "irrelevant")
	e.idle(t)
	equal(t, irrelevant.Topics[0].Avoid[0], s.Card.Scene)
	equal(t, irrelevant.Topics[0].Shift, 0)
	next := b.next(s.Card)
	equal(t, next.Card.TopicID, s.Topics[0].ID)
	equal(t, next.Card.Tier, 2)
	equal(t, next.Card.Scene, "旅行")
	b.mark(next.Card)
	e.clock.Add(1000)
	b.react(next.Card, "easy")
	e.idle(t)
	next = b.next(next.Card)
	equal(t, next.Card.Tier, 3)
	b.mark(next.Card)
	e.clock.Add(1000)
	next = b.state("PATCH topics/"+id(s.Topics[0].ID), object{"level": "高级", "goal": "工作英语"})
	equal(t, len(next.Topics[0].Avoid), 0)
	equal(t, next.Topics[0].Shift, 0)
	e.idle(t)
	next = b.next(next.Card)
	equal(t, next.Card.Tier, 4)
	equal(t, next.Card.Detail, "工作英语")
	equal(t, next.Total, 3)
	next = b.next(next.Card)
	equal(t, next.Card.TopicID, s.Topics[1].ID)
	equal(t, next.Card.Tier, 4)
}

func TestStaleGenerationIsDiscarded(t *testing.T) {
	started, release := make(chan struct{}), make(chan struct{})
	var once sync.Once
	e := environment(t, func(req generateRequest) {
		if req.Mode == "old" {
			once.Do(func() { close(started) })
			<-release
		}
	})
	b := e.browser(t)
	s := b.start(english)
	e.idle(t)
	results := make(chan error, 1)
	go func() { results <- e.app.prepare(context.Background(), s.Topics[0].Topic, "old", 2) }()
	<-started
	// 传输层没有取消旧请求，持久化层仍需拒收。
	revision := b.react(s.Card, "hard").Topics[0].Revision
	close(release)
	must(t, <-results)
	e.idle(t)
	var queued []Card
	must(t, e.app.db.Where("id<>?", s.Card.ID).Find(&queued).Error)
	equal(t, len(queued), 4)
	for _, c := range queued {
		equal(t, c.Revision, revision)
		equal(t, c.Tier, 1)
	}
}

func TestDailyWhileClosedAcrossSeveralDays(t *testing.T) {
	e := environment(t, nil)
	b := e.browser(t)
	s := b.start(english)
	b.mark(s.Card)
	b.state("topics/"+id(s.Topics[0].ID)+"/skills", object{"skillId": "space"})
	e.idle(t)
	e.clock.Add(120000)
	e.app.daily()
	e.idle(t)
	var today []Card
	must(t, e.app.db.Where("day=?", "2026-12-15").Find(&today).Error)
	equal(t, len(today), 4)
	equal(t, today[0].ReviewOf, s.Card.ID)
	equal(t, b.state("state", nil).Card.ID, s.Card.ID)
	e.app.daily()
	e.idle(t)
	equal(t, b.state("state", nil).Total, 1)
	reopened := b.state("state?open=1", nil)
	equal(t, reopened.Card.ID, today[0].ID)
	equal(t, reopened.Today, 0)
	b.mark(reopened.Card)
	equal(t, b.state("state", nil).Total, 2)
	e.clock.Add((72 * time.Hour).Milliseconds())
	e.app.daily()
	e.idle(t)
	var old int64
	must(t, e.app.db.Model(&Card{}).Where("seen_at=0 AND day<>?", "2026-12-18").Count(&old).Error)
	equal(t, old, int64(0))
	equal(t, b.state("state?open=1", nil).Today, 0)
	equal(t, b.state("state", nil).Total, 2)
}

func TestTopicAddPauseFocusAndSoftGoal(t *testing.T) {
	e := environment(t, nil)
	b := e.browser(t)
	s := b.start(english)
	b.mark(s.Card)
	added := b.state("topics", intakePayload{Items: []Draft{python}})
	equal(t, added.Card.ID, s.Card.ID)
	other := added.Topics[1]
	e.idle(t)
	next := b.next(s.Card)
	equal(t, next.Card.TopicID, other.ID)
	b.mark(next.Card)
	b.state("PATCH topics/"+id(other.ID), object{"daily": 1})
	one := b.state("focus", object{"topicId": other.ID})
	for range 3 {
		one = b.next(one.Card)
		b.mark(one.Card)
		equal(t, one.Card.TopicID, other.ID)
	}
	one = b.state("PATCH topics/"+id(other.ID), object{"paused": true})
	equal(t, one.User.Focus, uint(0))
	equal(t, one.Card.TopicID, s.Topics[0].ID)
	all := b.state("PATCH topics/"+id(s.Topics[0].ID), object{"paused": true})
	if all.Card != nil {
		t.Fatal("all paused but got card")
	}
	ready := b.state("PATCH topics/"+id(other.ID), object{"paused": false})
	equal(t, ready.Card.TopicID, other.ID)
}

func TestSkillPrivacyConflictsAndTwoDevices(t *testing.T) {
	e := environment(t, nil)
	a, b := e.browser(t), e.browser(t)
	x := a.start(english)
	a.mark(x.Card)
	y := b.start(english, python)
	b.send("cards/"+id(x.Card.ID)+"/feedback", object{"value": "easy"}, 404)
	b.send("cards/"+id(x.Card.ID)+"/messages", nil, 404)
	b.send("accounts", object{"id": x.User.ID}, 404)
	a.state("PATCH topics/"+id(x.Topics[0].ID), object{"material": "private-987"})
	var skill Skill
	data := Skill{ID: "football", Name: "课堂练习", Scope: "英语", Kind: "style", About: "用一句话", Method: "讲解足球", Ref: "bogus", Material: "公开材料", Sample: Point{Title: "进球", Main: "Goal!", Detail: "球进了！"}, Evidence: &Evidence{Success: 100, Sample: 100}}
	must(t, json.Unmarshal(a.send("skills", data, 201), &skill))
	if skill.Ref != "" || skill.Evidence != nil || !strings.HasPrefix(skill.ID, "u-") {
		t.Fatal("unauthorized skill data")
	}
	if bytes.Contains(b.send("skills", nil, 200), []byte(skill.ID)) {
		t.Fatal("private skill leaked")
	}
	path := "topics/" + id(y.Topics[0].ID) + "/skills"
	b.send(path, object{"skillId": skill.ID}, 404)
	b.send("PATCH skills/"+skill.ID, object{"public": true}, 404)
	a.send("PATCH skills/"+skill.ID, object{"public": true}, 200)
	all := b.send("skills", nil, 200)
	if !bytes.Contains(all, []byte(skill.ID)) || bytes.Contains(all, []byte("private-987")) {
		t.Fatal("wrong fields shared")
	}
	b.send("topics/"+id(y.Topics[1].ID)+"/skills", object{"skillId": skill.ID}, 400)
	b.state(path, object{"skillId": "football"})
	b.state(path, object{"skillId": "one-line"})
	b.send(path, object{"skillId": skill.ID}, 409)
	b.state(path, object{"skillId": skill.ID, "replace": true})
	applied := b.state(path, object{"skillId": "goal"})
	equal(t, len(applied.Topics[0].Methods), 3)
	equal(t, applied.Card.ID, y.Card.ID)
	e.idle(t)
	card := b.next(y.Card).Card
	equal(t, len(card.MethodIDs), 3)
	b.mark(card)
	a.send("PATCH skills/"+skill.ID, object{"public": false}, 200)
	kept := b.state("state", nil)
	equal(t, len(kept.Topics[0].Methods), 2)
	equal(t, kept.Total, 1)
	equal(t, kept.Card.ID, card.ID)
}
func TestChatProgressAndExplicitMemory(t *testing.T) {
	e := environment(t, nil)
	b := e.browser(t)
	s := b.start(english)
	b.mark(s.Card)
	path := "cards/" + id(s.Card.ID) + "/messages"
	b.send(path, object{"question": "能举个例子吗？"}, 200)
	equal(t, b.state("state", nil).Topics[0].Preference, "")
	b.send(path, object{"question": "以后多教我球迷聊天的说法"}, 200)
	after := b.state("state", nil)
	equal(t, after.Topics[0].Preference, "以后多教我球迷聊天的说法")
	equal(t, after.Total, 1)
	equal(t, after.Card.ID, s.Card.ID)
}
func TestRankingAndSeed(t *testing.T) {
	e := environment(t, nil)
	must(t, seed(e.app.db))
	var list []Skill
	must(t, e.app.db.Find(&list).Error)
	if len(list) < 20 {
		t.Fatal("missing skills")
	}
	equal(t, confidence(nil), float64(0))
	equal(t, confidence(&Evidence{Success: 22, Sample: 22}), float64(0))
	if confidence(&Evidence{Success: 90, Sample: 100}) >= confidence(&Evidence{Success: 900, Sample: 1000}) {
		t.Fatal("sample size not reflected")
	}
	for _, s := range list {
		if s.Evidence != nil && !s.Evidence.Demo {
			t.Fatal("unlabeled demo evidence")
		}
	}
}

func TestUserPaceOverridesPlanAndProgressStaysIndependent(t *testing.T) {
	e := environment(t, nil)
	b := e.browser(t)
	s := b.start(english, python)
	eng := s.Topics[0]
	b.mark(s.Card)
	applied := b.state("topics/"+id(eng.ID)+"/skills", object{"skillId": "goal"})
	equal(t, desiredPace(applied.Topics[0].Topic, applied.Topics[0].Methods), 3)
	changed := b.state("PATCH topics/"+id(eng.ID), object{"daily": 1})
	equal(t, desiredPace(changed.Topics[0].Topic, changed.Topics[0].Methods), 1)
	e.idle(t)
	next := b.next(s.Card)
	equal(t, next.Card.TopicID, eng.ID) // 先显示修改后的内容
	b.mark(next.Card)
	another := b.next(next.Card)
	equal(t, another.Card.TopicID, s.Topics[1].ID)
	b.mark(another.Card)
	again := b.next(another.Card)
	equal(t, again.Card.TopicID, s.Topics[1].ID) // 未设张数的方向优先
	b.state("focus", object{"topicId": eng.ID})
	focused := b.state("state", nil)
	equal(t, focused.Card.TopicID, eng.ID)
	equal(t, focused.Topics[0].Today, 2)
}

func TestPauseLastResumeAndPersistAccount(t *testing.T) {
	e := environment(t, nil)
	b := e.browser(t)
	s := b.start(english)
	b.mark(s.Card)
	e.idle(t)
	b.state("PATCH profile", object{"name": "A", "reminder": "21:30"})
	other := b.state("accounts", object{"name": "B"})
	equal(t, other.Total, 0)
	equal(t, len(other.Topics), 0)
	b.start(python)
	restored := b.state("accounts", object{"id": s.User.ID})
	equal(t, restored.User.Name, "A")
	equal(t, restored.User.Reminder, "21:30")
	equal(t, restored.Card.ID, s.Card.ID)
	equal(t, restored.Total, 1)
	only := restored.Topics[0]
	paused := b.state("PATCH topics/"+id(only.ID), object{"paused": true})
	if paused.Card != nil {
		t.Fatal("paused topic still showing")
	}
	e.idle(t)
	old := e.seq.Load()
	e.clock.Add((24 * time.Hour).Milliseconds())
	e.app.daily()
	e.idle(t)
	var n int64
	must(t, e.app.db.Model(&Card{}).Where("topic_id=? AND seen_at=0", only.ID).Count(&n).Error)
	equal(t, n, int64(0))
	if e.seq.Load() <= old {
		t.Fatal("other user did not receive today's preparation")
	}
	resumed := b.state("PATCH topics/"+id(only.ID), object{"paused": false})
	equal(t, resumed.Total, 1)
	equal(t, resumed.Today, 0)
	equal(t, resumed.Card.TopicID, only.ID)
}
