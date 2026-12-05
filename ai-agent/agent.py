"""Bounded tool-calling AI Agent powered by NVIDIA Nemotron 3.5 Super VL."""

from __future__ import annotations

from collections import defaultdict, deque
from datetime import datetime
import json
import logging
import time
from typing import Any, Awaitable, Callable, Deque, Dict, List, Optional

from nemotron_client import NemotronConfigError, nemotron_client
from schemas import (
    AgentStage,
    ChatResponse,
    PendingConfirmation,
    StageEvent,
    ToolExecutionTrace,
)
from tools import OPENAI_TOOL_DEFINITIONS, dispatch_tool, execute_confirmed_action

logger = logging.getLogger("bistro_nemotron.agent")

MAX_TOOL_ITERATIONS = 6
MAX_SESSION_MESSAGES = 20

SYSTEM_PROMPT = """You are BISTRO AI, the intelligent restaurant operations agent for Bistro Ledger, powered by NVIDIA Nemotron 3.5 Super VL.

You have direct access to real-time restaurant tools backed by the live MySQL database (`orders`, `order_items`, `menu_items`, `ingredients`, `menu_item_ingredients`, `payments`, `dining_tables`, `customers`, `table_reservations`).

Operating rules:
1. ALWAYS use the appropriate tools to retrieve real MySQL data before answering questions about orders, sales, inventory, or recommendations. Never invent or guess numbers, dish names, stock quantities, or sales figures.
2. You may call multiple tools across iterations when needed (for example, comparing today vs yesterday sales, or checking inventory and sales together).
3. If a tool reports that MySQL is unavailable or returns an error, explain the exact database issue clearly and do not fabricate fallback numbers.
4. For write operations (`propose_inventory_update`, `propose_order_status_update`):
   - First check the current record using `check_inventory` or `get_recent_orders`.
   - If the user has not specified a concrete new quantity or target status, show the current database value and ask for the exact target value before proposing a write.
   - When a target value IS provided, call `propose_inventory_update` or `propose_order_status_update` to create a pending confirmation card. Never claim a database write is completed until the user explicitly confirms it.
5. Present clear, concise operational insights with exact numbers, dish names, and actionable recommendations."""

EventCallback = Callable[[StageEvent], Awaitable[None]]


