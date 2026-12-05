"""Comprehensive tests for Bistro Ledger NVIDIA Nemotron 3.5 Super VL AI Agent."""

from __future__ import annotations

import os
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

AGENT_DIR = Path(__file__).resolve().parents[1]
if str(AGENT_DIR) not in sys.path:
    sys.path.insert(0, str(AGENT_DIR))

from agent import BistroNemotronAgent
from database import DatabaseUnavailableError, db
import main as nemotron_main
from nemotron_client import NemotronConfigError, nemotron_client
from schemas import AgentStage, ChatRequest, ConfirmActionRequest


SAMPLE_INVENTORY = [
    {
        "ingredient_id": 1,
        "name": "Tomatoes",
        "unit": "kg",
        "quantity_available": 2.5,
        "reorder_level": 6.0,
        "recommended_restock_qty": 15.0,
        "supplier_name": "Valley Fresh Farms",
        "affected_dishes": "Heirloom Burrata & Fig Salad, Crispy Calamari & Meyer Lemon",
    },
    {
        "ingredient_id": 2,
        "name": "Arborio Rice",
        "unit": "kg",
        "quantity_available": 14.0,
        "reorder_level": 5.0,
        "recommended_restock_qty": 20.0,
        "supplier_name": "Milano Provisions",
        "affected_dishes": "Wild Mushroom Truffle Risotto",
    },
]


