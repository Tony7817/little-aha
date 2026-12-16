package main

import (
	"context"
	"errors"
	"fmt"
	"log"
	"slices"
	"strings"
	"time"

	"gorm.io/gorm"
)

type calibration struct {
	Shift  int      `json:"shift"`
	Avoid  []string `json:"avoid"`
	Latest string   `json:"latest"`
}
type inputTopic struct {
	Draft
	Preference string `json:"preference"`
	Material   string `json:"material"`
	Shift      int    `json:"shift"`
	Latest     string `json:"latest"`
}
type generateRequest struct {
	Topic       inputTopic `json:"topic"`
	Methods     []Skill    `json:"methods"`
	Recent      []Card     `json:"recent"`
	Avoid       []string   `json:"avoid"`
	Review      *Card      `json:"review,omitempty"`
	Mode        string     `json:"mode"`
	Count       int        `json:"count"`
	Instruction string     `json:"instruction"`
}
type batch struct {
	Points []Point `json:"points"`
	Online bool    `json:"online"`
}
type job struct {
	revision int
	day      string
	done     chan struct{}
	cancel   context.CancelFunc
}

func clamped(n int) int { return max(1, min(5, n)) }

// 用户改投或取消时，重新按反馈时间排序计算。浏览和跳过不推断掌握情况。
func signals(db *gorm.DB, t Topic) (calibration, error) {
	out := calibration{Avoid: []string{}}
	var rated []Card
	if err := db.Where("topic_id = ? AND feedback_epoch = ? AND feedback <> ''", t.ID, t.Epoch).
		Order("rated_at desc, id desc").Limit(12).Find(&rated).Error; err != nil {
		return out, err
	}
	tier := t.Tier
	for i := len(rated) - 1; i >= 0; i-- {
		r := rated[i]
		out.Latest = r.Feedback
		switch r.Feedback {
		case "easy":
			tier = clamped(tier + 1)
		case "hard":
			tier = clamped(tier - 1)
		case "irrelevant":
			if !slices.Contains(out.Avoid, r.Scene) {
				out.Avoid = append(out.Avoid, r.Scene)
			}
		}
	}
	out.Shift = tier - t.Tier
	return out, nil
}
func methods(db *gorm.DB, t Topic) ([]Skill, error) {
	items := []Skill{}
	err := db.Model(&Skill{}).Joins("JOIN bindings ON bindings.skill_id = skills.id").
		Where("bindings.topic_id = ? AND (skills.public = ? OR skills.owner = ?)", t.ID, true, t.UserID).Order("skills.kind").Find(&items).Error
	return items, err
}

func desiredPace(t Topic, active []Skill) int {
	if t.Daily > 0 {
		return t.Daily
	}
	for _, m := range active {
		if m.Kind == "plan" {
			return m.Interval
		}
	}
	return 0
}

func (a *App) instructions(t Topic, now time.Time, mode string, n int) (generateRequest, error) {
	req := generateRequest{Mode: mode, Count: n}
	cal, err := signals(a.db, t)
	if err != nil {
		return req, err
	}
	req.Topic = inputTopic{t.Draft, t.Preference, t.Material, cal.Shift, cal.Latest}
	req.Avoid = cal.Avoid
	req.Methods, err = methods(a.db, t)
	if err != nil {
		return req, err
	}
	if err = a.db.Where("topic_id = ? AND (seen_at > 0 OR (revision = ? AND day = ?))", t.ID, t.Revision, day(now)).
		Order("id desc").Limit(48).Find(&req.Recent).Error; err != nil {
		return req, err
	}
	for i := range req.Recent {
		if req.Recent[i].FeedbackEpoch != t.Epoch {
			req.Recent[i].Feedback = ""
		}
	}
	if target := desiredPace(t, req.Methods); target > 0 {
		// 排位包括当天已展示和待展示的卡，防止每个批次都从计划第一步开始。
		var ordinal int64
		if err := a.db.Model(&Card{}).Where("topic_id = ? AND (seen_day = ? OR (day = ? AND revision = ? AND seen_at = 0))", t.ID, day(now), day(now), t.Revision).Count(&ordinal).Error; err != nil {
			return req, err
		}
		req.Instruction = fmt.Sprintf("当天建议共 %d 张，本批从第 %d 张开始。达到建议量后可顺延。", target, ordinal+1)
	}
	for _, skill := range req.Methods {
		switch skill.Kind {
		case "plan":
			req.Instruction += "按「" + skill.Name + "」的节奏安排这组卡。"
		case "review":
			cutoff := day(now.AddDate(0, 0, -max(1, skill.Interval)))
			var count int64
			a.db.Model(&Card{}).Where("topic_id=? AND day=? AND review_of>0", t.ID, day(now)).Count(&count)
			if count > 0 {
				continue
			}
			var due Card
			result := a.db.Where("topic_id = ? AND epoch = ? AND seen_at > 0 AND seen_day <= ? AND feedback NOT IN ? AND review_of = 0 AND id NOT IN (?)",
				t.ID, t.Epoch, cutoff, []string{"irrelevant", "easy"}, a.db.Model(&Card{}).Select("review_of").Where("topic_id = ? AND review_of > 0", t.ID)).
				Order("CASE WHEN feedback='hard' THEN 0 ELSE 1 END, seen_at desc").First(&due)
			if result.Error == nil && !slices.Contains(cal.Avoid, due.Scene) {
				req.Review = &due
			}
		}
	}
	return req, nil
}

