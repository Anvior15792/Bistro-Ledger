import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  Brain,
  Check,
  CheckCircle2,
  Cpu,
  Database,
  Eye,
  MessageSquare,
  RefreshCw,
  Send,
  ShieldAlert,
  Sparkles,
  Terminal,
  Wrench,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import {
  nemotronApi,
  type NemotronHealthResponse,
  type NemotronPendingConfirmation,
  type NemotronStageEvent,
  type NemotronStageName,
  type NemotronToolTrace,
} from '../lib/nemotronApi.ts';

interface BistroAssistantViewProps {
  onRefreshRestaurant: () => Promise<void>;
  onNotify: (type: 'success' | 'error', message: string) => void;
}

interface ConversationEntry {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  iterations?: number;
  toolsUsed?: string[];
}

const PIPELINE_STAGES: Array<{
  id: NemotronStageName;
  label: string;
  icon: typeof Eye;
}> = [
  { id: 'PERCEPTION', label: 'PERCEPTION', icon: Eye },
  { id: 'REASONING', label: 'REASONING', icon: Brain },
  { id: 'TOOL_SELECTION', label: 'TOOL SELECTION', icon: Sparkles },
  { id: 'EXECUTION', label: 'EXECUTION', icon: Wrench },
  { id: 'OBSERVATION', label: 'OBSERVATION', icon: Terminal },
  { id: 'RESPONSE', label: 'RESPONSE', icon: MessageSquare },
];

const QUICK_PROMPTS = [
  'Which dishes are selling the most today?',
  'Which ingredients need restocking?',
  "Why are today's sales lower than yesterday?",
  'Update the inventory quantity for tomatoes.',
  'Summarize recent orders and flag any delayed or cancelled tickets.',
];