class BistroNemotronAgent:
    """Manages session conversations, bounded Nemotron tool loops, and action confirmations."""

    def __init__(self) -> None:
        self._sessions: Dict[str, Deque[Dict[str, Any]]] = defaultdict(
            lambda: deque(maxlen=MAX_SESSION_MESSAGES)
        )
        self._confirmations: Dict[str, PendingConfirmation] = {}
        self._activity_log: Deque[Dict[str, Any]] = deque(maxlen=50)

    def get_session_history(self, session_id: str) -> List[Dict[str, Any]]:
        return [
            m for m in self._sessions.get(session_id, [])
            if m.get("role") in ("user", "assistant") and m.get("content")
        ]

    def get_pending_confirmations(self) -> List[PendingConfirmation]:
        return list(reversed(list(self._confirmations.values())))

    def get_activity_log(self) -> List[Dict[str, Any]]:
        return list(self._activity_log)

    @staticmethod
    def _now_iso() -> str:
        return datetime.now().isoformat(timespec="seconds")

    @staticmethod
    def _summarize_tool_result(result: Dict[str, Any]) -> Dict[str, Any]:
        if "error" in result:
            return {"error": str(result["error"])[:220]}
        summary: Dict[str, Any] = {}
        for key in (
            "count",
            "total_ingredients",
            "low_stock_count",
            "at_risk_count",
            "period",
            "primary_period",
            "comparison_period",
            "requires_confirmation",
            "needs_quantity_clarification",
        ):
            if key in result:
                summary[key] = result[key]
        if "summary" in result and isinstance(result["summary"], dict):
            summary["summary"] = result["summary"]
        if "deltas" in result and isinstance(result["deltas"], dict):
            summary["deltas"] = result["deltas"]
        return summary or {"keys": list(result.keys())[:6]}

    async def run(
        self,
        user_message: str,
        session_id: str = "default",
        event_callback: Optional[EventCallback] = None,
    ) -> ChatResponse:
        stages: List[StageEvent] = []
        tool_traces: List[ToolExecutionTrace] = []
        newly_proposed: List[PendingConfirmation] = []

        async def emit(
            stage: AgentStage,
            status: str,
            detail: str,
            tool_name: Optional[str] = None,
            iteration: Optional[int] = None,
        ) -> None:
            ev = StageEvent(
                stage=stage,
                status=status,
                detail=detail,
                tool_name=tool_name,
                iteration=iteration,
                timestamp=self._now_iso(),
            )
            stages.append(ev)
            if event_callback is not None:
                await event_callback(ev)

        await emit(
            AgentStage.PERCEPTION,
            "active",
            f"Received prompt ({len(user_message)} chars) for session '{session_id}'.",
        )

        history = self._sessions[session_id]
        messages: List[Dict[str, Any]] = [{"role": "system", "content": SYSTEM_PROMPT}]
        for past in history:
            messages.append(past)
        messages.append({"role": "user", "content": user_message})

        iterations_used = 0
        final_reply = ""
        used_model = nemotron_client.model

        try:
            for iteration in range(1, MAX_TOOL_ITERATIONS + 1):
                iterations_used = iteration
                await emit(
                    AgentStage.REASONING,
                    "active",
                    f"Reasoning with NVIDIA Nemotron 3.5 Super VL (step {iteration}/{MAX_TOOL_ITERATIONS})...",
                    iteration=iteration,
                )

                response = await nemotron_client.chat_completion(
                    messages=messages,
                    tools=OPENAI_TOOL_DEFINITIONS,
                    temperature=0.2,
                    max_tokens=1200,
                )
                used_model = getattr(response, "model", used_model)
                choice = response.choices[0]
                msg = choice.message
                tool_calls = getattr(msg, "tool_calls", None) or []

                if tool_calls:
                    tool_names = [tc.function.name for tc in tool_calls]
                    await emit(
                        AgentStage.TOOL_SELECTION,
                        "active",
                        f"Selected tool(s): {', '.join(tool_names)}",
                        tool_name=", ".join(tool_names),
                        iteration=iteration,
                    )

                    # Append assistant tool_calls message to working message list
                    messages.append(
                        {
                            "role": "assistant",
                            "content": msg.content or "",
                            "tool_calls": [
                                {
                                    "id": tc.id,
                                    "type": "function",
                                    "function": {
                                        "name": tc.function.name,
                                        "arguments": tc.function.arguments or "{}",
                                    },
                                }
                                for tc in tool_calls
                            ],
                        }
                    )

                    for tc in tool_calls:
                        t_name = tc.function.name
                        t_args_raw = tc.function.arguments or "{}"
                        await emit(
                            AgentStage.EXECUTION,
                            "active",
                            f"Executing MySQL tool '{t_name}'...",
                            tool_name=t_name,
                            iteration=iteration,
                        )

                        t_start = time.perf_counter()
                        before_keys = set(self._confirmations.keys())
                        result = dispatch_tool(t_name, t_args_raw, self._confirmations)
                        elapsed_ms = round((time.perf_counter() - t_start) * 1000, 2)

                        after_keys = set(self._confirmations.keys())
                        for new_cid in after_keys - before_keys:
                            newly_proposed.append(self._confirmations[new_cid])

                        try:
                            parsed_args = json.loads(t_args_raw)
                        except json.JSONDecodeError:
                            parsed_args = {"raw": t_args_raw}

                        status_str = "error" if "error" in result else "ok"
                        summary = self._summarize_tool_result(result)
                        tool_traces.append(
                            ToolExecutionTrace(
                                iteration=iteration,
                                tool_name=t_name,
                                arguments=parsed_args if isinstance(parsed_args, dict) else {},
                                status=status_str,
                                result_summary=summary,
                                duration_ms=elapsed_ms,
                                timestamp=self._now_iso(),
                            )
                        )

                        await emit(
                            AgentStage.OBSERVATION,
                            "completed" if status_str == "ok" else "warning",
                            f"Observed result from '{t_name}' in {elapsed_ms}ms.",
                            tool_name=t_name,
                            iteration=iteration,
                        )

                        messages.append(
                            {
                                "role": "tool",
                                "tool_call_id": tc.id,
                                "content": json.dumps(result, default=str),
                            }
                        )
                    continue

                final_reply = (msg.content or "").strip()
                if not final_reply:
                    final_reply = "Completed analysis using restaurant tools, but Nemotron returned an empty text summary."
                break
            else:
                final_reply = (
                    f"Reached maximum tool iteration limit ({MAX_TOOL_ITERATIONS}). "
                    "Please review the tool observations above or refine your request."
                )

        except NemotronConfigError as exc:
            await emit(AgentStage.ERROR, "failed", str(exc))
            raise
        except Exception as exc:
            err_msg = f"NVIDIA Nemotron API error ({type(exc).__name__}): {str(exc)[:220]}"
            logger.error(err_msg)
            await emit(AgentStage.ERROR, "failed", err_msg)
            raise RuntimeError(err_msg) from exc

        history.append({"role": "user", "content": user_message})
        history.append({"role": "assistant", "content": final_reply})

        await emit(
            AgentStage.RESPONSE,
            "completed",
            f"Generated final response in {iterations_used} reasoning step(s).",
            iteration=iterations_used,
        )

        self._activity_log.appendleft(
            {
                "session_id": session_id,
                "user_message": user_message[:140],
                "iterations_used": iterations_used,
                "tools_called": [t.tool_name for t in tool_traces],
                "confirmations_proposed": [c.confirmation_id for c in newly_proposed],
                "timestamp": self._now_iso(),
            }
        )

        return ChatResponse(
            session_id=session_id,
            reply=final_reply,
            model=used_model,
            iterations_used=iterations_used,
            stages=stages,
            tool_traces=tool_traces,
            pending_confirmations=newly_proposed,
            timestamp=self._now_iso(),
        )

    def handle_confirmation(self, confirmation_id: str, decision: str) -> Dict[str, Any]:
        conf = self._confirmations.get(confirmation_id)
        if not conf:
            raise KeyError(f"Confirmation '{confirmation_id}' not found.")
        if conf.status != "Pending":
            raise ValueError(f"Confirmation '{confirmation_id}' has already been {conf.status.lower()}.")

        if decision == "reject":
            conf.status = "Rejected"
            conf.executed_at = self._now_iso()
            return {
                "confirmation": conf,
                "message": f"Action '{conf.title}' was cancelled; no database change occurred.",
                "verified_database_state": None,
            }

        verified = execute_confirmed_action(conf)
        return {
            "confirmation": conf,
            "message": f"Authorized action executed and verified in MySQL: {conf.title}.",
            "verified_database_state": verified,
        }


bistro_agent = BistroNemotronAgent()
