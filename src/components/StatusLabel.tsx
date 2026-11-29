import { AlertCircle, CheckCircle2, Clock, Flame, Utensils, XCircle } from 'lucide-react';
import type { OrderStatus, ReservationStatus, TableStatus } from '../types/restaurant.ts';

type SemanticTone = 'emerald' | 'amber' | 'cyan' | 'rose' | 'slate';

const TONE_STYLES: Record<SemanticTone, string> = {
  emerald:
    'text-emerald-300 bg-emerald-500/12 border-emerald-500/30 shadow-[0_0_12px_rgba(16,185,129,0.14)]',
  amber:
    'text-amber-300 bg-amber-500/12 border-amber-500/30 shadow-[0_0_12px_rgba(245,158,11,0.14)]',
  cyan:
    'text-cyan-300 bg-cyan-500/12 border-cyan-500/30 shadow-[0_0_12px_rgba(6,182,212,0.14)]',
  rose:
    'text-rose-300 bg-rose-500/12 border-rose-500/30',
  slate:
    'text-slate-300 bg-slate-800/80 border-slate-700',
};

export function OrderStatusBadge({
  status,
  livePulse = false,
}: {
  status: OrderStatus;
  livePulse?: boolean;
}) {
  const map: Record<
    OrderStatus,
    { tone: SemanticTone; icon: typeof Clock; pulseColor?: string }
  > = {
    Pending: { tone: 'amber', icon: Clock, pulseColor: 'bg-amber-400' },
    Preparing: { tone: 'cyan', icon: Flame, pulseColor: 'bg-cyan-400' },
    Served: { tone: 'emerald', icon: Utensils },
    Completed: { tone: 'emerald', icon: CheckCircle2 },
    Cancelled: { tone: 'rose', icon: XCircle },
  };
  const cfg = map[status];
  const Icon = cfg.icon;
  const showLiveDot = livePulse && (status === 'Pending' || status === 'Preparing');

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 text-xs font-medium rounded-md border whitespace-nowrap shrink-0 ${TONE_STYLES[cfg.tone]}`}
    >
      {showLiveDot && cfg.pulseColor ? (
        <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
          <span
            className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${cfg.pulseColor}`}
          />
          <span className={`relative inline-flex rounded-full h-2 w-2 ${cfg.pulseColor}`} />
        </span>
      ) : (
        <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      )}
      <span>{status}</span>
    </span>
  );
}

export function TableStatusBadge({ status }: { status: TableStatus }) {
  const map: Record<TableStatus, { tone: SemanticTone; icon: typeof CheckCircle2 }> = {
    Available: { tone: 'emerald', icon: CheckCircle2 },
    Occupied: { tone: 'rose', icon: Utensils },
    Reserved: { tone: 'amber', icon: Clock },
  };
  const cfg = map[status];
  const Icon = cfg.icon;
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 text-xs font-medium rounded-md border whitespace-nowrap shrink-0 ${TONE_STYLES[cfg.tone]}`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{status}</span>
    </span>
  );
}

export function ReservationStatusBadge({ status }: { status: ReservationStatus }) {
  const map: Record<ReservationStatus, { tone: SemanticTone; icon: typeof Clock }> = {
    Confirmed: { tone: 'amber', icon: Clock },
    Seated: { tone: 'cyan', icon: Utensils },
    Completed: { tone: 'emerald', icon: CheckCircle2 },
    Cancelled: { tone: 'rose', icon: AlertCircle },
  };
  const cfg = map[status];
  const Icon = cfg.icon;
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 text-xs font-medium rounded-md border whitespace-nowrap shrink-0 ${TONE_STYLES[cfg.tone]}`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{status}</span>
    </span>
  );
}
