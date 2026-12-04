"""Agent 4: Menu Recommendation Agent using Content-Based Filtering."""

from __future__ import annotations

import logging
import time
from datetime import datetime
from typing import Any, Dict, List

from algorithms.recommendation_algorithm import MenuRecommender
from models.schemas import AgentStatus, AgentTelemetry, ProposedAction, RestaurantSnapshot

logger = logging.getLogger("bistro_ai.recommendation_agent")


class MenuRecommendationAgent:
    """Generates personalized & complementary dish recommendations with explanations."""

    agent_id = "recommendation_agent"
    agent_name = "Menu Recommendation Agent"
    description = (
        "Computes TF-IDF content similarity and order co-occurrence matrices to recommend "
        "complementary menu items and personalized guest pairings."
    )
    algorithm = "Content-Based Filtering (TF-IDF + Co-occurrence)"

    def __init__(self) -> None:
        self.recommender = MenuRecommender()

    def run(self, snapshot: RestaurantSnapshot, context: Dict[str, Any] | None = None) -> Dict[str, Any]:
        started = time.perf_counter()
        executed_at = datetime.now().isoformat(timespec="seconds")
        ctx = context or {}
        customer_id = ctx.get("customer_id")
        if customer_id is not None:
            customer_id = int(customer_id)

        logger.info("MenuRecommendationAgent started (customer_id=%s)", customer_id)

        try:
            result = self.recommender.recommend(
                menu_items=snapshot.menu_items,
                orders=snapshot.orders,
                customers=snapshot.customers,
                customer_id=customer_id,
                top_k=5,
            )

            recs = result["recommendations"]
            pairings = result["complementary_pairings"]
            proposed_actions: List[ProposedAction] = []

            if pairings:
                top_pair = pairings[0]
                decision = (
                    f"Promote pairing: {top_pair['primary_name']} + {top_pair['paired_name']} "
                    f"(${top_pair['bundle_price']:.2f})."
                )
                reasoning = top_pair["reason"]
                proposed_actions.append(
                    ProposedAction(
                        action_key=f"rec_pair_{top_pair['primary_item_id']}_{top_pair['paired_item_id']}",
                        agent_id=self.agent_id,
                        agent_name=self.agent_name,
                        action_type="ACTIVATE_COMBO_RECOMMENDATION",
                        title=f"Approve Staff Upsell Pairing: {top_pair['primary_name']} + {top_pair['paired_name']}",
                        input_summary={
                            "primary_item": top_pair["primary_name"],
                            "paired_item": top_pair["paired_name"],
                            "co_occurrence_count": top_pair["co_occurrence_count"],
                            "bundle_price": top_pair["bundle_price"],
                        },
                        algorithm_used=self.algorithm,
                        decision=decision,
                        reasoning=reasoning,
                        proposed_payload={
                            "primary_item_id": top_pair["primary_item_id"],
                            "paired_item_id": top_pair["paired_item_id"],
                            "primary_name": top_pair["primary_name"],
                            "paired_name": top_pair["paired_name"],
                            "bundle_price": top_pair["bundle_price"],
                        },
                        confidence=0.88,
                    )
                )
            elif recs:
                top_rec = recs[0]
                decision = f"Feature {top_rec['name']} (${top_rec['price']:.2f}) to guests."
                reasoning = top_rec["reason"]
            else:
                decision = "No active menu recommendations available."
                reasoning = "Insufficient available menu catalog items."

            elapsed_ms = round((time.perf_counter() - started) * 1000, 2)
            telemetry = AgentTelemetry(
                agent_id=self.agent_id,
                agent_name=self.agent_name,
                description=self.description,
                algorithm=self.algorithm,
                status=AgentStatus.COMPLETED,
                current_task="Content-based recommendation complete",
                input_summary={
                    "available_dishes": len([m for m in snapshot.menu_items if m.get("is_available")]),
                    "orders_scanned": len(snapshot.orders),
                    "customer_id": customer_id,
                },
                decision=decision,
                output_summary={
                    "mode": result["mode"],
                    "recommendations_count": len(recs),
                    "pairings_count": len(pairings),
                },
                reasoning=reasoning,
                execution_ms=elapsed_ms,
                executed_at=executed_at,
            )
            logger.info("MenuRecommendationAgent finished in %.2fms: %s", elapsed_ms, decision)
            return {
                "telemetry": telemetry,
                "intelligence": result,
                "proposed_actions": proposed_actions,
            }
        except Exception as exc:
            elapsed_ms = round((time.perf_counter() - started) * 1000, 2)
            logger.exception("MenuRecommendationAgent failed")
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
                "intelligence": {"recommendations": [], "complementary_pairings": []},
                "proposed_actions": [],
            }
