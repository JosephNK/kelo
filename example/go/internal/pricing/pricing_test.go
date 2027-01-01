package pricing

import (
	"context"
	"errors"
	"testing"
)

var errNotFound = errors.New("not found")

type fakeCatalog map[string]int

func (c fakeCatalog) UnitPrice(_ context.Context, name string) (int, error) {
	price, ok := c[name]
	if !ok {
		return 0, errNotFound
	}
	return price, nil
}

func TestTotal(t *testing.T) {
	catalog := fakeCatalog{"a": 100, "b": 50}
	tests := []struct {
		name    string
		items   []LineItem
		want    int
		wantErr error
	}{
		{"빈 주문은 0", nil, 0, nil},
		{"단가와 수량의 곱을 더한다", []LineItem{{"a", 2}, {"b", 1}}, 250, nil},
		{"없는 상품은 에러", []LineItem{{"c", 1}}, 0, errNotFound},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got, err := Total(t.Context(), catalog, tt.items)
			if got != tt.want || !errors.Is(err, tt.wantErr) {
				t.Errorf("Total() = %d, %v, want %d, %v", got, err, tt.want, tt.wantErr)
			}
		})
	}
}
