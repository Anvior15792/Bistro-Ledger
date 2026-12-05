"""Order Intelligence & Authorized Order Status Tools (MySQL parameterized)."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, List, Optional
import uuid

from database import DatabaseUnavailableError, db
from schemas import PendingConfirmation

ALLOWED_ORDER_STATUSES = {"Pending", "Preparing", "Served", "Completed", "Cancelled"}


def get_recent_orders(status_filter: Optional[str] = None, limit: int = 20) -> Dict[str, Any]:
    """Retrieve recent restaurant orders with customer, table, and itemized details."""
    safe_limit = max(1, min(int(limit or 20), 50))
    try:
        if status_filter and status_filter in ALLOWED_ORDER_STATUSES:
            orders = db.query_all(
                """
                SELECT o.order_id, o.order_number, o.order_type, o.status,
                       o.subtotal, o.tax_amount, o.discount_amount, o.total_amount,
                       o.notes, o.created_at, o.updated_at,
                       COALESCE(c.full_name, 'Walk-In Guest') AS customer_name,
                       t.table_number
                FROM orders o
                LEFT JOIN customers c ON c.customer_id = o.customer_id
                LEFT JOIN dining_tables t ON t.table_id = o.table_id
                WHERE o.status = %s
                ORDER BY o.created_at DESC, o.order_id DESC
                LIMIT %s
                """,
                (status_filter, safe_limit),
            )
        else:
            orders = db.query_all(
                """
                SELECT o.order_id, o.order_number, o.order_type, o.status,
                       o.subtotal, o.tax_amount, o.discount_amount, o.total_amount,
                       o.notes, o.created_at, o.updated_at,
                       COALESCE(c.full_name, 'Walk-In Guest') AS customer_name,
                       t.table_number
                FROM orders o
                LEFT JOIN customers c ON c.customer_id = o.customer_id
                LEFT JOIN dining_tables t ON t.table_id = o.table_id
                ORDER BY o.created_at DESC, o.order_id DESC
                LIMIT %s
                """,
                (safe_limit,),
            )

        if orders:
            order_ids = [int(o["order_id"]) for o in orders]
            placeholders = ", ".join(["%s"] * len(order_ids))
            items = db.query_all(
                f"""
                SELECT oi.order_id, oi.quantity, oi.unit_price, oi.line_total,
                       oi.special_note, m.name AS dish_name, m.category
                FROM order_items oi
                INNER JOIN menu_items m ON m.item_id = oi.item_id
                WHERE oi.order_id IN ({placeholders})
                """,
                tuple(order_ids),
            )
            items_by_order: Dict[int, List[Dict[str, Any]]] = {}
            for it in items:
                items_by_order.setdefault(int(it["order_id"]), []).append(it)
            for o in orders:
                o["items"] = items_by_order.get(int(o["order_id"]), [])

        return {"count": len(orders), "orders": orders}
    except DatabaseUnavailableError as exc:
        return {"error": str(exc), "mysql_connected": False}


def analyze_order_performance(target_date: Optional[str] = None) -> Dict[str, Any]:
    """Summarize daily order performance, status breakdown, and unusual patterns."""
    try:
        date_expr = "%s" if target_date else "CURDATE()"
        params = (target_date,) if target_date else ()

        status_rows = db.query_all(
            f"""
            SELECT status, COUNT(*) AS order_count,
                   COALESCE(SUM(total_amount), 0) AS total_value
            FROM orders
            WHERE DATE(created_at) = {date_expr}
            GROUP BY status
            """,
            params,
        )

        channel_rows = db.query_all(
            f"""
            SELECT order_type, COUNT(*) AS order_count,
                   COALESCE(SUM(total_amount), 0) AS total_value
            FROM orders
            WHERE DATE(created_at) = {date_expr} AND status != 'Cancelled'
            GROUP BY order_type
            """,
            params,
        )

        stale_pending = db.query_all(
            """
            SELECT order_id, order_number, order_type, status, total_amount, created_at,
                   TIMESTAMPDIFF(MINUTE, created_at, NOW()) AS age_minutes
            FROM orders
            WHERE status IN ('Pending', 'Preparing')
              AND TIMESTAMPDIFF(MINUTE, created_at, NOW()) >= 20
            ORDER BY created_at ASC
            """
        )

        cancelled_orders = db.query_all(
            f"""
            SELECT order_number, order_type, total_amount, notes, created_at
            FROM orders
            WHERE DATE(created_at) = {date_expr} AND status = 'Cancelled'
            ORDER BY created_at DESC
            """,
            params,
        )

        return {
            "date": target_date or "today",
            "status_breakdown": status_rows,
            "channel_breakdown": channel_rows,
            "unusual_patterns": {
                "delayed_active_orders_over_20m": stale_pending,
                "cancelled_orders": cancelled_orders,
            },
        }
    except DatabaseUnavailableError as exc:
        return {"error": str(exc), "mysql_connected": False}


def propose_order_status_update(
    order_number: str,
    target_status: str,
    reason: str = "",
) -> Dict[str, Any]:
    """Validate order and create a pending confirmation proposal (no DB write yet)."""
    clean_num = order_number.strip().upper()
    if target_status not in ALLOWED_ORDER_STATUSES:
        return {"error": f"Invalid target_status '{target_status}'. Allowed: {sorted(ALLOWED_ORDER_STATUSES)}"}

    try:
        existing = db.query_one(
            """
            SELECT order_id, order_number, status, order_type, total_amount
            FROM orders
            WHERE order_number = %s
            """,
            (clean_num,),
        )
        if not existing:
            return {"error": f"Order '{clean_num}' was not found in MySQL."}
        if existing["status"] == target_status:
            return {"message": f"Order {clean_num} is already in status '{target_status}'."}

        conf_id = f"CONF-ORD-{uuid.uuid4().hex[:8].upper()}"
        confirmation = PendingConfirmation(
            confirmation_id=conf_id,
            action_type="UPDATE_ORDER_STATUS",
            title=f"Update {clean_num} Status: {existing['status']} → {target_status}",
            description=reason or f"Change order {clean_num} status from {existing['status']} to {target_status}.",
            target_table="orders",
            current_value={
                "order_id": existing["order_id"],
                "order_number": existing["order_number"],
                "status": existing["status"],
            },
            proposed_value={
                "order_id": existing["order_id"],
                "order_number": existing["order_number"],
                "status": target_status,
            },
            status="Pending",
            created_at=datetime.now().isoformat(timespec="seconds"),
        )
        return {
            "requires_confirmation": True,
            "confirmation": confirmation.model_dump(),
            "instruction": "Inform the user of the current order status and ask them to click Confirm & Execute to apply the update.",
        }
    except DatabaseUnavailableError as exc:
        return {"error": str(exc), "mysql_connected": False}


def execute_confirmed_order_status_update(order_id: int, target_status: str) -> Dict[str, Any]:
    """Execute authorized order status update inside a MySQL transaction and verify."""
    if target_status not in ALLOWED_ORDER_STATUSES:
        raise ValueError(f"Unsupported order status: {target_status}")

    verified = db.execute_in_transaction(
        write_sql="UPDATE orders SET status = %s, updated_at = CURRENT_TIMESTAMP WHERE order_id = %s",
        write_params=(target_status, int(order_id)),
        verify_sql="SELECT order_id, order_number, status, updated_at FROM orders WHERE order_id = %s",
        verify_params=(int(order_id),),
    )
    if not verified:
        raise RuntimeError(f"Order ID {order_id} not found after update.")
    return verified
