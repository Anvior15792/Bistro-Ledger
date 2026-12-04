"""Constraint Satisfaction Problem (CSP) + Greedy Best-Fit for table allocation."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, List, Optional


class TableAllocationCSP:
    """Solves dining table assignment under capacity, availability, and reservation constraints.

    Hard constraints:
      1. Availability: table status must be 'Available' (no active order).
      2. Capacity: table.capacity >= party_size.
      3. Reservation conflict: no Confirmed/Seated reservation overlaps the target
         [time_slot - buffer, time_slot + buffer] window on reservation_date.

    Objective (Greedy Best-Fit):
      Minimize unused seats (capacity - party_size), then reward preferred section match.
    """

    CONFLICT_WINDOW_MINS = 90

    @staticmethod
    def _parse_slot_minutes(time_slot: str) -> Optional[int]:
        if not time_slot or ":" not in time_slot:
            return None
        try:
            parts = time_slot.strip().split(":")
            return int(parts[0]) * 60 + int(parts[1])
        except (ValueError, IndexError):
            return None

    def evaluate_tables(
        self,
        tables: List[Dict[str, Any]],
        reservations: List[Dict[str, Any]],
        party_size: int,
        reservation_date: Optional[str] = None,
        time_slot: Optional[str] = None,
        preferred_section: Optional[str] = None,
    ) -> Dict[str, Any]:
        now = datetime.now()
        target_date = reservation_date or now.strftime("%Y-%m-%d")
        target_slot = time_slot or now.strftime("%H:%M")
        target_mins = self._parse_slot_minutes(target_slot)

        active_reservations = [
            r
            for r in reservations
            if r.get("status") in ("Confirmed", "Seated")
            and str(r.get("reservation_date") or "") == target_date
        ]

        candidates: List[Dict[str, Any]] = []
        for tbl in tables:
            tbl_id = int(tbl["table_id"])
            capacity = int(tbl["capacity"])
            status = str(tbl.get("status") or "Available")
            section = str(tbl.get("section") or "Main Hall")
            active_order_id = tbl.get("active_order_id")

            violations: List[str] = []

            if status != "Available" or active_order_id is not None:
                violations.append(f"Table currently {status}")

            if capacity < party_size:
                violations.append(f"Capacity {capacity} < party size {party_size}")

            conflict_reason: Optional[str] = None
            for resv in active_reservations:
                if int(resv["table_id"]) != tbl_id:
                    continue
                resv_mins = self._parse_slot_minutes(str(resv.get("time_slot") or ""))
                if resv_mins is not None and target_mins is not None:
                    diff = abs(resv_mins - target_mins)
                    if diff < self.CONFLICT_WINDOW_MINS:
                        conflict_reason = (
                            f"Conflicts with reservation #{resv['reservation_id']} "
                            f"({resv.get('customer_name', 'Guest')} at {resv.get('time_slot')})"
                        )
                        violations.append(conflict_reason)
                        break

            is_feasible = len(violations) == 0
            seat_waste = max(0, capacity - party_size)
            section_bonus = 15.0 if (preferred_section and section == preferred_section) else 0.0
            # Higher fit_score = tighter capacity fit + preferred section
            fit_score = round(
                (100.0 - seat_waste * 14.0 + section_bonus) if is_feasible else 0.0,
                2,
            )

            candidates.append(
                {
                    "table_id": tbl_id,
                    "table_number": str(tbl["table_number"]),
                    "section": section,
                    "capacity": capacity,
                    "status": status,
                    "party_size": party_size,
                    "seat_waste": seat_waste,
                    "has_conflict": conflict_reason is not None,
                    "conflict_reason": conflict_reason or ("; ".join(violations) if violations else None),
                    "fit_score": fit_score,
                    "is_feasible": is_feasible,
                }
            )

        feasible = sorted(
            [c for c in candidates if c["is_feasible"]],
            key=lambda x: (x["fit_score"], -x["seat_waste"]),
            reverse=True,
        )
        infeasible = [c for c in candidates if not c["is_feasible"]]
        best_table = feasible[0] if feasible else None

        # Also inspect upcoming Confirmed reservations that could be seated or have capacity issues
        confirmed_upcoming = [
            r
            for r in reservations
            if r.get("status") == "Confirmed"
        ]
        seat_ready_reservations: List[Dict[str, Any]] = []
        table_lookup = {int(t["table_id"]): t for t in tables}
        for resv in confirmed_upcoming:
            assigned_tbl = table_lookup.get(int(resv["table_id"]))
            if assigned_tbl and assigned_tbl.get("status") in ("Available", "Reserved"):
                seat_ready_reservations.append(
                    {
                        "reservation_id": int(resv["reservation_id"]),
                        "customer_name": str(resv.get("customer_name") or "Guest"),
                        "table_id": int(resv["table_id"]),
                        "table_number": str(resv.get("table_number") or assigned_tbl["table_number"]),
                        "reservation_date": str(resv.get("reservation_date")),
                        "time_slot": str(resv.get("time_slot")),
                        "party_size": int(resv.get("party_size") or 2),
                    }
                )

        return {
            "query": {
                "party_size": party_size,
                "reservation_date": target_date,
                "time_slot": target_slot,
                "preferred_section": preferred_section,
            },
            "feasible_count": len(feasible),
            "total_tables": len(tables),
            "recommended_table": best_table,
            "feasible_tables": feasible,
            "rejected_tables": infeasible,
            "seat_ready_reservations": seat_ready_reservations,
        }
