from collections.abc import Iterable
from dataclasses import dataclass


@dataclass(frozen=True)
class LineItem:
    name: str
    unit_price: int
    quantity: int


def total_price(items: Iterable[LineItem]) -> int:
    return sum(item.unit_price * item.quantity for item in items)
