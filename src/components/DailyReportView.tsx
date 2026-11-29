import { useMemo } from 'react';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  DollarSign,
  Receipt,
  TrendingUp,
} from 'lucide-react';
import { motion } from 'motion/react';
import { formatCurrency, formatShortDateTime } from '../lib/api.ts';
import type { DailyFinancialReport, Order } from '../types/restaurant.ts';
import { AnimatedCounter } from './AnimatedCounter.tsx';
import { OrderStatusBadge } from './StatusLabel.tsx';

interface DailyReportViewProps {
  selectedDate: string;
  onSelectDate: (date: string) => void;
  report: DailyFinancialReport | null;
  loading: boolean;
  orders: Order[];
  onViewReceipt: (order: Order) => void;
}

const EASE_OUT = [0.16, 1, 0.3, 1] as const;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function parseDateParts(dateStr: string): { year: number; monthIndex: number; day: number } {
  const [y, m, d] = dateStr.split('-').map(Number);
  return {
    year: y || new Date().getFullYear(),
    monthIndex: (m ? m - 1 : new Date().getMonth()),
    day: d || 1,
  };
}

function formatDateReadable(dateStr: string): string {
  const { year, monthIndex, day } = parseDateParts(dateStr);
  const d = new Date(year, monthIndex, day);
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  }).format(d);
}

function formatMonthTitle(dateStr: string): string {
  const { year, monthIndex } = parseDateParts(dateStr);
  return new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(
    new Date(year, monthIndex, 1)
  );
}

