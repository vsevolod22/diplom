// Receives authenticated GitHub events. Dokploy's token URL stays on loopback.
package main

import (
	"bytes"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"io"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"sync"
	"time"
)

type config struct {
	Repository, Branch, Secret, Token string
	ID                                int64
}

type event struct {
	Repository struct {
		ID   int64
		Name string `json:"full_name"`
	}
	Ref, After string
	Deleted    bool
	Head       struct{ ID string } `json:"head_commit"`
}

type receiver struct {
	cfg      config
	endpoint string
	snapshot string
	client   http.Client
	mu       sync.Mutex
	seen     map[string]time.Time
}

var sha = regexp.MustCompile(`^[0-9a-f]{40}$`)

// Only publish the commit and state. The local collector also records private metrics.
func (h *receiver) status(w http.ResponseWriter) {
	var s struct {
		Time        int64
		Checkout    string
		Deployments []struct {
			SHA    string `json:"sha"`
			Status string `json:"status"`
		}
	}
	data, err := os.ReadFile(h.snapshot)
	now := time.Now().Unix()
	if err != nil || json.Unmarshal(data, &s) != nil || s.Time > now || now-s.Time > 150 || len(s.Deployments) == 0 {
		w.WriteHeader(http.StatusServiceUnavailable)
		return
	}
	d := s.Deployments[0]
	if !sha.MatchString(d.SHA) || (d.Status == "done" && s.Checkout != d.SHA) {
		w.WriteHeader(http.StatusServiceUnavailable)
		return
	}
	switch d.Status {
	case "running", "done", "cancelled", "error":
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(d)
	default:
		w.WriteHeader(http.StatusServiceUnavailable)
	}
}

func (h *receiver) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if r.Method == "GET" && r.URL.RequestURI() == "/hooks/github/oci-vision" {
		h.status(w)
		return
	}
	if r.Method != "POST" || r.URL.RequestURI() != "/hooks/github/oci-vision" || len(r.Header.Values("X-Hub-Signature-256")) != 1 {
		http.NotFound(w, r)
		return
	}
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 25<<20))
	if err != nil {
		w.WriteHeader(http.StatusRequestEntityTooLarge)
		return
	}
	mac := hmac.New(sha256.New, []byte(h.cfg.Secret))
	mac.Write(body)
	signature := "sha256=" + hex.EncodeToString(mac.Sum(nil))
	if !hmac.Equal([]byte(signature), []byte(r.Header.Get("X-Hub-Signature-256"))) {
		http.NotFound(w, r)
		return
	}
	var e event
	if json.Unmarshal(body, &e) != nil || e.Repository.ID != h.cfg.ID || e.Repository.Name != h.cfg.Repository {
		http.NotFound(w, r)
		return
	}
	if r.Header.Get("X-GitHub-Event") != "push" || e.Ref != "refs/heads/"+h.cfg.Branch || e.Deleted || !sha.MatchString(e.After) || e.After != e.Head.ID {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	h.mu.Lock()
	defer h.mu.Unlock()
	now := time.Now()
	for id, until := range h.seen {
		if now.After(until) {
			delete(h.seen, id)
		}
	}
	if _, ok := h.seen[signature]; ok {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	req, err := http.NewRequestWithContext(r.Context(), "POST", h.endpoint, bytes.NewReader(body))
	if err != nil {
		w.WriteHeader(500)
		return
	}
	req.Header.Set("X-GitHub-Event", "push")
	req.Header.Set("Content-Type", "application/json")
	res, err := h.client.Do(req)
	if err != nil {
		w.WriteHeader(502)
		return
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		log.Printf("Dokploy refused %s: HTTP %d", e.After, res.StatusCode)
		w.WriteHeader(502)
		return
	}
	h.seen[signature] = now.Add(24 * time.Hour)
	log.Printf("Dokploy accepted %s", e.After)
	w.WriteHeader(http.StatusAccepted)
}

func main() {
	var c config
	b, err := os.ReadFile(filepath.Join(os.Getenv("CREDENTIALS_DIRECTORY"), "hook.json"))
	if err != nil || json.Unmarshal(b, &c) != nil || c.ID <= 0 || c.Repository == "" || c.Branch == "" || len(c.Secret) < 32 || !regexp.MustCompile(`^[a-zA-Z0-9_-]{18,64}$`).MatchString(c.Token) {
		log.Fatal("Missing webhook configuration")
	}
	h := &receiver{cfg: c, snapshot: "/run/oci-watch-input/snapshot.json", endpoint: "http://127.0.0.1:3000/api/deploy/compose/" + c.Token, seen: map[string]time.Time{}, client: http.Client{Timeout: 7 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}}
	srv := http.Server{Addr: "127.0.0.1:17641", Handler: h, ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 12 * time.Second, WriteTimeout: 20 * time.Second, MaxHeaderBytes: 32768}
	log.Fatal(srv.ListenAndServe())
}
