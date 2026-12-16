package main

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"net/http"
	"net/url"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/gin-gonic/gin"
	"gorm.io/driver/sqlite"
	"gorm.io/gorm"
	"gorm.io/gorm/logger"
)

type Device struct {
	ID     uint
	Token  string `gorm:"uniqueIndex"`
	Active uint
}

type User struct {
	ID        uint      `json:"id"`
	DeviceID  uint      `json:"-" gorm:"index"`
	Name      string    `json:"name"`
	Reminder  string    `json:"reminder"`
	Current   uint      `json:"current"`
	Focus     uint      `json:"focus"`
	Priority  uint      `json:"-"`
	Day       string    `json:"-"`
	CreatedAt time.Time `json:"createdAt"`
}

type Draft struct {
	Name     string `json:"name"`
	Domain   string `json:"domain"`
	Goal     string `json:"goal"`
	Level    string `json:"level"`
	Tier     int    `json:"tier"`
	Interest string `json:"interest"`
}

type Topic struct {
	ID         uint `json:"id"`
	UserID     uint `json:"-" gorm:"index"`
	Draft      `gorm:"embedded"`
	Daily      int       `json:"daily"`
	Paused     bool      `json:"paused"`
	Preference string    `json:"preference"`
	Material   string    `json:"material"`
	Revision   int       `json:"revision"`
	Epoch      int       `json:"-"`
	CreatedAt  time.Time `json:"createdAt"`
}

type Point struct {
	Title    string `json:"title"`
	Main     string `json:"main"`
	Detail   string `json:"detail"`
	Scene    string `json:"scene"`
	Tier     int    `json:"tier"`
	Origin   string `json:"origin"`
	ReviewOf uint   `json:"reviewOf,omitempty"`
}
type Card struct {
	ID            uint   `json:"id"`
	UserID        uint   `json:"-" gorm:"index:history"`
	TopicID       uint   `json:"topicId" gorm:"index:queue"`
	Revision      int    `json:"-" gorm:"index:queue"`
	Day           string `json:"-" gorm:"index:queue"`
	Point         `gorm:"embedded"`
	SeenAt        int64    `json:"seenAt" gorm:"index:history;index:queue"`
	SeenDay       string   `json:"seenDay"`
	Feedback      string   `json:"feedback"`
	RatedAt       int64    `json:"-"`
	Epoch         int      `json:"-"`
	FeedbackEpoch int      `json:"-"`
	MethodIDs     []string `json:"methodIds" gorm:"serializer:json"`
}

type Message struct {
	ID     uint   `json:"id"`
	CardID uint   `json:"cardId" gorm:"index"`
	Role   string `json:"role"`
	Text   string `json:"text"`
	Origin string `json:"origin,omitempty"`
}

type Skill struct {
	ID       string    `json:"id" gorm:"primaryKey"`
	Owner    uint      `json:"-" gorm:"index"`
	Public   bool      `json:"public"`
	Name     string    `json:"name"`
	Scope    string    `json:"scope"`
	Kind     string    `json:"kind"`
	About    string    `json:"about"`
	Method   string    `json:"method"`
	Material string    `json:"material"`
	Ref      string    `json:"ref,omitempty"`
	Source   string    `json:"source,omitempty"`
	Author   string    `json:"author"`
	Sample   Point     `json:"sample" gorm:"serializer:json"`
	Interval int       `json:"interval"`
	Evidence *Evidence `json:"evidence,omitempty" gorm:"serializer:json"`
}
type Evidence struct {
	Task    string  `json:"task"`
	Cohort  string  `json:"cohort"`
	Days    int     `json:"days"`
	Sample  int     `json:"sample"`
	Success int     `json:"success"`
	Score   float64 `json:"score"`
	Demo    bool    `json:"demo"`
}
type Binding struct {
	TopicID uint   `gorm:"primaryKey;autoIncrement:false"`
	Kind    string `gorm:"primaryKey"`
	SkillID string `gorm:"index"`
}

func openDB(path string) (*gorm.DB, error) {
	db, err := gorm.Open(sqlite.Open(path+"?_journal_mode=WAL&_busy_timeout=5000&_foreign_keys=on"), &gorm.Config{
		Logger: logger.Default.LogMode(logger.Silent), TranslateError: true,
	})
	if err != nil {
		return nil, err
	}
	raw, err := db.DB()
	if err != nil {
		return nil, err
	}
	// SQLite 事务在单连接上串行，模型调用始终在事务外。
	raw.SetMaxOpenConns(1)
	if err = db.AutoMigrate(&Device{}, &User{}, &Topic{}, &Card{}, &Message{}, &Skill{}, &Binding{}); err != nil {
		return nil, err
	}
	if err = seed(db); err != nil {
		return nil, err
	}
	return db, nil
}

func randomID() string {
	var b [24]byte
	if _, err := rand.Read(b[:]); err != nil {
		panic(err)
	}
	return hex.EncodeToString(b[:])
}
func digest(s string) string                      { h := sha256.Sum256([]byte(s)); return hex.EncodeToString(h[:]) }
func length(s string) int                         { return utf8.RuneCountInString(s) }
func day(t time.Time) string                      { return t.Format("2006-01-02") }
func uid(c *gin.Context) uint                     { return c.GetUint("uid") }
func fail(c *gin.Context, status int, msg string) { c.AbortWithStatusJSON(status, gin.H{"error": msg}) }
func bad(c *gin.Context, msg string)              { fail(c, 400, msg) }
func ok(c *gin.Context, err error) bool {
	if err == nil {
		return true
	}
	if errors.Is(err, gorm.ErrRecordNotFound) {
		fail(c, 404, "找不到这条记录")
	} else {
		fail(c, 500, "本地存储暂时不可用，请重试")
	}
	return false
}
func bind(c *gin.Context, to any) bool {
	if c.ShouldBindJSON(to) != nil {
		bad(c, "请检查填写的内容")
		return false
	}
	return true
}
func (a *App) session(c *gin.Context) {
	c.Header("Cache-Control", "no-store")
	if c.Request.Method != "GET" {
		if c.ContentType() != "application/json" {
			fail(c, 415, "请使用 JSON")
			return
		}
		if origin := c.GetHeader("Origin"); origin != "" {
			parsed, err := url.Parse(origin)
			if err != nil || !strings.EqualFold(parsed.Host, c.Request.Host) {
				fail(c, 403, "请在当前页面操作")
				return
			}
		}
	}
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 96<<10)
	key, _ := c.Cookie("aha_device")
	var device Device
	err := gorm.ErrRecordNotFound
	if len(key) == 48 {
		err = a.db.Where("token = ?", digest(key)).First(&device).Error
	}
	if errors.Is(err, gorm.ErrRecordNotFound) {
		key = randomID()
		device = Device{Token: digest(key)}
		err = a.db.Transaction(func(tx *gorm.DB) error {
			if err := tx.Create(&device).Error; err != nil {
				return err
			}
			user := User{Name: "学习者", DeviceID: device.ID}
			if err := tx.Create(&user).Error; err != nil {
				return err
			}
			return tx.Model(&device).Update("active", user.ID).Error
		})
		if err == nil {
			c.SetSameSite(http.SameSiteStrictMode)
			c.SetCookie("aha_device", key, 365*86400, "", "", c.Request.TLS != nil, true)
		}
	}
	if !ok(c, err) {
		return
	}
	c.Set("uid", device.Active)
	c.Set("device", device.ID)
	c.Next()
}
