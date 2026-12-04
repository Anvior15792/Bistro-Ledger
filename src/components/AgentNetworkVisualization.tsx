import { useMemo, useState } from 'react';
import { Activity, Bot, CalendarClock, Cpu, Receipt, Sparkles, TrendingUp } from 'lucide-react';
import { motion } from 'motion/react';
import type { AgentStatus, AgentTelemetry, CommunicationEvent, OrchestrationReport } from '../types/ai.ts';

interface AgentNetworkVisualizationProps {
  report: OrchestrationReport | null;
  isOrchestrating: boolean;
}

interface NodeDefinition {
  id: string;
  label: string;
  shortLabel: string;
  x: number;
  y: number;
  icon: typeof Cpu;
  accent: 'cyan' | 'violet' | 'blue';
}

const NODES: NodeDefinition[] = [
  { id: 'orchestrator', label: 'Central Agent Orchestrator', shortLabel: 'Orchestrator', x: 400, y: 210, icon: Cpu, accent: 'violet' },
  { id: 'order_agent', label: 'Order Management Agent', shortLabel: 'Order Agent', x: 155, y: 90, icon: Receipt, accent: 'cyan' },
  { id: 'table_agent', label: 'Table Allocation Agent', shortLabel: 'Table Agent', x: 645, y: 90, icon: CalendarClock, accent: 'blue' },
  { id: 'demand_agent', label: 'Demand Prediction Agent', shortLabel: 'Demand Agent', x: 155, y: 330, icon: TrendingUp, accent: 'cyan' },
  { id: 'recommendation_agent', label: 'Menu Recommendation Agent', shortLabel: 'Recommend Agent', x: 645, y: 330, icon: Sparkles, accent: 'violet' },
];

const EDGES: Array<{ from: string; to: string }> = [
  { from: 'orchestrator', to: 'order_agent' },
  { from: 'orchestrator', to: 'table_agent' },
  { from: 'orchestrator', to: 'demand_agent' },
  { from: 'orchestrator', to: 'recommendation_agent' },
  { from: 'demand_agent', to: 'recommendation_agent' },
];

const STATUS_STYLE: Record<AgentStatus, { ring: string; badge: string; dot: string }> = {
  Idle: {
    ring: '#475569',
    badge: 'text-slate-300 bg-slate-800/80 border-slate-700',
    dot: 'bg-slate-400',
  },
  Waiting: {
    ring: '#F59E0B',
    badge: 'text-amber-300 bg-amber-500/15 border-amber-500/35',
    dot: 'bg-amber-400',
  },
  Processing: {
    ring: '#06B6D4',
    badge: 'text-cyan-300 bg-cyan-500/15 border-cyan-500/40',
    dot: 'bg-cyan-400',
  },
  Completed: {
    ring: '#22D3EE',
    badge: 'text-emerald-300 bg-emerald-500/15 border-emerald-500/35',
    dot: 'bg-emerald-400',
  },
  Failed: {
    ring: '#F43F5E',
    badge: 'text-rose-300 bg-rose-500/15 border-rose-500/40',
    dot: 'bg-rose-400',
  },
};

