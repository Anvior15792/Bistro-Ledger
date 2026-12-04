import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  CalendarClock,
  Check,
  Clock,
  Cpu,
  History,
  Play,
  Receipt,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import { aiApi } from '../lib/aiApi.ts';
import { formatCurrency } from '../lib/api.ts';
import type {
  AiAuditLogRecord,
  AiExecutionRunRecord,
  AiProposedActionRecord,
  OrchestrationReport,
} from '../types/ai.ts';
import type { Customer } from '../types/restaurant.ts';
import { AgentNetworkVisualization } from './AgentNetworkVisualization.tsx';

interface AICommandCenterViewProps {
  customers: Customer[];
  onRefreshRestaurant: () => Promise<void>;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

const TRIGGER_EVENTS = [
  { id: 'full_analysis', label: 'Full 4-Agent Analysis' },
  { id: 'order_created', label: 'Kitchen Order Priority' },
  { id: 'table_request', label: 'Table Allocation Check' },
  { id: 'demand_check', label: 'Demand Tree Forecast' },
  { id: 'recommendation_request', label: 'Menu Recommendations' },
];

const SECTIONS = ['', 'Main Hall', 'Window', 'Patio', 'Private Lounge'];

export function AICommandCenterView({
  customers,
  onRefreshRestaurant,
  onNotify,
}: AICommandCenterViewProps) {
  const [loading, setLoading] = useState(true);
  const [orchestrating, setOrchestrating] = useState(false);
  const [processingActionId, setProcessingActionId] = useState<number | null>(null);
  const [pythonOnline, setPythonOnline] = useState(false);
  const [pythonUrl, setPythonUrl] = useState('http://127.0.0.1:8001');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [report, setReport] = useState<OrchestrationReport | null>(null);
  const [actions, setActions] = useState<AiProposedActionRecord[]>([]);
  const [history, setHistory] = useState<AiExecutionRunRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AiAuditLogRecord[]>([]);

  // Context parameters for orchestration
  const [triggerEvent, setTriggerEvent] = useState('full_analysis');
  const [partySize, setPartySize] = useState(4);
  const [preferredSection, setPreferredSection] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState('');

  const loadAiState = useCallback(async () => {
    try {
      setErrorMsg(null);
      const data = await aiApi.getDashboard();
      setPythonOnline(data.python_online);
      setPythonUrl(data.python_url);
      setReport(data.latest_report);
      setActions(data.proposed_actions);
      setHistory(data.execution_history);
      setAuditLogs(data.audit_logs);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load AI Command Center.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAiState();
  }, [loadAiState]);

  const handleRunOrchestrator = async () => {
    setOrchestrating(true);
    setErrorMsg(null);
    try {
      const res = await aiApi.orchestrate({
        trigger_event: triggerEvent,
        party_size: partySize,
        preferred_section: preferredSection || null,
        customer_id: selectedCustomerId ? Number(selectedCustomerId) : null,
      });
      setPythonOnline(res.python_online);
      setReport(res.report);
      setActions(res.proposed_actions);
      setHistory(res.execution_history);
      setAuditLogs(res.audit_logs);
      onNotify('success', `Orchestration ${res.report.run_id} completed in ${res.report.duration_ms}ms.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Orchestration failed.';
      setErrorMsg(msg);
      setPythonOnline(false);
      onNotify('error', msg);
    } finally {
      setOrchestrating(false);
    }
  };

  const handleDecision = async (actionId: number, decision: 'approve' | 'reject') => {
    setProcessingActionId(actionId);
    try {
      if (decision === 'approve') {
        const res = await aiApi.approveAction(actionId);
        onNotify('success', res.action.execution_result || 'Approved action executed.');
      } else {
        await aiApi.rejectAction(actionId, 'Declined by staff in AI Command Center');
        onNotify('success', 'Proposed action rejected and logged.');
      }
      await Promise.all([loadAiState(), onRefreshRestaurant()]);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Unable to process decision.');
    } finally {
      setProcessingActionId(null);
    }
  };

  const pendingActions = actions.filter((a) => a.status === 'Pending');
  const orderIntel = report?.order_intelligence;
  const tableIntel = report?.table_intelligence;
  const demandIntel = report?.demand_intelligence;
  const recIntel = report?.recommendation_intelligence;

  if (loading && !report) {
    return (
      <div className="space-y-6">
        <div className="glass-panel border border-[#1E293B] rounded-xl h-32 animate-pulse" />
        <div className="glass-panel border border-[#1E293B] rounded-xl h-80 animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* 1. Agent Overview & Orchestration Controls */}
      <motion.section
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className="glass-panel border border-cyan-500/25 rounded-xl p-5 sm:p-6 relative overflow-hidden"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-12 -top-12 w-72 h-72 rounded-full opacity-40"
          style={{
            background:
              'radial-gradient(circle, rgba(6, 182, 212, 0.22) 0%, rgba(139, 92, 246, 0.14) 50%, transparent 72%)',
          }}
        />
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-medium text-cyan-300">
                <Cpu className="w-3.5 h-3.5" aria-hidden="true" />
                Bistro AI Multi-Agent Engine
              </span>
              <span
                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[11px] font-medium ${
                  pythonOnline
                    ? 'text-emerald-300 bg-emerald-500/15 border-emerald-500/35'
                    : 'text-amber-300 bg-amber-500/15 border-amber-500/35'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    pythonOnline ? 'bg-emerald-400' : 'bg-amber-400'
                  }`}
                />
                {pythonOnline ? `FastAPI Connected (${pythonUrl})` : `Python Engine Offline (${pythonUrl})`}
              </span>
            </div>

            <h2 className="font-display text-xl sm:text-2xl font-semibold text-[#F8FAFC] tracking-tight">
              AI Command Center &amp; Autonomous Operations
            </h2>
            <p className="text-xs sm:text-sm text-[#94A3B8]">
              Four Python AI agents analyze live SQLite restaurant data via Express APIs and propose
              human-approved actions with full audit logging.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => void loadAiState()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 bg-[#0B1120] border border-[#1E293B] rounded-lg hover:border-cyan-500/40 transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={handleRunOrchestrator}
              disabled={orchestrating}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-950 bg-cyan-400 rounded-lg hover:bg-cyan-300 disabled:opacity-60 shadow-[0_0_20px_rgba(6,182,212,0.3)] transition-colors"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{orchestrating ? 'Running Agents...' : 'Run AI Orchestrator'}</span>
            </button>
          </div>
        </div>

        {/* Context Parameters Bar */}
        <div className="relative z-10 mt-5 pt-4 border-t border-[#1E293B] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-[11px] font-medium text-[#94A3B8] mb-1">
              Orchestration Trigger Event
            </label>
            <select
              value={triggerEvent}
              onChange={(e) => setTriggerEvent(e.target.value)}
              className="w-full px-3 py-1.5 text-xs bg-[#090D16] text-[#F8FAFC] border border-[#1E293B] rounded-lg focus:outline-none focus:border-cyan-500"
            >
              {TRIGGER_EVENTS.map((ev) => (
                <option key={ev.id} value={ev.id}>
                  {ev.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-[#94A3B8] mb-1">
              Table Party Size (CSP Input)
            </label>
            <input
              type="number"
              min={1}
              max={16}
              value={partySize}
              onChange={(e) => setPartySize(Math.max(1, Number(e.target.value) || 2))}
              className="w-full px-3 py-1.5 text-xs bg-[#090D16] text-[#F8FAFC] border border-[#1E293B] rounded-lg focus:outline-none focus:border-cyan-500"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-[#94A3B8] mb-1">
              Preferred Dining Section
            </label>
            <select
              value={preferredSection}
              onChange={(e) => setPreferredSection(e.target.value)}
              className="w-full px-3 py-1.5 text-xs bg-[#090D16] text-[#F8FAFC] border border-[#1E293B] rounded-lg focus:outline-none focus:border-cyan-500"
            >
              {SECTIONS.map((sec) => (
                <option key={sec || 'any'} value={sec}>
                  {sec || 'Any Available Section'}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-[#94A3B8] mb-1">
              Guest Profile (Recommender)
            </label>
            <select
              value={selectedCustomerId}
              onChange={(e) => setSelectedCustomerId(e.target.value)}
              className="w-full px-3 py-1.5 text-xs bg-[#090D16] text-[#F8FAFC] border border-[#1E293B] rounded-lg focus:outline-none focus:border-cyan-500"
            >
              <option value="">Restaurant-Wide Trends</option>
              {customers.map((c) => (
                <option key={c.customer_id} value={String(c.customer_id)}>
                  {c.full_name} ({c.loyalty_tier})
                </option>
              ))}
            </select>
          </div>
        </div>

        {errorMsg && (
          <div className="relative z-10 mt-4 p-3 rounded-lg bg-rose-500/12 border border-rose-500/35 text-xs text-rose-200 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
      </motion.section>

      {/* 4 Agent Summary Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {(report?.agents ?? [
          { agent_id: 'order_agent', agent_name: 'Order Management Agent', algorithm: 'Greedy Priority Scheduling', status: 'Idle' as const, decision: 'Ready to rank kitchen orders', execution_ms: 0 },
          { agent_id: 'table_agent', agent_name: 'Table Allocation Agent', algorithm: 'Constraint Satisfaction + Greedy', status: 'Idle' as const, decision: 'Ready to assign conflict-free tables', execution_ms: 0 },
          { agent_id: 'demand_agent', agent_name: 'Demand Prediction Agent', algorithm: 'Decision Tree Regressor', status: 'Idle' as const, decision: 'Ready to forecast dish demand', execution_ms: 0 },
          { agent_id: 'recommendation_agent', agent_name: 'Menu Recommendation Agent', algorithm: 'Content-Based Filtering', status: 'Idle' as const, decision: 'Ready to generate pairings', execution_ms: 0 },
        ]).map((agent) => (
          <div
            key={agent.agent_id}
            className="glass-panel border border-[#1E293B] rounded-xl p-4 space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#F8FAFC] truncate">{agent.agent_name}</span>
              <span
                className={`px-2 py-0.5 text-[11px] font-medium rounded border ${
                  agent.status === 'Completed'
                    ? 'text-emerald-300 bg-emerald-500/12 border-emerald-500/30'
                    : agent.status === 'Failed'
                      ? 'text-rose-300 bg-rose-500/12 border-rose-500/30'
                      : 'text-slate-300 bg-slate-800 border-slate-700'
                }`}
              >
                {agent.status}
              </span>
            </div>
            <p className="text-[11px] font-mono text-cyan-300">{agent.algorithm}</p>
            <p className="text-xs text-[#94A3B8] line-clamp-2">{agent.decision}</p>
          </div>
        ))}
      </section>

      {/* 2. Animated Agent Network Visualization */}
      <AgentNetworkVisualization report={report} isOrchestrating={orchestrating} />

      {/* 3. Autonomous Proposed Actions with Human Approval */}
      <section className="glass-panel border border-violet-500/25 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-violet-300">
              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
              <span>Human-in-the-Loop Execution Gate</span>
            </div>
            <h3 className="font-display text-lg font-semibold text-[#F8FAFC] mt-0.5">
              Proposed AI Actions ({pendingActions.length} Pending Approval)
            </h3>
          </div>
          <span className="text-xs text-[#94A3B8]">
            Database changes execute strictly via Express only after Approve
          </span>
        </div>

        {actions.length === 0 ? (
          <p className="text-xs text-[#94A3B8] py-4">
            Run the AI Orchestrator to generate actionable proposals for kitchen, floor, demand, and upsell operations.
          </p>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {actions.slice(0, 8).map((act) => {
              const isPending = act.status === 'Pending';
              const busy = processingActionId === act.action_id;
              return (
                <div
                  key={act.action_id}
                  className="rounded-xl bg-[#090D16] border border-[#1E293B] p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <span className="text-[11px] font-mono text-cyan-300">{act.agent_name}</span>
                      <h4 className="text-sm font-semibold text-[#F8FAFC] mt-0.5">{act.title}</h4>
                    </div>
                    <span
                      className={`px-2 py-0.5 text-[11px] font-medium rounded border shrink-0 ${
                        act.status === 'Pending'
                          ? 'text-amber-300 bg-amber-500/15 border-amber-500/35'
                          : act.status === 'Approved'
                            ? 'text-emerald-300 bg-emerald-500/15 border-emerald-500/35'
                            : 'text-rose-300 bg-rose-500/15 border-rose-500/35'
                      }`}
                    >
                      {act.status}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    <div className="p-2 rounded bg-[#0F172A]/80 border border-[#1E293B]">
                      <span className="text-[10px] uppercase tracking-wider text-[#94A3B8] block">
                        Algorithm
                      </span>
                      <span className="text-cyan-300 font-medium">{act.algorithm_used}</span>
                    </div>
                    <div className="p-2 rounded bg-[#0F172A]/80 border border-[#1E293B]">
                      <span className="text-[10px] uppercase tracking-wider text-[#94A3B8] block">
                        Proposed Action
                      </span>
                      <span className="text-violet-300 font-mono text-[11px]">{act.action_type}</span>
                    </div>
                  </div>

                  <div className="text-xs space-y-1">
                    <p className="text-slate-200">
                      <span className="text-[#94A3B8]">Decision: </span>
                      {act.decision}
                    </p>
                    <p className="text-[#94A3B8]">
                      <span>Reasoning: </span>
                      {act.reasoning}
                    </p>
                    <div className="pt-1">
                      <span className="text-[10px] uppercase tracking-wider text-[#94A3B8] block mb-1">
                        Input Data
                      </span>
                      <pre className="text-[11px] font-mono text-slate-300 bg-[#0F172A]/70 border border-[#1E293B] rounded p-2 overflow-x-auto">
                        {JSON.stringify(act.input_summary)}
                      </pre>
                    </div>
                  </div>

                  {act.execution_result && (
                    <div className="text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 rounded-lg px-3 py-2">
                      {act.execution_result}
                    </div>
                  )}

                  {isPending && (
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleDecision(act.action_id, 'approve')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-950 bg-emerald-400 rounded-lg hover:bg-emerald-300 disabled:opacity-50 transition-colors"
                      >
                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Approve &amp; Execute</span>
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleDecision(act.action_id, 'reject')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-rose-300 bg-rose-500/15 border border-rose-500/35 rounded-lg hover:bg-rose-500/25 disabled:opacity-50 transition-colors"
                      >
                        <X className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Reject</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 4 & 5: Order Intelligence + Table Allocation Intelligence */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* Order Intelligence */}
        <section className="glass-panel border border-[#1E293B] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Receipt className="w-4 h-4 text-cyan-400" aria-hidden="true" />
              <h3 className="font-display text-base font-semibold text-[#F8FAFC]">
                Order Intelligence (Greedy Priority)
              </h3>
            </div>
            <span className="text-xs font-mono text-[#94A3B8]">
              Active: {orderIntel?.active_order_count ?? 0}
            </span>
          </div>

          {!orderIntel?.ranked_orders?.length ? (
            <p className="text-xs text-[#94A3B8]">No active kitchen orders scored yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#1E293B] text-[#94A3B8]">
                    <th className="pb-2 font-medium">Order</th>
                    <th className="pb-2 font-medium">Age</th>
                    <th className="pb-2 font-medium">Prep</th>
                    <th className="pb-2 font-medium">Score</th>
                    <th className="pb-2 font-medium">Tier</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E293B]/60">
                  {orderIntel.ranked_orders.map((ord) => (
                    <tr key={ord.order_id} className="hover:bg-slate-800/30">
                      <td className="py-2.5 pr-2">
                        <div className="font-mono font-semibold text-[#F8FAFC]">{ord.order_number}</div>
                        <div className="text-[11px] text-[#94A3B8]">
                          {ord.order_type} · {ord.status}
                        </div>
                      </td>
                      <td className="py-2.5 font-mono text-slate-300">{ord.age_mins}m</td>
                      <td className="py-2.5 font-mono text-slate-300">{ord.estimated_prep_mins}m</td>
                      <td className="py-2.5 font-mono font-semibold text-cyan-300">
                        {ord.priority_score}
                      </td>
                      <td className="py-2.5">
                        <span
                          className={`px-2 py-0.5 text-[11px] rounded border ${
                            ord.priority_tier === 'Critical'
                              ? 'text-rose-300 bg-rose-500/15 border-rose-500/30'
                              : ord.priority_tier === 'High'
                                ? 'text-amber-300 bg-amber-500/15 border-amber-500/30'
                                : 'text-cyan-300 bg-cyan-500/15 border-cyan-500/30'
                          }`}
                        >
                          {ord.priority_tier}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Table Allocation Intelligence */}
        <section className="glass-panel border border-[#1E293B] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CalendarClock className="w-4 h-4 text-blue-400" aria-hidden="true" />
              <h3 className="font-display text-base font-semibold text-[#F8FAFC]">
                Table Allocation Intelligence (CSP)
              </h3>
            </div>
            <span className="text-xs font-mono text-[#94A3B8]">
              Feasible: {tableIntel?.feasible_count ?? 0}/{tableIntel?.total_tables ?? 0}
            </span>
          </div>

          {tableIntel?.recommended_table && (
            <div className="p-3 rounded-lg bg-cyan-500/10 border border-cyan-500/30 text-xs flex items-center justify-between">
              <div>
                <span className="text-cyan-300 font-semibold">
                  Best Fit: Table {tableIntel.recommended_table.table_number} (
                  {tableIntel.recommended_table.section})
                </span>
                <p className="text-[#94A3B8] mt-0.5">
                  Capacity {tableIntel.recommended_table.capacity} · Seat waste:{' '}
                  {tableIntel.recommended_table.seat_waste} · Score:{' '}
                  {tableIntel.recommended_table.fit_score}
                </p>
              </div>
            </div>
          )}

          <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
            {[...(tableIntel?.feasible_tables ?? []), ...(tableIntel?.rejected_tables ?? [])].map(
              (tbl) => (
                <div
                  key={tbl.table_id}
                  className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-[#090D16] border border-[#1E293B] text-xs"
                >
                  <div>
                    <span className="font-mono font-semibold text-[#F8FAFC]">
                      {tbl.table_number}
                    </span>{' '}
                    <span className="text-[#94A3B8]">
                      ({tbl.section}, {tbl.capacity} seats)
                    </span>
                    {tbl.conflict_reason && (
                      <p className="text-[11px] text-rose-300 mt-0.5">{tbl.conflict_reason}</p>
                    )}
                  </div>
                  <span
                    className={`px-2 py-0.5 text-[11px] rounded border shrink-0 ${
                      tbl.is_feasible
                        ? 'text-emerald-300 bg-emerald-500/15 border-emerald-500/30'
                        : 'text-slate-400 bg-slate-800 border-slate-700'
                    }`}
                  >
                    {tbl.is_feasible ? `Fit ${tbl.fit_score}` : 'Blocked'}
                  </span>
                </div>
              )
            )}
          </div>
        </section>
      </div>

      {/* 6 & 7: Demand Predictions + Menu Recommendations */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* Demand Predictions */}
        <section className="glass-panel border border-[#1E293B] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-emerald-400" aria-hidden="true" />
              <h3 className="font-display text-base font-semibold text-[#F8FAFC]">
                Demand Predictions (Decision Tree)
              </h3>
            </div>
            {demandIntel?.model_metrics && (
              <span className="text-[11px] font-mono text-cyan-300">
                R² {demandIntel.model_metrics.r2_score} · MAE {demandIntel.model_metrics.mae}
              </span>
            )}
          </div>

          {demandIntel && !demandIntel.data_sufficient && demandIntel.limitation_notice && (
            <div className="p-3 rounded-lg bg-amber-500/12 border border-amber-500/30 text-xs text-amber-200">
              {demandIntel.limitation_notice}
            </div>
          )}

          {demandIntel?.predictions?.length ? (
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {demandIntel.predictions.slice(0, 7).map((item) => (
                <div
                  key={item.item_id}
                  className="p-2.5 rounded-lg bg-[#090D16] border border-[#1E293B] flex items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <div className="font-medium text-[#F8FAFC]">{item.name}</div>
                    <div className="text-[11px] text-[#94A3B8]">{item.confidence_note}</div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-mono font-semibold text-cyan-300">
                      {item.predicted_units_next_shift} units
                    </div>
                    <span
                      className={`text-[10px] px-1.5 py-0.5 rounded ${
                        item.demand_level === 'Surge'
                          ? 'bg-rose-500/20 text-rose-300'
                          : item.demand_level === 'High'
                            ? 'bg-amber-500/20 text-amber-300'
                            : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      {item.demand_level}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-[#94A3B8]">Run orchestrator to inspect Decision Tree predictions.</p>
          )}
        </section>

        {/* Menu Recommendations */}
        <section className="glass-panel border border-[#1E293B] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-violet-400" aria-hidden="true" />
              <h3 className="font-display text-base font-semibold text-[#F8FAFC]">
                Menu Recommendations (Content Filtering)
              </h3>
            </div>
            <span className="text-[11px] font-mono text-violet-300">
              {recIntel?.customer_context
                ? recIntel.customer_context.full_name
                : recIntel?.mode ?? 'Standby'}
            </span>
          </div>

          {recIntel?.complementary_pairings && recIntel.complementary_pairings.length > 0 && (
            <div className="space-y-2">
              <p className="text-[11px] font-medium text-[#94A3B8] uppercase tracking-wider">
                Top Complementary Pairings
              </p>
              {recIntel.complementary_pairings.slice(0, 2).map((pair) => (
                <div
                  key={`${pair.primary_item_id}-${pair.paired_item_id}`}
                  className="p-2.5 rounded-lg bg-violet-500/10 border border-violet-500/25 text-xs flex items-center justify-between gap-2"
                >
                  <div>
                    <div className="font-semibold text-violet-200">
                      {pair.primary_name} + {pair.paired_name}
                    </div>
                    <div className="text-[11px] text-[#94A3B8]">{pair.reason}</div>
                  </div>
                  <span className="font-mono font-semibold text-emerald-300 shrink-0">
                    {formatCurrency(pair.bundle_price)}
                  </span>
                </div>
              ))}
            </div>
          )}

          {recIntel?.recommendations?.length ? (
            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
              {recIntel.recommendations.map((rec) => (
                <div
                  key={rec.item_id}
                  className="p-2.5 rounded-lg bg-[#090D16] border border-[#1E293B] text-xs flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="font-medium text-[#F8FAFC]">
                      {rec.name}{' '}
                      <span className="text-[11px] text-[#94A3B8]">({rec.category})</span>
                    </div>
                    <div className="text-[11px] text-[#94A3B8]">{rec.reason}</div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-mono text-emerald-300">{formatCurrency(rec.price)}</div>
                    <div className="text-[10px] font-mono text-cyan-300">Score {rec.score}</div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-[#94A3B8]">Run orchestrator to generate dish recommendations.</p>
          )}
        </section>
      </div>

      {/* 8. Agent Execution History & Approval Audit Log */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <section className="glass-panel border border-[#1E293B] rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-cyan-400" aria-hidden="true" />
            <h3 className="font-display text-base font-semibold text-[#F8FAFC]">
              Agent Execution History ({history.length})
            </h3>
          </div>
          {history.length === 0 ? (
            <p className="text-xs text-[#94A3B8]">No orchestration runs recorded yet.</p>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {history.map((run) => (
                <div
                  key={run.run_id}
                  className="p-3 rounded-lg bg-[#090D16] border border-[#1E293B] text-xs space-y-1"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-semibold text-cyan-300">
                      {run.run_id} · {run.trigger_event}
                    </span>
                    <span className="font-mono text-[11px] text-[#94A3B8]">
                      {run.duration_ms}ms · {run.executed_at}
                    </span>
                  </div>
                  <p className="text-slate-300 line-clamp-2">{run.summary}</p>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="glass-panel border border-[#1E293B] rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-violet-400" aria-hidden="true" />
            <h3 className="font-display text-base font-semibold text-[#F8FAFC]">
              Action Approval Audit Log ({auditLogs.length})
            </h3>
          </div>
          {auditLogs.length === 0 ? (
            <p className="text-xs text-[#94A3B8]">
              No approved or rejected actions logged yet.
            </p>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {auditLogs.map((log) => (
                <div
                  key={log.audit_id}
                  className="p-3 rounded-lg bg-[#090D16] border border-[#1E293B] text-xs space-y-1"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-[#F8FAFC]">
                      {log.agent_name} · <span className="font-mono text-cyan-300">{log.action_type}</span>
                    </span>
                    <span
                      className={`px-2 py-0.5 text-[10px] rounded border ${
                        log.decision_status === 'Approved'
                          ? 'text-emerald-300 bg-emerald-500/15 border-emerald-500/30'
                          : 'text-rose-300 bg-rose-500/15 border-rose-500/30'
                      }`}
                    >
                      {log.decision_status}
                    </span>
                  </div>
                  <p className="text-slate-300">{log.execution_result}</p>
                  <p className="text-[11px] font-mono text-[#94A3B8]">
                    {log.actor} · {log.created_at}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
