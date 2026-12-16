package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"
	_ "time/tzdata"

	"github.com/gin-gonic/gin"
	"gorm.io/gorm"
)

type App struct {
	db              *gorm.DB
	now             func() time.Time
	agentURL, token string
	client          *http.Client
	jobsMu          sync.Mutex
	jobs            map[uint]*job
	slots           chan struct{}
	chats           sync.Map
	status          ModelStatus
	ctx             context.Context
}
type ModelStatus struct {
	Enabled bool   `json:"enabled"`
	Model   string `json:"model"`
	Effort  string `json:"effort"`
}

func newApp(ctx context.Context, db *gorm.DB, clock func() time.Time, url, token string) *App {
	return &App{db: db, now: clock, agentURL: url, token: token, client: &http.Client{Timeout: 55 * time.Second},
		jobs: make(map[uint]*job), slots: make(chan struct{}, 3), ctx: ctx}
}

func (a *App) request(ctx context.Context, path string, body any) (*http.Response, error) {
	data, err := json.Marshal(body)
	if err != nil {
		return nil, err
	}
	req, err := http.NewRequestWithContext(ctx, "POST", a.agentURL+path, bytes.NewReader(data))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+a.token)
	res, err := a.client.Do(req)
	if err != nil {
		return nil, err
	}
	if res.StatusCode != 200 {
		res.Body.Close()
		return nil, fmt.Errorf("agent %d", res.StatusCode)
	}
	return res, nil
}
func (a *App) call(ctx context.Context, path string, body, output any) error {
	res, err := a.request(ctx, path, body)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	return json.NewDecoder(io.LimitReader(res.Body, 1<<20)).Decode(output)
}
func (a *App) router(dist string) *gin.Engine {
	gin.SetMode(gin.ReleaseMode)
	router := gin.New()
	router.Use(gin.Recovery(), func(c *gin.Context) {
		c.Header("X-Content-Type-Options", "nosniff")
		c.Header("Referrer-Policy", "no-referrer")
		c.Header("Content-Security-Policy", "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'")
		c.Next()
	})
	router.GET("/health", func(c *gin.Context) { c.JSON(200, gin.H{"ready": true}) })
	api := router.Group("/api", a.session)
	api.GET("/state", a.state)
	api.POST("/intake", a.intake)
	api.POST("/topics", a.addTopics)
	api.PATCH("/topics/:id", a.editTopic)
	api.POST("/focus", a.focus)
	api.POST("/next", a.next)
	api.POST("/cards/:id/seen", a.seen)
	api.POST("/cards/:id/feedback", a.feedback)
	api.GET("/cards/:id/messages", a.messages)
	api.POST("/cards/:id/messages", a.chat)
	api.GET("/history", a.history)
	api.PATCH("/profile", a.profile)
	api.POST("/accounts", a.switchAccount)
	api.GET("/skills", a.skills)
	api.POST("/skills/preview", a.preview)
	api.POST("/skills", a.createSkill)
	api.PATCH("/skills/:id", a.publish)
	api.POST("/topics/:id/skills", a.apply)
	if dist != "" {
		router.Static("/assets", filepath.Join(dist, "assets"))
		for _, name := range []string{"star.png", "favicon.svg"} {
			router.StaticFile("/"+name, filepath.Join(dist, name))
		}
		router.NoRoute(func(c *gin.Context) {
			if strings.HasPrefix(c.Request.URL.Path, "/api/") || c.Request.Method != "GET" {
				fail(c, 404, "页面不存在")
				return
			}
			c.Header("Cache-Control", "no-cache")
			c.File(filepath.Join(dist, "index.html"))
		})
	}
	return router
}
func env(name, defaultValue string) string {
	if v := os.Getenv(name); v != "" {
		return v
	}
	return defaultValue
}
func paramID(c *gin.Context) uint { id, _ := strconv.ParseUint(c.Param("id"), 10, 63); return uint(id) }
func main() {
	token := os.Getenv("AGENT_TOKEN")
	if token == "" {
		log.Fatal("Please use npm start")
	}
	loc, err := time.LoadLocation(env("APP_TIMEZONE", "Asia/Shanghai"))
	if err != nil {
		log.Fatal(err)
	}
	database := env("DATABASE_PATH", ".local/little-aha.db")
	if err = os.MkdirAll(filepath.Dir(database), 0700); err != nil {
		log.Fatal(err)
	}
	db, err := openDB(database)
	if err != nil {
		log.Fatal(err)
	}
	ctx, cancel := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer cancel()
	app := newApp(ctx, db, func() time.Time { return time.Now().In(loc) }, "http://127.0.0.1:"+env("AGENT_PORT", "8788"), token)
	if err = app.call(ctx, "/health", nil, &app.status); err != nil {
		log.Fatal("Agent unavailable")
	}
	srv := http.Server{Addr: "127.0.0.1:" + env("PORT", "8787"), Handler: app.router("web/dist"), ReadHeaderTimeout: 5 * time.Second, IdleTimeout: 75 * time.Second}
	go app.scheduler()
	go func() {
		<-ctx.Done()
		shutdown, stop := context.WithTimeout(context.Background(), 3*time.Second)
		defer stop()
		srv.Shutdown(shutdown)
	}()
	log.Println("每天学亿点  http://" + srv.Addr)
	if err = srv.ListenAndServe(); err != http.ErrServerClosed {
		log.Fatal(err)
	}
}