func queue(db *gorm.DB, t Topic, d string) *gorm.DB {
	return db.Model(&Card{}).Where("topic_id=? AND revision=? AND day=? AND seen_at=0 AND id NOT IN (?)",
		t.ID, t.Revision, d, db.Model(&User{}).Select("current").Where("id=?", t.UserID))
}
func fingerprint(text string) string {
	return strings.ToLower(strings.Trim(text, " \n。.！!？?"))
}

// 模型运行时允许用户继续操作。保存前重新核对日期、版本和已有知识点。
func (a *App) prepare(ctx context.Context, t Topic, mode string, count int) error {
	now := a.now()
	req, err := a.instructions(t, now, mode, count)
	if err != nil {
		return err
	}
	ids := []string{}
	for _, m := range req.Methods {
		ids = append(ids, m.ID)
	}
	var result batch
	if err = a.call(ctx, "/generate", req, &result); err != nil {
		return err
	}
	if len(result.Points) == 0 {
		return nil
	}
	return a.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		var live Topic
		if err := tx.First(&live, t.ID).Error; err != nil {
			return err
		}
		if live.Paused || live.Revision != t.Revision || day(now) != day(a.now()) {
			return nil
		}
		var prior []Card
		if err := tx.Select("id,title,main,review_of").Where("topic_id=?", t.ID).Order("id desc").Limit(160).Find(&prior).Error; err != nil {
			return err
		}
		for _, p := range result.Points {
			if length(p.Title) == 0 || length(p.Title) > 18 || length(p.Main) == 0 || length(p.Main) > 64 || length(p.Detail) == 0 || length(p.Detail) > 58 || p.Tier < 1 || p.Tier > 5 {
				continue
			}
			if p.ReviewOf > 0 && (req.Review == nil || p.ReviewOf != req.Review.ID) {
				continue
			}
			if slices.ContainsFunc(prior, func(c Card) bool {
				if p.ReviewOf > 0 {
					return c.ReviewOf == p.ReviewOf
				}
				return fingerprint(c.Title) == fingerprint(p.Title) || fingerprint(c.Main) == fingerprint(p.Main)
			}) {
				continue
			}
			card := Card{UserID: t.UserID, TopicID: t.ID, Day: day(now), Revision: t.Revision, Epoch: t.Epoch, Point: p, MethodIDs: ids}
			if err := tx.Create(&card).Error; err != nil {
				return err
			}
			prior = append(prior, card)
		}
		return nil
	})
}

// 每个学习项同时只准备一个批次。版本改变会取消旧请求，并用新偏好准备下一张。
func (a *App) warm(t Topic) *job { return a.schedule(t, false) }
func (a *App) schedule(t Topic, first bool) *job {
	if t.Paused {
		return nil
	}
	today := day(a.now())
	a.jobsMu.Lock()
	defer a.jobsMu.Unlock()
	if active := a.jobs[t.ID]; active != nil {
		if active.revision == t.Revision && active.day == today {
			return active
		}
		if active.revision > t.Revision {
			return active
		}
		active.cancel()
	}
	var amount int64
	if err := queue(a.db, t, today).Count(&amount).Error; err != nil || amount >= 2 {
		return nil
	}
	ctx, cancel := context.WithCancel(a.ctx)
	j := &job{revision: t.Revision, day: today, done: make(chan struct{}), cancel: cancel}
	a.jobs[t.ID] = j
	go func() {
		defer func() {
			cancel()
			a.jobsMu.Lock()
			if a.jobs[t.ID] == j {
				delete(a.jobs, t.ID)
			}
			close(j.done)
			a.jobsMu.Unlock()
		}()
		select {
		case a.slots <- struct{}{}:
			defer func() { <-a.slots }()
		case <-ctx.Done():
			return
		}
		mode, n := "batch", 4
		if first {
			mode, n = "first", 1
		}
		if err := a.prepare(ctx, t, mode, n); err != nil && ctx.Err() == nil {
			log.Printf("暂未备好学习项 %d，将重试", t.ID)
		}
	}()
	return j
}

func (a *App) daily() {
	today := day(a.now())
	// 删掉从未展示的过期队列，保留正在阅读的卡片和已有浏览记录。
	a.db.Where("day<>? AND seen_at=0 AND id NOT IN (?)", today, a.db.Model(&User{}).Select("current")).Delete(&Card{})
	var topics []Topic
	if a.db.Where("paused = ?", false).Find(&topics).Error != nil {
		return
	}
	for _, t := range topics {
		a.warm(t)
	}
}
func (a *App) scheduler() {
	tick := time.NewTicker(time.Minute)
	defer tick.Stop()
	last := ""
	var lastRun time.Time
	for {
		now := a.now()
		if day(now) != last || now.Sub(lastRun) >= 15*time.Minute {
			a.daily()
			last = day(now)
			lastRun = now
		}
		select {
		case <-a.ctx.Done():
			return
		case <-tick.C:
		}
	}
}

