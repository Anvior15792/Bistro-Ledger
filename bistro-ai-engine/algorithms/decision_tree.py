"""Decision Tree demand forecasting using Pandas, NumPy, and Scikit-learn."""

from __future__ import annotations

from typing import Any, Dict, List
import numpy as np
import pandas as pd
from sklearn.metrics import mean_absolute_error, r2_score
from sklearn.tree import DecisionTreeRegressor


class DemandPredictionModel:
    """Predicts dish-level demand from historical orders using a Scikit-learn DecisionTreeRegressor.

    Strictly checks data sufficiency before training. If historical records are too sparse,
    reports the limitation explicitly instead of fabricating synthetic predictions.
    """

    MIN_HISTORICAL_ORDERS = 6
    MIN_ORDER_LINES = 10
    MIN_DISTINCT_ITEMS = 3

    CATEGORY_CODES: Dict[str, int] = {
        "Appetizers": 0,
        "Mains": 1,
        "Sides": 2,
        "Desserts": 3,
        "Beverages": 4,
    }

    def predict(
        self,
        menu_items: List[Dict[str, Any]],
        orders: List[Dict[str, Any]],
    ) -> Dict[str, Any]:
        valid_orders = [o for o in orders if o.get("status") != "Cancelled"]

        # Flatten order lines from actual historical orders
        line_rows: List[Dict[str, Any]] = []
        for idx, order in enumerate(valid_orders):
            is_recent = 1 if idx < max(1, len(valid_orders) // 2) else 0
            for line in order.get("items") or []:
                line_rows.append(
                    {
                        "order_id": int(order["order_id"]),
                        "item_id": int(line["item_id"]),
                        "quantity": int(line.get("quantity") or 1),
                        "is_recent": is_recent,
                    }
                )

        distinct_ordered_items = len({r["item_id"] for r in line_rows})
        data_sufficient = (
            len(valid_orders) >= self.MIN_HISTORICAL_ORDERS
            and len(line_rows) >= self.MIN_ORDER_LINES
            and distinct_ordered_items >= self.MIN_DISTINCT_ITEMS
            and len(menu_items) >= self.MIN_DISTINCT_ITEMS
        )

        if not data_sufficient:
            return {
                "data_sufficient": False,
                "limitation_notice": (
                    f"Insufficient historical order volume for Decision Tree training "
                    f"(found {len(valid_orders)} orders, {len(line_rows)} order lines across "
                    f"{distinct_ordered_items} dishes; requires >= {self.MIN_HISTORICAL_ORDERS} orders, "
                    f">= {self.MIN_ORDER_LINES} lines, and >= {self.MIN_DISTINCT_ITEMS} dishes)."
                ),
                "historical_orders_analyzed": len(valid_orders),
                "historical_lines_analyzed": len(line_rows),
                "model_metrics": None,
                "predictions": [],
                "high_demand_alerts": [],
            }

        lines_df = pd.DataFrame(line_rows)
        menu_df = pd.DataFrame(menu_items)

        agg = (
            lines_df.groupby("item_id", as_index=False)
            .agg(
                historical_units=("quantity", "sum"),
                order_appearances=("order_id", "nunique"),
                recent_units=("quantity", lambda s: int(s[lines_df.loc[s.index, "is_recent"] == 1].sum())),
            )
        )

        merged = menu_df.merge(agg, on="item_id", how="left")
        merged["historical_units"] = merged["historical_units"].fillna(0).astype(int)
        merged["order_appearances"] = merged["order_appearances"].fillna(0).astype(int)
        merged["recent_units"] = merged["recent_units"].fillna(0).astype(int)
        merged["category_code"] = merged["category"].map(self.CATEGORY_CODES).fillna(1).astype(int)
        merged["avg_qty_per_order"] = np.where(
            merged["order_appearances"] > 0,
            merged["historical_units"] / merged["order_appearances"],
            0.0,
        )
        merged["recent_share"] = np.where(
            merged["historical_units"] > 0,
            merged["recent_units"] / merged["historical_units"],
            0.0,
        )

        feature_cols = [
            "category_code",
            "price",
            "prep_time_mins",
            "order_appearances",
            "avg_qty_per_order",
            "recent_share",
        ]
        X = merged[feature_cols].astype(float).to_numpy()
        y = merged["historical_units"].astype(float).to_numpy()

        model = DecisionTreeRegressor(
            max_depth=4,
            min_samples_leaf=1,
            random_state=42,
        )
        model.fit(X, y)
        raw_preds = model.predict(X)

        # Next-shift projection scales tree expectation by recent momentum factor
        momentum_factor = 1.0 + 0.25 * merged["recent_share"].to_numpy()
        projected = np.round(np.maximum(raw_preds * momentum_factor, 0.0), 2)

        mae = float(round(mean_absolute_error(y, raw_preds), 3))
        r2 = float(round(r2_score(y, raw_preds), 3)) if np.var(y) > 0 else 0.0
        importances = {
            col: round(float(imp), 4)
            for col, imp in zip(feature_cols, model.feature_importances_)
        }

        nonzero_proj = projected[projected > 0]
        high_threshold = float(np.percentile(nonzero_proj, 65)) if len(nonzero_proj) > 0 else 1.0
        surge_threshold = float(np.percentile(nonzero_proj, 85)) if len(nonzero_proj) > 0 else 2.0

        predictions: List[Dict[str, Any]] = []
        high_demand_alerts: List[Dict[str, Any]] = []

        for idx, row in merged.iterrows():
            pred_val = float(projected[idx])
            hist_units = int(row["historical_units"])
            appearances = int(row["order_appearances"])
            if pred_val >= surge_threshold and hist_units > 0:
                level = "Surge"
            elif pred_val >= high_threshold and hist_units > 0:
                level = "High"
            elif hist_units > 0:
                level = "Moderate"
            else:
                level = "Low"

            item_entry = {
                "item_id": int(row["item_id"]),
                "name": str(row["name"]),
                "category": str(row["category"]),
                "is_available": bool(row.get("is_available", True)),
                "historical_units": hist_units,
                "order_appearances": appearances,
                "predicted_units_next_shift": pred_val,
                "demand_level": level,
                "confidence_note": (
                    f"Based on {hist_units} units across {appearances} orders "
                    f"(recent momentum {round(float(row['recent_share']) * 100)}%)"
                ),
            }
            predictions.append(item_entry)

            if level in ("Surge", "High"):
                high_demand_alerts.append(
                    {
                        "item_id": item_entry["item_id"],
                        "name": item_entry["name"],
                        "category": item_entry["category"],
                        "demand_level": level,
                        "predicted_units_next_shift": pred_val,
                        "historical_units": hist_units,
                        "is_available": item_entry["is_available"],
                        "alert_message": (
                            f"{item_entry['name']} projected at {pred_val:.1f} units next shift "
                            f"({level} demand; prep time {int(row['prep_time_mins'])}m)."
                        ),
                    }
                )

        predictions.sort(key=lambda x: (x["predicted_units_next_shift"], x["historical_units"]), reverse=True)
        high_demand_alerts.sort(key=lambda x: (x["predicted_units_next_shift"], x["historical_units"]), reverse=True)

        return {
            "data_sufficient": True,
            "limitation_notice": None,
            "historical_orders_analyzed": len(valid_orders),
            "historical_lines_analyzed": len(line_rows),
            "model_metrics": {
                "algorithm": "DecisionTreeRegressor (max_depth=4, min_samples_leaf=1)",
                "r2_score": r2,
                "mae": mae,
                "feature_importances": importances,
            },
            "predictions": predictions,
            "high_demand_alerts": high_demand_alerts,
        }
