import { useMemo, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import { motion } from 'motion/react';
import { formatCurrency, formatShortDateTime } from '../lib/api.ts';
import type { Order, OrderStatus } from '../types/restaurant.ts';
import { OrderStatusBadge } from './StatusLabel.tsx';

interface OrdersViewProps {
  orders: Order[];
  loading: boolean;
  onOpenNewOrder: () => void;
  onUpdateStatus: (orderId: number, status: OrderStatus) => Promise<void>;
  onOpenPayment: (order: Order) => void;
  onViewReceipt: (order: Order) => void;
}

const STATUS_FILTERS: Array<'All' | OrderStatus> = ['All', 'Pending', 'Preparing', 'Served', 'Completed', 'Cancelled'];

export function OrdersView({
  orders,
  loading,
  onOpenNewOrder,
  onUpdateStatus,
  onOpenPayment,
  onViewReceipt,
}: OrdersViewProps) {
  const [statusFilter, setStatusFilter] = useState<'All' | OrderStatus>('All');
  const [search, setSearch] = useState('');
  const [selectedOrderId, setSelectedOrderId] = useState<number | null>(null);
  const [busyOrderId, setBusyOrderId] = useState<number | null>(null);

  const filteredOrders = useMemo(() => {
    return orders.filter((o) => {
      if (statusFilter !== 'All' && o.status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          o.order_number.toLowerCase().includes(q) ||
          o.customer_name.toLowerCase().includes(q) ||
          (o.table_number ?? '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [orders, statusFilter, search]);

  const selectedOrder = useMemo(() => {
    if (selectedOrderId) {
      const found = filteredOrders.find((o) => o.order_id === selectedOrderId);
      if (found) return found;
    }
    return filteredOrders[0] ?? null;
  }, [filteredOrders, selectedOrderId]);

  const handleStatusChange = async (orderId: number, status: OrderStatus) => {
    setBusyOrderId(orderId);
    try {
      await onUpdateStatus(orderId, status);
    } finally {
      setBusyOrderId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-[#0B1120] border border-[#1E293B] rounded-lg overflow-x-auto">
          {STATUS_FILTERS.map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors ${
                statusFilter === st
                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                  : 'text-[#94A3B8] hover:text-[#F8FAFC] border border-transparent'
              }`}
            >
              {st}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search order #, guest, table..."
              className="pl-9 pr-3 py-2 text-sm bg-[#0B1120] text-[#F8FAFC] placeholder:text-slate-500 border border-[#1E293B] rounded-lg focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 w-60 transition-colors"
            />
          </div>
          <motion.button
            type="button"
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.96 }}
            onClick={onOpenNewOrder}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-950 bg-emerald-500 rounded-lg hover:bg-emerald-400 shadow-[0_0_18px_rgba(16,185,129,0.22)] whitespace-nowrap shrink-0 transition-colors"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>New Order</span>
          </motion.button>
        </div>
      </div>

      {/* Split Grid: Orders Table + Order Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <section className="xl:col-span-7 glass-panel border border-[#1E293B] hover:border-slate-700 rounded-xl overflow-hidden transition-colors">
          {loading && orders.length === 0 ? (
            <div className="p-8 space-y-3">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-12 bg-slate-800/70 rounded animate-pulse" />
              ))}
            </div>
          ) : filteredOrders.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm font-medium text-[#F8FAFC]">No orders match this view</p>
              <p className="text-xs text-[#94A3B8] mt-1">Adjust your status filter or start a fresh order ticket.</p>
              <motion.button
                type="button"
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.96 }}
                onClick={onOpenNewOrder}
                className="mt-4 px-4 py-2 text-xs font-semibold text-slate-950 bg-emerald-500 rounded-lg hover:bg-emerald-400"
              >
                Create First Order
              </motion.button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#1E293B] bg-slate-900/50 text-xs font-medium text-[#94A3B8]">
                    <th className="py-2.5 px-4">Order #</th>
                    <th className="py-2.5 px-4">Customer &amp; Channel</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4 text-right">Total</th>
                    <th className="py-2.5 px-4 text-right">Payment</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E293B] text-sm">
                  {filteredOrders.map((order) => {
                    const isSelected = selectedOrder?.order_id === order.order_id;
                    return (
                      <tr
                        key={order.order_id}
                        onClick={() => setSelectedOrderId(order.order_id)}
                        className={`cursor-pointer transition-colors duration-150 ${
                          isSelected ? 'bg-emerald-500/10' : 'hover:bg-slate-800/45'
                        }`}
                      >
                        <td className="py-3 px-4 font-mono text-xs font-semibold text-[#F8FAFC] tabular-nums whitespace-nowrap">
                          {order.order_number}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-[#F8FAFC]">{order.customer_name}</div>
                          <div className="text-xs text-[#94A3B8]">
                            {order.order_type}
                            {order.table_number ? ` · Table ${order.table_number}` : ''}
                            {' · '}
                            {formatShortDateTime(order.created_at)}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <OrderStatusBadge status={order.status} livePulse />
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-medium text-[#F8FAFC] tabular-nums">
                          {formatCurrency(order.total_amount)}
                        </td>
                        <td className="py-3 px-4 text-right text-xs whitespace-nowrap">
                          {order.payment ? (
                            <span className="font-medium text-emerald-400">{order.payment.payment_method} Paid</span>
                          ) : order.status === 'Cancelled' ? (
                            <span className="text-slate-500">Voided</span>
                          ) : (
                            <span className="text-amber-400 font-medium">Unpaid</span>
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

        {/* Order Detail Inspector */}
        <aside className="xl:col-span-5 glass-panel border border-[#1E293B] hover:border-slate-700 rounded-xl p-5 transition-colors">
          {!selectedOrder ? (
            <div className="py-12 text-center text-sm text-[#94A3B8]">
              Select an order from the list to inspect itemized dishes and billing.
            </div>
          ) : (
            <div className="space-y-5">
              <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#1E293B]">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-mono text-base font-semibold text-[#F8FAFC]">
                      {selectedOrder.order_number}
                    </h3>
                    <OrderStatusBadge status={selectedOrder.status} livePulse />
                  </div>
                  <p className="text-xs text-[#94A3B8] mt-1">
                    {selectedOrder.customer_name} · {selectedOrder.order_type}
                    {selectedOrder.table_number ? ` · Table ${selectedOrder.table_number}` : ''}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">{formatShortDateTime(selectedOrder.created_at)}</p>
                </div>
                {selectedOrder.payment && (
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.96 }}
                    onClick={() => onViewReceipt(selectedOrder)}
                    className="px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 border border-[#1E293B] rounded-md whitespace-nowrap shrink-0 transition-colors"
                  >
                    View Receipt
                  </motion.button>
                )}
              </div>

              {/* Line Items */}
              <div>
                <h4 className="text-xs font-medium text-[#94A3B8] mb-2.5">Itemized Order Lines</h4>
                <div className="divide-y divide-[#1E293B] border border-[#1E293B] rounded-lg overflow-hidden bg-[#0B1120]/70">
                  {selectedOrder.items.map((item) => (
                    <div key={item.order_item_id} className="px-3.5 py-2.5 flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-[#F8FAFC]">
                          <span className="font-mono text-xs text-emerald-400 mr-1.5 tabular-nums">
                            {item.quantity}x
                          </span>
                          {item.item_name}
                        </div>
                        <div className="text-xs text-[#94A3B8] mt-0.5 tabular-nums">
                          {item.category} · {formatCurrency(item.unit_price)} each
                          {item.special_note ? ` · Note: ${item.special_note}` : ''}
                        </div>
                      </div>
                      <span className="font-mono text-sm font-medium text-[#F8FAFC] tabular-nums shrink-0">
                        {formatCurrency(item.line_total)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {selectedOrder.notes && (
                <div className="p-3 bg-[#0B1120] border border-[#1E293B] rounded-lg text-xs text-[#94A3B8]">
                  <span className="font-medium text-[#F8FAFC]">Order Notes:</span> {selectedOrder.notes}
                </div>
              )}

              {/* Totals */}
              <div className="pt-3 border-t border-[#1E293B] space-y-1.5 text-xs">
                <div className="flex justify-between text-[#94A3B8]">
                  <span>Subtotal</span>
                  <span className="font-mono tabular-nums text-slate-200">{formatCurrency(selectedOrder.subtotal)}</span>
                </div>
                {selectedOrder.discount_amount > 0 && (
                  <div className="flex justify-between text-emerald-400">
                    <span>Discount</span>
                    <span className="font-mono tabular-nums">-{formatCurrency(selectedOrder.discount_amount)}</span>
                  </div>
                )}
                <div className="flex justify-between text-[#94A3B8]">
                  <span>Tax (8.0%)</span>
                  <span className="font-mono tabular-nums text-slate-200">{formatCurrency(selectedOrder.tax_amount)}</span>
                </div>
                <div className="flex justify-between text-sm font-semibold text-[#F8FAFC] pt-2 border-t border-[#1E293B]">
                  <span>Total Bill</span>
                  <span className="font-mono tabular-nums">{formatCurrency(selectedOrder.total_amount)}</span>
                </div>
                {selectedOrder.payment && (
                  <div className="flex justify-between text-xs text-emerald-400 pt-1">
                    <span>
                      Paid via {selectedOrder.payment.payment_method} ({selectedOrder.payment.transaction_ref})
                    </span>
                    <span className="font-mono tabular-nums">
                      {formatCurrency(selectedOrder.payment.amount_paid + selectedOrder.payment.tip_amount)}
                    </span>
                  </div>
                )}
              </div>

              {/* Status Progression Controls */}
              {selectedOrder.status !== 'Completed' && selectedOrder.status !== 'Cancelled' && (
                <div className="pt-3 border-t border-[#1E293B] flex flex-wrap items-center justify-between gap-2">
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.96 }}
                    disabled={busyOrderId === selectedOrder.order_id}
                    onClick={() => handleStatusChange(selectedOrder.order_id, 'Cancelled')}
                    className="px-3 py-2 text-xs font-medium text-rose-300 bg-rose-500/12 border border-rose-500/30 rounded-lg hover:bg-rose-500/20 disabled:opacity-50 transition-colors"
                  >
                    Cancel Order
                  </motion.button>

                  <div className="flex items-center gap-2">
                    {selectedOrder.status === 'Pending' && (
                      <motion.button
                        type="button"
                        whileHover={{ scale: 1.02 }}
                        whileTap={{ scale: 0.96 }}
                        disabled={busyOrderId === selectedOrder.order_id}
                        onClick={() => handleStatusChange(selectedOrder.order_id, 'Preparing')}
                        className="px-4 py-2 text-xs font-medium text-cyan-200 bg-cyan-500/15 border border-cyan-500/30 rounded-lg hover:bg-cyan-500/25 disabled:opacity-50 transition-colors"
                      >
                        Start Preparing
                      </motion.button>
                    )}
                    {selectedOrder.status === 'Preparing' && (
                      <motion.button
                        type="button"
                        whileHover={{ scale: 1.02 }}
                        whileTap={{ scale: 0.96 }}
                        disabled={busyOrderId === selectedOrder.order_id}
                        onClick={() => handleStatusChange(selectedOrder.order_id, 'Served')}
                        className="px-4 py-2 text-xs font-medium text-emerald-200 bg-emerald-500/15 border border-emerald-500/30 rounded-lg hover:bg-emerald-500/25 disabled:opacity-50 transition-colors"
                      >
                        Mark Served
                      </motion.button>
                    )}
                    {!selectedOrder.payment && (
                      <motion.button
                        type="button"
                        whileHover={{ scale: 1.02 }}
                        whileTap={{ scale: 0.96 }}
                        onClick={() => onOpenPayment(selectedOrder)}
                        className="px-4 py-2 text-xs font-semibold text-slate-950 bg-emerald-500 rounded-lg hover:bg-emerald-400 shadow-[0_0_16px_rgba(16,185,129,0.25)] transition-colors"
                      >
                        Record Payment
                      </motion.button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
