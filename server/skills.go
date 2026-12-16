package main

import (
	_ "embed"
	"encoding/json"
	"math"
	"strings"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

//go:embed skills.json
var catalog []byte

// 同类演示任务按 Wilson 95% 下界排序，不把使用次数当作学习效果。
func confidence(e *Evidence) float64 {
	if e == nil || e.Sample < 30 || e.Success < 0 || e.Success > e.Sample {
		return 0
	}
	n, z := float64(e.Sample), 1.96
	p := float64(e.Success) / n
	return (p + z*z/(2*n) - z*math.Sqrt(p*(1-p)/n+z*z/(4*n*n))) / (1 + z*z/n)
}
func seed(db *gorm.DB) error {
	var items []Skill
	if err := json.Unmarshal(catalog, &items); err != nil {
		return err
	}
	for i := range items {
		items[i].Public = true
		if items[i].Evidence != nil {
			items[i].Evidence.Score = confidence(items[i].Evidence)
		}
	}
	return db.Clauses(clause.OnConflict{UpdateAll: true}).Create(&items).Error
}

type skillView struct {
	Skill
	Mine    bool `json:"mine"`
	Applied int  `json:"applied"`
}

func visible(tx *gorm.DB, user uint) *gorm.DB {
	return tx.Where("(public = ? OR owner = ?)", true, user)
}
func applicable(skill Skill, t Topic) bool {
	return skill.Scope == "通用" || strings.EqualFold(skill.Scope, t.Name) || skill.Scope == t.Domain
}
func (a *App) skills(c *gin.Context) {
	var rows []Skill
	if !ok(c, visible(a.db, uid(c)).Order("rowid").Find(&rows).Error) {
		return
	}
	type count struct {
		SkillID string
		Uses    int
	}
	var totals []count
	if !ok(c, a.db.Model(&Binding{}).Select("skill_id, count(distinct topics.user_id) AS uses").
		Joins("JOIN topics ON topics.id=bindings.topic_id").Group("skill_id").Scan(&totals).Error) {
		return
	}
	uses := map[string]int{}
	for _, r := range totals {
		uses[r.SkillID] = r.Uses
	}
	list := []skillView{}
	for _, s := range rows {
		list = append(list, skillView{s, s.Owner == uid(c), uses[s.ID]})
	}
	c.JSON(200, gin.H{"items": list})
}
func sanitize(s Skill) (Skill, bool) {
	name, scope, about, method, material := strings.TrimSpace(s.Name), strings.TrimSpace(s.Scope), strings.TrimSpace(s.About), strings.TrimSpace(s.Method), strings.TrimSpace(s.Material)
	if name == "" || length(name) > 28 || scope == "" || length(scope) > 24 || method == "" || length(method) > 800 || about == "" || length(about) > 100 || length(material) > 2000 {
		return Skill{}, false
	}
	switch s.Kind {
	case "style", "content":
		s.Interval = 0
	case "review", "plan":
		if s.Interval < 1 || s.Interval > 30 {
			return Skill{}, false
		}
	default:
		return Skill{}, false
	}
	return Skill{ID: "u-" + randomID(), Name: name, Scope: scope, Kind: s.Kind, About: about, Method: method, Material: material, Interval: s.Interval}, true
}
func (a *App) preview(c *gin.Context) {
	var data struct {
		Skill   Skill  `json:"skill"`
		Subject string `json:"subject"`
	}
	if !bind(c, &data) {
		return
	}
	s, valid := sanitize(data.Skill)
	if !valid {
		bad(c, "请填写名称、用途、适用范围和具体做法")
		return
	}
	switch s.Kind {
	case "plan", "review":
		label, detail := "学习计划", "按所选节奏安排内容，优先保留学习者自己的目标。"
		if s.Kind == "review" {
			label = "间隔复习"
			detail = "到期后优先安排觉得困难的内容，用新的例子回忆。"
		}
		c.JSON(200, Point{Title: label, Main: s.About, Detail: detail, Origin: "plan"})
		return
	}
	subject := strings.TrimSpace(data.Subject)
	if subject == "" || length(subject) > 40 {
		bad(c, "请输入用于试讲的学习方向")
		return
	}
	inputs := intakePayload{Items: []Draft{{Name: subject, Goal: subject, Level: "初学者"}}}
	var out intakePayload
	if err := a.call(c.Request.Context(), "/calibrate", inputs, &out); err != nil || len(out.Items) == 0 {
		fail(c, 503, "无法准备样卡")
		return
	}
	d := out.Items[0]
	sample := generateRequest{Topic: inputTopic{Draft: d}, Methods: []Skill{s}, Mode: "preview", Count: 1}
	var result batch
	if err := a.call(c.Request.Context(), "/generate", sample, &result); err != nil || len(result.Points) == 0 {
		fail(c, 503, "暂时无法生成样卡，可以换个主题或手动填写")
		return
	}
	c.JSON(200, result.Points[0])
}
func (a *App) createSkill(c *gin.Context) {
	var data Skill
	if !bind(c, &data) {
		return
	}
	s, valid := sanitize(data)
	if !valid {
		bad(c, "请检查名称、用途、适用范围和方法")
		return
	}
	p := data.Sample
	if p.Title == "" || p.Main == "" || p.Detail == "" || length(p.Title) > 18 || length(p.Main) > 100 || length(p.Detail) > 60 {
		bad(c, "请补全样例，主题 18 字、正文 100 字、解释 60 字以内")
		return
	}
	if s.Kind == "content" || s.Kind == "style" {
		if length(p.Main) > 64 || length(p.Detail) > 58 {
			bad(c, "样卡正文请控制在 64 字、解释 58 字内")
			return
		}
	}
	s.Sample = Point{Title: p.Title, Main: p.Main, Detail: p.Detail}
	s.Owner = uid(c)
	s.Public = data.Public
	s.Author = "社区作者"
	if !ok(c, a.db.Create(&s).Error) {
		return
	}
	c.JSON(201, skillView{s, true, 0})
}
func (a *App) publish(c *gin.Context) {
	var data struct {
		Public *bool `json:"public"`
	}
	if !bind(c, &data) {
		return
	}
	if data.Public == nil {
		bad(c, "请选择分享范围")
		return
	}
	var skill Skill
	var affected []Topic
	err := a.db.Transaction(func(tx *gorm.DB) error {
		if err := tx.Where("id=? AND owner=?", c.Param("id"), uid(c)).First(&skill).Error; err != nil {
			return err
		}
		if skill.Public == *data.Public {
			return nil
		}
		skill.Public = *data.Public
		if err := tx.Save(&skill).Error; err != nil {
			return err
		}
		if skill.Public {
			return nil
		}
		if err := tx.Where("id IN (?) AND user_id<>?", tx.Model(&Binding{}).Select("topic_id").Where("skill_id=?", skill.ID), uid(c)).Find(&affected).Error; err != nil {
			return err
		}
		for i := range affected {
			t := &affected[i]
			if err := tx.Where("topic_id=? AND skill_id=?", t.ID, skill.ID).Delete(&Binding{}).Error; err != nil {
				return err
			}
			if err := bump(tx, t); err != nil {
				return err
			}
		}
		return nil
	})
	if !ok(c, err) {
		return
	}
	for _, t := range affected {
		a.warm(t)
	}
	c.JSON(200, gin.H{"public": skill.Public})
}
func (a *App) apply(c *gin.Context) {
	var data struct {
		SkillID string `json:"skillId"`
		Remove  bool   `json:"remove"`
		Replace bool   `json:"replace"`
	}
	if !bind(c, &data) {
		return
	}
	var t Topic
	changed := false
	err := a.db.Transaction(func(tx *gorm.DB) error {
		if err := tx.Where("user_id=? AND id=?", uid(c), paramID(c)).First(&t).Error; err != nil {
			return err
		}
		var s Skill
		if err := visible(tx, uid(c)).Where("id=?", data.SkillID).First(&s).Error; err != nil {
			return err
		}
		if !applicable(s, t) {
			bad(c, "这个 Skill 适用于「"+s.Scope+"」")
			return nil
		}
		var current []Binding
		if err := tx.Where("topic_id=? AND kind=?", t.ID, s.Kind).Find(&current).Error; err != nil {
			return err
		}
		if data.Remove {
			if len(current) == 0 || current[0].SkillID != s.ID {
				return nil
			}
			if err := tx.Delete(&current[0]).Error; err != nil {
				return err
			}
		} else {
			if len(current) > 0 {
				if current[0].SkillID == s.ID {
					return nil
				}
				if !data.Replace {
					fail(c, 409, "已有同类 Skill，请确认是否换用")
					return nil
				}
			}
			row := Binding{TopicID: t.ID, Kind: s.Kind, SkillID: s.ID}
			if err := tx.Clauses(clause.OnConflict{UpdateAll: true}).Create(&row).Error; err != nil {
				return err
			}
		}
		changed = true
		return bump(tx, &t)
	})
	if c.IsAborted() || !ok(c, err) {
		return
	}
	if changed {
		a.warm(t)
	}
	a.respond(c, false)
}