export function AgentNetworkVisualization({ report, isOrchestrating }: AgentNetworkVisualizationProps) {
  const [selectedNodeId, setSelectedNodeId] = useState<string>('orchestrator');

  const nodeTelemetryMap = useMemo(() => {
    const map = new Map<string, AgentTelemetry>();
    if (report?.agents) {
      for (const agent of report.agents) {
        map.set(agent.agent_id, agent);
      }
    }
    const orchStatus: AgentStatus = isOrchestrating
      ? 'Processing'
      : report?.orchestrator_status ?? 'Idle';

    map.set('orchestrator', {
      agent_id: 'orchestrator',
      agent_name: 'Central Agent Orchestrator',
      description:
        'Coordinates restaurant events, fetches live read-only snapshots from Express, dispatches specialized agents, and aggregates proposed actions.',
      algorithm: 'Event-Driven Multi-Agent Workflow Coordinator',
      status: orchStatus,
      current_task: isOrchestrating
        ? 'Coordinating multi-agent execution...'
        : report
          ? `Completed run ${report.run_id} (${report.trigger_event})`
          : 'Awaiting orchestration trigger',
      input_summary: {
        trigger_event: report?.trigger_event ?? 'none',
        agents_registered: 4,
      },
      decision: report
        ? `Executed ${report.agents.filter((a) => a.status === 'Completed').length}/4 agents in ${report.duration_ms}ms.`
        : 'No orchestration run executed yet.',
      output_summary: {
        communications: report?.communications.length ?? 0,
        run_id: report?.run_id ?? '—',
      },
      reasoning:
        'Dispatches only relevant agents for each restaurant event and maintains real execution history.',
      execution_ms: report?.duration_ms ?? 0,
      executed_at: report?.executed_at ?? '—',
    });

    return map;
  }, [report, isOrchestrating]);

  const activeEdgeKeys = useMemo(() => {
    const set = new Set<string>();
    if (isOrchestrating) {
      for (const e of EDGES) {
        set.add(`${e.from}->${e.to}`);
      }
      return set;
    }
    for (const ev of report?.communications ?? []) {
      set.add(`${ev.from_node}->${ev.to_node}`);
      set.add(`${ev.to_node}->${ev.from_node}`);
    }
    return set;
  }, [report, isOrchestrating]);

  const selectedNode = NODES.find((n) => n.id === selectedNodeId) ?? NODES[0];
  const selectedTelemetry = nodeTelemetryMap.get(selectedNodeId);
  const effectiveStatus: AgentStatus = isOrchestrating
    ? 'Processing'
    : selectedTelemetry?.status ?? 'Idle';

  const recentComms: CommunicationEvent[] = report?.communications ?? [];

  return (
    <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
      {/* Left 2 Columns: Dark Navy Animated SVG Network */}
      <div className="xl:col-span-2 rounded-xl border border-cyan-500/25 bg-[#050A18] p-4 sm:p-5 relative overflow-hidden shadow-[0_0_40px_rgba(6,182,212,0.08)]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 50% 48%, rgba(139, 92, 246, 0.14) 0%, rgba(6, 182, 212, 0.08) 38%, rgba(5, 10, 24, 0) 72%)',
          }}
        />

        <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 mb-3">
          <div className="flex items-center gap-2">
            <Bot className="w-4 h-4 text-cyan-400" aria-hidden="true" />
            <h3 className="font-display text-sm font-semibold text-[#F8FAFC] tracking-tight">
              Multi-Agent Neural Network Topology
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#94A3B8]">
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-cyan-500/10 border border-cyan-500/25 text-cyan-300">
              <span className={`w-1.5 h-1.5 rounded-full ${isOrchestrating ? 'bg-cyan-400 animate-ping' : 'bg-cyan-400'}`} />
              {isOrchestrating ? 'Live Event Flow' : report ? `Run ${report.run_id}` : 'Standby'}
            </span>
            <span>Click any node to inspect state</span>
          </div>
        </div>

        <div className="relative z-10 w-full overflow-x-auto">
          <svg
            viewBox="0 0 800 420"
            className="w-full h-auto min-h-[290px] select-none"
            role="img"
            aria-label="Animated 5-node Bistro AI agent communication topology"
          >
            <defs>
              <filter id="cyanGlow" x="-40%" y="-40%" width="180%" height="180%">
                <feGaussianBlur stdDeviation="4" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
              <linearGradient id="edgeCyanViolet" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#06B6D4" stopOpacity="0.85" />
                <stop offset="50%" stopColor="#3B82F6" stopOpacity="0.9" />
                <stop offset="100%" stopColor="#8B5CF6" stopOpacity="0.85" />
              </linearGradient>
            </defs>

            {/* Subtle background grid */}
            <g opacity="0.16" stroke="#1E293B" strokeWidth="1">
              {[80, 160, 240, 320].map((y) => (
                <line key={`h-${y}`} x1="20" y1={y} x2="780" y2={y} />
              ))}
              {[160, 320, 480, 640].map((x) => (
                <line key={`v-${x}`} x1={x} y1="20" x2={x} y2="400" />
              ))}
            </g>

            {/* Edges + Flowing Particles (only animated when actual events occurred or processing) */}
            {EDGES.map((edge, idx) => {
              const fromNode = NODES.find((n) => n.id === edge.from)!;
              const toNode = NODES.find((n) => n.id === edge.to)!;
              const isActive =
                activeEdgeKeys.has(`${edge.from}->${edge.to}`) ||
                activeEdgeKeys.has(`${edge.to}->${edge.from}`);
              const pathId = `edge-path-${idx}`;
              const d = `M ${fromNode.x} ${fromNode.y} L ${toNode.x} ${toNode.y}`;

              return (
                <g key={pathId}>
                  <path
                    id={pathId}
                    d={d}
                    stroke={isActive ? 'url(#edgeCyanViolet)' : '#1E293B'}
                    strokeWidth={isActive ? 2.4 : 1.5}
                    strokeDasharray={isActive ? '6 4' : 'none'}
                    fill="none"
                    opacity={isActive ? 0.9 : 0.65}
                  />
                  {isActive && (
                    <>
                      <circle r="4" fill="#22D3EE" filter="url(#cyanGlow)">
                        <animateMotion
                          dur={`${1.8 + idx * 0.25}s`}
                          repeatCount="indefinite"
                          path={d}
                        />
                      </circle>
                      <circle r="3" fill="#A78BFA" filter="url(#cyanGlow)">
                        <animateMotion
                          dur={`${2.2 + idx * 0.2}s`}
                          begin="0.8s"
                          repeatCount="indefinite"
                          path={`M ${toNode.x} ${toNode.y} L ${fromNode.x} ${fromNode.y}`}
                        />
                      </circle>
                    </>
                  )}
                </g>
              );
            })}

            {/* Five Interactive Agent Nodes */}
            {NODES.map((node) => {
              const telemetry = nodeTelemetryMap.get(node.id);
              const status: AgentStatus = isOrchestrating
                ? 'Processing'
                : telemetry?.status ?? 'Idle';
              const style = STATUS_STYLE[status];
              const isSelected = selectedNodeId === node.id;
              const isCenter = node.id === 'orchestrator';
              const radius = isCenter ? 42 : 34;

              return (
                <g
                  key={node.id}
                  onClick={() => setSelectedNodeId(node.id)}
                  className="cursor-pointer"
                  role="button"
                  tabIndex={0}
                  aria-label={`Inspect ${node.label}`}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedNodeId(node.id);
                    }
                  }}
                >
                  {/* Pulsating outer halo when Processing or Completed */}
                  {(status === 'Processing' || status === 'Completed') && (
                    <circle
                      cx={node.x}
                      cy={node.y}
                      r={radius + 10}
                      fill="none"
                      stroke={node.accent === 'violet' ? '#8B5CF6' : '#06B6D4'}
                      strokeWidth="1.5"
                      opacity="0.45"
                    >
                      <animate
                        attributeName="r"
                        values={`${radius + 4};${radius + 16};${radius + 4}`}
                        dur={status === 'Processing' ? '1.3s' : '2.8s'}
                        repeatCount="indefinite"
                      />
                      <animate
                        attributeName="opacity"
                        values="0.55;0.1;0.55"
                        dur={status === 'Processing' ? '1.3s' : '2.8s'}
                        repeatCount="indefinite"
                      />
                    </circle>
                  )}

                  {/* Selected ring */}
                  {isSelected && (
                    <circle
                      cx={node.x}
                      cy={node.y}
                      r={radius + 6}
                      fill="none"
                      stroke="#A78BFA"
                      strokeWidth="2"
                      strokeDasharray="4 3"
                    />
                  )}

                  {/* Main node body */}
                  <circle
                    cx={node.x}
                    cy={node.y}
                    r={radius}
                    fill="#0B132B"
                    stroke={style.ring}
                    strokeWidth={isSelected ? 3 : 2}
                    filter="url(#cyanGlow)"
                  />

                  <text
                    x={node.x}
                    y={node.y - 2}
                    textAnchor="middle"
                    fill="#F8FAFC"
                    fontSize={isCenter ? '11.5' : '10.5'}
                    fontWeight="600"
                  >
                    {node.shortLabel}
                  </text>
                  <text
                    x={node.x}
                    y={node.y + 14}
                    textAnchor="middle"
                    fill={style.ring}
                    fontSize="9.5"
                    fontWeight="600"
                  >
                    {status}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>

        {/* Live Communication Log Strip */}
        <div className="relative z-10 mt-3 pt-3 border-t border-[#1E293B]/80">
          <div className="flex items-center gap-2 text-[11px] font-medium text-cyan-300 mb-2">
            <Activity className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Agent Event Bus ({recentComms.length} events)</span>
          </div>
          {recentComms.length === 0 ? (
            <p className="text-xs text-[#94A3B8]">
              No orchestration events yet. Click &ldquo;Run AI Orchestrator&rdquo; to execute the 4-agent workflow.
            </p>
          ) : (
            <div className="max-h-28 overflow-y-auto space-y-1 pr-1">
              {recentComms.map((ev) => (
                <div
                  key={`${ev.sequence}-${ev.from_node}-${ev.to_node}`}
                  className="text-[11px] font-mono text-slate-300 flex items-start gap-2 bg-[#090D16]/70 border border-[#1E293B]/70 rounded px-2.5 py-1"
                >
                  <span className="text-cyan-400 shrink-0">#{ev.sequence}</span>
                  <span className="text-violet-300 shrink-0">
                    {ev.from_node} → {ev.to_node}
                  </span>
                  <span className="text-slate-300 truncate">{ev.message}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Right Column: Selected Node Inspector */}
      <motion.div
        key={selectedNodeId}
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.18 }}
        className="glass-panel border border-violet-500/25 rounded-xl p-5 flex flex-col justify-between space-y-4"
      >
        <div className="space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[11px] font-mono uppercase tracking-wider text-violet-300">
                Node Inspector
              </p>
              <h4 className="font-display text-base font-semibold text-[#F8FAFC] mt-0.5">
                {selectedNode.label}
              </h4>
            </div>
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 text-xs font-medium rounded-md border ${STATUS_STYLE[effectiveStatus].badge}`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${STATUS_STYLE[effectiveStatus].dot}`} />
              {effectiveStatus}
            </span>
          </div>

          <div className="space-y-2.5 text-xs">
            <div className="p-2.5 rounded-lg bg-[#090D16] border border-[#1E293B]">
              <span className="text-[#94A3B8] block text-[11px]">Description</span>
              <p className="text-slate-200 mt-0.5 leading-relaxed">
                {selectedTelemetry?.description ?? '—'}
              </p>
            </div>

            <div className="p-2.5 rounded-lg bg-[#090D16] border border-[#1E293B]">
              <span className="text-[#94A3B8] block text-[11px]">Algorithm</span>
              <p className="text-cyan-300 font-medium mt-0.5">
                {selectedTelemetry?.algorithm ?? '—'}
              </p>
            </div>

            <div className="p-2.5 rounded-lg bg-[#090D16] border border-[#1E293B]">
              <span className="text-[#94A3B8] block text-[11px]">Current Task</span>
              <p className="text-slate-200 mt-0.5">{selectedTelemetry?.current_task ?? 'Idle'}</p>
            </div>

            <div className="p-2.5 rounded-lg bg-[#090D16] border border-[#1E293B]">
              <span className="text-[#94A3B8] block text-[11px]">Decision</span>
              <p className="text-emerald-300 mt-0.5 font-medium">
                {selectedTelemetry?.decision || 'Awaiting execution'}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="p-2.5 rounded-lg bg-[#090D16] border border-[#1E293B]">
                <span className="text-[#94A3B8] block text-[11px]">Input</span>
                <pre className="text-[11px] font-mono text-slate-300 mt-1 whitespace-pre-wrap break-all">
                  {JSON.stringify(selectedTelemetry?.input_summary ?? {}, null, 1)}
                </pre>
              </div>
              <div className="p-2.5 rounded-lg bg-[#090D16] border border-[#1E293B]">
                <span className="text-[#94A3B8] block text-[11px]">Output</span>
                <pre className="text-[11px] font-mono text-slate-300 mt-1 whitespace-pre-wrap break-all">
                  {JSON.stringify(selectedTelemetry?.output_summary ?? {}, null, 1)}
                </pre>
              </div>
            </div>
          </div>
        </div>

        <div className="pt-3 border-t border-[#1E293B] flex items-center justify-between text-[11px] font-mono text-[#94A3B8]">
          <span>Executed: {selectedTelemetry?.executed_at || '—'}</span>
          <span>{selectedTelemetry?.execution_ms ? `${selectedTelemetry.execution_ms} ms` : '—'}</span>
        </div>
      </motion.div>
    </div>
  );
}
