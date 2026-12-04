"""Central Agent Orchestrator coordinating all 4 Bistro AI agents."""

from __future__ import annotations

from collections import deque
from datetime import datetime
import logging
import time
from typing import Any, Deque, Dict, List, Optional
import uuid

from agents.demand_agent import DemandPredictionAgent
from agents.order_agent import OrderManagementAgent
from agents.recommendation_agent import MenuRecommendationAgent
from agents.table_agent import TableAllocationAgent
from models.schemas import (
    AgentExecutionRecord,
    AgentStatus,
    AgentTelemetry,
    CommunicationEvent,
    OrchestrationRequest,
    OrchestrationResponse,
    ProposedAction,
    RestaurantSnapshot,
)
from services.action_service import ActionProposalService

logger = logging.getLogger("bistro_ai.orchestrator")


class AgentOrchestrator:
    """Coordinates multi-agent intelligence workflows and records execution history."""

    EVENT_ROUTING: Dict[str, List[str]] = {
        "full_analysis": ["order_agent", "table_agent", "demand_agent", "recommendation_agent"],
        "order_created": ["order_agent", "demand_agent", "recommendation_agent"],
        "table_request": ["table_agent", "order_agent"],
        "demand_check": ["demand_agent", "recommendation_agent"],
        "recommendation_request": ["recommendation_agent", "demand_agent"],
    }

    def __init__(self, history_limit: int = 50) -> None:
        self.order_agent = OrderManagementAgent()
        self.table_agent = TableAllocationAgent()
        self.demand_agent = DemandPredictionAgent()
        self.recommendation_agent = MenuRecommendationAgent()
        self.action_service = ActionProposalService()
        self._history: Deque[AgentExecutionRecord] = deque(maxlen=history_limit)
        self._last_report: Optional[OrchestrationResponse] = None

        self._agent_registry = {
            "order_agent": self.order_agent,
            "table_agent": self.table_agent,
            "demand_agent": self.demand_agent,
            "recommendation_agent": self.recommendation_agent,
        }

    def _idle_telemetry(self, agent: Any) -> AgentTelemetry:
        return AgentTelemetry(
            agent_id=agent.agent_id,
            agent_name=agent.agent_name,
            description=agent.description,
            algorithm=agent.algorithm,
            status=AgentStatus.IDLE,
            current_task="Awaiting orchestrator dispatch",
        )

    def orchestrate(
        self,
        snapshot: RestaurantSnapshot,
        request: OrchestrationRequest,
    ) -> OrchestrationResponse:
        started = time.perf_counter()
        run_id = f"RUN-{uuid.uuid4().hex[:8].upper()}"
        executed_at = datetime.now().isoformat(timespec="seconds")

        selected_ids = self.EVENT_ROUTING.get(
            request.trigger_event,
            self.EVENT_ROUTING["full_analysis"],
        )
        logger.info(
            "Orchestrator %s started trigger=%s agents=%s",
            run_id,
            request.trigger_event,
            selected_ids,
        )

        communications: List[CommunicationEvent] = []
        seq = 1

        def emit(from_node: str, to_node: str, event_type: str, message: str) -> None:
            nonlocal seq
            communications.append(
                CommunicationEvent(
                    sequence=seq,
                    from_node=from_node,
                    to_node=to_node,
                    event_type=event_type,
                    message=message,
                    timestamp=datetime.now().isoformat(timespec="seconds"),
                )
            )
            seq += 1

        context: Dict[str, Any] = {
            "party_size": request.party_size,
            "preferred_section": request.preferred_section,
            "reservation_date": request.reservation_date,
            "time_slot": request.time_slot,
            "customer_id": request.customer_id,
        }

        telemetry_map: Dict[str, AgentTelemetry] = {
            aid: self._idle_telemetry(agent)
            for aid, agent in self._agent_registry.items()
        }
        intelligence_map: Dict[str, Dict[str, Any]] = {
            "order_agent": {"ranked_orders": [], "recommended_next_order": None},
            "table_agent": {"recommended_table": None, "feasible_tables": []},
            "demand_agent": {"data_sufficient": False, "predictions": [], "high_demand_alerts": []},
            "recommendation_agent": {"recommendations": [], "complementary_pairings": []},
        }
        all_actions: List[ProposedAction] = []

        for aid in selected_ids:
            agent = self._agent_registry[aid]
            emit(
                "orchestrator",
                aid,
                "dispatch",
                f"Dispatching {agent.agent_name} ({agent.algorithm}) for event '{request.trigger_event}'.",
            )
            agent_out = agent.run(snapshot, context)
            telemetry: AgentTelemetry = agent_out["telemetry"]
            telemetry_map[aid] = telemetry
            intelligence_map[aid] = agent_out["intelligence"]
            all_actions.extend(agent_out["proposed_actions"])

            emit(
                aid,
                "orchestrator",
                "result" if telemetry.status == AgentStatus.COMPLETED else "error",
                telemetry.decision or (telemetry.error or "Completed"),
            )

        # Cross-agent coordination signal when Demand + Recommendation both executed
        if "demand_agent" in selected_ids and "recommendation_agent" in selected_ids:
            alerts = intelligence_map["demand_agent"].get("high_demand_alerts") or []
            if alerts:
                emit(
                    "demand_agent",
                    "recommendation_agent",
                    "context_sync",
                    f"Shared {len(alerts)} high-demand dish signals for upsell alignment.",
                )

        sanitized_actions = self.action_service.sanitize_actions(all_actions)
        elapsed_ms = round((time.perf_counter() - started) * 1000, 2)

        executed_statuses = [telemetry_map[aid].status for aid in selected_ids]
        overall_status = (
            AgentStatus.FAILED
            if any(st == AgentStatus.FAILED for st in executed_statuses)
            else AgentStatus.COMPLETED
        )

        ordered_telemetry = [
            telemetry_map["order_agent"],
            telemetry_map["table_agent"],
            telemetry_map["demand_agent"],
            telemetry_map["recommendation_agent"],
        ]

        summary = " | ".join(
            f"{telemetry_map[aid].agent_name}: {telemetry_map[aid].decision}"
            for aid in selected_ids
        )

        self._history.appendleft(
            AgentExecutionRecord(
                run_id=run_id,
                trigger_event=request.trigger_event,
                executed_at=executed_at,
                duration_ms=elapsed_ms,
                overall_status=overall_status.value,
                agents_executed=selected_ids,
                agent_statuses={aid: telemetry_map[aid].status for aid in self._agent_registry},
                summary=summary,
            )
        )

        response = OrchestrationResponse(
            run_id=run_id,
            trigger_event=request.trigger_event,
            executed_at=executed_at,
            duration_ms=elapsed_ms,
            orchestrator_status=overall_status,
            agents=ordered_telemetry,
            communications=communications,
            order_intelligence=intelligence_map["order_agent"],
            table_intelligence=intelligence_map["table_agent"],
            demand_intelligence=intelligence_map["demand_agent"],
            recommendation_intelligence=intelligence_map["recommendation_agent"],
            proposed_actions=sanitized_actions,
        )
        self._last_report = response
        logger.info(
            "Orchestrator %s completed in %.2fms with %d proposed actions",
            run_id,
            elapsed_ms,
            len(sanitized_actions),
        )
        return response

    def get_history(self) -> List[AgentExecutionRecord]:
        return list(self._history)

    def get_last_report(self) -> Optional[OrchestrationResponse]:
        return self._last_report
