// Package pricing calculates order prices.
package pricing

import (
	"context"
	"fmt"
)

// LineItem is one product in an order.
type LineItem struct {
	Name     string
	Quantity int
}

// Catalog looks up the unit price of a product.
type Catalog interface {
	UnitPrice(ctx context.Context, name string) (int, error)
}

// Total returns the sum of unit price times quantity.
func Total(ctx context.Context, catalog Catalog, items []LineItem) (int, error) {
	total := 0
	for _, item := range items {
		price, err := catalog.UnitPrice(ctx, item.Name)
		if err != nil {
			return 0, fmt.Errorf("단가 조회 %q: %w", item.Name, err)
		}
		total += price * item.Quantity
	}
	return total, nil
}
