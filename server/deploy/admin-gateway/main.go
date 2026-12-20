package main

import (
	"bytes"
	"context"
	"crypto/rand"
	_ "embed"
	"encoding/base64"
	"encoding/json"
	"errors"
	"html/template"
	"io"
	"log"
	"net/http"
	"net/http/cookiejar"
	"net/http/httputil"
	"net/url"
	"os"
	"path/filepath"
	"sync"
	"time"
)

const (
	domain      = "diplomchik-doker.ru"
	origin      = "https://" + domain
	adminCookie = "__Host-vision-admin"
	panelCookie = "__Host-vision-panel"
	ttl         = 30 * time.Minute
)

//go:embed portal.html
var html string
var portal = template.Must(template.New("portal").Parse(html))

type config struct {
	OwnerID string
	Dokploy struct{ Email, Password string }
	Cockpit struct{ Username, Password string }
}

type session struct {
	ctx         context.Context
	cancel      context.CancelFunc
	token, site string
	expires     time.Time
	mu          sync.Mutex
	panels      map[string]*panel
}

type ticket struct {
	session *session
	host    string
	until   time.Time
}

type panel struct {
	session   *session
	host, key string
	jar       http.CookieJar
}

type gateway struct {
	cfg      config
	client   http.Client
	site     string
	target   map[string]*url.URL
	mu       sync.Mutex
	sessions map[string]*session
	tickets  map[string]ticket
	grants   map[string]*panel
}

func newGateway(cfg config) *gateway {
	g := &gateway{
		cfg:      cfg,
		client:   http.Client{Timeout: 10 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }},
		site:     "http://127.0.0.1:8080/api/v1/auth/",
		target:   map[string]*url.URL{},
		sessions: map[string]*session{}, tickets: map[string]ticket{}, grants: map[string]*panel{},
	}
	for name, port := range map[string]string{"dokploy": "3000", "cockpit": "9090"} {
		g.target[name+"."+domain] = &url.URL{Scheme: "http", Host: "127.0.0.1:" + port}
	}
	return g
}

func token() string {
	var b [32]byte
	rand.Read(b[:])
	return base64.RawURLEncoding.EncodeToString(b[:])
}

func cookie(r *http.Request, name string) string {
	if c := r.CookiesNamed(name); len(c) == 1 && len(c[0].Value) == 43 {
		return c[0].Value
	}
	return ""
}

func setCookie(w http.ResponseWriter, name, value string, life int) {
	http.SetCookie(w, &http.Cookie{Name: name, Value: value, Path: "/", HttpOnly: true, Secure: true, SameSite: http.SameSiteStrictMode, MaxAge: life})
}

func missing(w http.ResponseWriter) {
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.WriteHeader(404)
	io.WriteString(w, `<!doctype html><html lang="ru"><meta charset="utf-8"><title>Страница не найдена</title><main><h1>Страница не найдена</h1><a href="https://diplomchik-doker.ru/">На главную</a></main></html>`)
}

func view(w http.ResponseWriter, status int, page, message, host, code string) {
	nonce := token()
	// Browsers can send Origin: null on form POSTs with no-referrer.
	w.Header().Set("Referrer-Policy", "strict-origin")
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Content-Security-Policy", "default-src 'none'; base-uri 'none'; frame-ancestors 'none'; style-src 'nonce-"+nonce+"'; script-src 'nonce-"+nonce+"'; form-action 'self' https://dokploy."+domain+" https://cockpit."+domain)
	w.WriteHeader(status)
	portal.Execute(w, map[string]string{"Page": page, "Message": message, "Nonce": nonce, "Host": host, "Code": code})
}

// Only the existing application authenticates the password and decides if a
// site session is still valid. No email, forwarded identity or scan role grants access.
func (g *gateway) auth(ctx context.Context, action, site string, body []byte) (int, string, string) {
	method := "POST"
	if action == "me" {
		method = "GET"
	}
	req, _ := http.NewRequestWithContext(ctx, method, g.site+action, bytes.NewReader(body))
	req.Host = domain
	req.Header.Set("Origin", origin)
	req.Header.Set("Content-Type", "application/json")
	if site != "" {
		req.AddCookie(&http.Cookie{Name: "demo_session", Value: site})
	}
	res, err := g.client.Do(req)
	if err != nil {
		return 503, "", ""
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return res.StatusCode, "", ""
	}
	var user struct{ ID string }
	if json.NewDecoder(io.LimitReader(res.Body, 4096)).Decode(&user) != nil {
		return 503, "", ""
	}
	for _, c := range res.Cookies() {
		if c.Name == "demo_session" && c.Secure && c.HttpOnly && len(c.Value) == 43 {
			return 200, user.ID, c.Value
		}
	}
	return 200, user.ID, ""
}

