package main

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"
)

func TestDeploymentStatus(t *testing.T) {
	h := receiver{snapshot: t.TempDir() + "/snapshot.json"}
	id := strings.Repeat("a", 40)
	for _, tc := range []struct {
		status, commit, checkout string
		age                      int64
		want                     int
	}{
		{"done", id, id, 0, 200},
		{"done", id, id, 200, 503},
		{"done", id, strings.Repeat("b", 40), 0, 503},
		{"running", id, "", 0, 200},
		{"error", id, "", 0, 200},
		{"cancelled", id, "", 0, 200},
		{"done", "invalid", "invalid", 0, 503},
		{"unknown", id, id, 0, 503},
	} {
		data := fmt.Sprintf(`{"time":%d,"checkout":%q,"deployments":[{"status":%q,"sha":%q,"ts":"private"}],"metrics":"private"}`, time.Now().Unix()-tc.age, tc.checkout, tc.status, tc.commit)
		if err := os.WriteFile(h.snapshot, []byte(data), 0600); err != nil {
			t.Fatal(err)
		}
		w := httptest.NewRecorder()
		h.ServeHTTP(w, httptest.NewRequest("GET", "/hooks/github/oci-vision", nil))
		if w.Code != tc.want || w.Header().Get("Cache-Control") != "no-store" {
			t.Fatalf("%+v: HTTP %d", tc, w.Code)
		}
		if w.Code == 200 && w.Body.String() != fmt.Sprintf("{\"sha\":%q,\"status\":%q}\n", id, tc.status) {
			t.Fatalf("unexpected public response: %s", w.Body)
		}
	}
}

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
