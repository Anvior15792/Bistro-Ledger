"""Unit tests for all 4 independent agents and Central Agent Orchestrator."""

from datetime import datetime, timedelta
from pathlib import Path
import sys
import unittest

ENGINE_DIR = Path(__file__).resolve().parents[1]
if str(ENGINE_DIR) not in sys.path:
    sys.path.insert(0, str(ENGINE_DIR))

from agents.demand_agent import DemandPredictionAgent
from agents.order_agent import OrderManagementAgent
from agents.recommendation_agent import MenuRecommendationAgent
from agents.table_agent import TableAllocationAgent
from models.schemas import AgentStatus, OrchestrationRequest, RestaurantSnapshot
from orchestrator.agent_orchestrator import AgentOrchestrator
from tests.test_algorithms import sample_menu


def build_snapshot() -> RestaurantSnapshot:
    now = datetime.now()
    orders = []
    for i in range(1, 9):
        orders.append(
            {
                "order_id": i,
                "order_number": f"ORD-100{i}",
                "customer_id": 1 if i % 2 == 0 else 2,
                "customer_name": "Elena Vance" if i % 2 == 0 else "Marcus Chen",
                "table_id": 1 if i % 2 == 0 else None,
                "table_number": "T-01" if i % 2 == 0 else None,
                "order_type": "Dine-In" if i % 2 == 0 else "Takeout",
                "status": "Pending" if i == 8 else ("Preparing" if i == 7 else "Completed"),
                "created_at": (now - timedelta(minutes=22 if i == 8 else 10)).strftime("%Y-%m-%d %H:%M:%S"),
                "items": [
                    {"item_id": 1, "quantity": 2},
                    {"item_id": 4, "quantity": 1},
                    {"item_id": (i % 5) + 1, "quantity": 1},
                ],
            }
        )

    return RestaurantSnapshot(
        captured_at=now.isoformat(timespec="seconds"),
        menu_items=sample_menu(),
        customers=[
            {"customer_id": 1, "full_name": "Elena Vance", "loyalty_tier": "VIP"},
            {"customer_id": 2, "full_name": "Marcus Chen", "loyalty_tier": "Gold"},
        ],
        dining_tables=[
            {"table_id": 1, "table_number": "T-01", "capacity": 2, "section": "Window", "status": "Occupied", "active_order_id": 8},
            {"table_id": 2, "table_number": "T-02", "capacity": 4, "section": "Main Hall", "status": "Available", "active_order_id": None},
            {"table_id": 3, "table_number": "T-03", "capacity": 6, "section": "Patio", "status": "Available", "active_order_id": None},
        ],
        reservations=[
            {
                "reservation_id": 1,
                "customer_id": 1,
                "customer_name": "Elena Vance",
                "table_id": 3,
                "table_number": "T-03",
                "reservation_date": now.strftime("%Y-%m-%d"),
                "time_slot": "23:55",
                "party_size": 4,
                "status": "Confirmed",
            }
        ],
        orders=orders,
        payments=[],
    )


class TestAgentsAndOrchestrator(unittest.TestCase):
    def test_individual_agents_produce_structured_outputs(self):
        snap = build_snapshot()

        order_res = OrderManagementAgent().run(snap)
        self.assertEqual(order_res["telemetry"].status, AgentStatus.COMPLETED)
        self.assertTrue(len(order_res["proposed_actions"]) >= 1)

        table_res = TableAllocationAgent().run(snap, {"party_size": 4})
        self.assertEqual(table_res["telemetry"].status, AgentStatus.COMPLETED)
        self.assertEqual(table_res["intelligence"]["recommended_table"]["table_number"], "T-02")

        demand_res = DemandPredictionAgent().run(snap)
        self.assertEqual(demand_res["telemetry"].status, AgentStatus.COMPLETED)
        self.assertTrue(demand_res["intelligence"]["data_sufficient"])

        rec_res = MenuRecommendationAgent().run(snap, {"customer_id": 1})
        self.assertEqual(rec_res["telemetry"].status, AgentStatus.COMPLETED)
        self.assertGreater(len(rec_res["intelligence"]["recommendations"]), 0)

    def test_orchestrator_coordinates_all_agents_and_logs_history(self):
        orch = AgentOrchestrator()
        snap = build_snapshot()
        report = orch.orchestrate(snap, OrchestrationRequest(trigger_event="full_analysis", party_size=4))

        self.assertEqual(report.orchestrator_status, AgentStatus.COMPLETED)
        self.assertEqual(len(report.agents), 4)
        self.assertTrue(all(a.status == AgentStatus.COMPLETED for a in report.agents))
        self.assertGreater(len(report.communications), 4)
        self.assertGreater(len(report.proposed_actions), 0)
        self.assertEqual(len(orch.get_history()), 1)


if __name__ == "__main__":
    unittest.main()