func (g *gateway) revoke(s *session) {
	g.mu.Lock()
	defer g.mu.Unlock()
	if g.sessions[s.token] != s {
		return
	}
	s.cancel()
	delete(g.sessions, s.token)
	for id, p := range g.grants {
		if p.session == s {
			delete(g.grants, id)
		}
	}
	for id, t := range g.tickets {
		if t.session == s {
			delete(g.tickets, id)
		}
	}
	go func() {
		s.mu.Lock()
		defer s.mu.Unlock()
		if p := s.panels["dokploy."+domain]; p != nil {
			g.panelRequest(context.Background(), p, "/api/auth/sign-out", []byte("{}"))
		}
	}()
}

func (g *gateway) valid(s *session) bool {
	if s == nil || s.ctx.Err() != nil {
		return false
	}
	if time.Now().Before(s.expires) {
		status, id, _ := g.auth(s.ctx, "me", s.site, nil)
		if status == 200 && id == g.cfg.OwnerID && s.ctx.Err() == nil {
			return true
		}
	}
	g.revoke(s)
	return false
}

func (g *gateway) monitor() {
	for now := range time.Tick(10 * time.Second) {
		g.mu.Lock()
		for k, t := range g.tickets {
			if !now.Before(t.until) {
				delete(g.tickets, k)
			}
		}
		var active []*session
		for _, s := range g.sessions {
			active = append(active, s)
		}
		g.mu.Unlock()
		for _, s := range active {
			go g.valid(s)
		}
	}
}

func (g *gateway) login(w http.ResponseWriter, r *http.Request) {
	body, _ := json.Marshal(map[string]string{"email": r.PostForm.Get("email"), "password": r.PostForm.Get("password")})
	status, id, site := g.auth(r.Context(), "login", cookie(r, "demo_session"), body)
	if status == 429 {
		view(w, 429, "login", "Слишком много попыток. Попробуйте через 15 минут.", "", "")
		return
	}
	if status == 400 || status == 401 {
		view(w, 401, "login", "Проверьте почту и пароль.", "", "")
		return
	}
	if status != 200 || site == "" {
		view(w, 503, "login", "Сервис входа временно недоступен.", "", "")
		return
	}
	if id != g.cfg.OwnerID {
		g.auth(r.Context(), "logout", site, []byte("{}"))
		missing(w)
		return
	}
	ctx, cancel := context.WithCancel(context.Background())
	s := &session{ctx: ctx, cancel: cancel, token: token(), site: site, expires: time.Now().Add(ttl), panels: map[string]*panel{}}
	g.mu.Lock()
	old := g.sessions[cookie(r, adminCookie)]
	g.sessions[s.token] = s
	g.mu.Unlock()
	if old != nil {
		g.revoke(old)
	}
	setCookie(w, adminCookie, s.token, int(ttl.Seconds()))
	http.SetCookie(w, &http.Cookie{Name: "demo_session", Value: site, Path: "/", Secure: true, HttpOnly: true, SameSite: http.SameSiteLaxMode, MaxAge: 604800})
	http.Redirect(w, r, "/admin/console", 303)
}

