"""Agent 1: Order Management Agent using Greedy Priority Scheduling."""

from __future__ import annotations

import logging
import time
from datetime import datetime
from typing import Any, Dict, List

from algorithms.greedy_scheduling import GreedyOrderScheduler
from models.schemas import AgentStatus, AgentTelemetry, ProposedAction, RestaurantSnapshot

logger = logging.getLogger("bistro_ai.order_agent")


class OrderManagementAgent:
    """Observes active orders, analyzes age/prep time/urgency, and prioritizes kitchen prep."""

    agent_id = "order_agent"
    agent_name = "Order Management Agent"
    description = (
        "Observes incoming and active kitchen orders, evaluates age, preparation duration, "
        "channel urgency, and guest tier to greedily schedule the next order to prepare."
    )
    algorithm = "Greedy Priority Scheduling"

    def __init__(self) -> None:
        self.scheduler = GreedyOrderScheduler()

    def run(self, snapshot: RestaurantSnapshot, context: Dict[str, Any] | None = None) -> Dict[str, Any]:
        started = time.perf_counter()
        executed_at = datetime.now().isoformat(timespec="seconds")
        logger.info("OrderManagementAgent started: analyzing %d orders", len(snapshot.orders))

        try:
            result = self.scheduler.score_orders(
                orders=snapshot.orders,
                menu_items=snapshot.menu_items,
                customers=snapshot.customers,
            )

            ranked = result["ranked_orders"]
            top_order = result["recommended_next_order"]
            proposed_actions: List[ProposedAction] = []

            if top_order is not None:
                if top_order["status"] == "Pending":
                    decision = (
                        f"Prioritize {top_order['order_number']} ({top_order['order_type']}, "
                        f"score {top_order['priority_score']}) as next dish to fire."
                    )
                    reasoning = (
                        f"Waiting {top_order['age_mins']}m with {top_order['estimated_prep_mins']}m "
                        f"estimated prep (urgency ratio {top_order['urgency_ratio']}x, tier {top_order['priority_tier']})."
                    )
                    proposed_actions.append(
                        ProposedAction(
                            action_key=f"order_fire_{top_order['order_id']}_{top_order['status']}",
                            agent_id=self.agent_id,
                            agent_name=self.agent_name,
                            action_type="ADVANCE_ORDER_STATUS",
                            title=f"Start Preparing {top_order['order_number']}",
                            input_summary={
                                "order_id": top_order["order_id"],
                                "order_number": top_order["order_number"],
                                "age_mins": top_order["age_mins"],
                                "estimated_prep_mins": top_order["estimated_prep_mins"],
                                "priority_score": top_order["priority_score"],
                            },
                            algorithm_used=self.algorithm,
                            decision=decision,
                            reasoning=reasoning,
                            proposed_payload={
                                "order_id": top_order["order_id"],
                                "target_status": "Preparing",
                            },
                            confidence=0.92,
                        )
                    )
                else:
                    decision = (
                        f"Expedite {top_order['order_number']} ({top_order['status']}, "
                        f"score {top_order['priority_score']}) at the kitchen pass."
                    )
                    reasoning = (
                        f"All {result['active_order_count']} active tickets are already Preparing; "
                        f"{top_order['order_number']} has highest urgency ({top_order['age_mins']}m elapsed)."
                    )
                    proposed_actions.append(
                        ProposedAction(
                            action_key=f"order_serve_{top_order['order_id']}_{top_order['status']}",
                            agent_id=self.agent_id,
                            agent_name=self.agent_name,
                            action_type="ADVANCE_ORDER_STATUS",
                            title=f"Mark {top_order['order_number']} Served",
                            input_summary={
                                "order_id": top_order["order_id"],
                                "order_number": top_order["order_number"],
                                "age_mins": top_order["age_mins"],
                                "priority_score": top_order["priority_score"],
                            },
                            algorithm_used=self.algorithm,
                            decision=decision,
                            reasoning=reasoning,
                            proposed_payload={
                                "order_id": top_order["order_id"],
                                "target_status": "Served",
                            },
                            confidence=0.84,
                        )
                    )
            else:
                decision = "Kitchen queue is clear — no active Pending or Preparing orders."
                reasoning = "Zero active orders require kitchen scheduling."

            elapsed_ms = round((time.perf_counter() - started) * 1000, 2)
            telemetry = AgentTelemetry(
                agent_id=self.agent_id,
                agent_name=self.agent_name,
                description=self.description,
                algorithm=self.algorithm,
                status=AgentStatus.COMPLETED,
                current_task="Greedy priority ranking complete",
                input_summary={
                    "total_orders": len(snapshot.orders),
                    "active_orders": result["active_order_count"],
                    "pending_orders": result["pending_count"],
                },
                decision=decision,
                output_summary={
                    "top_priority_order": top_order["order_number"] if top_order else None,
                    "top_priority_score": top_order["priority_score"] if top_order else 0,
                    "ranked_count": len(ranked),
                },
                reasoning=reasoning,
                execution_ms=elapsed_ms,
                executed_at=executed_at,
            )
            logger.info("OrderManagementAgent finished in %.2fms: %s", elapsed_ms, decision)
            return {
                "telemetry": telemetry,
                "intelligence": result,
                "proposed_actions": proposed_actions,
            }
        except Exception as exc:
            elapsed_ms = round((time.perf_counter() - started) * 1000, 2)
            logger.exception("OrderManagementAgent failed")
            return {
                "telemetry": AgentTelemetry(
                    agent_id=self.agent_id,
                    agent_name=self.agent_name,
                    description=self.description,
                    algorithm=self.algorithm,
                    status=AgentStatus.FAILED,
                    current_task="Execution failed",
                    execution_ms=elapsed_ms,
                    executed_at=executed_at,
                    error=str(exc),
                ),
                "intelligence": {"ranked_orders": [], "recommended_next_order": None},
                "proposed_actions": [],
            }
