"""Agent 2: Table Allocation Agent using Constraint Satisfaction & Greedy Search."""

from __future__ import annotations

import logging
import time
from datetime import datetime
from typing import Any, Dict, List

from algorithms.constraint_satisfaction import TableAllocationCSP
from models.schemas import AgentStatus, AgentTelemetry, ProposedAction, RestaurantSnapshot

logger = logging.getLogger("bistro_ai.table_agent")


class TableAllocationAgent:
    """Evaluates dining table capacity, status, and reservation conflicts."""

    agent_id = "table_agent"
    agent_name = "Table Allocation Agent"
    description = (
        "Inspects floor table status, seating capacity, and reservation timelines to "
        "assign conflict-free tables with minimal unused seats."
    )
    algorithm = "Constraint Satisfaction + Greedy Best-Fit"

    def __init__(self) -> None:
        self.csp = TableAllocationCSP()

    def run(self, snapshot: RestaurantSnapshot, context: Dict[str, Any] | None = None) -> Dict[str, Any]:
        started = time.perf_counter()
        executed_at = datetime.now().isoformat(timespec="seconds")
        ctx = context or {}
        party_size = int(ctx.get("party_size") or 4)
        preferred_section = ctx.get("preferred_section")
        reservation_date = ctx.get("reservation_date")
        time_slot = ctx.get("time_slot")

        logger.info("TableAllocationAgent started for party_size=%d", party_size)

        try:
            result = self.csp.evaluate_tables(
                tables=snapshot.dining_tables,
                reservations=snapshot.reservations,
                party_size=party_size,
                reservation_date=reservation_date,
                time_slot=time_slot,
                preferred_section=preferred_section,
            )

            best = result["recommended_table"]
            seat_ready = result["seat_ready_reservations"]
            proposed_actions: List[ProposedAction] = []

            if best is not None:
                decision = (
                    f"Allocate Table {best['table_number']} ({best['section']}, "
                    f"{best['capacity']} seats) for party of {party_size}."
                )
                reasoning = (
                    f"Satisfies all hard constraints (Available, no reservation conflict within "
                    f"±90m) with {best['seat_waste']} unused seats (fit score {best['fit_score']})."
                )
                proposed_actions.append(
                    ProposedAction(
                        action_key=f"table_reserve_{best['table_id']}_p{party_size}",
                        agent_id=self.agent_id,
                        agent_name=self.agent_name,
                        action_type="UPDATE_TABLE_STATUS",
                        title=f"Hold Table {best['table_number']} ({best['section']}) for Party of {party_size}",
                        input_summary={
                            "party_size": party_size,
                            "preferred_section": preferred_section or "Any",
                            "feasible_tables": result["feasible_count"],
                            "table_number": best["table_number"],
                        },
                        algorithm_used=self.algorithm,
                        decision=decision,
                        reasoning=reasoning,
                        proposed_payload={
                            "table_id": best["table_id"],
                            "target_status": "Reserved",
                        },
                        confidence=0.9,
                    )
                )
            else:
                decision = f"No conflict-free table currently satisfies capacity >= {party_size}."
                reasoning = (
                    f"Evaluated {result['total_tables']} tables; all violated availability, "
                    "capacity, or reservation window constraints."
                )

            if seat_ready:
                resv = seat_ready[0]
                proposed_actions.append(
                    ProposedAction(
                        action_key=f"reservation_seat_{resv['reservation_id']}",
                        agent_id=self.agent_id,
                        agent_name=self.agent_name,
                        action_type="UPDATE_RESERVATION_STATUS",
                        title=f"Seat Reservation #{resv['reservation_id']} ({resv['customer_name']} → {resv['table_number']})",
                        input_summary={
                            "reservation_id": resv["reservation_id"],
                            "customer_name": resv["customer_name"],
                            "table_number": resv["table_number"],
                            "time_slot": resv["time_slot"],
                            "party_size": resv["party_size"],
                        },
                        algorithm_used=self.algorithm,
                        decision=f"Check in {resv['customer_name']} at {resv['table_number']}.",
                        reasoning=(
                            f"Confirmed reservation for {resv['party_size']} guests at "
                            f"{resv['time_slot']} on {resv['reservation_date']}."
                        ),
                        proposed_payload={
                            "reservation_id": resv["reservation_id"],
                            "target_status": "Seated",
                        },
                        confidence=0.87,
                    )
                )

            elapsed_ms = round((time.perf_counter() - started) * 1000, 2)
            telemetry = AgentTelemetry(
                agent_id=self.agent_id,
                agent_name=self.agent_name,
                description=self.description,
                algorithm=self.algorithm,
                status=AgentStatus.COMPLETED,
                current_task="Constraint satisfaction search complete",
                input_summary={
                    "total_tables": result["total_tables"],
                    "party_size": party_size,
                    "active_reservations": len(snapshot.reservations),
                },
                decision=decision,
                output_summary={
                    "recommended_table": best["table_number"] if best else None,
                    "feasible_count": result["feasible_count"],
                    "seat_ready_reservations": len(seat_ready),
                },
                reasoning=reasoning,
                execution_ms=elapsed_ms,
                executed_at=executed_at,
            )
            logger.info("TableAllocationAgent finished in %.2fms: %s", elapsed_ms, decision)
            return {
                "telemetry": telemetry,
                "intelligence": result,
                "proposed_actions": proposed_actions,
            }
        except Exception as exc:
            elapsed_ms = round((time.perf_counter() - started) * 1000, 2)
            logger.exception("TableAllocationAgent failed")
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
                "intelligence": {"recommended_table": None, "feasible_tables": []},
                "proposed_actions": [],
            }