func (g *gateway) home(w http.ResponseWriter, r *http.Request) {
	if r.Method == "POST" {
		if r.Header.Get("Origin") != origin || r.Header.Get("Content-Type") != "application/x-www-form-urlencoded" || r.ParseForm() != nil {
			missing(w)
			return
		}
		if r.URL.Path == "/admin" {
			g.login(w, r)
			return
		}
	} else if r.Method != "GET" {
		missing(w)
		return
	}
	g.mu.Lock()
	s := g.sessions[cookie(r, adminCookie)]
	g.mu.Unlock()
	ok := s != nil && s.site == cookie(r, "demo_session") && g.valid(s)
	switch {
	case r.Method == "GET" && (r.URL.Path == "/admin" || r.URL.Path == "/admin/"):
		if ok {
			http.Redirect(w, r, "/admin/console", 303)
			return
		}
		view(w, 200, "login", "", "", "")
	case !ok:
		missing(w)
	case r.Method == "GET" && r.URL.Path == "/admin/console":
		view(w, 200, "console", "", "", "")
	case r.Method == "POST" && r.URL.Path == "/admin/logout":
		g.revoke(s)
		g.auth(r.Context(), "logout", s.site, []byte("{}"))
		setCookie(w, adminCookie, "", -1)
		setCookie(w, "demo_session", "", -1)
		http.Redirect(w, r, "/admin", 303)
	case r.Method == "POST" && r.URL.Path == "/admin/open":
		host := r.PostForm.Get("panel") + "." + domain
		if g.target[host] == nil {
			missing(w)
			return
		}
		code := token()
		g.mu.Lock()
		g.tickets[code] = ticket{s, host, time.Now().Add(30 * time.Second)}
		g.mu.Unlock()
		view(w, 200, "transfer", "", host, code)
	default:
		missing(w)
	}
}

func (p *panel) url() *url.URL { return &url.URL{Scheme: "https", Host: p.host, Path: "/"} }

func (p *panel) headers(req *http.Request) {
	req.Host = p.host
	for _, h := range []string{"Authorization", "Cookie", "Forwarded", "X-Forwarded-For", "X-Real-IP", "X-Forwarded-Port", "X-Forwarded-User", "X-Remote-User"} {
		req.Header.Del(h)
	}
	req.Header.Set("X-Forwarded-Proto", "https")
	req.Header.Set("X-Forwarded-Host", p.host)
	for _, c := range p.jar.Cookies(p.url()) {
		req.AddCookie(c)
	}
}

func (g *gateway) panelRequest(ctx context.Context, p *panel, path string, body []byte) error {
	method := "POST"
	if body == nil {
		method = "GET"
	}
	req, _ := http.NewRequestWithContext(ctx, method, g.target[p.host].String()+path, bytes.NewReader(body))
	p.headers(req)
	req.Header.Set("Origin", "https://"+p.host)
	if body == nil {
		req.SetBasicAuth(g.cfg.Cockpit.Username, g.cfg.Cockpit.Password)
		req.Header.Set("X-Superuser", "sudo")
	} else {
		req.Header.Set("Content-Type", "application/json")
	}
	res, err := g.client.Do(req)
	if err != nil {
		return errors.New("connection")
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return errors.New(http.StatusText(res.StatusCode))
	}
	if path == "/api/auth/sign-out" {
		return nil
	}
	var result struct {
		User              json.RawMessage
		TwoFactorRedirect bool
		CSRF              string `json:"csrf-token"`
	}
	if json.NewDecoder(io.LimitReader(res.Body, 1<<20)).Decode(&result) != nil || result.TwoFactorRedirect {
		return errors.New("session not established")
	}
	cockpit := path == "/cockpit/login"
	if cockpit && result.CSRF == "" || !cockpit && (len(result.User) == 0 || string(result.User) == "null") {
		return errors.New("invalid session response")
	}
	p.jar.SetCookies(p.url(), res.Cookies())
	for _, c := range p.jar.Cookies(p.url()) {
		if c.Value != "" && ((cockpit && c.Name == "cockpit") || (!cockpit && (c.Name == "better-auth.session_token" || c.Name == "__Secure-better-auth.session_token"))) {
			return nil
		}
	}
	return errors.New("no session cookie")
}

