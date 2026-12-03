package main

import (
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"reflect"
	"strconv"
	"strings"
	"testing"
	"time"
)

const (
	loopbackRemote    = "127.0.0.1:12345"
	nonLoopbackRemote = "192.0.2.10:12345"
	validProjectJSON  = `{"id":"project-1","name":"Demo","updatedAt":"client-value","canvas":{"width":800,"height":600,"background":"#ffffff"},"elements":[]}`
)

func TestHealth(t *testing.T) {
	s := newTestServer(t)
	response := doRequest(s, http.MethodGet, "/api/health", loopbackRemote, "")
	if response.Code != http.StatusOK {
		t.Fatalf("status = %d, want %d", response.Code, http.StatusOK)
	}
	var body struct {
		OK      bool   `json:"ok"`
		Service string `json:"service"`
	}
	decodeResponse(t, response, &body)
	if !body.OK || body.Service != "proto-server" {
		t.Fatalf("unexpected health response: %+v", body)
	}
}

func TestProjectLifecycle(t *testing.T) {
	s := newTestServer(t)

	firstRead := doRequest(s, http.MethodGet, "/api/project", loopbackRemote, "")
	if firstRead.Code != http.StatusNotFound {
		t.Fatalf("first read status = %d, want %d", firstRead.Code, http.StatusNotFound)
	}
	if !strings.HasPrefix(firstRead.Header().Get("Content-Type"), "application/json") {
		t.Fatalf("first read Content-Type = %q, want JSON", firstRead.Header().Get("Content-Type"))
	}

	payload := `{
		"id":"project-1",
		"name":"Demo",
		"updatedAt":"client-value",
		"canvas":{"width":800,"height":600,"background":"#fff"},
		"elements":[{"id":"node-1","type":"frame","custom":{"kept":true},"large":9007199254740993}]
	}`
	putResponse := doRequest(s, http.MethodPut, "/api/project", loopbackRemote, payload)
	if putResponse.Code != http.StatusOK {
		t.Fatalf("PUT status = %d, body = %s", putResponse.Code, putResponse.Body.String())
	}
	var saved Project
	decodeResponse(t, putResponse, &saved)
	if saved.UpdatedAt == "" || saved.UpdatedAt == "client-value" {
		t.Fatalf("updatedAt = %q, want a server timestamp", saved.UpdatedAt)
	}
	parsedTime, err := time.Parse(time.RFC3339, saved.UpdatedAt)
	if err != nil {
		t.Fatalf("updatedAt %q is not RFC3339: %v", saved.UpdatedAt, err)
	}
	_, offset := parsedTime.Zone()
	if offset != 0 || !strings.HasSuffix(saved.UpdatedAt, "Z") {
		t.Fatalf("updatedAt = %q, want UTC", saved.UpdatedAt)
	}
	if string(saved.Elements[0]["large"]) != "9007199254740993" {
		t.Fatalf("element extension number was not preserved: %s", saved.Elements[0]["large"])
	}
	var custom struct {
		Kept bool `json:"kept"`
	}
	if err := json.Unmarshal(saved.Elements[0]["custom"], &custom); err != nil || !custom.Kept {
		t.Fatalf("element extension field was not preserved: %s, %v", saved.Elements[0]["custom"], err)
	}

	getResponse := doRequest(s, http.MethodGet, "/api/project", loopbackRemote, "")
	if getResponse.Code != http.StatusOK {
		t.Fatalf("GET status = %d, body = %s", getResponse.Code, getResponse.Body.String())
	}
	var putValue, getValue any
	decodeResponse(t, putResponse, &putValue)
	decodeResponse(t, getResponse, &getValue)
	if !reflect.DeepEqual(getValue, putValue) {
		t.Fatalf("GET project differs from PUT response\nGET: %v\nPUT: %v", getValue, putValue)
	}

	secondPut := doRequest(s, http.MethodPut, "/api/project", loopbackRemote, payload)
	if secondPut.Code != http.StatusOK {
		t.Fatalf("replacement PUT status = %d, body = %s", secondPut.Code, secondPut.Body.String())
	}
	entries, err := os.ReadDir(filepath.Dir(s.dataPath))
	if err != nil {
		t.Fatal(err)
	}
	if len(entries) != 1 || entries[0].Name() != "project.json" {
		t.Fatalf("unexpected files after atomic saves: %v", entries)
	}
}

