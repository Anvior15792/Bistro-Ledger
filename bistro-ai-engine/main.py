"""FastAPI entrypoint for the Bistro AI Multi-Agent Engine."""

from __future__ import annotations

import logging
import os
from pathlib import Path
import sys
from typing import Any, Dict, Optional

from fastapi import Depends, FastAPI, Header, HTTPException, status
import httpx

ENGINE_DIR = Path(__file__).resolve().parent
if str(ENGINE_DIR) not in sys.path:
    sys.path.insert(0, str(ENGINE_DIR))

from models.schemas import OrchestrationRequest, OrchestrationResponse
from orchestrator.agent_orchestrator import AgentOrchestrator
from services.restaurant_data_service import RestaurantDataService

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("bistro_ai.api")

INTERNAL_KEY = os.getenv("BISTRO_AI_INTERNAL_KEY", "bistro-ai-internal-dev-key")

app = FastAPI(
    title="Bistro AI Multi-Agent Engine",
    description="Python FastAPI multi-agent intelligence engine for Bistro Ledger.",
    version="1.0.0",
)

orchestrator = AgentOrchestrator()
data_service = RestaurantDataService()


def verify_internal_key(
    x_bistro_internal_key: Optional[str] = Header(default=None),
) -> None:
    if not x_bistro_internal_key or x_bistro_internal_key != INTERNAL_KEY:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing internal service key.",
        )


@app.get("/health")
def health_check() -> Dict[str, Any]:
    return {
        "status": "ok",
        "service": "bistro-ai-engine",
        "express_base_url": data_service.express_base_url,
        "agents": [
            "order_agent",
            "table_agent",
            "demand_agent",
            "recommendation_agent",
        ],
    }


@app.get("/ai/status", dependencies=[Depends(verify_internal_key)])
def get_status() -> Dict[str, Any]:
    last = orchestrator.get_last_report()
    return {
        "engine_ready": True,
        "last_run_id": last.run_id if last else None,
        "last_executed_at": last.executed_at if last else None,
        "history_count": len(orchestrator.get_history()),
        "agents": last.agents if last else [],
    }


@app.get("/ai/history", dependencies=[Depends(verify_internal_key)])
def get_execution_history() -> Dict[str, Any]:
    return {"history": [r.model_dump() for r in orchestrator.get_history()]}


@app.post(
    "/ai/orchestrate",
    response_model=OrchestrationResponse,
    dependencies=[Depends(verify_internal_key)],
)
async def run_orchestration(request: OrchestrationRequest) -> OrchestrationResponse:
    try:
        snapshot = await data_service.fetch_snapshot()
    except httpx.HTTPStatusError as exc:
        logger.error("Express snapshot returned HTTP %s", exc.response.status_code)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"Express data endpoint rejected request ({exc.response.status_code}).",
        ) from exc
    except httpx.HTTPError as exc:
        logger.error("Unable to reach Express internal API: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Unable to reach Bistro Ledger Express server.",
        ) from exc

    return orchestrator.orchestrate(snapshot=snapshot, request=request)


@app.post("/ai/agents/{agent_key}", dependencies=[Depends(verify_internal_key)])
async def run_single_agent(
    agent_key: str,
    request: Optional[OrchestrationRequest] = None,
) -> Dict[str, Any]:
    event_map = {
        "order": "order_created",
        "table": "table_request",
        "demand": "demand_check",
        "recommendation": "recommendation_request",
    }
    if agent_key not in event_map:
        raise HTTPException(status_code=404, detail="Unknown AI agent.")

    req = request or OrchestrationRequest(trigger_event=event_map[agent_key])
    req.trigger_event = event_map[agent_key]
    report = await run_orchestration(req)
    return report.model_dump()


if __name__ == "__main__":
    import uvicorn

    port = int(os.getenv("BISTRO_AI_PORT", "8001"))
    uvicorn.run("main:app", host="127.0.0.1", port=port, reload=False)
