from example_python.pricing import LineItem, total_price


def main() -> None:
    items = [LineItem("coffee", 4500, 2), LineItem("cake", 6800, 1)]
    print(total_price(items))
