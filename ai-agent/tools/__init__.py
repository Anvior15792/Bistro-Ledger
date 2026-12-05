"""Tool registry exposing OpenAI tool definitions and dispatchers for Nemotron."""

from __future__ import annotations

from datetime import datetime
import json
from typing import Any, Dict, List

from schemas import PendingConfirmation
from .inventory import (
    check_inventory,
    execute_confirmed_inventory_update,
    get_low_stock_restock_plan,
    propose_inventory_update,
)
from .orders import (
    analyze_order_performance,
    execute_confirmed_order_status_update,
    get_recent_orders,
    propose_order_status_update,
)
from .recommendations import get_inventory_aware_recommendations
from .sales import analyze_sales_period, compare_sales_periods

OPENAI_TOOL_DEFINITIONS: List[Dict[str, Any]] = [
    {
        "type": "function",
        "function": {
            "name": "get_recent_orders",
            "description": "Retrieve recent restaurant orders from MySQL, optionally filtered by status (Pending, Preparing, Served, Completed, Cancelled).",
            "parameters": {
                "type": "object",
                "properties": {
                    "status_filter": {
                        "type": "string",
                        "enum": ["Pending", "Preparing", "Served", "Completed", "Cancelled"],
                    },
                    "limit": {"type": "integer", "minimum": 1, "maximum": 50},
                },
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "analyze_order_performance",
            "description": "Analyze daily order status counts, channel breakdown, delayed active orders (>20m), and cancelled orders.",
            "parameters": {
                "type": "object",
                "properties": {
                    "target_date": {
                        "type": "string",
                        "description": "Optional YYYY-MM-DD date; defaults to today.",
                    },
                },
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "check_inventory",
            "description": "Check ingredient stock levels in MySQL, identify low-stock ingredients, and list affected dishes.",
            "parameters": {
                "type": "object",
                "properties": {
                    "ingredient_name": {
                        "type": "string",
                        "description": "Optional ingredient name filter (e.g. 'Tomatoes'). Omit to inspect all ingredients.",
                    },
                },
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_low_stock_restock_plan",
            "description": "Detect ingredients at risk of running out, calculate recommended restocking quantities, and identify affected dishes.",
            "parameters": {"type": "object", "properties": {}},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "analyze_sales_period",
            "description": "Calculate revenue, order count, average order value (AOV), and top-selling dishes for today, yesterday, week, month, or all.",
            "parameters": {
                "type": "object",
                "properties": {
                    "period": {
                        "type": "string",
                        "enum": ["today", "yesterday", "week", "month", "all"],
                    },
                },
                "required": ["period"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "compare_sales_periods",
            "description": "Compare two sales periods (defaults to today vs yesterday) to explain revenue, order volume, AOV, and dish sales differences.",
            "parameters": {
                "type": "object",
                "properties": {
                    "primary_period": {"type": "string", "enum": ["today", "yesterday", "week", "month"]},
                    "comparison_period": {"type": "string", "enum": ["today", "yesterday", "week", "month"]},
                },
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_inventory_aware_recommendations",
            "description": "Recommend dishes with healthy stock, flag dishes impacted by low-stock ingredients, and highlight underperforming menu items for promotions.",
            "parameters": {"type": "object", "properties": {}},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "propose_inventory_update",
            "description": "Prepare an authorized inventory quantity update proposal for an ingredient. Requires explicit user confirmation before writing to MySQL.",
            "parameters": {
                "type": "object",
                "properties": {
                    "ingredient_name": {"type": "string"},
                    "new_quantity": {"type": "number", "description": "Exact target quantity to set."},
                    "delta": {"type": "number", "description": "Amount to add or subtract from current stock."},
                    "reason": {"type": "string"},
                },
                "required": ["ingredient_name"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "propose_order_status_update",
            "description": "Prepare an authorized order status transition proposal (e.g. Pending -> Preparing). Requires explicit user confirmation before writing to MySQL.",
            "parameters": {
                "type": "object",
                "properties": {
                    "order_number": {"type": "string", "description": "Order number such as ORD-1008."},
                    "target_status": {
                        "type": "string",
                        "enum": ["Pending", "Preparing", "Served", "Completed", "Cancelled"],
                    },
                    "reason": {"type": "string"},
                },
                "required": ["order_number", "target_status"],
            },
        },
    },
]


def dispatch_tool(
    tool_name: str,
    arguments_json: str,
    confirmation_store: Dict[str, PendingConfirmation],
) -> Dict[str, Any]:
    """Parse tool arguments safely, execute the tool, and register any confirmation proposal."""
    try:
        args = json.loads(arguments_json) if arguments_json else {}
    except json.JSONDecodeError:
        return {"error": "Invalid JSON tool arguments supplied."}

    if not isinstance(args, dict):
        return {"error": "Tool arguments must be a JSON object."}

    if tool_name == "get_recent_orders":
        return get_recent_orders(
            status_filter=args.get("status_filter"),
            limit=int(args.get("limit") or 20),
        )
    if tool_name == "analyze_order_performance":
        return analyze_order_performance(target_date=args.get("target_date"))
    if tool_name == "check_inventory":
        return check_inventory(ingredient_name=args.get("ingredient_name"))
    if tool_name == "get_low_stock_restock_plan":
        return get_low_stock_restock_plan()
    if tool_name == "analyze_sales_period":
        return analyze_sales_period(period=str(args.get("period") or "today"))
    if tool_name == "compare_sales_periods":
        return compare_sales_periods(
            primary_period=str(args.get("primary_period") or "today"),
            comparison_period=str(args.get("comparison_period") or "yesterday"),
        )
    if tool_name == "get_inventory_aware_recommendations":
        return get_inventory_aware_recommendations()
    if tool_name == "propose_inventory_update":
        res = propose_inventory_update(
            ingredient_name=str(args.get("ingredient_name") or ""),
            new_quantity=args.get("new_quantity"),
            delta=args.get("delta"),
            reason=str(args.get("reason") or ""),
        )
        if res.get("requires_confirmation") and isinstance(res.get("confirmation"), dict):
            conf = PendingConfirmation(**res["confirmation"])
            confirmation_store[conf.confirmation_id] = conf
        return res
    if tool_name == "propose_order_status_update":
        res = propose_order_status_update(
            order_number=str(args.get("order_number") or ""),
            target_status=str(args.get("target_status") or ""),
            reason=str(args.get("reason") or ""),
        )
        if res.get("requires_confirmation") and isinstance(res.get("confirmation"), dict):
            conf = PendingConfirmation(**res["confirmation"])
            confirmation_store[conf.confirmation_id] = conf
        return res

    return {"error": f"Unknown tool '{tool_name}'."}


def execute_confirmed_action(confirmation: PendingConfirmation) -> Dict[str, Any]:
    """Execute an approved confirmation proposal inside a MySQL transaction."""
    if confirmation.action_type == "UPDATE_INVENTORY_QUANTITY":
        verified = execute_confirmed_inventory_update(
            ingredient_id=int(confirmation.proposed_value["ingredient_id"]),
            new_quantity=float(confirmation.proposed_value["quantity_available"]),
        )
        confirmation.status = "Approved"
        confirmation.executed_at = datetime.now().isoformat(timespec="seconds")
        confirmation.verified_value = verified
        return verified

    if confirmation.action_type == "UPDATE_ORDER_STATUS":
        verified = execute_confirmed_order_status_update(
            order_id=int(confirmation.proposed_value["order_id"]),
            target_status=str(confirmation.proposed_value["status"]),
        )
        confirmation.status = "Approved"
        confirmation.executed_at = datetime.now().isoformat(timespec="seconds")
        confirmation.verified_value = verified
        return verified

    raise ValueError(f"Unsupported confirmation action_type: {confirmation.action_type}")
