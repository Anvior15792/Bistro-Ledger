"""NVIDIA Nemotron 3.5 Super VL OpenAI-compatible API client."""

from __future__ import annotations

import logging
import os
from pathlib import Path
from typing import Any, Dict, List, Optional
from dotenv import load_dotenv
from openai import AsyncOpenAI

logger = logging.getLogger("bistro_nemotron.client")

ROOT_ENV_PATH = Path(__file__).resolve().parents[1] / ".env"
if ROOT_ENV_PATH.exists():
    load_dotenv(ROOT_ENV_PATH, override=False)

NVIDIA_BASE_URL = "https://integrate.api.nvidia.com/v1"
DEFAULT_MODEL = "nvidia/nemotron-3.5-super-vl-120b-a12b"


class NemotronConfigError(RuntimeError):
    """Raised when NVIDIA_API_KEY is missing from backend environment."""


class NemotronClient:
    """Securely reads NVIDIA_API_KEY from backend env and calls Nemotron 3.5 Super VL."""

    def __init__(self) -> None:
        self.base_url = NVIDIA_BASE_URL
        self.model = os.getenv("NVIDIA_MODEL", DEFAULT_MODEL)

    @staticmethod
    def is_configured() -> bool:
        key = os.getenv("NVIDIA_API_KEY", "").strip()
        return bool(key) and key != "YOUR_NVIDIA_API_KEY"

    def _get_client(self) -> AsyncOpenAI:
        key = os.getenv("NVIDIA_API_KEY", "").strip()
        if not key or key == "YOUR_NVIDIA_API_KEY":
            raise NemotronConfigError(
                "NVIDIA_API_KEY is not configured in backend environment."
            )
        return AsyncOpenAI(
            base_url=self.base_url,
            api_key=key,
            timeout=60.0,
        )

    async def chat_completion(
        self,
        messages: List[Dict[str, Any]],
        tools: Optional[List[Dict[str, Any]]] = None,
        temperature: float = 0.2,
        max_tokens: int = 1200,
    ) -> Any:
        client = self._get_client()
        kwargs: Dict[str, Any] = {
            "model": self.model,
            "messages": messages,
            "temperature": temperature,
            "max_tokens": max_tokens,
        }
        if tools:
            kwargs["tools"] = tools
            kwargs["tool_choice"] = "auto"

        logger.info("Calling NVIDIA Nemotron model=%s messages=%d", self.model, len(messages))
        return await client.chat.completions.create(**kwargs)

    async def check_connectivity(self) -> Dict[str, Any]:
        if not self.is_configured():
            return {
                "configured": False,
                "reachable": False,
                "model": self.model,
                "error": "NVIDIA_API_KEY missing in backend environment.",
            }
        try:
            resp = await self.chat_completion(
                messages=[{"role": "user", "content": "Respond with OK."}],
                tools=None,
                temperature=0.0,
                max_tokens=16,
            )
            return {
                "configured": True,
                "reachable": True,
                "model": getattr(resp, "model", self.model),
                "error": None,
            }
        except Exception as exc:
            # Never log or leak API key in errors
            logger.error("NVIDIA API connectivity check failed: %s", type(exc).__name__)
            return {
                "configured": True,
                "reachable": False,
                "model": self.model,
                "error": f"NVIDIA API unreachable ({type(exc).__name__}): {str(exc)[:180]}",
            }


nemotron_client = NemotronClient()