func TestInvalidProjects(t *testing.T) {
	tests := []struct {
		name string
		body string
	}{
		{name: "invalid JSON", body: `{"id":`},
		{name: "empty id", body: `{"id":"","name":"Demo","updatedAt":"","canvas":{"width":800,"height":600,"background":"#fff"},"elements":[]}`},
		{name: "blank name", body: `{"id":"p","name":"   ","updatedAt":"","canvas":{"width":800,"height":600,"background":"#fff"},"elements":[]}`},
		{name: "missing canvas", body: `{"id":"p","name":"Demo","updatedAt":"","elements":[]}`},
		{name: "zero width", body: `{"id":"p","name":"Demo","updatedAt":"","canvas":{"width":0,"height":600,"background":"#fff"},"elements":[]}`},
		{name: "negative height", body: `{"id":"p","name":"Demo","updatedAt":"","canvas":{"width":800,"height":-1,"background":"#fff"},"elements":[]}`},
		{name: "oversized canvas", body: fmt.Sprintf(`{"id":"p","name":"Demo","updatedAt":"","canvas":{"width":%d,"height":600,"background":"#fff"},"elements":[]}`, maxCanvasDimension+1)},
		{name: "missing elements", body: `{"id":"p","name":"Demo","updatedAt":"","canvas":{"width":800,"height":600,"background":"#fff"}}`},
		{name: "null elements", body: `{"id":"p","name":"Demo","updatedAt":"","canvas":{"width":800,"height":600,"background":"#fff"},"elements":null}`},
		{name: "null element", body: `{"id":"p","name":"Demo","updatedAt":"","canvas":{"width":800,"height":600,"background":"#fff"},"elements":[null]}`},
		{name: "non-object element", body: `{"id":"p","name":"Demo","updatedAt":"","canvas":{"width":800,"height":600,"background":"#fff"},"elements":["node"]}`},
		{name: "multiple JSON values", body: validProjectJSON + `{}`},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			s := newTestServer(t)
			response := doRequest(s, http.MethodPut, "/api/project", loopbackRemote, test.body)
			if response.Code != http.StatusBadRequest {
				t.Fatalf("status = %d, want %d; body = %s", response.Code, http.StatusBadRequest, response.Body.String())
			}
		})
	}
}

func TestProjectBodyLimit(t *testing.T) {
	s := newTestServer(t)
	body := strings.TrimSuffix(validProjectJSON, "}") + `,"padding":"` + strings.Repeat("x", maxProjectBodyBytes) + `"}`
	response := doRequest(s, http.MethodPut, "/api/project", loopbackRemote, body)
	if response.Code != http.StatusRequestEntityTooLarge {
		t.Fatalf("status = %d, want %d", response.Code, http.StatusRequestEntityTooLarge)
	}
}

func TestNetworkSwitchAndAccessControl(t *testing.T) {
	s := newTestServer(t)
	initial := doRequest(s, http.MethodGet, "/api/network", loopbackRemote, "")
	if initial.Code != http.StatusOK {
		t.Fatalf("initial network status = %d", initial.Code)
	}
	var state networkState
	decodeResponse(t, initial, &state)
	if state.Enabled || state.Port != 3210 || state.URLs == nil {
		t.Fatalf("unexpected initial network state: %+v", state)
	}
	for _, rawURL := range state.URLs {
		validateNetworkURL(t, rawURL, state.Port)
	}

	enabled := doRequest(s, http.MethodPut, "/api/network", loopbackRemote, `{"enabled":true}`)
	if enabled.Code != http.StatusOK {
		t.Fatalf("enable status = %d, body = %s", enabled.Code, enabled.Body.String())
	}
	decodeResponse(t, enabled, &state)
	if !state.Enabled {
		t.Fatal("sharing was not enabled")
	}
	remoteHealth := doRequest(s, http.MethodGet, "/api/health", nonLoopbackRemote, "")
	if remoteHealth.Code != http.StatusOK {
		t.Fatalf("remote health while enabled = %d, want %d", remoteHealth.Code, http.StatusOK)
	}

	disabled := doRequest(s, http.MethodPut, "/api/network", loopbackRemote, `{"enabled":false}`)
	if disabled.Code != http.StatusOK {
		t.Fatalf("disable status = %d", disabled.Code)
	}
	for _, requestPath := range []string{"/api/health", "/"} {
		response := doRequest(s, http.MethodGet, requestPath, nonLoopbackRemote, "")
		if response.Code != http.StatusForbidden {
			t.Fatalf("remote %s while disabled = %d, want %d", requestPath, response.Code, http.StatusForbidden)
		}
		if !strings.HasPrefix(response.Header().Get("Content-Type"), "application/json") {
			t.Fatalf("remote %s error is not JSON: %q", requestPath, response.Header().Get("Content-Type"))
		}
	}
}

