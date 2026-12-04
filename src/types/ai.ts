export type AgentStatus = 'Idle' | 'Waiting' | 'Processing' | 'Completed' | 'Failed';

export interface AgentTelemetry {
  agent_id: string;
  agent_name: string;
  description: string;
  algorithm: string;
  status: AgentStatus;
  current_task: string;
  input_summary: Record<string, unknown>;
  decision: string;
  output_summary: Record<string, unknown>;
  reasoning: string;
  execution_ms: number;
  executed_at: string;
  error?: string | null;
}

export interface CommunicationEvent {
  sequence: number;
  from_node: string;
  to_node: string;
  event_type: string;
  message: string;
  timestamp: string;
}

export interface OrderPriorityItem {
  order_id: number;
  order_number: string;
  order_type: string;
  status: string;
  table_number: string | null;
  customer_name: string;
  age_mins: number;
  estimated_prep_mins: number;
  item_count: number;
  urgency_ratio: number;
  priority_score: number;
  priority_tier: string;
  recommended_action: string;
  loyalty_tier?: string;
}

export interface TableCandidate {
  table_id: number;
  table_number: string;
  section: string;
  capacity: number;
  status: string;
  party_size: number;
  seat_waste: number;
  has_conflict: boolean;
  conflict_reason: string | null;
  fit_score: number;
  is_feasible: boolean;
}

export interface DemandPredictionItem {
  item_id: number;
  name: string;
  category: string;
  is_available?: boolean;
  historical_units: number;
  order_appearances: number;
  predicted_units_next_shift: number;
  demand_level: string;
  confidence_note: string;
}

export interface DemandAlert {
  item_id: number;
  name: string;
  category: string;
  demand_level: string;
  predicted_units_next_shift: number;
  historical_units: number;
  is_available: boolean;
  alert_message: string;
}

export interface MenuRecommendationItem {
  item_id: number;
  name: string;
  category: string;
  price: number;
  dietary_tag: string;
  score: number;
  paired_with: string | null;
  reason: string;
}

export interface ComplementaryPairing {
  primary_item_id: number;
  primary_name: string;
  paired_item_id: number;
  paired_name: string;
  co_occurrence_count: number;
  bundle_price: number;
  reason: string;
}

export interface OrchestrationReport {
  run_id: string;
  trigger_event: string;
  executed_at: string;
  duration_ms: number;
  orchestrator_status: AgentStatus;
  agents: AgentTelemetry[];
  communications: CommunicationEvent[];
  order_intelligence: {
    active_order_count?: number;
    pending_count?: number;
    preparing_count?: number;
    ranked_orders?: OrderPriorityItem[];
    recommended_next_order?: OrderPriorityItem | null;
  };
  table_intelligence: {
    query?: {
      party_size: number;
      reservation_date: string;
      time_slot: string;
      preferred_section: string | null;
    };
    feasible_count?: number;
    total_tables?: number;
    recommended_table?: TableCandidate | null;
    feasible_tables?: TableCandidate[];
    rejected_tables?: TableCandidate[];
  };
  demand_intelligence: {
    data_sufficient?: boolean;
    limitation_notice?: string | null;
    historical_orders_analyzed?: number;
    historical_lines_analyzed?: number;
    model_metrics?: {
      algorithm: string;
      r2_score: number;
      mae: number;
      feature_importances: Record<string, number>;
    } | null;
    predictions?: DemandPredictionItem[];
    high_demand_alerts?: DemandAlert[];
  };
  recommendation_intelligence: {
    mode?: string;
    customer_context?: {
      customer_id: number;
      full_name: string;
      loyalty_tier: string;
      past_items_ordered: number;
    } | null;
    recommendations?: MenuRecommendationItem[];
    complementary_pairings?: ComplementaryPairing[];
  };
}

export interface AiProposedActionRecord {
  action_id: number;
  run_id: string;
  action_key: string;
  agent_id: string;
  agent_name: string;
  action_type: string;
  title: string;
  input_summary: Record<string, unknown>;
  algorithm_used: string;
  decision: string;
  reasoning: string;
  proposed_payload: Record<string, unknown>;
  confidence: number;
  status: 'Pending' | 'Approved' | 'Rejected';
  created_at: string;
  decided_at: string | null;
  executed_at: string | null;
  execution_result: string | null;
}

export interface AiExecutionRunRecord {
  run_id: string;
  trigger_event: string;
  executed_at: string;
  duration_ms: number;
  overall_status: string;
  agents_executed: string[];
  summary: string;
  report_json: OrchestrationReport;
}

export interface AiAuditLogRecord {
  audit_id: number;
  action_id: number;
  run_id: string;
  agent_id: string;
  agent_name: string;
  action_type: string;
  decision_status: 'Approved' | 'Rejected';
  actor: string;
  notes: string;
  execution_result: string;
  created_at: string;
}

export interface AiDashboardPayload {
  python_online: boolean;
  python_url: string;
  latest_report: OrchestrationReport | null;
  proposed_actions: AiProposedActionRecord[];
  execution_history: AiExecutionRunRecord[];
  audit_logs: AiAuditLogRecord[];
}