func current(db *gorm.DB, user User) (Card, error) {
	var card Card
	if user.Current == 0 {
		return card, nil
	}
	err := db.Where("user_id=? AND id=?", user.ID, user.Current).First(&card).Error
	return card, err
}
func clearStale(tx *gorm.DB, t Topic) error {
	return tx.Where("topic_id=? AND seen_at=0 AND id NOT IN (?)", t.ID, tx.Model(&User{}).Select("current").Where("id=?", t.UserID)).Delete(&Card{}).Error
}
func bump(tx *gorm.DB, t *Topic) error {
	t.Revision++
	if err := tx.Save(t).Error; err != nil {
		return err
	}
	if err := clearStale(tx, *t); err != nil {
		return err
	}
	if !t.Paused {
		return tx.Model(&User{}).Where("id=?", t.UserID).Update("priority", t.ID).Error
	}
	return nil
}

func (a *App) order(user User, cur Card) ([]Topic, error) {
	var topics []Topic
	q := a.db.Where("user_id=? AND paused=?", user.ID, false)
	if user.Focus != 0 {
		q = q.Where("id=?", user.Focus)
	}
	if err := q.Order("id asc").Find(&topics).Error; err != nil {
		return nil, err
	}
	if len(topics) < 2 {
		return topics, nil
	}
	if i := slices.IndexFunc(topics, func(t Topic) bool { return t.ID == cur.TopicID }); i >= 0 {
		topics = append(topics[i+1:len(topics):len(topics)], topics[:i+1]...)
	}
	var front, middle, back []Topic
	counts, err := a.counts(user.ID)
	if err != nil {
		return nil, err
	}
	for _, t := range topics {
		if t.ID == user.Priority {
			front = append(front, t)
			continue
		}
		active, err := methods(a.db, t)
		if err != nil {
			return nil, err
		}
		if target := desiredPace(t, active); target > 0 && counts[t.ID].Today >= target {
			back = append(back, t)
		} else {
			middle = append(middle, t)
		}
	}
	return append(append(front, middle...), back...), nil
}
func (a *App) pick(user User, t Topic) (bool, error) {
	picked := false
	err := a.db.Transaction(func(tx *gorm.DB) error {
		var live User
		if err := tx.First(&live, user.ID).Error; err != nil {
			return err
		}
		if live.Current != user.Current || live.Focus != user.Focus || live.Priority != user.Priority {
			picked = live.Current != 0
			return nil
		}
		var currentTopic Topic
		if err := tx.First(&currentTopic, t.ID).Error; err != nil {
			return err
		}
		if currentTopic.Revision != t.Revision || currentTopic.Paused {
			return nil
		}
		var next Card
		err := queue(tx, t, day(a.now())).Order("id").First(&next).Error
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return nil
		}
		if err != nil {
			return err
		}
		live.Current = next.ID
		live.Day = day(a.now())
		if live.Priority == t.ID {
			live.Priority = 0
		}
		picked = true
		return tx.Save(&live).Error
	})
	if picked && err == nil {
		a.warm(t)
	}
	return picked, err
}

// 使用上一张卡的 ID 做幂等检查，重复滑动请求只前进一次。
func (a *App) move(ctx context.Context, user User) (bool, error) {
	cur, err := current(a.db, user)
	if err != nil {
		return false, err
	}
	order, err := a.order(user, cur)
	if err != nil || len(order) == 0 {
		return true, err
	}
	var waiting []*job
	for _, t := range order {
		if ok, err := a.pick(user, t); ok || err != nil {
			return ok, err
		}
		quick, cancel := context.WithTimeout(ctx, 1500*time.Millisecond)
		err := a.prepare(quick, t, "quick", 1)
		cancel()
		if err == nil {
			if ok, err := a.pick(user, t); ok || err != nil {
				return ok, err
			}
		}
		if j := a.schedule(t, user.Current == 0); j != nil {
			waiting = append(waiting, j)
		}
		if len(waiting) > 0 && (t.ID == user.Priority || user.Current == 0) {
			break
		}
	}
	if len(waiting) == 0 {
		// 后台批次可能在检查空队列和调度之间恰好提交。
		for _, t := range order {
			if ok, err := a.pick(user, t); ok || err != nil {
				return ok, err
			}
		}
	}
	limit := time.NewTimer(22 * time.Second)
	defer limit.Stop()
	for _, j := range waiting {
		select {
		case <-j.done:
		case <-limit.C:
			return false, nil
		case <-ctx.Done():
			return false, ctx.Err()
		}
		for _, t := range order {
			if ok, err := a.pick(user, t); ok || err != nil {
				return ok, err
			}
		}
	}
	return false, nil
}
