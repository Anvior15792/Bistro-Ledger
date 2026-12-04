"""Validates and filters agent-proposed actions before human approval."""

from __future__ import annotations

from typing import Dict, List, Set

from models.schemas import ProposedAction


class ActionProposalService:
    """Ensures every proposed action conforms to allow-listed types and deduplicates keys."""

    ALLOWED_ACTION_TYPES: Set[str] = {
        "ADVANCE_ORDER_STATUS",
        "UPDATE_TABLE_STATUS",
        "UPDATE_RESERVATION_STATUS",
        "ACKNOWLEDGE_DEMAND_PREP",
        "ACTIVATE_COMBO_RECOMMENDATION",
    }

    def sanitize_actions(self, actions: List[ProposedAction]) -> List[ProposedAction]:
        seen_keys: Set[str] = set()
        sanitized: List[ProposedAction] = []
        for action in actions:
            if action.action_type not in self.ALLOWED_ACTION_TYPES:
                continue
            if action.action_key in seen_keys:
                continue
            seen_keys.add(action.action_key)
            sanitized.append(action)
        return sanitized

    @staticmethod
    def summarize_by_agent(actions: List[ProposedAction]) -> Dict[str, int]:
        counts: Dict[str, int] = {}
        for act in actions:
            counts[act.agent_id] = counts.get(act.agent_id, 0) + 1
        return counts
