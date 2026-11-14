export interface CartItem {
  readonly productId: string;
  readonly quantity: number;
}

export interface Cart {
  readonly id: string;
  readonly items: readonly CartItem[];
}
