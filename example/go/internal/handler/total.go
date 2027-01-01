// Package handler serves the HTTP API.
package handler

import (
	"encoding/json"
	"log/slog"
	"net/http"

	"example.com/example-go/internal/pricing"
)

// Total responds with the total price of the posted line items.
func Total(catalog pricing.Catalog) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var items []pricing.LineItem
		if err := json.NewDecoder(r.Body).Decode(&items); err != nil {
			http.Error(w, "invalid request body", http.StatusBadRequest)
			return
		}
		total, err := pricing.Total(r.Context(), catalog, items)
		if err != nil {
			slog.ErrorContext(r.Context(), "주문 금액 계산 실패", "error", err)
			http.Error(w, "internal error", http.StatusInternalServerError)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		if err := json.NewEncoder(w).Encode(map[string]int{"total": total}); err != nil {
			slog.ErrorContext(r.Context(), "응답 쓰기 실패", "error", err)
		}
	}
}
