package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"net"
	"net/http"
	"os"
	"path"
	"sort"
	"strings"
	"sync"
	"time"
)

const maxProjectBodyBytes = 4 << 20

type server struct {
	dataPath string
	webFiles fs.FS
	port     int

	projectMu      sync.RWMutex
	networkMu      sync.RWMutex
	networkEnabled bool
}

type networkState struct {
	Enabled bool     `json:"enabled"`
	URLs    []string `json:"urls"`
	Port    int      `json:"port"`
}

func newServer(dataPath, webDir string, port int) *server {
	return &server{
		dataPath: dataPath,
		webFiles: os.DirFS(webDir),
		port:     port,
	}
}

func (s *server) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	isAPI := r.URL.Path == "/api" || strings.HasPrefix(r.URL.Path, "/api/")
	if isAPI {
		setCORS(w)
	}

	s.networkMu.RLock()
	enabled := s.networkEnabled
	s.networkMu.RUnlock()
	if !enabled && !isLoopback(r.RemoteAddr) {
		writeError(w, http.StatusForbidden, "network sharing is disabled")
		return
	}

	if isAPI {
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		s.serveAPI(w, r)
		return
	}
	s.serveStatic(w, r)
}

func (s *server) serveAPI(w http.ResponseWriter, r *http.Request) {
	switch r.URL.Path {
	case "/api/health":
		if !allowMethod(w, r, http.MethodGet) {
			return
		}
		writeJSON(w, http.StatusOK, struct {
			OK      bool   `json:"ok"`
			Service string `json:"service"`
		}{OK: true, Service: "proto-server"})
	case "/api/project":
		switch r.Method {
		case http.MethodGet:
			s.getProject(w, r)
		case http.MethodPut:
			s.putProject(w, r)
		default:
			methodNotAllowed(w, http.MethodGet+", "+http.MethodPut)
		}
	case "/api/network":
		switch r.Method {
		case http.MethodGet:
			s.getNetwork(w, r)
		case http.MethodPut:
			s.putNetwork(w, r)
		default:
			methodNotAllowed(w, http.MethodGet+", "+http.MethodPut)
		}
	default:
		writeError(w, http.StatusNotFound, "API endpoint not found")
	}
}

func (s *server) getProject(w http.ResponseWriter, _ *http.Request) {
	s.projectMu.RLock()
	data, err := os.ReadFile(s.dataPath)
	s.projectMu.RUnlock()
	if errors.Is(err, fs.ErrNotExist) {
		writeError(w, http.StatusNotFound, "project not found")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not read project")
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(data)
}

func (s *server) putProject(w http.ResponseWriter, r *http.Request) {
	if !isLoopback(r.RemoteAddr) {
		writeError(w, http.StatusForbidden, "presentation is read only")
		return
	}
	var project Project
	if err := decodeJSON(w, r, &project, maxProjectBodyBytes); err != nil {
		writeDecodeError(w, err)
		return
	}
	if err := project.validate(); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	project.UpdatedAt = time.Now().UTC().Format(time.RFC3339)

	s.projectMu.Lock()
	err := saveProject(s.dataPath, project)
	s.projectMu.Unlock()
	if err != nil {
		writeError(w, http.StatusInternalServerError, "could not save project")
		return
	}
	writeJSON(w, http.StatusOK, project)
}

func (s *server) getNetwork(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, s.networkSnapshot())
}

func (s *server) putNetwork(w http.ResponseWriter, r *http.Request) {
	if !isLoopback(r.RemoteAddr) {
		writeError(w, http.StatusForbidden, "sharing can only be changed from the local machine")
		return
	}
	var input struct {
		Enabled *bool `json:"enabled"`
	}
	if err := decodeJSON(w, r, &input, 1<<20); err != nil {
		writeDecodeError(w, err)
		return
	}
	if input.Enabled == nil {
		writeError(w, http.StatusBadRequest, "enabled must be a boolean")
		return
	}

	s.networkMu.Lock()
	s.networkEnabled = *input.Enabled
	s.networkMu.Unlock()
	writeJSON(w, http.StatusOK, s.networkSnapshot())
}

func (s *server) networkSnapshot() networkState {
	s.networkMu.RLock()
	enabled := s.networkEnabled
	s.networkMu.RUnlock()
	return networkState{Enabled: enabled, URLs: networkURLs(s.port), Port: s.port}
}

