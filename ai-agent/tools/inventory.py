"""Inventory Intelligence & Authorized Ingredient Stock Update Tools."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, Optional
import uuid

from database import DatabaseUnavailableError, db
from schemas import PendingConfirmation


def check_inventory(ingredient_name: Optional[str] = None) -> Dict[str, Any]:
    """Check available ingredient inventory, low-stock flags, and affected dishes."""
    try:
        if ingredient_name and ingredient_name.strip():
            pattern = f"%{ingredient_name.strip()}%"
            rows = db.query_all(
                """
                SELECT i.ingredient_id, i.name, i.unit, i.quantity_available,
                       i.reorder_level, i.recommended_restock_qty, i.supplier_name, i.updated_at,
                       GROUP_CONCAT(DISTINCT m.name ORDER BY m.name SEPARATOR ', ') AS affected_dishes
                FROM ingredients i
                LEFT JOIN menu_item_ingredients mii ON mii.ingredient_id = i.ingredient_id
                LEFT JOIN menu_items m ON m.item_id = mii.item_id
                WHERE LOWER(i.name) LIKE LOWER(%s)
                GROUP BY i.ingredient_id
                ORDER BY i.quantity_available ASC
                """,
                (pattern,),
            )
        else:
            rows = db.query_all(
                """
                SELECT i.ingredient_id, i.name, i.unit, i.quantity_available,
                       i.reorder_level, i.recommended_restock_qty, i.supplier_name, i.updated_at,
                       GROUP_CONCAT(DISTINCT m.name ORDER BY m.name SEPARATOR ', ') AS affected_dishes
                FROM ingredients i
                LEFT JOIN menu_item_ingredients mii ON mii.ingredient_id = i.ingredient_id
                LEFT JOIN menu_items m ON m.item_id = mii.item_id
                GROUP BY i.ingredient_id
                ORDER BY (i.quantity_available - i.reorder_level) ASC, i.name ASC
                """
            )

        low_stock = []
        healthy = []
        for r in rows:
            qty = float(r["quantity_available"])
            reorder = float(r["reorder_level"])
            if qty <= 0:
                r["stock_status"] = "Out of Stock"
                low_stock.append(r)
            elif qty <= reorder:
                r["stock_status"] = "Low Stock"
                low_stock.append(r)
            elif qty <= reorder * 1.25:
                r["stock_status"] = "Watch"
                healthy.append(r)
            else:
                r["stock_status"] = "In Stock"
                healthy.append(r)

        return {
            "total_ingredients": len(rows),
            "low_stock_count": len(low_stock),
            "low_stock_ingredients": low_stock,
            "all_ingredients": rows,
        }
    except DatabaseUnavailableError as exc:
        return {"error": str(exc), "mysql_connected": False}


def get_low_stock_restock_plan() -> Dict[str, Any]:
    """Identify low-stock/at-risk ingredients, recommend restock qty, and flag affected dishes."""
    try:
        rows = db.query_all(
            """
            SELECT i.ingredient_id, i.name, i.unit, i.quantity_available,
                   i.reorder_level, i.recommended_restock_qty, i.supplier_name,
                   COALESCE(SUM(oi.quantity * mii.qty_per_serving), 0) AS recent_estimated_usage,
                   GROUP_CONCAT(DISTINCT m.name ORDER BY m.name SEPARATOR ', ') AS affected_dishes
            FROM ingredients i
            LEFT JOIN menu_item_ingredients mii ON mii.ingredient_id = i.ingredient_id
            LEFT JOIN menu_items m ON m.item_id = mii.item_id
            LEFT JOIN order_items oi ON oi.item_id = m.item_id
            LEFT JOIN orders o ON o.order_id = oi.order_id AND o.status != 'Cancelled'
            GROUP BY i.ingredient_id
            HAVING i.quantity_available <= i.reorder_level * 1.25
            ORDER BY (i.quantity_available - i.reorder_level) ASC
            """
        )

        recommendations = []
        for r in rows:
            qty = float(r["quantity_available"])
            reorder = float(r["reorder_level"])
            base_restock = float(r["recommended_restock_qty"])
            usage = float(r.get("recent_estimated_usage") or 0.0)
            suggested_order_qty = round(max(base_restock, (reorder * 2.0 - qty) + usage * 0.5), 2)
            r["suggested_restock_qty"] = suggested_order_qty
            r["urgency"] = "Critical" if qty <= reorder * 0.5 else ("Low" if qty <= reorder else "Watch")
            recommendations.append(r)

        return {
            "at_risk_count": len(recommendations),
            "restock_recommendations": recommendations,
        }
    except DatabaseUnavailableError as exc:
        return {"error": str(exc), "mysql_connected": False}


def propose_inventory_update(
    ingredient_name: str,
    new_quantity: Optional[float] = None,
    delta: Optional[float] = None,
    reason: str = "",
) -> Dict[str, Any]:
    """Look up current ingredient quantity and request explicit user confirmation before writing."""
    clean_name = ingredient_name.strip()
    if not clean_name:
        return {"error": "ingredient_name is required."}

    try:
        item = db.query_one(
            """
            SELECT ingredient_id, name, unit, quantity_available, reorder_level, supplier_name
            FROM ingredients
            WHERE LOWER(name) LIKE LOWER(%s)
            ORDER BY CASE WHEN LOWER(name) = LOWER(%s) THEN 0 ELSE 1 END, ingredient_id ASC
            LIMIT 1
            """,
            (f"%{clean_name}%", clean_name),
        )
        if not item:
            return {"error": f"Ingredient '{clean_name}' was not found in MySQL inventory."}

        current_qty = float(item["quantity_available"])
        if new_quantity is not None:
            target_qty = round(float(new_quantity), 2)
        elif delta is not None:
            target_qty = round(current_qty + float(delta), 2)
        else:
            return {
                "needs_quantity_clarification": True,
                "current_inventory": item,
                "message": (
                    f"Current stock for {item['name']} is {current_qty} {item['unit']} "
                    f"(reorder level {item['reorder_level']} {item['unit']}). "
                    "Please specify the exact new quantity or amount to add."
                ),
            }

        if target_qty < 0:
            return {"error": f"Resulting quantity ({target_qty}) cannot be negative."}

        conf_id = f"CONF-INV-{uuid.uuid4().hex[:8].upper()}"
        confirmation = PendingConfirmation(
            confirmation_id=conf_id,
            action_type="UPDATE_INVENTORY_QUANTITY",
            title=f"Update {item['name']} Stock: {current_qty} → {target_qty} {item['unit']}",
            description=reason or f"Set {item['name']} quantity_available from {current_qty} to {target_qty} {item['unit']}.",
            target_table="ingredients",
            current_value={
                "ingredient_id": item["ingredient_id"],
                "name": item["name"],
                "quantity_available": current_qty,
                "unit": item["unit"],
            },
            proposed_value={
                "ingredient_id": item["ingredient_id"],
                "name": item["name"],
                "quantity_available": target_qty,
                "unit": item["unit"],
            },
            status="Pending",
            created_at=datetime.now().isoformat(timespec="seconds"),
        )
        return {
            "requires_confirmation": True,
            "confirmation": confirmation.model_dump(),
            "instruction": "Show the current and proposed stock values to the user and ask them to click Confirm & Execute.",
        }
    except DatabaseUnavailableError as exc:
        return {"error": str(exc), "mysql_connected": False}


def execute_confirmed_inventory_update(ingredient_id: int, new_quantity: float) -> Dict[str, Any]:
    """Execute authorized inventory update inside a MySQL transaction and verify updated row."""
    if new_quantity < 0:
        raise ValueError("Inventory quantity cannot be negative.")

    verified = db.execute_in_transaction(
        write_sql="UPDATE ingredients SET quantity_available = %s, updated_at = CURRENT_TIMESTAMP WHERE ingredient_id = %s",
        write_params=(round(float(new_quantity), 2), int(ingredient_id)),
        verify_sql="SELECT ingredient_id, name, unit, quantity_available, reorder_level, updated_at FROM ingredients WHERE ingredient_id = %s",
        verify_params=(int(ingredient_id),),
    )
    if not verified:
        raise RuntimeError(f"Ingredient ID {ingredient_id} not found after update.")
    return verified