export function BistroAssistantView({
  onRefreshRestaurant,
  onNotify,
}: BistroAssistantViewProps) {
  const [health, setHealth] = useState<NemotronHealthResponse | null>(null);
  const [checkingHealth, setCheckingHealth] = useState(false);

  const [messages, setMessages] = useState<ConversationEntry[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Real backend event tracking
  const [liveStages, setLiveStages] = useState<NemotronStageEvent[]>([]);
  const [toolTraces, setToolTraces] = useState<NemotronToolTrace[]>([]);
  const [confirmations, setConfirmations] = useState<NemotronPendingConfirmation[]>([]);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);

  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const loadHealthAndState = useCallback(async (verifyNvidia = false) => {
    setCheckingHealth(true);
    try {
      const h = await nemotronApi.getHealth(verifyNvidia);
      setHealth(h);
      if (h.agent_online) {
        const st = await nemotronApi.getState('default');
        setMessages(
          st.messages.map((m, idx) => ({
            id: `hist-${idx}`,
            role: m.role,
            content: m.content,
            timestamp: '',
          }))
        );
        setConfirmations(st.confirmations);
      }
    } catch {
      // ignore initial offline state; health card displays offline banner
    } finally {
      setCheckingHealth(false);
    }
  }, []);

  useEffect(() => {
    void loadHealthAndState(false);
  }, [loadHealthAndState]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, liveStages]);

  const handleSend = async (promptText?: string) => {
    const text = (promptText ?? input).trim();
    if (!text || sending) return;

    setErrorMsg(null);
    setSending(true);
    setLiveStages([]);
    setToolTraces([]);
    if (!promptText) setInput('');

    const userEntry: ConversationEntry = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: text,
      timestamp: new Date().toLocaleTimeString(),
    };
    setMessages((prev) => [...prev, userEntry]);

    try {
      const result = await nemotronApi.streamChat(text, 'default', (ev) => {
        setLiveStages((prev) => [...prev, ev]);
      });

      setToolTraces(result.tool_traces);
      if (result.pending_confirmations.length > 0) {
        setConfirmations((prev) => {
          const seen = new Set(prev.map((c) => c.confirmation_id));
          const merged = [...result.pending_confirmations.filter((c) => !seen.has(c.confirmation_id)), ...prev];
          return merged;
        });
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `assistant-${Date.now()}`,
          role: 'assistant',
          content: result.reply,
          timestamp: result.timestamp,
          iterations: result.iterations_used,
          toolsUsed: result.tool_traces.map((t) => t.tool_name),
        },
      ]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to reach Nemotron AI Agent.';
      setErrorMsg(msg);
      onNotify('error', msg);
    } finally {
      setSending(false);
    }
  };

  const handleConfirm = async (confirmationId: string, decision: 'approve' | 'reject') => {
    setConfirmingId(confirmationId);
    try {
      const res = await nemotronApi.confirmAction(confirmationId, decision, 'default');
      setConfirmations((prev) =>
        prev.map((c) => (c.confirmation_id === confirmationId ? res.confirmation : c))
      );
      setMessages((prev) => [
        ...prev,
        {
          id: `conf-${Date.now()}`,
          role: 'assistant',
          content: res.verified_database_state
            ? `${res.message}\nVerified MySQL Row: ${JSON.stringify(res.verified_database_state)}`
            : res.message,
          timestamp: new Date().toLocaleTimeString(),
        },
      ]);
      onNotify('success', res.message);
      await onRefreshRestaurant();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Confirmation failed.';
      onNotify('error', msg);
    } finally {
      setConfirmingId(null);
    }
  };

  const completedStages = new Set(liveStages.map((s) => s.stage));
  const latestStage = liveStages.length > 0 ? liveStages[liveStages.length - 1] : null;
  const activeStageId = sending && latestStage ? latestStage.stage : null;
  const hasErrorStage = liveStages.some((s) => s.stage === 'ERROR');

  return (
    <div className="space-y-6">
      {/* Header + API / MySQL Health Status */}
      <section className="glass-panel border border-emerald-500/25 rounded-xl p-5 sm:p-6 relative overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-12 -top-12 w-72 h-72 rounded-full opacity-35"
          style={{
            background:
              'radial-gradient(circle, rgba(16, 185, 129, 0.22) 0%, rgba(6, 182, 212, 0.14) 50%, transparent 72%)',
          }}
        />
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-300">
                <Cpu className="w-3.5 h-3.5" aria-hidden="true" />
                NVIDIA Nemotron 3.5 Super VL
              </span>
              <span
                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border text-[11px] font-medium ${
                  health?.agent_online && health?.nvidia?.configured
                    ? 'text-emerald-300 bg-emerald-500/15 border-emerald-500/35'
                    : 'text-amber-300 bg-amber-500/15 border-amber-500/35'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    health?.agent_online && health?.nvidia?.configured ? 'bg-emerald-400' : 'bg-amber-400'
                  }`}
                />
                {health?.agent_online
                  ? health.nvidia.reachable === true
                    ? 'Nemotron Live Verified'
                    : health.nvidia.configured
                      ? 'NVIDIA Key Configured'
                      : 'NVIDIA Key Missing'
                  : 'Agent Backend Offline (port 8002)'}
              </span>

              <span
                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded border text-[11px] font-medium ${
                  health?.mysql?.connected
                    ? 'text-cyan-300 bg-cyan-500/15 border-cyan-500/35'
                    : 'text-rose-300 bg-rose-500/15 border-rose-500/35'
                }`}
              >
                <Database className="w-3 h-3" aria-hidden="true" />
                {health?.mysql?.connected
                  ? `MySQL Connected (${health.mysql.database})`
                  : 'MySQL Unavailable'}
              </span>
            </div>

            <h2 className="font-display text-xl sm:text-2xl font-semibold text-[#F8FAFC] tracking-tight">
              BISTRO AI – Intelligent Restaurant Assistant
            </h2>
            <p className="text-xs sm:text-sm text-[#94A3B8]">
              Autonomous tool-calling assistant querying live MySQL orders, sales, inventory, and
              menu performance with human-confirmed database writes.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadHealthAndState(true)}
              disabled={checkingHealth}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 bg-[#0B1120] border border-[#1E293B] rounded-lg hover:border-emerald-500/40 disabled:opacity-60 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${checkingHealth ? 'animate-spin' : ''}`} />
              <span>Verify NVIDIA &amp; MySQL</span>
            </button>
          </div>
        </div>

        {(health?.mysql?.error || health?.nvidia?.error) && (
          <div className="relative z-10 mt-4 p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 space-y-1">
            {health?.nvidia?.error && (
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                <span>{health.nvidia.error}</span>
              </div>
            )}
            {health?.mysql?.error && (
              <div className="flex items-center gap-2">
                <Database className="w-4 h-4 text-rose-400 shrink-0" />
                <span>{health.mysql.error}</span>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Animated 6-Stage Agent Activity Pipeline */}
      <section className="glass-panel border border-cyan-500/25 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Bot className="w-4 h-4 text-cyan-400" aria-hidden="true" />
            <h3 className="font-display text-sm font-semibold text-[#F8FAFC]">
              Live Agent Reasoning Pipeline
            </h3>
          </div>
          <span className="text-[11px] font-mono text-[#94A3B8]">
            {latestStage
              ? `${latestStage.stage}${latestStage.tool_name ? ` (${latestStage.tool_name})` : ''} · ${latestStage.timestamp}`
              : 'Idle — submit a query to watch live backend stages'}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {PIPELINE_STAGES.map((stage, idx) => {
            const Icon = stage.icon;
            const isActive = activeStageId === stage.id;
            const isDone = completedStages.has(stage.id) && !isActive;

            return (
              <div key={stage.id} className="relative flex items-center">
                <motion.div
                  animate={
                    isActive
                      ? { scale: [1, 1.03, 1], borderColor: ['rgba(34,211,238,0.4)', 'rgba(34,211,238,0.95)', 'rgba(34,211,238,0.4)'] }
                      : { scale: 1 }
                  }
                  transition={isActive ? { duration: 1.1, repeat: Infinity } : { duration: 0.2 }}
                  className={`w-full rounded-lg border p-3 transition-colors ${
                    isActive
                      ? 'bg-cyan-500/15 border-cyan-400 shadow-[0_0_20px_rgba(6,182,212,0.22)]'
                      : isDone
                        ? 'bg-emerald-500/10 border-emerald-500/40'
                        : 'bg-[#090D16] border-[#1E293B]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <Icon
                      className={`w-4 h-4 ${
                        isActive
                          ? 'text-cyan-300'
                          : isDone
                            ? 'text-emerald-400'
                            : 'text-slate-500'
                      }`}
                    />
                    <span
                      className={`w-2 h-2 rounded-full ${
                        isActive
                          ? 'bg-cyan-400 animate-ping'
                          : isDone
                            ? 'bg-emerald-400'
                            : 'bg-slate-700'
                      }`}
                    />
                  </div>
                  <div className="mt-2 text-[11px] font-mono font-semibold tracking-tight text-[#F8FAFC]">
                    {stage.label}
                  </div>
                  <div className="text-[10px] text-[#94A3B8] mt-0.5 truncate">
                    {isActive ? 'Executing...' : isDone ? 'Completed' : 'Standby'}
                  </div>
                </motion.div>

                {idx < PIPELINE_STAGES.length - 1 && (
                  <ArrowRight
                    className={`hidden lg:block w-4 h-4 shrink-0 mx-0.5 ${
                      isDone || isActive ? 'text-cyan-400' : 'text-slate-700'
                    }`}
                  />
                )}
              </div>
            );
          })}
        </div>

        {/* Live backend stage event log */}
        {liveStages.length > 0 && (
          <div className="rounded-lg bg-[#090D16] border border-[#1E293B] p-3 max-h-32 overflow-y-auto space-y-1">
            {liveStages.map((ev, i) => (
              <div key={`${ev.timestamp}-${i}`} className="text-[11px] font-mono flex items-start gap-2">
                <span className={ev.stage === 'ERROR' ? 'text-rose-400' : 'text-cyan-400'}>
                  [{ev.stage}]
                </span>
                <span className="text-slate-300">{ev.detail}</span>
              </div>
            ))}
          </div>
        )}
        {hasErrorStage && errorMsg && (
          <div className="text-xs text-rose-300 bg-rose-500/12 border border-rose-500/30 rounded-lg px-3 py-2">
            {errorMsg}
          </div>
        )}
      </section>

      {/* Main Workspace: Chat Interface + Tool Execution & Confirmation Panel */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Left 2 Columns: AI Chat + Quick Prompts */}
        <section className="xl:col-span-2 glass-panel border border-[#1E293B] rounded-xl flex flex-col min-h-[520px] max-h-[680px]">
          <div className="px-5 py-3.5 border-b border-[#1E293B] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-emerald-400" />
              <h3 className="font-display text-sm font-semibold text-[#F8FAFC]">
                Conversation with Bistro AI
              </h3>
            </div>
            <span className="text-[11px] font-mono text-[#94A3B8]">
              Model: {health?.nvidia?.model || 'nvidia/nemotron-3.5-super-vl-120b-a12b'}
            </span>
          </div>

          {/* Quick Prompt Suggestions */}
          <div className="px-4 py-2.5 border-b border-[#1E293B] bg-[#0B1120]/70 flex flex-wrap gap-1.5">
            {QUICK_PROMPTS.map((q) => (
              <button
                key={q}
                type="button"
                disabled={sending}
                onClick={() => void handleSend(q)}
                className="px-2.5 py-1 text-[11px] text-slate-300 bg-[#090D16] border border-[#1E293B] rounded-md hover:border-emerald-500/40 hover:text-emerald-300 disabled:opacity-50 transition-colors"
              >
                {q}
              </button>
            ))}
          </div>

          {/* Message History */}
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {messages.length === 0 && (
              <div className="text-center py-12 space-y-2">
                <Sparkles className="w-8 h-8 text-emerald-400 mx-auto opacity-80" />
                <p className="text-sm font-medium text-[#F8FAFC]">
                  Ask BISTRO AI anything about live orders, sales trends, inventory, or dish recommendations.
                </p>
                <p className="text-xs text-[#94A3B8]">
                  Nemotron 3.5 Super VL selects and executes parameterized MySQL tools in real time.
                </p>
              </div>
            )}

            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-xl px-4 py-3 text-xs sm:text-sm leading-relaxed whitespace-pre-wrap ${
                    msg.role === 'user'
                      ? 'bg-emerald-500/20 border border-emerald-500/40 text-[#F8FAFC]'
                      : 'bg-[#090D16] border border-[#1E293B] text-slate-200'
                  }`}
                >
                  <div className="flex items-center gap-2 text-[10px] font-mono text-[#94A3B8] mb-1">
                    <span>{msg.role === 'user' ? 'YOU' : 'BISTRO AI (NEMOTRON)'}</span>
                    {msg.toolsUsed && msg.toolsUsed.length > 0 && (
                      <span className="text-cyan-300">
                        · tools: {Array.from(new Set(msg.toolsUsed)).join(', ')}
                      </span>
                    )}
                  </div>
                  {msg.content}
                </div>
              </div>
            ))}
            <div ref={chatEndRef} />
          </div>

          {/* Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSend();
            }}
            className="p-4 border-t border-[#1E293B] flex items-center gap-2.5"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about top dishes, low-stock ingredients, sales comparison, or request an inventory update..."
              className="flex-1 px-3.5 py-2.5 text-xs sm:text-sm bg-[#090D16] text-[#F8FAFC] border border-[#1E293B] rounded-lg focus:outline-none focus:border-emerald-500"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-slate-950 bg-emerald-500 rounded-lg hover:bg-emerald-400 disabled:opacity-50 transition-colors"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{sending ? 'Thinking...' : 'Send'}</span>
            </button>
          </form>
        </section>

        {/* Right Column: Confirmations + Tool Execution Traces */}
        <div className="space-y-6">
          {/* Action Confirmation Interface */}
          <section className="glass-panel border border-violet-500/25 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-violet-400" />
                <h3 className="font-display text-sm font-semibold text-[#F8FAFC]">
                  Authorized Write Confirmations
                </h3>
              </div>
              <span className="text-[11px] font-mono text-[#94A3B8]">
                {confirmations.filter((c) => c.status === 'Pending').length} pending
              </span>
            </div>

            {confirmations.length === 0 ? (
              <p className="text-xs text-[#94A3B8]">
                Write requests (such as updating inventory or order status) appear here for explicit
                approval before modifying MySQL.
              </p>
            ) : (
              <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
                {confirmations.map((conf) => (
                  <div
                    key={conf.confirmation_id}
                    className="rounded-lg bg-[#090D16] border border-[#1E293B] p-3.5 text-xs space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="font-mono text-[10px] text-cyan-300">
                          {conf.target_table} · {conf.action_type}
                        </span>
                        <h4 className="font-semibold text-[#F8FAFC] mt-0.5">{conf.title}</h4>
                      </div>
                      <span
                        className={`px-2 py-0.5 text-[10px] rounded border shrink-0 ${
                          conf.status === 'Pending'
                            ? 'text-amber-300 bg-amber-500/15 border-amber-500/35'
                            : conf.status === 'Approved'
                              ? 'text-emerald-300 bg-emerald-500/15 border-emerald-500/35'
                              : 'text-rose-300 bg-rose-500/15 border-rose-500/35'
                        }`}
                      >
                        {conf.status}
                      </span>
                    </div>

                    <p className="text-[#94A3B8]">{conf.description}</p>

                    <div className="grid grid-cols-2 gap-2 font-mono text-[10px]">
                      <div className="p-2 rounded bg-[#0F172A] border border-[#1E293B]">
                        <span className="text-[#94A3B8] block">Current</span>
                        <pre className="text-slate-300 whitespace-pre-wrap break-all mt-0.5">
                          {JSON.stringify(conf.current_value)}
                        </pre>
                      </div>
                      <div className="p-2 rounded bg-[#0F172A] border border-[#1E293B]">
                        <span className="text-emerald-400 block">Proposed</span>
                        <pre className="text-emerald-200 whitespace-pre-wrap break-all mt-0.5">
                          {JSON.stringify(conf.proposed_value)}
                        </pre>
                      </div>
                    </div>

                    {conf.verified_value && (
                      <div className="p-2 rounded bg-emerald-500/10 border border-emerald-500/30 text-[11px] font-mono text-emerald-300 flex items-start gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>Verified DB: {JSON.stringify(conf.verified_value)}</span>
                      </div>
                    )}

                    {conf.status === 'Pending' && (
                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          disabled={confirmingId === conf.confirmation_id}
                          onClick={() => void handleConfirm(conf.confirmation_id, 'approve')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-slate-950 bg-emerald-400 rounded-md hover:bg-emerald-300 disabled:opacity-50"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Confirm &amp; Execute</span>
                        </button>
                        <button
                          type="button"
                          disabled={confirmingId === conf.confirmation_id}
                          onClick={() => void handleConfirm(conf.confirmation_id, 'reject')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-rose-300 bg-rose-500/15 border border-rose-500/35 rounded-md hover:bg-rose-500/25 disabled:opacity-50"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>Cancel</span>
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Tool Execution Traces */}
          <section className="glass-panel border border-[#1E293B] rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Wrench className="w-4 h-4 text-cyan-400" />
                <h3 className="font-display text-sm font-semibold text-[#F8FAFC]">
                  Tool Execution Status
                </h3>
              </div>
              <span className="text-[11px] font-mono text-[#94A3B8]">
                {toolTraces.length} call(s)
              </span>
            </div>

            {toolTraces.length === 0 ? (
              <p className="text-xs text-[#94A3B8]">
                When Nemotron invokes tools, each tool name, argument payload, latency, and result
                summary appears here.
              </p>
            ) : (
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {toolTraces.map((tr, i) => (
                  <div
                    key={`${tr.tool_name}-${i}`}
                    className="rounded-lg bg-[#090D16] border border-[#1E293B] p-3 text-[11px] font-mono space-y-1"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-cyan-300 font-semibold">
                        #{tr.iteration} {tr.tool_name}
                      </span>
                      <span
                        className={tr.status === 'ok' ? 'text-emerald-400' : 'text-rose-400'}
                      >
                        {tr.status.toUpperCase()} · {tr.duration_ms}ms
                      </span>
                    </div>
                    <div className="text-[#94A3B8] break-all">
                      args: {JSON.stringify(tr.arguments)}
                    </div>
                    <div className="text-slate-300 break-all">
                      result: {JSON.stringify(tr.result_summary)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
