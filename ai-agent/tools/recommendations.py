"""Inventory-Aware Menu & Promotion Recommendation Tools."""

from __future__ import annotations

from typing import Any, Dict

from database import DatabaseUnavailableError, db


def get_inventory_aware_recommendations() -> Dict[str, Any]:
    """Recommend available dishes, identify underperformers, and suggest data-backed promotions."""
    try:
        dish_perf = db.query_all(
            """
            SELECT m.item_id, m.name, m.category, m.price, m.is_available, m.dietary_tag,
                   COALESCE(SUM(CASE WHEN o.status != 'Cancelled' THEN oi.quantity ELSE 0 END), 0) AS units_sold,
                   COALESCE(SUM(CASE WHEN o.status != 'Cancelled' THEN oi.line_total ELSE 0 END), 0) AS revenue,
                   MIN(i.quantity_available - i.reorder_level) AS min_ingredient_headroom,
                   GROUP_CONCAT(DISTINCT CASE WHEN i.quantity_available <= i.reorder_level THEN i.name END SEPARATOR ', ') AS low_stock_ingredients
            FROM menu_items m
            LEFT JOIN order_items oi ON oi.item_id = m.item_id
            LEFT JOIN orders o ON o.order_id = oi.order_id
            LEFT JOIN menu_item_ingredients mii ON mii.item_id = m.item_id
            LEFT JOIN ingredients i ON i.ingredient_id = mii.ingredient_id
            GROUP BY m.item_id
            ORDER BY units_sold DESC, m.price DESC
            """
        )

        safe_to_promote = []
        at_risk_dishes = []
        underperforming = []

        for d in dish_perf:
            units = int(d["units_sold"])
            low_ing = d.get("low_stock_ingredients")
            available = bool(d["is_available"])
            if not available or low_ing:
                at_risk_dishes.append(d)
            else:
                safe_to_promote.append(d)
            if available and units <= 2:
                underperforming.append(d)

        return {
            "recommended_dishes_with_healthy_stock": safe_to_promote[:5],
            "dishes_impacted_by_low_stock": at_risk_dishes,
            "underperforming_menu_items": underperforming[:5],
            "total_menu_items_analyzed": len(dish_perf),
        }
    except DatabaseUnavailableError as exc:
        return {"error": str(exc), "mysql_connected": False}
