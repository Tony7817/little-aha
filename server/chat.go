package main

import (
	"bufio"
	"encoding/json"
	"regexp"
	"strings"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

var explicitPreference = regexp.MustCompile(`(?:以后|今后|后面|之后|接下来|下次|往后).{0,18}(?:多|少|想|教|学|讲|用|练|不要|别|换|难|简单|推荐|来)|(?:这句|这个).{0,6}会了.{0,8}想学`)

func (a *App) cardContext(c *gin.Context) (Card, []Message, bool) {
	var card Card
	messages := []Message{}
	id := paramID(c)
	if !ok(c, a.db.Where("user_id=? AND id=? AND (seen_at>0 OR id=(?))", uid(c), id, a.db.Model(&User{}).Select("current").Where("id=?", uid(c))).First(&card).Error) {
		return card, messages, false
	}
	return card, messages, ok(c, a.db.Where("card_id=?", id).Order("id").Find(&messages).Error)
}
func (a *App) messages(c *gin.Context) {
	_, messages, valid := a.cardContext(c)
	if valid {
		c.JSON(200, gin.H{"messages": messages})
	}
}
func (a *App) chat(c *gin.Context) {
	var data struct {
		Question string `json:"question"`
	}
	if !bind(c, &data) {
		return
	}
	id := paramID(c)
	if _, busy := a.chats.LoadOrStore(id, true); busy {
		fail(c, 409, "这一条还在回复中")
		return
	}
	defer a.chats.Delete(id)
	card, history, valid := a.cardContext(c)
	if !valid {
		return
	}
	text := strings.TrimSpace(data.Question)
	if length(text) > 1200 || text == "" && len(history) > 0 {
		bad(c, "请简短说说想了解的内容")
		return
	}
	var t Topic
	if !ok(c, a.db.First(&t, card.TopicID).Error) {
		return
	}
	req, err := a.instructions(t, a.now(), "chat", 1)
	if !ok(c, err) {
		return
	}
	if len(history) > 10 {
		history = history[len(history)-10:]
	}
	body := gin.H{"card": card, "topic": req.Topic, "methods": req.Methods, "messages": history, "question": text}
	res, err := a.request(c.Request.Context(), "/chat", body)
	if err != nil {
		fail(c, 503, "暂时无法连接对话，请重试")
		return
	}
	defer res.Body.Close()
	c.Header("Content-Type", "application/x-ndjson; charset=utf-8")
	c.Header("X-Accel-Buffering", "no")
	c.Writer.WriteHeaderNow()
	stream := json.NewEncoder(c.Writer)
	var full strings.Builder
	scanner := bufio.NewScanner(res.Body)
	for scanner.Scan() {
		var part struct {
			Delta  string `json:"delta"`
			Done   bool   `json:"done"`
			Origin string `json:"origin"`
		}
		if json.Unmarshal(scanner.Bytes(), &part) != nil {
			break
		}
		if part.Delta != "" {
			full.WriteString(part.Delta)
			if full.Len() > 120000 {
				break
			}
			if stream.Encode(gin.H{"delta": part.Delta}) != nil {
				return
			}
			c.Writer.Flush()
		}
		if part.Done && full.Len() > 0 {
			remembered := false
			err = a.db.Transaction(func(tx *gorm.DB) error {
				if text != "" {
					if err := tx.Create(&Message{CardID: card.ID, Role: "user", Text: text}).Error; err != nil {
						return err
					}
				}
				if err := tx.Create(&Message{CardID: card.ID, Role: "assistant", Text: full.String(), Origin: part.Origin}).Error; err != nil {
					return err
				}
				if length(text) <= 300 && explicitPreference.MatchString(text) {
					var live Topic
					if err := tx.First(&live, t.ID).Error; err != nil {
						return err
					}
					if live.Revision == t.Revision {
						t.Preference = text
						remembered = true
						return bump(tx, &t)
					}
				}
				return nil
			})
			if err != nil {
				break
			}
			if remembered {
				a.warm(t)
			}
			stream.Encode(gin.H{"done": true, "remembered": remembered, "origin": part.Origin})
			c.Writer.Flush()
			return
		}
	}
	stream.Encode(gin.H{"error": "对话中断，可以再试一次"})
}
