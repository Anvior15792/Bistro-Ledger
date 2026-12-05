"""FastAPI server for BISTRO AI – NVIDIA Nemotron 3.5 Super VL Assistant."""

from __future__ import annotations

import asyncio
import json
import logging
import os
from pathlib import Path
import sys
from typing import Any, AsyncGenerator, Dict

from fastapi import FastAPI, HTTPException, Query, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse

AGENT_DIR = Path(__file__).resolve().parent
if str(AGENT_DIR) not in sys.path:
    sys.path.insert(0, str(AGENT_DIR))

from agent import bistro_agent
from database import DatabaseUnavailableError, db
from nemotron_client import NemotronConfigError, nemotron_client
from schemas import ChatRequest, ChatResponse, ConfirmActionRequest, ConfirmActionResponse, StageEvent

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("bistro_nemotron.api")

app = FastAPI(
    title="Bistro Ledger — NVIDIA Nemotron 3.5 Super VL AI Agent",
    description="Tool-calling AI agent backend integrating NVIDIA Nemotron 3.5 Super VL with MySQL.",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def verify_startup_dependencies() -> None:
    mysql_status = db.check_health()
    if mysql_status["connected"]:
        logger.info(
            "Startup MySQL verification OK: host=%s port=%s user=%s db=%s tables=%d env=%s",
            mysql_status["host"],
            mysql_status["port"],
            mysql_status["user"],
            mysql_status["database"],
            mysql_status["tables_count"],
            mysql_status["env_file"],
        )
    else:
        logger.error("Startup MySQL verification failed: %s", mysql_status["error"])


@app.get("/health")
async def health(verify_nvidia: bool = Query(default=False)) -> Dict[str, Any]:
    mysql_status = db.check_health()
    nvidia_configured = nemotron_client.is_configured()
    nvidia_status: Dict[str, Any] = {
        "configured": nvidia_configured,
        "model": nemotron_client.model,
        "endpoint": nemotron_client.base_url,
    }
    if verify_nvidia:
        nvidia_status = await nemotron_client.check_connectivity()

    return {
        "status": "ok" if (nvidia_configured and mysql_status["connected"]) else "degraded",
        "service": "bistro-nemotron-agent",
        "nvidia": nvidia_status,
        "mysql": mysql_status,
        "tools_registered": 9,
    }


@app.get("/health/db")
def database_health() -> Dict[str, Any]:
    """Dedicated database health-check endpoint verifying MySQL connectivity."""
    mysql_status = db.check_health()
    if not mysql_status["connected"]:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=mysql_status,
        )
    return mysql_status


@app.get("/api/nemotron/state")
def get_agent_state(session_id: str = Query(default="default")) -> Dict[str, Any]:
    return {
        "session_id": session_id,
        "messages": bistro_agent.get_session_history(session_id),
        "confirmations": [c.model_dump() for c in bistro_agent.get_pending_confirmations()],
        "activity_log": bistro_agent.get_activity_log(),
    }


@app.post("/api/nemotron/chat", response_model=ChatResponse)
async def chat_with_agent(request: ChatRequest) -> ChatResponse:
    try:
        return await bistro_agent.run(
            user_message=request.message.strip(),
            session_id=request.session_id or "default",
        )
    except NemotronConfigError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
    except RuntimeError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=str(exc),
        ) from exc


@app.post("/api/nemotron/chat/stream")
async def stream_agent_chat(request: ChatRequest) -> StreamingResponse:
    """Server-Sent Events endpoint streaming real backend agent stage transitions + final result."""
    queue: asyncio.Queue[Dict[str, Any]] = asyncio.Queue()

    async def on_stage(ev: StageEvent) -> None:
        await queue.put({"type": "stage", "data": ev.model_dump()})

    async def runner() -> None:
        try:
            result = await bistro_agent.run(
                user_message=request.message.strip(),
                session_id=request.session_id or "default",
                event_callback=on_stage,
            )
            await queue.put({"type": "result", "data": result.model_dump()})
        except Exception as exc:
            await queue.put({"type": "error", "data": {"error": str(exc)}})
        finally:
            await queue.put({"type": "done", "data": None})

    async def event_generator() -> AsyncGenerator[str, None]:
        task = asyncio.create_task(runner())
        try:
            while True:
                item = await queue.get()
                if item["type"] == "done":
                    break
                yield f"data: {json.dumps(item, default=str)}\n\n"
        finally:
            if not task.done():
                task.cancel()

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@app.post("/api/nemotron/confirm", response_model=ConfirmActionResponse)
def confirm_agent_action(request: ConfirmActionRequest) -> ConfirmActionResponse:
    try:
        res = bistro_agent.handle_confirmation(
            confirmation_id=request.confirmation_id,
            decision=request.decision,
        )
        return ConfirmActionResponse(**res)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except DatabaseUnavailableError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except Exception as exc:
        logger.error("Confirmation execution failed: %s", type(exc).__name__)
        raise HTTPException(status_code=500, detail=str(exc)) from exc


if __name__ == "__main__":
    import uvicorn

    port = int(os.getenv("NEMOTRON_AGENT_PORT", "8002"))
    uvicorn.run("main:app", host="127.0.0.1", port=port, reload=False)
