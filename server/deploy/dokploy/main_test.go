package main

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestSignedPush(t *testing.T) {
	calls := 0
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		if r.Header.Get("X-GitHub-Event") != "push" || r.Header.Get("Cookie") != "" {
			t.Error("unexpected headers")
		}
		w.WriteHeader(200)
	}))
	defer upstream.Close()
	h := receiver{cfg: config{Repository: "owner/repo", ID: 42, Branch: "production", Secret: "example"}, endpoint: upstream.URL, seen: map[string]time.Time{}}
	body := `{"repository":{"id":42,"full_name":"owner/repo"},"ref":"refs/heads/production","after":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","head_commit":{"id":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}}`
	for i, tc := range []struct {
		data, event string
		signed      bool
		want        int
	}{
		{body, "push", false, 404},
		{strings.Replace(body, "42", "43", 1), "push", true, 404},
		{strings.Replace(body, "production", "other", 1), "push", true, 204},
		{body, "pull_request", true, 204},
		{body, "push", true, 202},
		{body, "push", true, 204},
	} {
		req := httptest.NewRequest("POST", "/hooks/github/oci-vision", strings.NewReader(tc.data))
		req.Header.Set("Cookie", "dummy=1")
		req.Header.Set("X-GitHub-Event", tc.event)
		mac := hmac.New(sha256.New, []byte(h.cfg.Secret))
		if tc.signed {
			mac.Write([]byte(tc.data))
		}
		req.Header.Set("X-Hub-Signature-256", "sha256="+hex.EncodeToString(mac.Sum(nil)))
		w := httptest.NewRecorder()
		h.ServeHTTP(w, req)
		if w.Code != tc.want {
			t.Fatalf("case %d: HTTP %d", i, w.Code)
		}
	}
	if calls != 1 {
		t.Fatalf("forwarded %d events", calls)
	}
}
