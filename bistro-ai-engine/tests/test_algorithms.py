"""Unit tests for all 4 core AI algorithms."""

from datetime import datetime, timedelta
from pathlib import Path
import sys
import unittest

ENGINE_DIR = Path(__file__).resolve().parents[1]
if str(ENGINE_DIR) not in sys.path:
    sys.path.insert(0, str(ENGINE_DIR))

from algorithms.constraint_satisfaction import TableAllocationCSP
from algorithms.decision_tree import DemandPredictionModel
from algorithms.greedy_scheduling import GreedyOrderScheduler
from algorithms.recommendation_algorithm import MenuRecommender


def sample_menu():
    return [
        {"item_id": 1, "name": "Truffle Risotto", "category": "Mains", "description": "Wild mushrooms parmesan risotto", "price": 28.0, "prep_time_mins": 18, "is_available": True, "dietary_tag": "Vegetarian"},
        {"item_id": 2, "name": "Seared Salmon", "category": "Mains", "description": "Crispy salmon fennel citrus", "price": 32.5, "prep_time_mins": 16, "is_available": True, "dietary_tag": "Gluten-Free"},
        {"item_id": 3, "name": "Wagyu Ribeye", "category": "Mains", "description": "12oz seared ribeye rosemary", "price": 54.0, "prep_time_mins": 24, "is_available": True, "dietary_tag": "Chef Special"},
        {"item_id": 4, "name": "Burrata Salad", "category": "Appetizers", "description": "Creamy burrata figs balsamic", "price": 16.5, "prep_time_mins": 10, "is_available": True, "dietary_tag": "Vegetarian"},
        {"item_id": 5, "name": "Espresso Tiramisu", "category": "Desserts", "description": "Mascarpone espresso cocoa", "price": 14.0, "prep_time_mins": 8, "is_available": True, "dietary_tag": "Vegetarian"},
        {"item_id": 6, "name": "Blood Orange Spritz", "category": "Beverages", "description": "Citrus botanical zero proof", "price": 9.5, "prep_time_mins": 4, "is_available": True, "dietary_tag": "Vegan"},
    ]


class TestAlgorithms(unittest.TestCase):
    def test_greedy_order_scheduler_prioritizes_older_pending_order(self):
        now = datetime(2026, 12, 4, 18, 30, 0)
        scheduler = GreedyOrderScheduler(reference_time=now)
        orders = [
            {
                "order_id": 1,
                "order_number": "ORD-1001",
                "order_type": "Takeout",
                "status": "Pending",
                "customer_id": 2,
                "customer_name": "Guest A",
                "created_at": (now - timedelta(minutes=3)).strftime("%Y-%m-%d %H:%M:%S"),
                "items": [{"item_id": 1, "quantity": 1}],
            },
            {
                "order_id": 2,
                "order_number": "ORD-1002",
                "order_type": "Dine-In",
                "status": "Pending",
                "customer_id": 1,
                "customer_name": "VIP Guest",
                "created_at": (now - timedelta(minutes=26)).strftime("%Y-%m-%d %H:%M:%S"),
                "items": [{"item_id": 3, "quantity": 1}],
            },
        ]
        customers = [
            {"customer_id": 1, "loyalty_tier": "VIP"},
            {"customer_id": 2, "loyalty_tier": "Regular"},
        ]
        res = scheduler.score_orders(orders, sample_menu(), customers)
        self.assertEqual(res["active_order_count"], 2)
        self.assertEqual(res["recommended_next_order"]["order_number"], "ORD-1002")
        self.assertEqual(res["recommended_next_order"]["priority_tier"], "Critical")

    def test_csp_table_allocation_respects_capacity_status_and_conflicts(self):
        csp = TableAllocationCSP()
        tables = [
            {"table_id": 1, "table_number": "T-01", "capacity": 2, "section": "Window", "status": "Available", "active_order_id": None},
            {"table_id": 2, "table_number": "T-02", "capacity": 4, "section": "Main Hall", "status": "Available", "active_order_id": None},
            {"table_id": 3, "table_number": "T-03", "capacity": 4, "section": "Patio", "status": "Available", "active_order_id": None},
            {"table_id": 4, "table_number": "T-04", "capacity": 8, "section": "Private Lounge", "status": "Occupied", "active_order_id": 99},
        ]
        reservations = [
            {
                "reservation_id": 10,
                "table_id": 2,
                "customer_name": "Elena",
                "reservation_date": "2026-12-04",
                "time_slot": "19:00",
                "party_size": 4,
                "status": "Confirmed",
            }
        ]
        res = csp.evaluate_tables(
            tables=tables,
            reservations=reservations,
            party_size=4,
            reservation_date="2026-12-04",
            time_slot="18:30",
        )
        # T-01 too small (cap 2), T-02 conflicts at 19:00 (±90m), T-04 occupied -> T-03 wins!
        self.assertIsNotNone(res["recommended_table"])
        self.assertEqual(res["recommended_table"]["table_number"], "T-03")
        self.assertEqual(res["feasible_count"], 1)

    def test_decision_tree_reports_insufficient_data_honestly(self):
        model = DemandPredictionModel()
        res = model.predict(menu_items=sample_menu(), orders=[])
        self.assertFalse(res["data_sufficient"])
        self.assertIn("Insufficient historical order volume", res["limitation_notice"])
        self.assertEqual(res["predictions"], [])

    def test_decision_tree_trains_and_predicts_when_sufficient_data(self):
        model = DemandPredictionModel()
        orders = [
            {
                "order_id": i,
                "status": "Completed",
                "items": [
                    {"item_id": 1, "quantity": 2},
                    {"item_id": 4, "quantity": 1},
                    {"item_id": (i % 6) + 1, "quantity": 1},
                ],
            }
            for i in range(1, 9)
        ]
        res = model.predict(menu_items=sample_menu(), orders=orders)
        self.assertTrue(res["data_sufficient"])
        self.assertIsNotNone(res["model_metrics"])
        self.assertGreater(len(res["predictions"]), 0)
        self.assertEqual(res["predictions"][0]["name"], "Truffle Risotto")

    def test_recommender_generates_personalized_and_pairing_recommendations(self):
        recommender = MenuRecommender()
        customers = [{"customer_id": 1, "full_name": "Elena Vance", "loyalty_tier": "VIP"}]
        orders = [
            {
                "order_id": 1,
                "customer_id": 1,
                "status": "Completed",
                "items": [{"item_id": 1, "quantity": 2}, {"item_id": 6, "quantity": 1}],
            },
            {
                "order_id": 2,
                "customer_id": 2,
                "status": "Completed",
                "items": [{"item_id": 1, "quantity": 1}, {"item_id": 4, "quantity": 1}],
            },
        ]
        res = recommender.recommend(
            menu_items=sample_menu(),
            orders=orders,
            customers=customers,
            customer_id=1,
            top_k=4,
        )
        self.assertEqual(res["mode"], "personalized_content_filtering")
        self.assertEqual(len(res["recommendations"]), 4)
        self.assertGreater(len(res["complementary_pairings"]), 0)


if __name__ == "__main__":
    unittest.main()