func TestNonLoopbackCannotChangeNetwork(t *testing.T) {
	s := newTestServer(t)

	response := doRequest(s, http.MethodPut, "/api/network", nonLoopbackRemote, `{"enabled":true}`)
	if response.Code != http.StatusForbidden {
		t.Fatalf("remote enable while disabled = %d, want %d", response.Code, http.StatusForbidden)
	}
	assertNetworkEnabled(t, s, false)

	if response := doRequest(s, http.MethodPut, "/api/network", loopbackRemote, `{"enabled":true}`); response.Code != http.StatusOK {
		t.Fatalf("local enable status = %d", response.Code)
	}
	response = doRequest(s, http.MethodPut, "/api/network", nonLoopbackRemote, `{"enabled":false}`)
	if response.Code != http.StatusForbidden {
		t.Fatalf("remote disable while enabled = %d, want %d", response.Code, http.StatusForbidden)
	}
	assertNetworkEnabled(t, s, true)
}

func TestIPv4MappedLoopbackCanChangeNetwork(t *testing.T) {
	s := newTestServer(t)
	response := doRequest(s, http.MethodPut, "/api/network", "[::ffff:127.0.0.1]:12345", `{"enabled":true}`)
	if response.Code != http.StatusOK {
		t.Fatalf("IPv4-mapped loopback status = %d, body = %s", response.Code, response.Body.String())
	}
	assertNetworkEnabled(t, s, true)
}

func TestCORSAndUnmatchedAPI(t *testing.T) {
	s := newTestServer(t)
	response := doRequest(s, http.MethodOptions, "/api/project", loopbackRemote, "")
	if response.Code != http.StatusNoContent {
		t.Fatalf("OPTIONS status = %d, want %d", response.Code, http.StatusNoContent)
	}
	if got := response.Header().Get("Access-Control-Allow-Origin"); got != "*" {
		t.Fatalf("Allow-Origin = %q", got)
	}
	if got := response.Header().Get("Access-Control-Allow-Methods"); got != "GET, PUT, OPTIONS" {
		t.Fatalf("Allow-Methods = %q", got)
	}
	if got := response.Header().Get("Access-Control-Allow-Headers"); got != "Content-Type" {
		t.Fatalf("Allow-Headers = %q", got)
	}

	missing := doRequest(s, http.MethodGet, "/api/missing", loopbackRemote, "")
	if missing.Code != http.StatusNotFound || !strings.HasPrefix(missing.Header().Get("Content-Type"), "application/json") {
		t.Fatalf("unmatched API status = %d, Content-Type = %q", missing.Code, missing.Header().Get("Content-Type"))
	}
}

func TestStaticFilesAndSPAFallback(t *testing.T) {
	root := t.TempDir()
	webDir := filepath.Join(root, "web")
	if err := os.MkdirAll(filepath.Join(webDir, "assets"), 0o755); err != nil {
		t.Fatal(err)
	}
	index := `<!doctype html><html><body>Proto SPA</body></html>`
	if err := os.WriteFile(filepath.Join(webDir, "index.html"), []byte(index), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(webDir, "assets", "app.js"), []byte(`console.log("ok")`), 0o644); err != nil {
		t.Fatal(err)
	}
	s := newServer(filepath.Join(root, "data", "project.json"), webDir, 3210)

	for _, requestPath := range []string{"/", "/projects/example"} {
		response := doRequest(s, http.MethodGet, requestPath, loopbackRemote, "")
		if response.Code != http.StatusOK || response.Body.String() != index {
			t.Fatalf("GET %s status = %d, body = %q", requestPath, response.Code, response.Body.String())
		}
	}
	asset := doRequest(s, http.MethodGet, "/assets/app.js", loopbackRemote, "")
	if asset.Code != http.StatusOK || asset.Body.String() != `console.log("ok")` {
		t.Fatalf("asset status = %d, body = %q", asset.Code, asset.Body.String())
	}
	missingAsset := doRequest(s, http.MethodGet, "/assets/missing.js", loopbackRemote, "")
	if missingAsset.Code != http.StatusNotFound || missingAsset.Body.String() == index {
		t.Fatalf("missing asset status = %d, body = %q", missingAsset.Code, missingAsset.Body.String())
	}

	missingFrontend := newServer(filepath.Join(root, "other-project.json"), filepath.Join(root, "missing-web"), 3210)
	response := doRequest(missingFrontend, http.MethodGet, "/", loopbackRemote, "")
	if response.Code != http.StatusNotFound || !strings.Contains(response.Body.String(), "build proto-app") {
		t.Fatalf("missing frontend status = %d, body = %q", response.Code, response.Body.String())
	}
}