function shiftDays(dateStr: string, delta: number): string {
  const { year, monthIndex, day } = parseDateParts(dateStr);
  const d = new Date(year, monthIndex, day + delta);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function shiftMonth(dateStr: string, deltaMonths: number): string {
  const { year, monthIndex } = parseDateParts(dateStr);
  const d = new Date(year, monthIndex + deltaMonths, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
}

function getTodayStr(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function DailyReportView({
  selectedDate,
  onSelectDate,
  report,
  loading,
  orders,
  onViewReceipt,
}: DailyReportViewProps) {
  const todayStr = getTodayStr();
  const { year, monthIndex } = parseDateParts(selectedDate);

  const monthDataMap = useMemo(() => {
    const map = new Map<string, { income: number; profit: number; ordersCount: number }>();
    if (report) {
      for (const d of report.monthDays) {
        map.set(d.date, { income: d.income, profit: d.profit, ordersCount: d.ordersCount });
      }
    }
    return map;
  }, [report]);

  const calendarCells = useMemo(() => {
    const firstWeekday = new Date(year, monthIndex, 1).getDay();
    const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
    const cells: Array<{ dateStr: string | null; dayNum: number | null }> = [];
    for (let i = 0; i < firstWeekday; i++) {
      cells.push({ dateStr: null, dayNum: null });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ dateStr, dayNum: d });
    }
    return cells;
  }, [year, monthIndex]);

  const summary = report?.summary;
  const maxCatRevenue = Math.max(...(report?.categoryBreakdown.map((c) => c.revenue) ?? [1]), 1);

  return (
    <div className="space-y-6">
      {/* Selected Date Header Bar */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: EASE_OUT }}
        className="glass-panel border border-[#1E293B] rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
      >
        <div className="flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0">
            <CalendarDays className="w-5 h-5 text-emerald-400" aria-hidden="true" />
          </div>
          <div>
            <div className="text-xs font-medium text-emerald-400">Daily Financial Statement</div>
            <h2 className="font-display text-lg sm:text-xl font-semibold text-[#F8FAFC] tracking-tight">
              {formatDateReadable(selectedDate)}
            </h2>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onSelectDate(shiftDays(selectedDate, -1))}
            className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-slate-200 bg-[#0B1120] border border-[#1E293B] hover:border-slate-600 rounded-lg transition-colors"
          >
            <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Prev Day</span>
          </button>
          <input
            type="date"
            aria-label="Select report date"
            value={selectedDate}
            onChange={(e) => {
              if (e.target.value) onSelectDate(e.target.value);
            }}
            className="px-3 py-1.5 text-xs font-mono bg-[#0B1120] text-[#F8FAFC] border border-[#1E293B] rounded-lg focus:outline-none focus:border-emerald-500"
          />
          <button
            type="button"
            onClick={() => onSelectDate(shiftDays(selectedDate, 1))}
            className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-slate-200 bg-[#0B1120] border border-[#1E293B] hover:border-slate-600 rounded-lg transition-colors"
          >
            <span>Next Day</span>
            <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          {selectedDate !== todayStr && (
            <button
              type="button"
              onClick={() => onSelectDate(todayStr)}
              className="px-3 py-2 text-xs font-semibold text-slate-950 bg-emerald-500 hover:bg-emerald-400 rounded-lg transition-colors"
            >
              Today
            </button>
          )}
        </div>
      </motion.section>

      {/* 4-Column Income & Profit KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <motion.div
          whileHover={{ scale: 1.01 }}
          className="glass-panel border border-[#1E293B] hover:border-emerald-500/45 rounded-xl p-5 transition-colors"
        >
          <div className="flex items-center justify-between text-xs font-medium text-[#94A3B8]">
            <span>Gross Daily Income</span>
            <DollarSign className="w-4 h-4 text-emerald-400" aria-hidden="true" />
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold text-[#F8FAFC] tabular-nums">
            <AnimatedCounter value={summary?.grossIncome ?? 0} formatter={formatCurrency} />
          </div>
          <div className="mt-1.5 text-xs text-[#94A3B8] tabular-nums">
            Includes <span className="text-slate-200 font-mono">{formatCurrency(summary?.tipsCollected ?? 0)}</span> tips &amp;{' '}
            <span className="text-slate-200 font-mono">{formatCurrency(summary?.taxCollected ?? 0)}</span> tax
          </div>
        </motion.div>

        <motion.div
          whileHover={{ scale: 1.01 }}
          className="glass-panel border border-[#1E293B] hover:border-emerald-500/45 rounded-xl p-5 transition-colors"
        >
          <div className="flex items-center justify-between text-xs font-medium text-[#94A3B8]">
            <span>Estimated Net Profit</span>
            <TrendingUp className="w-4 h-4 text-emerald-400" aria-hidden="true" />
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold text-emerald-400 tabular-nums">
            <AnimatedCounter value={summary?.netProfit ?? 0} formatter={formatCurrency} />
          </div>
          <div className="mt-1.5 text-xs text-[#94A3B8] tabular-nums">
            Margin: <span className="text-emerald-300 font-mono">{summary?.profitMarginPct ?? 0}%</span> · Est. COGS{' '}
            <span className="text-slate-300 font-mono">{formatCurrency(summary?.estimatedCost ?? 0)}</span>
          </div>
        </motion.div>

        <motion.div
          whileHover={{ scale: 1.01 }}
          className="glass-panel border border-[#1E293B] hover:border-emerald-500/45 rounded-xl p-5 transition-colors"
        >
          <div className="flex items-center justify-between text-xs font-medium text-[#94A3B8]">
            <span>Net Sales (Excl. Tax)</span>
            <CreditCard className="w-4 h-4 text-cyan-400" aria-hidden="true" />
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold text-[#F8FAFC] tabular-nums">
            <AnimatedCounter value={summary?.netSales ?? 0} formatter={formatCurrency} />
          </div>
          <div className="mt-1.5 text-xs text-[#94A3B8] tabular-nums">
            Avg ticket: <span className="text-slate-200 font-mono">{formatCurrency(summary?.averageTicket ?? 0)}</span>
          </div>
        </motion.div>

        <motion.div
          whileHover={{ scale: 1.01 }}
          className="glass-panel border border-[#1E293B] hover:border-emerald-500/45 rounded-xl p-5 transition-colors"
        >
          <div className="flex items-center justify-between text-xs font-medium text-[#94A3B8]">
            <span>Settled Orders</span>
            <Receipt className="w-4 h-4 text-amber-400" aria-hidden="true" />
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold text-[#F8FAFC] tabular-nums">
            <AnimatedCounter value={summary?.paidOrdersCount ?? 0} />
          </div>
          <div className="mt-1.5 text-xs text-[#94A3B8] tabular-nums">
            {summary?.ordersCount ?? 0} created · {summary?.cancelledCount ?? 0} cancelled
          </div>
        </motion.div>
      </section>

      {/* Main Split: Interactive Monthly Calendar + Daily Profitability Breakdown */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Monthly Income Calendar */}
        <section className="xl:col-span-7 glass-panel border border-[#1E293B] rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-base font-semibold text-[#F8FAFC]">{formatMonthTitle(selectedDate)}</h3>
              <p className="text-xs text-[#94A3B8] mt-0.5">
                Click any date to inspect daily income, net profit, and settled bills
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onSelectDate(shiftMonth(selectedDate, -1))}
                className="p-1.5 text-[#94A3B8] hover:text-[#F8FAFC] bg-[#0B1120] border border-[#1E293B] rounded-lg"
                aria-label="Previous month"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onSelectDate(shiftMonth(selectedDate, 1))}
                className="p-1.5 text-[#94A3B8] hover:text-[#F8FAFC] bg-[#0B1120] border border-[#1E293B] rounded-lg"
                aria-label="Next month"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1.5 mb-2">
            {WEEKDAYS.map((w) => (
              <div key={w} className="text-center text-[11px] font-medium text-[#94A3B8] py-1">
                {w}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1.5">
            {calendarCells.map((cell, idx) => {
              if (!cell.dateStr || cell.dayNum === null) {
                return <div key={`empty-${idx}`} className="h-20 rounded-lg bg-[#090D16]/40" />;
              }
              const dayInfo = monthDataMap.get(cell.dateStr);
              const isSelected = cell.dateStr === selectedDate;
              const isToday = cell.dateStr === todayStr;

              return (
                <button
                  key={cell.dateStr}
                  type="button"
                  onClick={() => onSelectDate(cell.dateStr!)}
                  className={`h-20 p-2 rounded-lg border text-left flex flex-col justify-between transition-all ${
                    isSelected
                      ? 'bg-emerald-500/15 border-emerald-500 shadow-[0_0_16px_rgba(16,185,129,0.2)]'
                      : dayInfo
                        ? 'bg-[#0B1120]/90 border-[#1E293B] hover:border-emerald-500/45'
                        : 'bg-[#0B1120]/45 border-[#1E293B]/60 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between w-full">
                    <span
                      className={`font-mono text-xs font-semibold tabular-nums ${
                        isSelected ? 'text-emerald-300' : isToday ? 'text-cyan-300' : 'text-[#F8FAFC]'
                      }`}
                    >
                      {cell.dayNum}
                    </span>
                    {isToday && (
                      <span className="text-[10px] font-medium text-cyan-400">Today</span>
                    )}
                  </div>

                  {dayInfo ? (
                    <div className="space-y-0.5">
                      <div className="font-mono text-[11px] font-semibold text-emerald-400 tabular-nums truncate">
                        {formatCurrency(dayInfo.income)}
                      </div>
                      <div className="text-[10px] text-[#94A3B8] tabular-nums truncate">
                        {dayInfo.ordersCount} {dayInfo.ordersCount === 1 ? 'bill' : 'bills'}
                      </div>
                    </div>
                  ) : (
                    <div className="text-[10px] text-slate-600">—</div>
                  )}
                </button>
              );
            })}
          </div>
        </section>

        {/* Daily Category Profit & Payment Method Split */}
        <div className="xl:col-span-5 space-y-6">
          <section className="glass-panel border border-[#1E293B] rounded-xl p-5">
            <h3 className="text-base font-semibold text-[#F8FAFC]">Category Profit Breakdown</h3>
            <p className="text-xs text-[#94A3B8] mt-0.5">
              Revenue, estimated food cost (32%), and net profit on {selectedDate}
            </p>

            {loading && !report ? (
              <div className="mt-4 space-y-3">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-10 bg-slate-800/70 rounded animate-pulse" />
                ))}
              </div>
            ) : !report || report.categoryBreakdown.length === 0 ? (
              <div className="py-8 text-center text-xs text-[#94A3B8]">
                No settled sales recorded on {selectedDate}.
              </div>
            ) : (
              <div className="mt-4 space-y-4">
                {report.categoryBreakdown.map((cat) => {
                  const pct = Math.round((cat.revenue / maxCatRevenue) * 100);
                  return (
                    <div key={cat.category} className="group">
                      <div className="flex items-baseline justify-between text-xs mb-1">
                        <span className="font-medium text-[#F8FAFC]">
                          {cat.category} <span className="text-[#94A3B8]">({cat.unitsSold} sold)</span>
                        </span>
                        <span className="font-mono tabular-nums text-xs">
                          <span className="text-slate-200">{formatCurrency(cat.revenue)}</span>
                          <span className="text-slate-500"> · </span>
                          <span className="text-emerald-400">+{formatCurrency(cat.profit)} profit</span>
                        </span>
                      </div>
                      <div className="h-2 w-full bg-slate-800 rounded-full overflow-hidden">
                        <motion.div
                          initial={{ width: '0%' }}
                          animate={{ width: `${Math.max(pct, 6)}%` }}
                          transition={{ duration: 0.55, ease: EASE_OUT }}
                          className="h-full bg-gradient-to-r from-emerald-600 to-emerald-400 rounded-full"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="glass-panel border border-[#1E293B] rounded-xl p-5">
            <h3 className="text-base font-semibold text-[#F8FAFC]">Payment Method Breakdown</h3>
            <p className="text-xs text-[#94A3B8] mt-0.5">Settlement distribution for {selectedDate}</p>

            {!report || report.paymentBreakdown.length === 0 ? (
              <div className="py-6 text-center text-xs text-[#94A3B8]">
                No settled payments on this date.
              </div>
            ) : (
              <div className="mt-4 divide-y divide-[#1E293B]">
                {report.paymentBreakdown.map((pm) => (
                  <div key={pm.method} className="py-2.5 flex items-center justify-between text-xs">
                    <div>
                      <span className="font-medium text-[#F8FAFC]">{pm.method}</span>
                      <span className="text-[#94A3B8] ml-2 tabular-nums">
                        ({pm.count} {pm.count === 1 ? 'transaction' : 'transactions'})
                      </span>
                    </div>
                    <span className="font-mono font-semibold text-emerald-400 tabular-nums">
                      {formatCurrency(pm.total)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Settled Transactions & Orders for Selected Date */}
      <section className="glass-panel border border-[#1E293B] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#1E293B] flex items-center justify-between">
          <div>
            <h3 className="text-base font-semibold text-[#F8FAFC]">Orders &amp; Settlements on {selectedDate}</h3>
            <p className="text-xs text-[#94A3B8] mt-0.5">
              Complete audit log of checks opened or paid on the selected calendar day
            </p>
          </div>
          <span className="font-mono text-xs text-[#94A3B8] tabular-nums">
            {report?.dayPayments.length ?? 0} paid · {report?.dayOrders.length ?? 0} orders
          </span>
        </div>

        {!report || (report.dayPayments.length === 0 && report.dayOrders.length === 0) ? (
          <div className="p-10 text-center text-xs text-[#94A3B8]">
            No orders or payments recorded for {selectedDate}. Select another highlighted day on the calendar.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#1E293B] bg-slate-900/50 text-xs font-medium text-[#94A3B8]">
                  <th className="py-2.5 px-5">Order #</th>
                  <th className="py-2.5 px-4">Guest &amp; Channel</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4">Method / Ref</th>
                  <th className="py-2.5 px-4 text-right">Bill</th>
                  <th className="py-2.5 px-4 text-right">Tip</th>
                  <th className="py-2.5 px-5 text-right">Receipt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E293B] text-sm">
                {report.dayOrders.map((ord) => {
                  const fullOrder = orders.find((o) => o.order_id === ord.order_id) ?? ord;
                  return (
                    <tr key={ord.order_id} className="hover:bg-slate-800/45 transition-colors">
                      <td className="py-3 px-5 font-mono text-xs font-semibold text-[#F8FAFC] tabular-nums">
                        <div>{ord.order_number}</div>
                        <div className="text-[11px] font-normal text-[#94A3B8]">
                          {formatShortDateTime(ord.created_at)}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-[#F8FAFC]">{ord.customer_name}</div>
                        <div className="text-xs text-[#94A3B8]">
                          {ord.order_type}
                          {ord.table_number ? ` · Table ${ord.table_number}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <OrderStatusBadge status={ord.status} />
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-300 font-mono">
                        {ord.payment ? `${ord.payment.payment_method} · ${ord.payment.transaction_ref}` : 'Unsettled'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs text-[#F8FAFC] tabular-nums">
                        {formatCurrency(ord.total_amount)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs text-emerald-400 tabular-nums">
                        {ord.payment ? formatCurrency(ord.payment.tip_amount) : '—'}
                      </td>
                      <td className="py-3 px-5 text-right">
                        {ord.payment ? (
                          <button
                            type="button"
                            onClick={() => onViewReceipt(fullOrder)}
                            className="px-2.5 py-1 text-xs font-medium text-slate-200 bg-slate-800 border border-[#1E293B] hover:bg-slate-700 rounded transition-colors"
                          >
                            Receipt
                          </button>
                        ) : (
                          <span className="text-xs text-slate-500">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
