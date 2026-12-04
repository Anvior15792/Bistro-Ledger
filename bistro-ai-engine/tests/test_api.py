"""FastAPI endpoint and security tests for Bistro AI Engine."""

from pathlib import Path
import sys
import unittest
from unittest.mock import AsyncMock, patch

import httpx

ENGINE_DIR = Path(__file__).resolve().parents[1]
if str(ENGINE_DIR) not in sys.path:
    sys.path.insert(0, str(ENGINE_DIR))

import main as ai_main
from tests.test_orchestrator import build_snapshot


class TestFastApiEndpoints(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self) -> None:
        transport = httpx.ASGITransport(app=ai_main.app)
        self.client = httpx.AsyncClient(transport=transport, base_url="http://testserver")
        self.headers = {"X-Bistro-Internal-Key": ai_main.INTERNAL_KEY}

    async def asyncTearDown(self) -> None:
        await self.client.aclose()

    async def test_health_endpoint_open(self):
        resp = await self.client.get("/health")
        self.assertEqual(resp.status_code, 200)
        body = resp.json()
        self.assertEqual(body["status"], "ok")
        self.assertEqual(len(body["agents"]), 4)

    async def test_orchestrate_requires_internal_key(self):
        resp = await self.client.post("/ai/orchestrate", json={"trigger_event": "full_analysis"})
        self.assertEqual(resp.status_code, 401)

    async def test_orchestrate_succeeds_with_snapshot_and_valid_key(self):
        snap = build_snapshot()
        with patch.object(ai_main.data_service, "fetch_snapshot", new=AsyncMock(return_value=snap)):
            resp = await self.client.post(
                "/ai/orchestrate",
                json={"trigger_event": "full_analysis", "party_size": 4},
                headers=self.headers,
            )
            self.assertEqual(resp.status_code, 200)
            body = resp.json()
            self.assertEqual(body["orchestrator_status"], "Completed")
            self.assertEqual(len(body["agents"]), 4)
            self.assertGreater(len(body["proposed_actions"]), 0)

            hist = await self.client.get("/ai/history", headers=self.headers)
            self.assertEqual(hist.status_code, 200)
            self.assertGreater(len(hist.json()["history"]), 0)


if __name__ == "__main__":
    unittest.main()
