// Package catalog reads product prices from the catalog API.
package catalog

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
)

// Client calls the catalog API.
type Client struct {
	BaseURL string
	HTTP    *http.Client
}

// UnitPrice returns the unit price of the named product.
func (c *Client) UnitPrice(ctx context.Context, name string) (int, error) {
	endpoint := c.BaseURL + "/products/" + url.PathEscape(name)
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		return 0, fmt.Errorf("catalog 요청 생성: %w", err)
	}
	res, err := c.HTTP.Do(req)
	if err != nil {
		return 0, fmt.Errorf("catalog 호출: %w", err)
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return 0, fmt.Errorf("catalog 응답 상태 %d", res.StatusCode)
	}
	var body struct {
		Price *int `json:"price"`
	}
	if err := json.NewDecoder(res.Body).Decode(&body); err != nil {
		return 0, fmt.Errorf("catalog 응답 해석: %w", err)
	}
	if body.Price == nil {
		return 0, fmt.Errorf("catalog 응답에 price가 없음: %s", name)
	}
	return *body.Price, nil
}
