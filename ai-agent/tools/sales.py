"""Sales Intelligence Tools (daily, weekly, monthly, period comparisons)."""

from __future__ import annotations

from typing import Any, Dict, Optional

from database import DatabaseUnavailableError, db


def _period_where_clause(period: str) -> str:
    p = (period or "today").lower().strip()
    if p == "yesterday":
        return "DATE(o.created_at) = DATE_SUB(CURDATE(), INTERVAL 1 DAY)"
    if p == "week":
        return "o.created_at >= DATE_SUB(CURDATE(), INTERVAL 7 DAY)"
    if p == "month":
        return "o.created_at >= DATE_SUB(CURDATE(), INTERVAL 30 DAY)"
    if p == "all":
        return "1=1"
    return "DATE(o.created_at) = CURDATE()"


def analyze_sales_period(period: str = "today") -> Dict[str, Any]:
    """Analyze sales revenue, order count, average order value, and best-selling dishes."""
    where_sql = _period_where_clause(period)
    try:
        summary = db.query_one(
            f"""
            SELECT COUNT(*) AS total_orders,
                   COALESCE(SUM(CASE WHEN o.status != 'Cancelled' THEN 1 ELSE 0 END), 0) AS valid_orders,
                   COALESCE(SUM(CASE WHEN o.status = 'Cancelled' THEN 1 ELSE 0 END), 0) AS cancelled_orders,
                   COALESCE(SUM(CASE WHEN o.status != 'Cancelled' THEN o.total_amount ELSE 0 END), 0) AS total_revenue,
                   COALESCE(AVG(CASE WHEN o.status != 'Cancelled' THEN o.total_amount END), 0) AS average_order_value
            FROM orders o
            WHERE {where_sql}
            """
        ) or {}

        payments_summary = db.query_one(
            f"""
            SELECT COUNT(p.payment_id) AS paid_orders,
                   COALESCE(SUM(p.amount_paid), 0) AS collected_amount,
                   COALESCE(SUM(p.tip_amount), 0) AS tips_collected
            FROM orders o
            INNER JOIN payments p ON p.order_id = o.order_id AND p.payment_status = 'Paid'
            WHERE {where_sql}
            """
        ) or {}

        top_dishes = db.query_all(
            f"""
            SELECT m.item_id, m.name, m.category, m.price,
                   SUM(oi.quantity) AS units_sold,
                   COUNT(DISTINCT o.order_id) AS order_count,
                   COALESCE(SUM(oi.line_total), 0) AS dish_revenue
            FROM order_items oi
            INNER JOIN orders o ON o.order_id = oi.order_id
            INNER JOIN menu_items m ON m.item_id = oi.item_id
            WHERE {where_sql} AND o.status != 'Cancelled'
            GROUP BY m.item_id, m.name, m.category, m.price
            ORDER BY units_sold DESC, dish_revenue DESC
            LIMIT 10
            """
        )

        return {
            "period": period,
            "summary": summary,
            "payments": payments_summary,
            "top_selling_dishes": top_dishes,
        }
    except DatabaseUnavailableError as exc:
        return {"error": str(exc), "mysql_connected": False}


def compare_sales_periods(
    primary_period: str = "today",
    comparison_period: str = "yesterday",
) -> Dict[str, Any]:
    """Compare two sales periods (e.g. today vs yesterday) to identify revenue and order drivers."""
    try:
        primary = analyze_sales_period(primary_period)
        if "error" in primary:
            return primary
        comparison = analyze_sales_period(comparison_period)
        if "error" in comparison:
            return comparison

        p_sum = primary["summary"]
        c_sum = comparison["summary"]
        rev_delta = round(float(p_sum.get("total_revenue") or 0) - float(c_sum.get("total_revenue") or 0), 2)
        orders_delta = int(p_sum.get("valid_orders") or 0) - int(c_sum.get("valid_orders") or 0)
        aov_delta = round(
            float(p_sum.get("average_order_value") or 0) - float(c_sum.get("average_order_value") or 0),
            2,
        )

        return {
            "primary_period": primary_period,
            "comparison_period": comparison_period,
            "primary_metrics": p_sum,
            "comparison_metrics": c_sum,
            "deltas": {
                "revenue_delta": rev_delta,
                "valid_orders_delta": orders_delta,
                "aov_delta": aov_delta,
                "cancelled_orders_primary": int(p_sum.get("cancelled_orders") or 0),
                "cancelled_orders_comparison": int(c_sum.get("cancelled_orders") or 0),
            },
            "primary_top_dishes": primary["top_selling_dishes"][:5],
            "comparison_top_dishes": comparison["top_selling_dishes"][:5],
        }
    except DatabaseUnavailableError as exc:
        return {"error": str(exc), "mysql_connected": False}
