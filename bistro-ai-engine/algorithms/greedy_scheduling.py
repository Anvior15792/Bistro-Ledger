"""Greedy Priority Scheduling algorithm for restaurant kitchen order prioritization."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, List, Optional


class GreedyOrderScheduler:
    """Ranks active kitchen orders greedily by composite urgency & SLA priority score.

    Priority formula balances:
    - Waiting age (minutes since creation) so older orders escalate smoothly.
    - Prep-time SLA ratio (age / estimated_prep_mins) to prevent SLA breaches.
    - Weighted Shortest Processing Time (WSPT) bonus so quick dishes don't starve.
    - Service channel and customer loyalty tier weights.
    """

    CHANNEL_WEIGHTS: Dict[str, float] = {
        "Dine-In": 1.15,
        "Delivery": 1.10,
        "Takeout": 1.00,
    }

    STATUS_WEIGHTS: Dict[str, float] = {
        "Pending": 1.25,     # Needs immediate kitchen firing
        "Preparing": 1.00,   # Already active on the line
    }

    LOYALTY_BONUS: Dict[str, float] = {
        "VIP": 8.0,
        "Gold": 4.0,
        "Silver": 2.0,
        "Regular": 0.0,
    }

    def __init__(self, reference_time: Optional[datetime] = None) -> None:
        self.reference_time = reference_time

    @staticmethod
    def _parse_timestamp(raw: str) -> Optional[datetime]:
        if not raw:
            return None
        normalized = raw.strip().replace("T", " ")
        for fmt in ("%Y-%m-%d %H:%M:%S", "%Y-%m-%d %H:%M"):
            try:
                return datetime.strptime(normalized[:19], fmt)
            except ValueError:
                continue
        return None

    def score_orders(
        self,
        orders: List[Dict[str, Any]],
        menu_items: List[Dict[str, Any]],
        customers: List[Dict[str, Any]],
    ) -> Dict[str, Any]:
        now = self.reference_time or datetime.now()
        menu_prep_map = {
            int(item["item_id"]): int(item.get("prep_time_mins") or 15)
            for item in menu_items
        }
        customer_tier_map = {
            int(c["customer_id"]): str(c.get("loyalty_tier") or "Regular")
            for c in customers
        }

        active_orders = [
            o for o in orders if o.get("status") in ("Pending", "Preparing")
        ]

        scored: List[Dict[str, Any]] = []
        for order in active_orders:
            items = order.get("items") or []
            prep_times = [
                menu_prep_map.get(int(line.get("item_id", 0)), 15)
                for line in items
            ]
            # Parallel kitchen stations handle dishes concurrently, plus 2m plating per extra line
            max_prep = max(prep_times) if prep_times else 15
            item_count = sum(int(line.get("quantity") or 1) for line in items)
            estimated_prep_mins = max_prep + max(0, (item_count - 1) * 2)

            created_dt = self._parse_timestamp(str(order.get("created_at") or ""))
            if created_dt is not None:
                age_mins = max(0.0, (now - created_dt).total_seconds() / 60.0)
            else:
                age_mins = 5.0

            urgency_ratio = age_mins / max(estimated_prep_mins, 1)
            channel = str(order.get("order_type") or "Dine-In")
            status = str(order.get("status") or "Pending")
            cust_id = order.get("customer_id")
            loyalty_tier = (
                customer_tier_map.get(int(cust_id), "Regular")
                if cust_id is not None
                else "Regular"
            )

            # Composite greedy score
            age_component = min(age_mins, 120.0) * 1.8
            sla_component = min(urgency_ratio, 3.0) * 28.0
            wspt_component = 20.0 / max(estimated_prep_mins, 5) * 4.0
            tier_bonus = self.LOYALTY_BONUS.get(loyalty_tier, 0.0)

            raw_score = (age_component + sla_component + wspt_component + tier_bonus)
            multiplier = (
                self.CHANNEL_WEIGHTS.get(channel, 1.0)
                * self.STATUS_WEIGHTS.get(status, 1.0)
            )
            priority_score = round(raw_score * multiplier, 2)

            if urgency_ratio >= 1.1 or priority_score >= 65.0:
                priority_tier = "Critical"
            elif urgency_ratio >= 0.7 or priority_score >= 42.0:
                priority_tier = "High"
            else:
                priority_tier = "Normal"

            recommended_action = (
                "Fire immediately to kitchen line"
                if status == "Pending"
                else "Expedite plating & pass check"
            )

            scored.append(
                {
                    "order_id": int(order["order_id"]),
                    "order_number": str(order["order_number"]),
                    "order_type": channel,
                    "status": status,
                    "table_number": order.get("table_number"),
                    "customer_name": str(order.get("customer_name") or "Walk-In Guest"),
                    "age_mins": round(age_mins, 1),
                    "estimated_prep_mins": int(estimated_prep_mins),
                    "item_count": int(item_count),
                    "urgency_ratio": round(urgency_ratio, 2),
                    "priority_score": priority_score,
                    "priority_tier": priority_tier,
                    "recommended_action": recommended_action,
                    "loyalty_tier": loyalty_tier,
                }
            )

        # Greedy selection: sort strictly by priority_score desc, then oldest age desc
        ranked = sorted(
            scored,
            key=lambda x: (x["priority_score"], x["age_mins"]),
            reverse=True,
        )

        pending_ranked = [o for o in ranked if o["status"] == "Pending"]
        next_to_prepare = pending_ranked[0] if pending_ranked else (ranked[0] if ranked else None)

        return {
            "active_order_count": len(ranked),
            "pending_count": len(pending_ranked),
            "preparing_count": len(ranked) - len(pending_ranked),
            "ranked_orders": ranked,
            "recommended_next_order": next_to_prepare,
        }
