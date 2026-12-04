"""Typed schemas shared across Bistro AI agents, algorithms, and FastAPI endpoints."""

from __future__ import annotations

from enum import Enum
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class AgentStatus(str, Enum):
    IDLE = "Idle"
    WAITING = "Waiting"
    PROCESSING = "Processing"
    COMPLETED = "Completed"
    FAILED = "Failed"


class RestaurantSnapshot(BaseModel):
    """Read-only operational snapshot fetched from the Express API."""

    captured_at: str
    menu_items: List[Dict[str, Any]] = Field(default_factory=list)
    customers: List[Dict[str, Any]] = Field(default_factory=list)
    dining_tables: List[Dict[str, Any]] = Field(default_factory=list)
    reservations: List[Dict[str, Any]] = Field(default_factory=list)
    orders: List[Dict[str, Any]] = Field(default_factory=list)
    payments: List[Dict[str, Any]] = Field(default_factory=list)


class ProposedAction(BaseModel):
    """Action proposed by an AI agent awaiting human approval in Express."""

    action_key: str
    agent_id: str
    agent_name: str
    action_type: str
    title: str
    input_summary: Dict[str, Any] = Field(default_factory=dict)
    algorithm_used: str
    decision: str
    reasoning: str
    proposed_payload: Dict[str, Any] = Field(default_factory=dict)
    confidence: float = Field(default=0.85, ge=0.0, le=1.0)


class OrderPriorityItem(BaseModel):
    order_id: int
    order_number: str
    order_type: str
    status: str
    table_number: Optional[str] = None
    customer_name: str
    age_mins: float
    estimated_prep_mins: int
    item_count: int
    urgency_ratio: float
    priority_score: float
    priority_tier: str
    recommended_action: str


class TableCandidate(BaseModel):
    table_id: int
    table_number: str
    section: str
    capacity: int
    status: str
    party_size: int
    seat_waste: int
    has_conflict: bool
    conflict_reason: Optional[str] = None
    fit_score: float
    is_feasible: bool


class DemandPredictionItem(BaseModel):
    item_id: int
    name: str
    category: str
    historical_units: int
    order_appearances: int
    predicted_units_next_shift: float
    demand_level: str
    confidence_note: str


class MenuRecommendationItem(BaseModel):
    item_id: int
    name: str
    category: str
    price: float
    dietary_tag: str
    score: float
    paired_with: Optional[str] = None
    reason: str


class AgentTelemetry(BaseModel):
    agent_id: str
    agent_name: str
    description: str
    algorithm: str
    status: AgentStatus
    current_task: str
    input_summary: Dict[str, Any] = Field(default_factory=dict)
    decision: str = ""
    output_summary: Dict[str, Any] = Field(default_factory=dict)
    reasoning: str = ""
    execution_ms: float = 0.0
    executed_at: str = ""
    error: Optional[str] = None


class CommunicationEvent(BaseModel):
    sequence: int
    from_node: str
    to_node: str
    event_type: str
    message: str
    timestamp: str


class AgentExecutionRecord(BaseModel):
    run_id: str
    trigger_event: str
    executed_at: str
    duration_ms: float
    overall_status: str
    agents_executed: List[str]
    agent_statuses: Dict[str, AgentStatus]
    summary: str


class OrchestrationRequest(BaseModel):
    trigger_event: str = Field(default="full_analysis")
    party_size: int = Field(default=4, ge=1, le=20)
    preferred_section: Optional[str] = None
    reservation_date: Optional[str] = None
    time_slot: Optional[str] = None
    customer_id: Optional[int] = None


class OrchestrationResponse(BaseModel):
    run_id: str
    trigger_event: str
    executed_at: str
    duration_ms: float
    orchestrator_status: AgentStatus
    agents: List[AgentTelemetry]
    communications: List[CommunicationEvent]
    order_intelligence: Dict[str, Any]
    table_intelligence: Dict[str, Any]
    demand_intelligence: Dict[str, Any]
    recommendation_intelligence: Dict[str, Any]
    proposed_actions: List[ProposedAction]
