package main

import (
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

type topicCounts struct {
	TopicID uint `json:"-"`
	Today   int  `json:"today"`
	Total   int  `json:"total"`
}
type topicState struct {
	Topic
	topicCounts
	calibration
	Methods []Skill `json:"methods"`
}

func (a *App) counts(user uint) (map[uint]topicCounts, error) {
	var rows []topicCounts
	err := a.db.Model(&Card{}).Select("topic_id, count(*) AS total, sum(CASE WHEN seen_day=? THEN 1 ELSE 0 END) AS today", day(a.now())).
		Where("user_id=? AND seen_at>0", user).Group("topic_id").Scan(&rows).Error
	counts := map[uint]topicCounts{}
	for _, r := range rows {
		counts[r.TopicID] = r
	}
	return counts, err
}
func (a *App) state(c *gin.Context) { a.respond(c, c.Query("open") == "1") }
func (a *App) respond(c *gin.Context, open bool) {
	var user User
	if !ok(c, a.db.First(&user, uid(c)).Error) {
		return
	}
	waiting := false
	if user.Current == 0 || open && user.Day != day(a.now()) {
		moved, err := a.move(c.Request.Context(), user)
		if !ok(c, err) || !ok(c, a.db.First(&user, user.ID).Error) {
			return
		}
		waiting = !moved
	}
	var topics []Topic
	if !ok(c, a.db.Where("user_id=?", user.ID).Order("id").Find(&topics).Error) {
		return
	}
	counts, err := a.counts(user.ID)
	if !ok(c, err) {
		return
	}
	list := []topicState{}
	today, total := 0, 0
	for _, t := range topics {
		info, err := signals(a.db, t)
		if !ok(c, err) {
			return
		}
		skills, err := methods(a.db, t)
		if !ok(c, err) {
			return
		}
		n := counts[t.ID]
		today += n.Today
		total += n.Total
		list = append(list, topicState{t, n, info, skills})
	}
	var accounts []User
	if !ok(c, a.db.Select("id,name").Where("device_id=?", user.DeviceID).Find(&accounts).Error) {
		return
	}
	card, err := current(a.db, user)
	if !ok(c, err) {
		return
	}
	var currentCard *Card
	if card.ID != 0 {
		currentCard = &card
	}
	c.JSON(200, gin.H{"user": user, "accounts": accounts, "topics": list, "card": currentCard, "today": today, "total": total, "day": day(a.now()), "waiting": waiting, "model": a.status})
}
func (a *App) next(c *gin.Context) {
	var data struct {
		From uint `json:"from"`
	}
	if !bind(c, &data) {
		return
	}
	var u User
	if !ok(c, a.db.First(&u, uid(c)).Error) {
		return
	}
	if u.Current == data.From && u.Current != 0 {
		moved, err := a.move(c.Request.Context(), u)
		if !ok(c, err) {
			return
		}
		if !moved {
			fail(c, http.StatusServiceUnavailable, "下一张还没准备好。稍后再试，或调整这项的学习目标。")
			return
		}
	}
	a.respond(c, false)
}
func (a *App) seen(c *gin.Context) {
	now := a.now()
	id := paramID(c)
	res := a.db.Model(&Card{}).Where("id=? AND user_id=? AND seen_at=0 AND id=(?)", id, uid(c), a.db.Model(&User{}).Select("current").Where("id=?", uid(c))).
		Updates(map[string]any{"seen_at": now.UnixMilli(), "seen_day": day(now)})
	if ok(c, res.Error) {
		c.JSON(200, gin.H{"counted": res.RowsAffected == 1, "day": day(now), "seenAt": now.UnixMilli()})
	}
}
func (a *App) feedback(c *gin.Context) {
	var data struct {
		Value string `json:"value"`
	}
	if !bind(c, &data) {
		return
	}
	switch data.Value {
	case "", "easy", "hard", "irrelevant":
	default:
		bad(c, "请选择卡片下方的一种反馈")
		return
	}
	var topic Topic
	changed := false
	err := a.db.Transaction(func(tx *gorm.DB) error {
		var card Card
		if err := tx.Where("user_id=? AND id=? AND (seen_at>0 OR id=(?))", uid(c), paramID(c), tx.Model(&User{}).Select("current").Where("id=?", uid(c))).First(&card).Error; err != nil {
			return err
		}
		if err := tx.First(&topic, card.TopicID).Error; err != nil {
			return err
		}
		if card.Feedback == data.Value && card.FeedbackEpoch == topic.Epoch {
			return nil
		}
		card.Feedback = data.Value
		card.FeedbackEpoch = topic.Epoch
		card.RatedAt = a.now().UnixMilli()
		if err := tx.Save(&card).Error; err != nil {
			return err
		}
		changed = true
		return bump(tx, &topic)
	})
	if !ok(c, err) {
		return
	}
	if changed {
		a.warm(topic)
	}
	a.respond(c, false)
}

type intakePayload struct {
	Text  string  `json:"text"`
	Items []Draft `json:"items"`
	Mode  string  `json:"mode"`
}

func (a *App) intake(c *gin.Context) {
	var data, out intakePayload
	if !bind(c, &data) {
		return
	}
	data.Text = strings.TrimSpace(data.Text)
	if data.Text == "" || length(data.Text) > 600 || len(data.Items) > 10 {
		bad(c, "简短说说想学的内容吧")
		return
	}
	if err := a.call(c.Request.Context(), "/intake", data, &out); err != nil {
		fail(c, 503, "暂时无法整理，稍后再试或手动添加")
		return
	}
	c.JSON(200, gin.H{"items": out.Items})
}
func (a *App) normalize(c *gin.Context, items []Draft) []Draft {
	if len(items) < 1 || len(items) > 10 {
		bad(c, "每次可以添加 1 到 10 项")
		return nil
	}
	for i := range items {
		t := &items[i]
		t.Name = strings.TrimSpace(t.Name)
		t.Goal = strings.TrimSpace(t.Goal)
		t.Interest = strings.TrimSpace(t.Interest)
		t.Level = strings.TrimSpace(t.Level)
		if t.Goal == "" {
			t.Goal = t.Name
		}
		if t.Goal == "" || length(t.Name) > 40 || length(t.Goal) > 180 || length(t.Level) > 120 || length(t.Interest) > 120 || length(t.Domain) > 24 {
			bad(c, "请检查学习目标、水平和兴趣的长度")
			return nil
		}
	}
	var out intakePayload
	if err := a.call(c.Request.Context(), "/calibrate", intakePayload{Items: items}, &out); err != nil || len(out.Items) != len(items) {
		fail(c, 503, "Agent 暂时不可用，请重试")
		return nil
	}
	return out.Items
}
func (a *App) addTopics(c *gin.Context) {
	var data intakePayload
	if !bind(c, &data) {
		return
	}
	items := a.normalize(c, data.Items)
	if items == nil {
		return
	}
	topics := []Topic{}
	created := false
	err := a.db.Transaction(func(tx *gorm.DB) error {
		var n int64
		if err := tx.Model(&Topic{}).Where("user_id=?", uid(c)).Count(&n).Error; err != nil {
			return err
		}
		if data.Mode == "onboard" && n > 0 {
			return nil
		}
		for _, d := range items {
			t := Topic{UserID: uid(c), Draft: d, Revision: 1, Epoch: 1}
			if err := tx.Create(&t).Error; err != nil {
				return err
			}
			topics = append(topics, t)
		}
		created = true
		return tx.Model(&User{}).Where("id=?", uid(c)).Update("priority", topics[0].ID).Error
	})
	if !ok(c, err) {
		return
	}
	// 不替换正在阅读的卡。优先在下一次滑动时展示新增内容。
	if created {
		for i, t := range topics {
			if i > 0 || data.Mode != "onboard" {
				a.warm(t)
			}
		}
	}
	a.respond(c, false)
}

type changes struct {
	Goal       *string `json:"goal"`
	Level      *string `json:"level"`
	Interest   *string `json:"interest"`
	Daily      *int    `json:"daily"`
	Preference *string `json:"preference"`
	Material   *string `json:"material"`
	Paused     *bool   `json:"paused"`
	Reset      bool    `json:"reset"`
	StartCard  uint    `json:"startCard"`
}

func (a *App) editTopic(c *gin.Context) {
	var data changes
	var t Topic
	if !bind(c, &data) || !ok(c, a.db.Where("user_id=? AND id=?", uid(c), paramID(c)).First(&t).Error) {
		return
	}
	d := t.Draft
	if data.Goal != nil {
		d.Goal = strings.TrimSpace(*data.Goal)
		if d.Goal == "" {
			bad(c, "请填写想达成的目标")
			return
		}
	}
	if data.Level != nil {
		d.Level = *data.Level
	}
	if data.Interest != nil {
		d.Interest = *data.Interest
	}
	if data.Daily != nil && (*data.Daily < 0 || *data.Daily > 99) || data.Preference != nil && length(*data.Preference) > 300 || data.Material != nil && length(*data.Material) > 3000 {
		bad(c, "请检查每天张数或输入长度")
		return
	}
	normalized := a.normalize(c, []Draft{d})
	if normalized == nil {
		return
	}
	err := a.db.Transaction(func(tx *gorm.DB) error {
		var live Topic
		if err := tx.First(&live, t.ID).Error; err != nil {
			return err
		}
		if live.Revision != t.Revision {
			return gorm.ErrInvalidTransaction
		}
		// 多项首次引导只询问第一项。其余项在第一次阅读前补充水平，隐藏的占位卡不计进度。
		if data.StartCard != 0 && t.Level == "" && normalized[0].Level != "" {
			if err := tx.Model(&User{}).Where("id=? AND current=? AND current IN (?)", t.UserID, data.StartCard,
				tx.Model(&Card{}).Select("id").Where("topic_id=? AND seen_at=0", t.ID)).Update("current", 0).Error; err != nil {
				return err
			}
		}
		if normalized[0] != t.Draft || data.Reset {
			t.Epoch++
		}
		t.Draft = normalized[0]
		if data.Daily != nil {
			t.Daily = *data.Daily
		}
		if data.Paused != nil {
			t.Paused = *data.Paused
		}
		if data.Preference != nil {
			t.Preference = strings.TrimSpace(*data.Preference)
		}
		if data.Material != nil {
			t.Material = strings.TrimSpace(*data.Material)
		}
		if t.Paused {
			var user User
			if err := tx.First(&user, t.UserID).Error; err != nil {
				return err
			}
			card, err := current(tx, user)
			if err != nil {
				return err
			}
			if card.TopicID == t.ID {
				user.Current = 0
			}
			if user.Focus == t.ID {
				user.Focus = 0
			}
			if user.Priority == t.ID {
				user.Priority = 0
			}
			if err := tx.Save(&user).Error; err != nil {
				return err
			}
		}
		return bump(tx, &t)
	})
	if !ok(c, err) {
		return
	}
	if data.StartCard == 0 {
		a.warm(t)
	}
	a.respond(c, false)
}
func (a *App) focus(c *gin.Context) {
	var data struct {
		TopicID uint `json:"topicId"`
	}
	if !bind(c, &data) {
		return
	}
	err := a.db.Transaction(func(tx *gorm.DB) error {
		var user User
		if err := tx.First(&user, uid(c)).Error; err != nil {
			return err
		}
		if data.TopicID != 0 {
			var t Topic
			if err := tx.Where("id=? AND user_id=? AND paused=?", data.TopicID, user.ID, false).First(&t).Error; err != nil {
				return err
			}
			card, err := current(tx, user)
			if err != nil {
				return err
			}
			if card.TopicID != t.ID {
				user.Current = 0
			}
		}
		user.Focus = data.TopicID
		return tx.Save(&user).Error
	})
	if ok(c, err) {
		a.respond(c, false)
	}
}
func (a *App) history(c *gin.Context) {
	items := []Card{}
	query := a.db.Where("user_id=? AND seen_at>0", uid(c))
	if before, _ := strconv.ParseInt(c.Query("before"), 10, 64); before > 0 {
		query = query.Where("seen_at<?", before)
	}
	if topicID, _ := strconv.Atoi(c.Query("topic")); topicID > 0 {
		query = query.Where("topic_id=?", topicID)
	}
	if ok(c, query.Order("seen_at desc, id desc").Limit(50).Find(&items).Error) {
		c.JSON(200, gin.H{"items": items})
	}
}
func (a *App) profile(c *gin.Context) {
	var data struct {
		Name     string `json:"name"`
		Reminder string `json:"reminder"`
	}
	if !bind(c, &data) {
		return
	}
	data.Name = strings.TrimSpace(data.Name)
	if data.Name == "" || length(data.Name) > 24 {
		bad(c, "请输入 1 到 24 个字的昵称")
		return
	}
	if data.Reminder != "" {
		if _, err := time.Parse("15:04", data.Reminder); err != nil {
			bad(c, "提醒时间无效")
			return
		}
	}
	err := a.db.Model(&User{}).Where("id=?", uid(c)).Updates(map[string]any{"name": data.Name, "reminder": data.Reminder}).Error
	if ok(c, err) {
		a.respond(c, false)
	}
}
func (a *App) switchAccount(c *gin.Context) {
	var data struct {
		ID   uint   `json:"id"`
		Name string `json:"name"`
	}
	if !bind(c, &data) {
		return
	}
	device := c.GetUint("device")
	data.Name = strings.TrimSpace(data.Name)
	if data.ID == 0 && (data.Name == "" || length(data.Name) > 24) {
		bad(c, "请填写昵称")
		return
	}
	err := a.db.Transaction(func(tx *gorm.DB) error {
		var user User
		if data.ID == 0 {
			user = User{Name: data.Name, DeviceID: device}
			if err := tx.Create(&user).Error; err != nil {
				return err
			}
		} else if err := tx.Where("device_id=? AND id=?", device, data.ID).First(&user).Error; err != nil {
			return err
		}
		c.Set("uid", user.ID)
		return tx.Model(&Device{}).Where("id=?", device).Update("active", user.ID).Error
	})
	if ok(c, err) {
		a.respond(c, true)
	}
}