func (g *gateway) enter(w http.ResponseWriter, r *http.Request) {
	if r.Method != "POST" || r.Header.Get("Origin") != origin || r.Header.Get("Content-Type") != "application/x-www-form-urlencoded" || r.ParseForm() != nil {
		missing(w)
		return
	}
	code := r.PostForm.Get("ticket")
	g.mu.Lock()
	t := g.tickets[code]
	delete(g.tickets, code)
	g.mu.Unlock()
	s := t.session
	if t.host != r.Host || !time.Now().Before(t.until) || !g.valid(s) {
		missing(w)
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	p := s.panels[r.Host]
	if p == nil || r.Host == "cockpit."+domain {
		jar, _ := cookiejar.New(nil)
		p = &panel{s, r.Host, token(), jar}
		var err error
		if r.Host == "cockpit."+domain {
			err = g.panelRequest(s.ctx, p, "/cockpit/login", nil)
		} else {
			body, _ := json.Marshal(map[string]any{"email": g.cfg.Dokploy.Email, "password": g.cfg.Dokploy.Password, "rememberMe": false})
			err = g.panelRequest(s.ctx, p, "/api/auth/sign-in/email", body)
		}
		if err != nil {
			log.Printf("%s: %v", r.Host, err)
			view(w, 502, "failure", "", "", "")
			return
		}
		if previous := s.panels[r.Host]; previous != nil {
			g.mu.Lock()
			delete(g.grants, previous.key)
			g.mu.Unlock()
		}
		s.panels[r.Host] = p
	}
	g.mu.Lock()
	defer g.mu.Unlock()
	if s.ctx.Err() != nil {
		missing(w)
		return
	}
	g.grants[p.key] = p
	setCookie(w, panelCookie, p.key, int(time.Until(s.expires).Seconds())+1)
	http.Redirect(w, r, "/", 303)
}

func (g *gateway) proxy(w http.ResponseWriter, r *http.Request) {
	g.mu.Lock()
	p := g.grants[cookie(r, panelCookie)]
	g.mu.Unlock()
	if p == nil || p.host != r.Host || !g.valid(p.session) {
		missing(w)
		return
	}
	from := r.Header.Get("Origin")
	if (from != "" || r.Method != "GET" && r.Method != "HEAD" || r.Header.Get("Upgrade") != "") && from != "https://"+r.Host {
		missing(w)
		return
	}
	if r.Header.Get("Sec-Fetch-Site") == "cross-site" {
		missing(w)
		return
	}
	ctx, cancel := context.WithCancel(r.Context())
	defer cancel()
	stop := context.AfterFunc(p.session.ctx, cancel)
	defer stop()
	proxy := httputil.ReverseProxy{
		Rewrite: func(pr *httputil.ProxyRequest) {
			pr.SetURL(g.target[p.host])
			p.headers(pr.Out)
		},
		ModifyResponse: func(res *http.Response) error {
			p.jar.SetCookies(p.url(), res.Cookies())
			res.Header.Del("Set-Cookie")
			res.Header.Del("WWW-Authenticate")
			res.Header.Del("Access-Control-Allow-Origin")
			res.Header.Set("Cache-Control", "private, no-store")
			if r.URL.Path == "/api/auth/sign-out" && res.StatusCode == 200 {
				g.revoke(p.session)
			}
			return nil
		},
		ErrorLog: log.New(io.Discard, "", 0),
	}
	proxy.ServeHTTP(w, r.WithContext(ctx))
}

func (g *gateway) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "private, no-store")
	w.Header().Set("Referrer-Policy", "no-referrer")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	if r.Host == domain || r.URL.Path == "/_vision/enter" {
		r.Body = http.MaxBytesReader(w, r.Body, 4096)
	}
	switch {
	case r.Host == domain:
		g.home(w, r)
	case g.target[r.Host] == nil:
		missing(w)
	case r.URL.Path == "/_vision/enter":
		g.enter(w, r)
	default:
		g.proxy(w, r)
	}
}

func main() {
	var cfg config
	data, err := os.ReadFile(filepath.Join(os.Getenv("CREDENTIALS_DIRECTORY"), "gateway.json"))
	if err != nil || json.Unmarshal(data, &cfg) != nil || cfg.OwnerID == "" || cfg.Cockpit.Username != "vision-admin" || cfg.Dokploy.Email == "" || cfg.Dokploy.Password == "" || cfg.Cockpit.Password == "" {
		log.Fatal("invalid credentials")
	}
	g := newGateway(cfg)
	go g.monitor()
	server := http.Server{Addr: "127.0.0.1:17640", Handler: g, ReadHeaderTimeout: 10 * time.Second, IdleTimeout: 60 * time.Second, MaxHeaderBytes: 65536}
	log.Fatal(server.ListenAndServe())
}