class TestNemotronAgent(unittest.IsolatedAsyncioTestCase):
    async def test_01_live_nvidia_api_and_tool_calling(self):
        """Tests 1, 2, 3 & 6: Live NVIDIA API connection, Nemotron response, real tool calling, and confirmation workflow."""
        self.assertTrue(nemotron_client.is_configured(), "NVIDIA_API_KEY must be configured in root .env")

        health = await nemotron_client.check_connectivity()
        self.assertTrue(health["reachable"], f"NVIDIA API unreachable: {health}")

        # Mock DB query methods with realistic restaurant records so tool execution succeeds deterministically
        # even if local MySQL credentials require user password update.
        def fake_query_all(sql: str, params=()):
            s = sql.lower()
            if "from ingredients" in s:
                if params and "tomato" in str(params[0]).lower():
                    return [SAMPLE_INVENTORY[0]]
                return SAMPLE_INVENTORY
            if "from order_items" in s and "group by m.item_id" in s:
                return [
                    {"item_id": 1, "name": "Wild Mushroom Truffle Risotto", "category": "Mains", "price": 28.0, "units_sold": 7, "order_count": 5, "dish_revenue": 196.0},
                    {"item_id": 2, "name": "Pan-Seared Atlantic Salmon", "category": "Mains", "price": 32.5, "units_sold": 5, "order_count": 4, "dish_revenue": 162.5},
                ]
            return []

        def fake_query_one(sql: str, params=()):
            s = sql.lower()
            if "from ingredients" in s:
                return SAMPLE_INVENTORY[0]
            if "from orders o" in s and "curdate()" in s:
                return {"total_orders": 6, "valid_orders": 6, "cancelled_orders": 0, "total_revenue": 420.50, "average_order_value": 70.08}
            if "from orders o" in s and "interval 1 day" in s:
                return {"total_orders": 9, "valid_orders": 8, "cancelled_orders": 1, "total_revenue": 640.00, "average_order_value": 80.00}
            if "from orders o" in s and "inner join payments" in s:
                return {"paid_orders": 5, "collected_amount": 350.0, "tips_collected": 42.0}
            return {}

        def fake_exec_tx(write_sql, write_params, verify_sql, verify_params):
            return {
                "ingredient_id": 1,
                "name": "Tomatoes",
                "unit": "kg",
                "quantity_available": float(write_params[0]),
                "reorder_level": 6.0,
            }

        agent = BistroNemotronAgent()
        with patch.object(db, "query_all", side_effect=fake_query_all), \
             patch.object(db, "query_one", side_effect=fake_query_one), \
             patch.object(db, "execute_in_transaction", side_effect=fake_exec_tx):

            # A. Top selling dishes query -> must invoke analyze_sales_period
            res_sales = await agent.run("Which dishes are selling the most today?", session_id="test-sales")
            self.assertGreater(len(res_sales.tool_traces), 0)
            self.assertIn("analyze_sales_period", [t.tool_name for t in res_sales.tool_traces])
            self.assertIn("Risotto", res_sales.reply)
            self.assertIn(AgentStage.PERCEPTION, [s.stage for s in res_sales.stages])
            self.assertIn(AgentStage.RESPONSE, [s.stage for s in res_sales.stages])

            # B. Inventory update request with quantity -> must propose confirmation WITHOUT mutating immediately
            res_inv = await agent.run(
                "Update the inventory quantity for tomatoes to 18 kg.",
                session_id="test-inv",
            )
            self.assertTrue(
                any(t.tool_name == "propose_inventory_update" for t in res_inv.tool_traces),
                f"Expected propose_inventory_update in {[t.tool_name for t in res_inv.tool_traces]}",
            )
            self.assertEqual(len(res_inv.pending_confirmations), 1)
            conf = res_inv.pending_confirmations[0]
            self.assertEqual(conf.status, "Pending")

            # C. Confirm & execute authorized write -> verifies updated DB value
            confirmed = agent.handle_confirmation(conf.confirmation_id, "approve")
            self.assertEqual(confirmed["confirmation"].status, "Approved")
            self.assertEqual(confirmed["verified_database_state"]["quantity_available"], 18.0)

            # D. Duplicate confirmation must be blocked
            with self.assertRaises(ValueError):
                agent.handle_confirmation(conf.confirmation_id, "approve")

    async def test_02_error_handling_when_nvidia_api_unavailable(self):
        """Test 8: Graceful error handling when NVIDIA_API_KEY missing or API unreachable."""
        agent = BistroNemotronAgent()
        with patch.dict(os.environ, {"NVIDIA_API_KEY": ""}):
            with self.assertRaises(NemotronConfigError):
                await agent.run("Hello", session_id="test-err-key")

        with patch.object(nemotron_client, "chat_completion", side_effect=ConnectionError("Simulated network outage")):
            with self.assertRaises(RuntimeError) as ctx:
                await agent.run("Hello", session_id="test-err-net")
            self.assertIn("ConnectionError", str(ctx.exception))

    async def test_03_error_handling_when_mysql_unavailable(self):
        """Test 9: Graceful sanitized error handling when MySQL is unavailable (password never leaked)."""
        with patch.dict(os.environ, {"MYSQL_PASSWORD": "SecretTestPassword123!", "MYSQL_PORT": "33999"}):
            health = db.check_health()
            self.assertFalse(health["connected"])
            self.assertNotIn("SecretTestPassword123!", str(health["error"]))

            from tools.inventory import check_inventory
            inv_res = check_inventory("Tomatoes")
            self.assertFalse(inv_res["mysql_connected"])
            self.assertNotIn("SecretTestPassword123!", str(inv_res["error"]))

    async def test_04_api_key_security_not_exposed_in_responses_or_frontend_bundle(self):
        """Test 10: Ensure NVIDIA_API_KEY never leaks in health JSON or built frontend JS."""
        key = os.getenv("NVIDIA_API_KEY", "").strip()
        self.assertTrue(len(key) > 10)

        h = await nemotron_main.health(verify_nvidia=False)
        self.assertNotIn(key, str(h))

        dist_assets = Path(__file__).resolve().parents[2] / "dist" / "assets"
        if dist_assets.exists():
            for asset in dist_assets.glob("*.js"):
                content = asset.read_text(encoding="utf-8", errors="ignore")
                self.assertNotIn(key, content, "NVIDIA_API_KEY leaked into frontend JS bundle!")


if __name__ == "__main__":
    unittest.main()
