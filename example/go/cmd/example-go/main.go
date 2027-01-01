// Command example-go serves the pricing API.
package main

import (
	"log"
	"net/http"
	"time"

	"example.com/example-go/internal/client/catalog"
	"example.com/example-go/internal/handler"
)

func main() {
	prices := &catalog.Client{
		BaseURL: "http://localhost:9000",
		HTTP:    &http.Client{Timeout: 5 * time.Second},
	}
	mux := http.NewServeMux()
	mux.Handle("POST /total", handler.Total(prices))
	server := &http.Server{
		Addr:              ":8080",
		Handler:           mux,
		ReadHeaderTimeout: 5 * time.Second,
	}
	log.Fatal(server.ListenAndServe())
}
