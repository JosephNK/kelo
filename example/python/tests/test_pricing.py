import unittest

from example_python.pricing import LineItem, total_price


class TotalPriceTest(unittest.TestCase):
    def test_sums_price_times_quantity(self) -> None:
        self.assertEqual(total_price([LineItem("a", 100, 2), LineItem("b", 50, 1)]), 250)

    def test_empty_is_zero(self) -> None:
        self.assertEqual(total_price([]), 0)