func networkURLs(port int) []string {
	interfaces, err := net.Interfaces()
	if err != nil {
		return []string{}
	}
	seen := make(map[string]bool)
	urls := make([]string, 0)
	for _, iface := range interfaces {
		if iface.Flags&net.FlagUp == 0 || iface.Flags&net.FlagLoopback != 0 {
			continue
		}
		addresses, err := iface.Addrs()
		if err != nil {
			continue
		}
		for _, address := range addresses {
			var ip net.IP
			switch value := address.(type) {
			case *net.IPNet:
				ip = value.IP
			case *net.IPAddr:
				ip = value.IP
			}
			ipv4 := ip.To4()
			if ipv4 == nil || ipv4.IsLoopback() || ipv4.IsUnspecified() {
				continue
			}
			ipString := ipv4.String()
			if seen[ipString] {
				continue
			}
			seen[ipString] = true
			urls = append(urls, fmt.Sprintf("http://%s:%d", ipString, port))
		}
	}
	sort.Strings(urls)
	return urls
}

func (s *server) serveStatic(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		w.Header().Set("Allow", http.MethodGet+", "+http.MethodHead)
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}

	name := strings.TrimPrefix(path.Clean("/"+r.URL.Path), "/")
	if name == "" {
		name = "."
	}
	if !fs.ValidPath(name) || strings.Contains(name, `\`) {
		http.NotFound(w, r)
		return
	}

	if name != "." {
		info, err := fs.Stat(s.webFiles, name)
		if err == nil && info.Mode().IsRegular() {
			s.serveFile(w, r, name)
			return
		}
		if err != nil && !errors.Is(err, fs.ErrNotExist) {
			http.Error(w, "could not read static file", http.StatusInternalServerError)
			return
		}
	}

	if name != "." && path.Ext(name) != "" && name != "index.html" {
		http.NotFound(w, r)
		return
	}
	info, err := fs.Stat(s.webFiles, "index.html")
	if errors.Is(err, fs.ErrNotExist) || (err == nil && !info.Mode().IsRegular()) {
		http.Error(w, "frontend not built: build proto-app first to generate dist/index.html", http.StatusNotFound)
		return
	}
	if err != nil {
		http.Error(w, "could not read frontend", http.StatusInternalServerError)
		return
	}
	s.serveFile(w, r, "index.html")
}

func (s *server) serveFile(w http.ResponseWriter, r *http.Request, name string) {
	file, err := s.webFiles.Open(name)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer file.Close()
	info, err := file.Stat()
	if err != nil || !info.Mode().IsRegular() {
		http.NotFound(w, r)
		return
	}
	seeker, ok := file.(io.ReadSeeker)
	if !ok {
		http.Error(w, "could not read static file", http.StatusInternalServerError)
		return
	}
	http.ServeContent(w, r, path.Base(name), info.ModTime(), seeker)
}

func decodeJSON(w http.ResponseWriter, r *http.Request, destination any, limit int64) error {
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, limit))
	if err := decoder.Decode(destination); err != nil {
		return err
	}
	if err := decoder.Decode(&struct{}{}); err != io.EOF {
		if err == nil {
			return errors.New("request body must contain one JSON value")
		}
		return err
	}
	return nil
}

func writeDecodeError(w http.ResponseWriter, err error) {
	var maxBytesError *http.MaxBytesError
	if errors.As(err, &maxBytesError) {
		writeError(w, http.StatusRequestEntityTooLarge, "request body is too large")
		return
	}
	writeError(w, http.StatusBadRequest, "invalid JSON: "+err.Error())
}

func isLoopback(remoteAddr string) bool {
	host, _, err := net.SplitHostPort(remoteAddr)
	if err != nil {
		host = remoteAddr
	}
	ip := net.ParseIP(host)
	return ip != nil && ip.IsLoopback()
}

func setCORS(w http.ResponseWriter) {
	w.Header().Set("Access-Control-Allow-Origin", "*")
	w.Header().Set("Access-Control-Allow-Methods", "GET, PUT, OPTIONS")
	w.Header().Set("Access-Control-Allow-Headers", "Content-Type")
}

func allowMethod(w http.ResponseWriter, r *http.Request, method string) bool {
	if r.Method == method {
		return true
	}
	methodNotAllowed(w, method)
	return false
}

func methodNotAllowed(w http.ResponseWriter, allowed string) {
	w.Header().Set("Allow", allowed)
	writeError(w, http.StatusMethodNotAllowed, "method not allowed")
}

func writeError(w http.ResponseWriter, status int, message string) {
	writeJSON(w, status, struct {
		Error string `json:"error"`
	}{Error: message})
}

func writeJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}
