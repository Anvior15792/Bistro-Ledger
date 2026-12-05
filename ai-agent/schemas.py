"""Pydantic schemas for the Bistro Ledger NVIDIA Nemotron AI Agent."""

from __future__ import annotations

from enum import Enum
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class AgentStage(str, Enum):
    PERCEPTION = "PERCEPTION"
    REASONING = "REASONING"
    TOOL_SELECTION = "TOOL_SELECTION"
    EXECUTION = "EXECUTION"
    OBSERVATION = "OBSERVATION"
    RESPONSE = "RESPONSE"
    ERROR = "ERROR"


class ChatMessage(BaseModel):
    role: str = Field(..., pattern="^(user|assistant)$")
    content: str = Field(..., min_length=1, max_length=4000)


class ChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=4000)
    session_id: Optional[str] = Field(default="default", max_length=64)


class ToolExecutionTrace(BaseModel):
    iteration: int
    tool_name: str
    arguments: Dict[str, Any] = Field(default_factory=dict)
    status: str
    result_summary: Dict[str, Any] = Field(default_factory=dict)
    duration_ms: float
    timestamp: str


class StageEvent(BaseModel):
    stage: AgentStage
    status: str
    detail: str
    tool_name: Optional[str] = None
    iteration: Optional[int] = None
    timestamp: str


class PendingConfirmation(BaseModel):
    confirmation_id: str
    action_type: str
    title: str
    description: str
    target_table: str
    current_value: Dict[str, Any] = Field(default_factory=dict)
    proposed_value: Dict[str, Any] = Field(default_factory=dict)
    status: str = "Pending"
    created_at: str
    executed_at: Optional[str] = None
    verified_value: Optional[Dict[str, Any]] = None


class ChatResponse(BaseModel):
    session_id: str
    reply: str
    model: str
    iterations_used: int
    stages: List[StageEvent] = Field(default_factory=list)
    tool_traces: List[ToolExecutionTrace] = Field(default_factory=list)
    pending_confirmations: List[PendingConfirmation] = Field(default_factory=list)
    timestamp: str


class ConfirmActionRequest(BaseModel):
    confirmation_id: str = Field(..., min_length=4, max_length=64)
    decision: str = Field(..., pattern="^(approve|reject)$")
    session_id: Optional[str] = Field(default="default", max_length=64)


class ConfirmActionResponse(BaseModel):
    confirmation: PendingConfirmation
    message: str
    verified_database_state: Optional[Dict[str, Any]] = None