func newTestServer(t *testing.T) *server {
	t.Helper()
	root := t.TempDir()
	return newServer(filepath.Join(root, "data", "project.json"), filepath.Join(root, "web"), 3210)
}

func doRequest(handler http.Handler, method, requestPath, remoteAddr, body string) *httptest.ResponseRecorder {
	request := httptest.NewRequest(method, requestPath, strings.NewReader(body))
	request.RemoteAddr = remoteAddr
	if body != "" {
		request.Header.Set("Content-Type", "application/json")
	}
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	return response
}

func decodeResponse(t *testing.T, response *httptest.ResponseRecorder, destination any) {
	t.Helper()
	if err := json.Unmarshal(response.Body.Bytes(), destination); err != nil {
		t.Fatalf("decode response %q: %v", response.Body.String(), err)
	}
}

func assertNetworkEnabled(t *testing.T, s *server, want bool) {
	t.Helper()
	response := doRequest(s, http.MethodGet, "/api/network", loopbackRemote, "")
	if response.Code != http.StatusOK {
		t.Fatalf("network status = %d", response.Code)
	}
	var state networkState
	decodeResponse(t, response, &state)
	if state.Enabled != want {
		t.Fatalf("network enabled = %v, want %v", state.Enabled, want)
	}
}

func validateNetworkURL(t *testing.T, rawURL string, wantPort int) {
	t.Helper()
	parsed, err := url.Parse(rawURL)
	if err != nil || parsed.Scheme != "http" {
		t.Fatalf("invalid network URL %q: %v", rawURL, err)
	}
	host, portString, err := net.SplitHostPort(parsed.Host)
	if err != nil {
		t.Fatalf("invalid network URL host %q: %v", rawURL, err)
	}
	ip := net.ParseIP(host)
	if ip == nil || ip.To4() == nil || ip.IsLoopback() || ip.IsUnspecified() {
		t.Fatalf("network URL has invalid IPv4 address: %q", rawURL)
	}
	port, err := strconv.Atoi(portString)
	if err != nil || port != wantPort {
		t.Fatalf("network URL port = %q, want %d", portString, wantPort)
	}
}

func TestPresentationReadOnly(t *testing.T) {
	s := newTestServer(t)
	document := `{"id":"demo","name":"Demo","pages":[{"id":"home","name":"Home","canvas":{"width":390,"height":844},"elements":[]}],"startPage":"home","components":[]}`
	saved := doRequest(s, http.MethodPut, "/api/project", loopbackRemote, document)
	if saved.Code != http.StatusOK {
		t.Fatal(saved.Body.String())
	}
	doRequest(s, http.MethodPut, "/api/network", loopbackRemote, `{"enabled":true}`)
	remote := doRequest(s, http.MethodGet, "/api/project", nonLoopbackRemote, "")
	if remote.Code != http.StatusOK {
		t.Fatal(remote.Code)
	}
	denied := doRequest(s, http.MethodPut, "/api/project", nonLoopbackRemote, validProjectJSON)
	if denied.Code != http.StatusForbidden {
		t.Fatal(denied.Code)
	}
	after := doRequest(s, http.MethodGet, "/api/project", loopbackRemote, "")
	if after.Body.String() != remote.Body.String() {
		t.Fatal("presentation changed stored project")
	}
}
