import {
  ArrowRight,
  Award,
  CalendarClock,
  CreditCard,
  Plus,
  Receipt,
  TrendingUp,
  Users,
  UtensilsCrossed,
} from 'lucide-react';
import { motion } from 'motion/react';
import { formatCurrency, formatShortDateTime } from '../lib/api.ts';
import type { DashboardSummary, DiningTable, Order, OrderStatus } from '../types/restaurant.ts';
import { AnimatedCounter } from './AnimatedCounter.tsx';
import { OrderStatusBadge, ReservationStatusBadge, TableStatusBadge } from './StatusLabel.tsx';

interface OverviewViewProps {
  summary: DashboardSummary | null;
  tables: DiningTable[];
  loading: boolean;
  onNavigate: (tab: 'orders' | 'menu' | 'tables' | 'customers' | 'payments') => void;
  onOpenNewOrder: () => void;
  onAdvanceOrder: (orderId: number, nextStatus: OrderStatus) => Promise<void>;
  onOpenPaymentForOrder: (order: Order) => void;
}

const EASE_OUT = [0.16, 1, 0.3, 1] as const;

export function OverviewView({
  summary,
  tables,
  loading,
  onNavigate,
  onOpenNewOrder,
  onAdvanceOrder,
  onOpenPaymentForOrder,
}: OverviewViewProps) {
  if (loading && !summary) {
    return (
      <div className="space-y-6">
        <div className="glass-panel border border-[#1E293B] rounded-xl h-32 animate-pulse" />
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((idx) => (
            <div
              key={idx}
              className="glass-panel border border-[#1E293B] rounded-xl p-5 h-28 animate-pulse"
            />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 glass-panel border border-[#1E293B] rounded-xl h-80 animate-pulse" />
          <div className="glass-panel border border-[#1E293B] rounded-xl h-80 animate-pulse" />
        </div>
      </div>
    );
  }

  if (!summary) return null;

  const {
    metrics,
    revenueByCategory,
    topDishes,
    statusBreakdown,
    recentOrders,
    recentPayments,
    todayReservations,
  } = summary;

  const maxCategoryRev = Math.max(...revenueByCategory.map((c) => c.revenue), 1);
  const activeOrders = recentOrders.filter((o) => o.status !== 'Completed' && o.status !== 'Cancelled');
  const occupancyPct =
    metrics.totalTablesCount > 0
      ? Math.round((metrics.occupiedTablesCount / metrics.totalTablesCount) * 100)
      : 0;

  return (
    <div className="space-y-6">
      {/* Executive Command Summary Banner */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: EASE_OUT }}
        className="glass-panel border border-[#1E293B] rounded-xl p-5 sm:p-6 relative overflow-hidden"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-12 -top-12 w-64 h-64 rounded-full opacity-40"
          style={{
            background: 'radial-gradient(circle, rgba(16, 185, 129, 0.22) 0%, transparent 70%)',
          }}
        />
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-medium text-emerald-400">
              <TrendingUp className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Restaurant Operations Command Center</span>
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-semibold text-[#F8FAFC] tracking-tight text-balance">
              Service, Kitchen &amp; Revenue Overview
            </h2>
            <p className="text-xs sm:text-sm text-[#94A3B8] tabular-nums">
              Kitchen pipeline: <span className="text-amber-300 font-medium">{statusBreakdown.pending} pending</span>
              {' · '}
              <span className="text-cyan-300 font-medium">{statusBreakdown.preparing} preparing</span>
              {' · '}
              <span className="text-emerald-300 font-medium">{statusBreakdown.served} served</span>
              {' · '}
              <span className="text-slate-300">{statusBreakdown.completed} completed</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <motion.button
              type="button"
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.96 }}
              onClick={onOpenNewOrder}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-950 bg-emerald-500 rounded-lg hover:bg-emerald-400 shadow-[0_0_18px_rgba(16,185,129,0.28)] whitespace-nowrap transition-colors"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Create Order</span>
            </motion.button>
            <button
              type="button"
              onClick={() => onNavigate('tables')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-200 bg-[#0B1120] border border-[#1E293B] hover:border-emerald-500/40 rounded-lg whitespace-nowrap transition-colors"
            >
              <CalendarClock className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
              <span>Floor &amp; Bookings</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('customers')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-200 bg-[#0B1120] border border-[#1E293B] hover:border-emerald-500/40 rounded-lg whitespace-nowrap transition-colors"
            >
              <Users className="w-3.5 h-3.5 text-cyan-400" aria-hidden="true" />
              <span>Customers</span>
            </button>
          </div>
        </div>
      </motion.section>

      {/* 4-Column Staggered KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4" aria-label="Key Restaurant Metrics">
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: 0.04, ease: EASE_OUT }}
          whileHover={{ scale: 1.01 }}
          className="glass-panel border border-[#1E293B] hover:border-emerald-500/45 hover:shadow-[0_0_24px_rgba(16,185,129,0.1)] rounded-xl p-5 transition-[border-color,box-shadow] duration-200"
        >
          <div className="flex items-center justify-between text-xs font-medium text-[#94A3B8]">
            <span>Total Collected Revenue</span>
            <CreditCard className="w-4 h-4 text-emerald-400/80" aria-hidden="true" />
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold text-[#F8FAFC] tabular-nums tracking-tight">
            <AnimatedCounter value={metrics.totalRevenue} formatter={formatCurrency} />
          </div>
          <div className="mt-2 text-xs text-[#94A3B8] tabular-nums">
            Today: <span className="text-emerald-300 font-mono">{formatCurrency(metrics.todayRevenue)}</span> · Avg check{' '}
            <span className="text-slate-200 font-mono">{formatCurrency(metrics.averageOrderValue)}</span>
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: 0.09, ease: EASE_OUT }}
          whileHover={{ scale: 1.01 }}
          className="glass-panel border border-[#1E293B] hover:border-emerald-500/45 hover:shadow-[0_0_24px_rgba(16,185,129,0.1)] rounded-xl p-5 transition-[border-color,box-shadow] duration-200"
        >
          <div className="flex items-center justify-between text-xs font-medium text-[#94A3B8]">
            <span>Active Kitchen &amp; Floor Orders</span>
            <Receipt className="w-4 h-4 text-cyan-400/80" aria-hidden="true" />
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold text-[#F8FAFC] tabular-nums tracking-tight">
            <AnimatedCounter value={metrics.activeOrdersCount} />
          </div>
          <div className="mt-2 text-xs text-[#94A3B8] tabular-nums">
            <span className="text-amber-300">{statusBreakdown.pending} pending</span> ·{' '}
            <span className="text-cyan-300">{statusBreakdown.preparing} cooking</span> ·{' '}
            <span className="text-emerald-300">{statusBreakdown.served} served</span>
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: 0.14, ease: EASE_OUT }}
          whileHover={{ scale: 1.01 }}
          className="glass-panel border border-[#1E293B] hover:border-emerald-500/45 hover:shadow-[0_0_24px_rgba(16,185,129,0.1)] rounded-xl p-5 transition-[border-color,box-shadow] duration-200"
        >
          <div className="flex items-center justify-between text-xs font-medium text-[#94A3B8]">
            <span>Table Occupancy</span>
            <UtensilsCrossed className="w-4 h-4 text-amber-400/80" aria-hidden="true" />
          </div>
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <span className="font-mono text-2xl font-semibold text-[#F8FAFC] tabular-nums tracking-tight">
              <AnimatedCounter value={metrics.occupiedTablesCount} /> / {metrics.totalTablesCount}
            </span>
            <span className="font-mono text-xs text-emerald-400 tabular-nums">{occupancyPct}% full</span>
          </div>
          <div className="mt-2.5 h-1.5 w-full bg-slate-800 rounded-full overflow-hidden">
            <motion.div
              initial={{ width: '0%' }}
              animate={{ width: `${occupancyPct}%` }}
              transition={{ duration: 0.65, delay: 0.2, ease: EASE_OUT }}
              className="h-full bg-emerald-500 rounded-full"
            />
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: 0.19, ease: EASE_OUT }}
          whileHover={{ scale: 1.01 }}
          className="glass-panel border border-[#1E293B] hover:border-emerald-500/45 hover:shadow-[0_0_24px_rgba(16,185,129,0.1)] rounded-xl p-5 transition-[border-color,box-shadow] duration-200"
        >
          <div className="flex items-center justify-between text-xs font-medium text-[#94A3B8]">
            <span>Upcoming Reservations</span>
            <CalendarClock className="w-4 h-4 text-emerald-400/80" aria-hidden="true" />
          </div>
          <div className="mt-2 font-mono text-2xl font-semibold text-[#F8FAFC] tabular-nums tracking-tight">
            <AnimatedCounter value={metrics.upcomingReservationsCount} />
          </div>
          <div className="mt-2 text-xs text-[#94A3B8] tabular-nums">
            <span className="text-slate-200 font-mono">{metrics.totalCustomersCount}</span> registered guests in directory
          </div>
        </motion.div>
      </section>

      {/* Main 2-Column Operational Split */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-stretch">
        {/* Live Active Orders Queue */}
        <motion.section
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.22, ease: EASE_OUT }}
          className="xl:col-span-2 glass-panel border border-[#1E293B] hover:border-slate-700 rounded-xl overflow-hidden transition-colors flex flex-col"
        >
          <div className="flex items-center justify-between px-5 py-4 border-b border-[#1E293B]">
            <div>
              <h2 className="text-base font-semibold text-[#F8FAFC]">Active Service Queue</h2>
              <p className="text-xs text-[#94A3B8] mt-0.5">
                Live orders requiring kitchen progression or payment settlement
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('orders')}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-400 hover:text-emerald-300 whitespace-nowrap shrink-0 transition-colors"
            >
              <span>Manage All Orders</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          {activeOrders.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm font-medium text-slate-200">No active orders in the kitchen queue</p>
              <p className="text-xs text-[#94A3B8] mt-1">
                Create a new dine-in, takeout, or delivery order to begin tracking.
              </p>
              <motion.button
                type="button"
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.96 }}
                onClick={onOpenNewOrder}
                className="mt-4 px-4 py-2 text-xs font-semibold text-slate-950 bg-emerald-500 rounded-lg hover:bg-emerald-400 shadow-[0_0_18px_rgba(16,185,129,0.25)] transition-colors"
              >
                Create First Order
              </motion.button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#1E293B] bg-slate-900/50 text-xs font-medium text-[#94A3B8]">
                    <th className="py-2.5 px-5">Order</th>
                    <th className="py-2.5 px-4">Guest &amp; Dishes</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4 text-right">Total</th>
                    <th className="py-2.5 px-5 text-right">Next Step</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E293B] text-sm">
                  {activeOrders.map((order) => {
                    const dishSummary = order.items
                      .slice(0, 2)
                      .map((it) => `${it.quantity}x ${it.item_name}`)
                      .join(', ');
                    const extraCount = order.items.length > 2 ? ` +${order.items.length - 2} more` : '';
                    return (
                      <tr
                        key={order.order_id}
                        className="group hover:bg-slate-800/45 transition-colors duration-150"
                      >
                        <td className="py-3.5 px-5 font-mono text-xs font-semibold text-[#F8FAFC] tabular-nums whitespace-nowrap group-hover:translate-x-0.5 transition-transform duration-150">
                          <div>{order.order_number}</div>
                          <div className="text-[11px] font-normal text-[#94A3B8] mt-0.5">
                            {order.order_type}
                            {order.table_number ? ` · ${order.table_number}` : ''}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 max-w-xs">
                          <div className="font-medium text-[#F8FAFC] truncate">{order.customer_name}</div>
                          <div className="text-xs text-[#94A3B8] truncate mt-0.5">
                            {dishSummary}
                            {extraCount}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <OrderStatusBadge status={order.status} livePulse />
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono font-medium text-[#F8FAFC] tabular-nums">
                          {formatCurrency(order.total_amount)}
                        </td>
                        <td className="py-3.5 px-5 text-right whitespace-nowrap">
                          {order.status === 'Pending' && (
                            <motion.button
                              type="button"
                              whileHover={{ scale: 1.03 }}
                              whileTap={{ scale: 0.95 }}
                              onClick={() => onAdvanceOrder(order.order_id, 'Preparing')}
                              className="px-3 py-1.5 text-xs font-medium text-cyan-300 bg-cyan-500/12 border border-cyan-500/30 rounded-md hover:bg-cyan-500/20 transition-colors"
                            >
                              Start Prep
                            </motion.button>
                          )}
                          {order.status === 'Preparing' && (
                            <motion.button
                              type="button"
                              whileHover={{ scale: 1.03 }}
                              whileTap={{ scale: 0.95 }}
                              onClick={() => onAdvanceOrder(order.order_id, 'Served')}
                              className="px-3 py-1.5 text-xs font-medium text-emerald-300 bg-emerald-500/12 border border-emerald-500/30 rounded-md hover:bg-emerald-500/20 transition-colors"
                            >
                              Mark Served
                            </motion.button>
                          )}
                          {order.status === 'Served' && !order.payment && (
                            <motion.button
                              type="button"
                              whileHover={{ scale: 1.03 }}
                              whileTap={{ scale: 0.95 }}
                              onClick={() => onOpenPaymentForOrder(order)}
                              className="px-3 py-1.5 text-xs font-semibold text-slate-950 bg-emerald-500 rounded-md hover:bg-emerald-400 shadow-[0_0_16px_rgba(16,185,129,0.25)] transition-colors"
                            >
                              Settle Bill
                            </motion.button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {activeOrders.length > 0 && (
            <div className="mt-auto px-5 py-3 border-t border-[#1E293B] bg-slate-900/40 flex flex-wrap items-center justify-between gap-3 text-xs text-[#94A3B8]">
              <div className="tabular-nums">
                Showing <span className="font-mono text-[#F8FAFC] font-medium">{activeOrders.length}</span> active{' '}
                {activeOrders.length === 1 ? 'order' : 'orders'} in kitchen &amp; floor pipeline
              </div>
              <button
                type="button"
                onClick={onOpenNewOrder}
                className="inline-flex items-center gap-1 text-xs font-medium text-emerald-400 hover:text-emerald-300 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Add Queue Order</span>
              </button>
            </div>
          )}
        </motion.section>

        {/* Right Column: Sales by Category + Top Selling Dishes */}
        <div className="space-y-6">
          <motion.section
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.26, ease: EASE_OUT }}
            className="glass-panel border border-[#1E293B] hover:border-slate-700 rounded-xl p-5 transition-colors"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-[#F8FAFC]">Sales by Category</h2>
              <button
                type="button"
                onClick={() => onNavigate('menu')}
                className="text-xs font-medium text-emerald-400 hover:text-emerald-300 transition-colors"
              >
                Menu Catalog
              </button>
            </div>
            <p className="text-xs text-[#94A3B8] mt-0.5">Aggregated from itemized order lines</p>

            <div className="mt-5 space-y-4">
              {revenueByCategory.map((cat, idx) => {
                const pct = Math.round((cat.revenue / maxCategoryRev) * 100);
                const widthPct = `${Math.max(pct, cat.revenue > 0 ? 4 : 0)}%`;
                return (
                  <div key={cat.category} className="group">
                    <div className="flex items-baseline justify-between text-xs mb-1.5">
                      <span className="font-medium text-slate-200 group-hover:text-white transition-colors">
                        {cat.category}
                      </span>
                      <span className="font-mono text-[#94A3B8] tabular-nums">
                        <span className="text-slate-200">{formatCurrency(cat.revenue)}</span> · {cat.unitsSold} sold
                      </span>
                    </div>
                    <div className="h-2 w-full bg-slate-800/90 rounded-full overflow-hidden border border-slate-800">
                      <motion.div
                        initial={{ width: '0%' }}
                        animate={{ width: widthPct }}
                        transition={{ duration: 0.7, delay: 0.3 + idx * 0.06, ease: EASE_OUT }}
                        className="relative h-full bg-gradient-to-r from-emerald-600 to-emerald-400 rounded-full shadow-[0_0_12px_rgba(16,185,129,0.35)] overflow-hidden"
                      >
                        <span
                          aria-hidden="true"
                          className="progress-shimmer absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/35 to-transparent -translate-x-full"
                        />
                      </motion.div>
                    </div>
                  </div>
                );
              })}
            </div>
          </motion.section>

          <motion.section
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.3, ease: EASE_OUT }}
            className="glass-panel border border-[#1E293B] hover:border-slate-700 rounded-xl p-5 transition-colors"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Award className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                <h2 className="text-base font-semibold text-[#F8FAFC]">Top Selling Dishes</h2>
              </div>
              <span className="text-xs text-[#94A3B8]">By volume</span>
            </div>

            {topDishes.length === 0 ? (
              <p className="mt-4 text-xs text-[#94A3B8]">No dish sales recorded yet.</p>
            ) : (
              <div className="mt-4 divide-y divide-[#1E293B]">
                {topDishes.map((dish, idx) => (
                  <div key={dish.item_id} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0 flex items-center gap-2.5">
                      <span className="font-mono text-xs text-emerald-400 w-5 tabular-nums">
                        0{idx + 1}
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-[#F8FAFC] truncate">{dish.name}</div>
                        <div className="text-[11px] text-[#94A3B8]">
                          {dish.category} · <span className="tabular-nums">{dish.unitsSold} ordered</span>
                        </div>
                      </div>
                    </div>
                    <span className="font-mono text-xs font-semibold text-slate-200 tabular-nums shrink-0">
                      {formatCurrency(dish.revenue)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </motion.section>
        </div>
      </div>

      {/* Live Dining Floor Matrix */}
      <motion.section
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, delay: 0.34, ease: EASE_OUT }}
        className="glass-panel border border-[#1E293B] hover:border-slate-700 rounded-xl p-5 transition-colors"
      >
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-base font-semibold text-[#F8FAFC]">Live Dining Floor Matrix</h2>
            <p className="text-xs text-[#94A3B8] mt-0.5">
              Real-time status across all {tables.length} dining tables
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('tables')}
            className="text-xs font-medium text-emerald-400 hover:text-emerald-300 transition-colors whitespace-nowrap"
          >
            Manage Tables →
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 lg:grid-cols-10 gap-2.5">
          {tables.map((t) => (
            <button
              key={t.table_id}
              type="button"
              onClick={() => onNavigate('tables')}
              className="text-left p-3 rounded-lg bg-[#0B1120]/80 border border-[#1E293B] hover:border-emerald-500/40 transition-colors flex flex-col justify-between gap-2"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="font-mono text-xs font-semibold text-[#F8FAFC]">{t.table_number}</span>
                <span className="font-mono text-[11px] text-[#94A3B8] tabular-nums">{t.capacity}p</span>
              </div>
              <TableStatusBadge status={t.status} />
            </button>
          ))}
        </div>
      </motion.section>

      {/* Bottom Row: Today's Reservations + Recent Payments */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <motion.section
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.38, ease: EASE_OUT }}
          className="glass-panel border border-[#1E293B] hover:border-slate-700 rounded-xl overflow-hidden transition-colors"
        >
          <div className="flex items-center justify-between px-5 py-4 border-b border-[#1E293B]">
            <div>
              <h2 className="text-base font-semibold text-[#F8FAFC]">Today&apos;s Reservations</h2>
              <p className="text-xs text-[#94A3B8] mt-0.5">Scheduled dining room arrivals</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('tables')}
              className="text-xs font-medium text-emerald-400 hover:text-emerald-300 whitespace-nowrap shrink-0 transition-colors"
            >
              Floor &amp; Bookings →
            </button>
          </div>

          {todayReservations.length === 0 ? (
            <div className="p-6 text-center text-xs text-[#94A3B8]">
              No reservations booked for today.
            </div>
          ) : (
            <div className="divide-y divide-[#1E293B]">
              {todayReservations.map((res) => (
                <div
                  key={res.reservation_id}
                  className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-800/40 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-[#F8FAFC] truncate">{res.customer_name}</div>
                    <div className="text-xs text-[#94A3B8] tabular-nums mt-0.5">
                      <span className="font-mono text-slate-300">{res.time_slot}</span> · Table {res.table_number} (
                      {res.table_section}) · Party of {res.party_size}
                    </div>
                  </div>
                  <ReservationStatusBadge status={res.status} />
                </div>
              ))}
            </div>
          )}
        </motion.section>

        <motion.section
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.42, ease: EASE_OUT }}
          className="glass-panel border border-[#1E293B] hover:border-slate-700 rounded-xl overflow-hidden transition-colors"
        >
          <div className="flex items-center justify-between px-5 py-4 border-b border-[#1E293B]">
            <div>
              <h2 className="text-base font-semibold text-[#F8FAFC]">Recent Settlements</h2>
              <p className="text-xs text-[#94A3B8] mt-0.5">Latest verified payment transactions</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('payments')}
              className="text-xs font-medium text-emerald-400 hover:text-emerald-300 whitespace-nowrap shrink-0 transition-colors"
            >
              All Payments →
            </button>
          </div>

          {recentPayments.length === 0 ? (
            <div className="p-6 text-center text-xs text-[#94A3B8]">
              No payments recorded yet.
            </div>
          ) : (
            <div className="divide-y divide-[#1E293B]">
              {recentPayments.map((pay) => (
                <div
                  key={pay.payment_id}
                  className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-800/40 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-sm font-medium text-[#F8FAFC]">
                      <span className="font-mono text-xs text-emerald-400">{pay.order_number}</span>
                      <span aria-hidden="true" className="text-slate-600">·</span>
                      <span className="truncate">{pay.customer_name}</span>
                    </div>
                    <div className="text-xs text-[#94A3B8] mt-0.5">
                      {pay.payment_method} · <span className="font-mono">{pay.transaction_ref}</span> ·{' '}
                      {formatShortDateTime(pay.paid_at)}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="font-mono text-sm font-semibold text-[#F8FAFC] tabular-nums">
                      {formatCurrency(pay.amount_paid + pay.tip_amount)}
                    </div>
                    {pay.tip_amount > 0 && (
                      <div className="text-xs text-[#94A3B8] font-mono tabular-nums">
                        incl. {formatCurrency(pay.tip_amount)} tip
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </motion.section>
      </div>
    </div>
  );
}
