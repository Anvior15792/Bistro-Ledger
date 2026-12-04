"""Secured HTTP client retrieving operational restaurant data from Express APIs."""

from __future__ import annotations

import logging
import os
from typing import Optional
import httpx

from models.schemas import RestaurantSnapshot

logger = logging.getLogger("bistro_ai.data_service")


class RestaurantDataService:
    """Fetches read-only operational state from the Express server via internal endpoints."""

    def __init__(
        self,
        express_base_url: Optional[str] = None,
        internal_key: Optional[str] = None,
        timeout_seconds: float = 10.0,
    ) -> None:
        self.express_base_url = (
            express_base_url or os.getenv("EXPRESS_BASE_URL", "http://127.0.0.1:3000")
        ).rstrip("/")
        self.internal_key = internal_key or os.getenv(
            "BISTRO_AI_INTERNAL_KEY", "bistro-ai-internal-dev-key"
        )
        self.timeout_seconds = timeout_seconds

    async def fetch_snapshot(self) -> RestaurantSnapshot:
        url = f"{self.express_base_url}/api/internal/ai/snapshot"
        headers = {"X-Bistro-Internal-Key": self.internal_key}
        logger.debug("Fetching operational snapshot from %s", url)

        async with httpx.AsyncClient(timeout=self.timeout_seconds) as client:
            response = await client.get(url, headers=headers)
            response.raise_for_status()
            payload = response.json()

        return RestaurantSnapshot(**payload)
