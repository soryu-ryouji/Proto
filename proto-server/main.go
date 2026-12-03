package main

import (
	"flag"
	"log"
	"net"
	"net/http"
	"time"
)

func main() {
	addr := flag.String("addr", ":3210", "HTTP listen address")
	dataPath := flag.String("data", "data/project.json", "project data file")
	webDir := flag.String("web", "../proto-app/dist", "frontend distribution directory")
	flag.Parse()

	listener, err := net.Listen("tcp", *addr)
	if err != nil {
		log.Fatalf("listen on %s: %v", *addr, err)
	}

	port := listener.Addr().(*net.TCPAddr).Port
	handler := newServer(*dataPath, *webDir, port)
	httpServer := &http.Server{
		Handler:           handler,
		ReadHeaderTimeout: 10 * time.Second,
	}

	log.Printf("proto-server listening on http://%s", listener.Addr())
	if err := httpServer.Serve(listener); err != nil && err != http.ErrServerClosed {
		log.Fatalf("serve HTTP: %v", err)
	}
}
