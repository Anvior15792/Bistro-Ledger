"""Agent 3: Demand Prediction Agent using Scikit-learn Decision Tree."""

from __future__ import annotations

import logging
import time
from datetime import datetime
from typing import Any, Dict, List

from algorithms.decision_tree import DemandPredictionModel
from models.schemas import AgentStatus, AgentTelemetry, ProposedAction, RestaurantSnapshot

logger = logging.getLogger("bistro_ai.demand_agent")


class DemandPredictionAgent:
    """Analyzes historical orders & popularity to forecast high-demand menu items."""

    agent_id = "demand_agent"
    agent_name = "Demand Prediction Agent"
    description = (
        "Trains a Scikit-learn Decision Tree regressor on historical order lines and dish "
        "metadata to detect high-demand patterns and issue prep alerts."
    )
    algorithm = "Decision Tree Regressor (Scikit-learn)"

    def __init__(self) -> None:
        self.model = DemandPredictionModel()

    def run(self, snapshot: RestaurantSnapshot, context: Dict[str, Any] | None = None) -> Dict[str, Any]:
        started = time.perf_counter()
        executed_at = datetime.now().isoformat(timespec="seconds")
        logger.info("DemandPredictionAgent started on %d orders", len(snapshot.orders))

        try:
            result = self.model.predict(
                menu_items=snapshot.menu_items,
                orders=snapshot.orders,
            )

            proposed_actions: List[ProposedAction] = []
            if not result["data_sufficient"]:
                decision = "Insufficient historical data for Decision Tree demand forecasting."
                reasoning = str(result["limitation_notice"])
            else:
                alerts = result["high_demand_alerts"]
                metrics = result["model_metrics"] or {}
                if alerts:
                    top_alert = alerts[0]
                    decision = (
                        f"High demand predicted for {len(alerts)} menu items — top surge: "
                        f"{top_alert['name']} ({top_alert['predicted_units_next_shift']} units)."
                    )
                    reasoning = (
                        f"DecisionTreeRegressor (R²={metrics.get('r2_score')}, MAE={metrics.get('mae')}) "
                        f"trained on {result['historical_orders_analyzed']} orders / "
                        f"{result['historical_lines_analyzed']} item lines."
                    )
                    proposed_actions.append(
                        ProposedAction(
                            action_key=f"demand_prep_{top_alert['item_id']}_{top_alert['demand_level']}",
                            agent_id=self.agent_id,
                            agent_name=self.agent_name,
                            action_type="ACKNOWLEDGE_DEMAND_PREP",
                            title=f"Approve Prep Boost Alert: {top_alert['name']}",
                            input_summary={
                                "item_id": top_alert["item_id"],
                                "dish_name": top_alert["name"],
                                "historical_units": top_alert["historical_units"],
                                "predicted_units_next_shift": top_alert["predicted_units_next_shift"],
                                "demand_level": top_alert["demand_level"],
                            },
                            algorithm_used=self.algorithm,
                            decision=decision,
                            reasoning=top_alert["alert_message"],
                            proposed_payload={
                                "item_id": top_alert["item_id"],
                                "item_name": top_alert["name"],
                                "demand_level": top_alert["demand_level"],
                                "predicted_units": top_alert["predicted_units_next_shift"],
                            },
                            confidence=0.86,
                        )
                    )
                else:
                    decision = "Menu demand is balanced with no abnormal surge alerts."
                    reasoning = (
                        f"Trained on {result['historical_orders_analyzed']} orders with stable demand distribution."
                    )

            elapsed_ms = round((time.perf_counter() - started) * 1000, 2)
            telemetry = AgentTelemetry(
                agent_id=self.agent_id,
                agent_name=self.agent_name,
                description=self.description,
                algorithm=self.algorithm,
                status=AgentStatus.COMPLETED,
                current_task="Demand tree evaluation complete",
                input_summary={
                    "orders_analyzed": result["historical_orders_analyzed"],
                    "lines_analyzed": result["historical_lines_analyzed"],
                    "menu_items": len(snapshot.menu_items),
                },
                decision=decision,
                output_summary={
                    "data_sufficient": result["data_sufficient"],
                    "high_demand_alerts": len(result["high_demand_alerts"]),
                    "r2_score": (result.get("model_metrics") or {}).get("r2_score"),
                },
                reasoning=reasoning,
                execution_ms=elapsed_ms,
                executed_at=executed_at,
            )
            logger.info("DemandPredictionAgent finished in %.2fms: %s", elapsed_ms, decision)
            return {
                "telemetry": telemetry,
                "intelligence": result,
                "proposed_actions": proposed_actions,
            }
        except Exception as exc:
            elapsed_ms = round((time.perf_counter() - started) * 1000, 2)
            logger.exception("DemandPredictionAgent failed")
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
                "intelligence": {
                    "data_sufficient": False,
                    "limitation_notice": str(exc),
                    "predictions": [],
                    "high_demand_alerts": [],
                },
                "proposed_actions": [],
            }
