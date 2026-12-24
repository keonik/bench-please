package main

import (
	"io"
	"log"
	"net/http"
	"strconv"
	"strings"

	"benchplease/api"
)

func send(w http.ResponseWriter, r api.Reply) {
	h := w.Header()
	h["Content-Type"] = []string{"application/json"}
	h["Content-Length"] = []string{strconv.Itoa(len(r.JSON))}
	w.WriteHeader(r.Status)
	_, _ = w.Write(r.JSON)
}

func main() {
	a := api.Open()
	mux := http.NewServeMux()
	mux.HandleFunc("GET /health", func(w http.ResponseWriter, _ *http.Request) { send(w, api.Health) })
	mux.HandleFunc("GET /genre/{code}", func(w http.ResponseWriter, r *http.Request) { send(w, a.Genre(r.Context(), r.PathValue("code"))) })
	mux.HandleFunc("GET /genre/{code}/books", func(w http.ResponseWriter, r *http.Request) { send(w, a.BooksIn(r.Context(), r.PathValue("code"))) })
	mux.HandleFunc("GET /books/{isbn}", func(w http.ResponseWriter, r *http.Request) { send(w, a.Book(r.Context(), r.PathValue("isbn"))) })
	mux.HandleFunc("GET /reviews/{isbn}", func(w http.ResponseWriter, r *http.Request) { send(w, a.Review(r.Context(), r.PathValue("isbn"))) })
	mux.HandleFunc("DELETE /reviews/{isbn}", func(w http.ResponseWriter, r *http.Request) {
		send(w, a.RemoveReview(r.Context(), r.PathValue("isbn")))
	})
	mux.HandleFunc("PUT /reviews/{isbn}", func(w http.ResponseWriter, r *http.Request) {
		body, err := io.ReadAll(r.Body)
		if err != nil {
			http.Error(w, "bad body", http.StatusBadRequest)
			return
		}
		send(w, a.SaveReview(r.Context(), r.PathValue("isbn"), body))
	})
	mux.HandleFunc("/", func(w http.ResponseWriter, _ *http.Request) { send(w, api.NotFound) })
	for _, path := range []string{"/health", "/books/{isbn}", "/reviews/{isbn}", "/genre/{code}", "/genre/{code}/books"} {
		mux.HandleFunc(path, func(w http.ResponseWriter, _ *http.Request) { send(w, api.NotFound) })
	}
	log.Fatal(http.ListenAndServe(api.Addr(), http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.Contains(r.URL.Path, "//") {
			send(w, api.NotFound)
			return
		}
		mux.ServeHTTP(w, r)
	})))
}
