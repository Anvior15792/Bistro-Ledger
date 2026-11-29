import { useState } from 'react';
import { CheckCircle2, CreditCard, Printer, Receipt, X } from 'lucide-react';
import { motion } from 'motion/react';
import { formatCurrency, formatShortDateTime } from '../lib/api.ts';
import type { Order, Payment, PaymentMethod } from '../types/restaurant.ts';
import { OrderStatusBadge } from './StatusLabel.tsx';

interface PaymentsViewProps {
  orders: Order[];
  payments: Payment[];
  loading: boolean;
  onOpenPaymentModal: (order: Order) => void;
  onViewReceipt: (order: Order) => void;
}

export function PaymentsView({
  orders,
  payments,
  loading,
  onOpenPaymentModal,
  onViewReceipt,
}: PaymentsViewProps) {
  const unpaidOrders = orders.filter(
    (o) => !o.payment && o.status !== 'Cancelled'
  );

  const totalCollected = payments.reduce((acc, p) => acc + p.amount_paid + p.tip_amount, 0);
  const totalTips = payments.reduce((acc, p) => acc + p.tip_amount, 0);

  return (
    <div className="space-y-8">
      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <motion.div
          whileHover={{ scale: 1.01 }}
          className="glass-panel border border-[#1E293B] hover:border-emerald-500/40 rounded-xl p-5 transition-colors"
        >
          <span className="text-xs font-medium text-[#94A3B8]">Unsettled Open Bills</span>
          <div className="mt-2 font-mono text-2xl font-semibold text-[#F8FAFC] tabular-nums">
            {unpaidOrders.length}
          </div>
          <div className="mt-1 text-xs text-[#94A3B8] font-mono tabular-nums">
            Pending value: {formatCurrency(unpaidOrders.reduce((acc, o) => acc + o.total_amount, 0))}
          </div>
        </motion.div>

        <motion.div
          whileHover={{ scale: 1.01 }}
          className="glass-panel border border-[#1E293B] hover:border-emerald-500/40 rounded-xl p-5 transition-colors"
        >
          <span className="text-xs font-medium text-[#94A3B8]">Settled Gross Receipts</span>
          <div className="mt-2 font-mono text-2xl font-semibold text-emerald-400 tabular-nums">
            {formatCurrency(totalCollected)}
          </div>
          <div className="mt-1 text-xs text-[#94A3B8] tabular-nums">
            Across {payments.length} completed payments
          </div>
        </motion.div>

        <motion.div
          whileHover={{ scale: 1.01 }}
          className="glass-panel border border-[#1E293B] hover:border-emerald-500/40 rounded-xl p-5 transition-colors"
        >
          <span className="text-xs font-medium text-[#94A3B8]">Gratuity / Tips Collected</span>
          <div className="mt-2 font-mono text-2xl font-semibold text-[#F8FAFC] tabular-nums">
            {formatCurrency(totalTips)}
          </div>
          <div className="mt-1 text-xs text-[#94A3B8]">Tracked separately per payment record</div>
        </motion.div>
      </div>

      {/* Unpaid Active Bills */}
      <section className="glass-panel border border-[#1E293B] hover:border-slate-700 rounded-xl overflow-hidden transition-colors">
        <div className="px-5 py-4 border-b border-[#1E293B]">
          <h2 className="text-base font-semibold text-[#F8FAFC]">Bills Awaiting Settlement</h2>
          <p className="text-xs text-[#94A3B8] mt-0.5">
            Active dine-in, takeout, and delivery orders ready for checkout
          </p>
        </div>

        {unpaidOrders.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#94A3B8]">
            All active orders have been settled.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#1E293B] bg-slate-900/50 text-xs font-medium text-[#94A3B8]">
                  <th className="py-2.5 px-5">Order #</th>
                  <th className="py-2.5 px-4">Guest &amp; Table</th>
                  <th className="py-2.5 px-4">Order Status</th>
                  <th className="py-2.5 px-4 text-right">Subtotal</th>
                  <th className="py-2.5 px-4 text-right">Tax</th>
                  <th className="py-2.5 px-4 text-right">Total Due</th>
                  <th className="py-2.5 px-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E293B] text-sm">
                {unpaidOrders.map((order) => (
                  <tr key={order.order_id} className="hover:bg-slate-800/45 transition-colors">
                    <td className="py-3 px-5 font-mono text-xs font-semibold text-[#F8FAFC] tabular-nums">
                      {order.order_number}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-[#F8FAFC]">{order.customer_name}</div>
                      <div className="text-xs text-[#94A3B8]">
                        {order.order_type}
                        {order.table_number ? ` · Table ${order.table_number}` : ''}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <OrderStatusBadge status={order.status} livePulse />
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs text-slate-300 tabular-nums">
                      {formatCurrency(order.subtotal)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs text-slate-300 tabular-nums">
                      {formatCurrency(order.tax_amount)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-semibold text-[#F8FAFC] tabular-nums">
                      {formatCurrency(order.total_amount)}
                    </td>
                    <td className="py-3 px-5 text-right">
                      <motion.button
                        type="button"
                        whileHover={{ scale: 1.03 }}
                        whileTap={{ scale: 0.95 }}
                        onClick={() => onOpenPaymentModal(order)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-950 bg-emerald-500 rounded-md hover:bg-emerald-400 shadow-[0_0_16px_rgba(16,185,129,0.22)] whitespace-nowrap transition-colors"
                      >
                        <CreditCard className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Settle Bill</span>
                      </motion.button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Completed Payment Ledger */}
      <section className="glass-panel border border-[#1E293B] hover:border-slate-700 rounded-xl overflow-hidden transition-colors">
        <div className="px-5 py-4 border-b border-[#1E293B]">
          <h2 className="text-base font-semibold text-[#F8FAFC]">Payment Transaction Ledger</h2>
          <p className="text-xs text-[#94A3B8] mt-0.5">
            Immutable audit trail of settled checks with itemized receipts
          </p>
        </div>

        {loading && payments.length === 0 ? (
          <div className="p-8 space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-12 bg-slate-800/70 rounded animate-pulse" />
            ))}
          </div>
        ) : payments.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#94A3B8]">
            No completed payment transactions yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#1E293B] bg-slate-900/50 text-xs font-medium text-[#94A3B8]">
                  <th className="py-2.5 px-5">Transaction Ref</th>
                  <th className="py-2.5 px-4">Order &amp; Guest</th>
                  <th className="py-2.5 px-4">Method</th>
                  <th className="py-2.5 px-4 text-right">Bill Paid</th>
                  <th className="py-2.5 px-4 text-right">Tip</th>
                  <th className="py-2.5 px-4 text-right">Total</th>
                  <th className="py-2.5 px-5 text-right">Receipt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E293B] text-sm">
                {payments.map((pay) => {
                  const linkedOrder = orders.find((o) => o.order_id === pay.order_id);
                  return (
                    <tr key={pay.payment_id} className="hover:bg-slate-800/45 transition-colors">
                      <td className="py-3 px-5 font-mono text-xs font-semibold text-[#F8FAFC] tabular-nums">
                        <div>{pay.transaction_ref}</div>
                        <div className="text-[#94A3B8] font-normal">{formatShortDateTime(pay.paid_at)}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-[#F8FAFC]">{pay.customer_name}</div>
                        <div className="text-xs text-[#94A3B8] font-mono">
                          <span className="text-emerald-400">{pay.order_number}</span> · {pay.order_type}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs">
                        <span className="inline-flex items-center gap-1.5 text-emerald-400 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{pay.payment_method}</span>
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs text-slate-300 tabular-nums">
                        {formatCurrency(pay.amount_paid)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs text-slate-300 tabular-nums">
                        {formatCurrency(pay.tip_amount)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold text-[#F8FAFC] tabular-nums">
                        {formatCurrency(pay.amount_paid + pay.tip_amount)}
                      </td>
                      <td className="py-3 px-5 text-right">
                        {linkedOrder && (
                          <button
                            type="button"
                            onClick={() => onViewReceipt(linkedOrder)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-200 bg-slate-800 border border-[#1E293B] hover:bg-slate-700 rounded transition-colors"
                          >
                            <Receipt className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Receipt</span>
                          </button>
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

interface RecordPaymentModalProps {
  order: Order | null;
  onClose: () => void;
  onSubmit: (payload: { order_id: number; payment_method: PaymentMethod; tip_amount: number }) => Promise<void>;
}

const METHODS: PaymentMethod[] = ['Card', 'Cash', 'Digital Wallet', 'Split'];

export function RecordPaymentModal({ order, onClose, onSubmit }: RecordPaymentModalProps) {
  const [method, setMethod] = useState<PaymentMethod>('Card');
  const [tip, setTip] = useState('0');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!order) return null;

  const parsedTip = Math.max(0, Number(tip) || 0);
  const grandTotal = Number((order.total_amount + parsedTip).toFixed(2));

  const applyTipPercent = (pct: number) => {
    setTip((order.subtotal * pct).toFixed(2));
  };

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await onSubmit({
        order_id: order.order_id,
        payment_method: method,
        tip_amount: parsedTip,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Payment failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <motion.form
        initial={{ opacity: 0, scale: 0.97, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        onSubmit={handleConfirm}
        className="bg-[#0F172A]/95 backdrop-blur-xl border border-[#1E293B] rounded-xl w-full max-w-md overflow-hidden shadow-2xl"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#1E293B]">
          <div>
            <h2 className="text-base font-semibold text-[#F8FAFC]">Settle Bill · {order.order_number}</h2>
            <p className="text-xs text-[#94A3B8] mt-0.5">{order.customer_name}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-[#94A3B8] hover:text-[#F8FAFC] rounded-lg"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div className="p-4 bg-[#0B1120] border border-[#1E293B] rounded-lg space-y-1.5 text-xs">
            <div className="flex justify-between text-[#94A3B8]">
              <span>Order Subtotal</span>
              <span className="font-mono tabular-nums text-slate-200">{formatCurrency(order.subtotal)}</span>
            </div>
            <div className="flex justify-between text-[#94A3B8]">
              <span>Tax (8.0%)</span>
              <span className="font-mono tabular-nums text-slate-200">{formatCurrency(order.tax_amount)}</span>
            </div>
            <div className="flex justify-between text-sm font-semibold text-[#F8FAFC] pt-1.5 border-t border-[#1E293B]">
              <span>Balance Due</span>
              <span className="font-mono tabular-nums">{formatCurrency(order.total_amount)}</span>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">Payment Method</label>
            <div className="grid grid-cols-2 gap-2">
              {METHODS.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMethod(m)}
                  className={`py-2 px-3 text-xs font-medium rounded-lg border text-left transition-colors ${
                    method === m
                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                      : 'border-[#1E293B] bg-[#0B1120] text-slate-300 hover:border-slate-600'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-medium text-[#94A3B8]">Gratuity / Tip ($)</label>
              <div className="flex items-center gap-1">
                {[0.1, 0.15, 0.18, 0.2].map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => applyTipPercent(pct)}
                    className="px-2 py-0.5 text-xs font-mono text-slate-300 bg-[#0B1120] border border-[#1E293B] hover:border-emerald-500/40 rounded"
                  >
                    {Math.round(pct * 100)}%
                  </button>
                ))}
              </div>
            </div>
            <input
              type="number"
              min="0"
              step="0.01"
              value={tip}
              onChange={(e) => setTip(e.target.value)}
              className="w-full px-3 py-2 text-sm font-mono bg-[#0B1120] text-[#F8FAFC] border border-[#1E293B] rounded-lg focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-[#1E293B]">
            <span className="text-sm font-semibold text-[#F8FAFC]">Total Charge</span>
            <span className="font-mono text-lg font-semibold text-emerald-400 tabular-nums">
              {formatCurrency(grandTotal)}
            </span>
          </div>

          {error && (
            <div className="p-2.5 text-xs text-rose-300 bg-rose-500/12 border border-rose-500/30 rounded-lg">
              {error}
            </div>
          )}
        </div>

        <div className="px-6 py-4 border-t border-[#1E293B] bg-[#090D16]/60 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-300 bg-slate-800 border border-[#1E293B] rounded-lg hover:bg-slate-700"
          >
            Cancel
          </button>
          <motion.button
            type="submit"
            whileTap={{ scale: 0.96 }}
            disabled={submitting}
            className="px-4 py-2 text-xs font-semibold text-slate-950 bg-emerald-500 rounded-lg hover:bg-emerald-400 shadow-[0_0_16px_rgba(16,185,129,0.25)] disabled:opacity-50"
          >
            {submitting ? 'Processing...' : 'Complete Payment'}
          </motion.button>
        </div>
      </motion.form>
    </div>
  );
}

export function ReceiptModal({ order, onClose }: { order: Order | null; onClose: () => void }) {
  if (!order) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <motion.div
        initial={{ opacity: 0, scale: 0.97, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        className="bg-[#0F172A]/95 backdrop-blur-xl border border-[#1E293B] rounded-xl w-full max-w-md overflow-hidden shadow-2xl print:bg-white print:text-slate-900 print:border-none"
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#1E293B] print:hidden">
          <h2 className="text-base font-semibold text-[#F8FAFC]">Itemized Guest Receipt</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-[#94A3B8] hover:text-[#F8FAFC] rounded-lg"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div className="text-center border-b border-dashed border-[#1E293B] print:border-slate-300 pb-4">
            <h3 className="font-display text-lg font-bold text-[#F8FAFC] print:text-slate-900">Bistro Ledger</h3>
            <p className="text-xs text-[#94A3B8] print:text-slate-600 mt-0.5">
              Order {order.order_number} · {order.order_type}
              {order.table_number ? ` · Table ${order.table_number}` : ''}
            </p>
            <p className="text-xs text-[#94A3B8] print:text-slate-600 mt-0.5">
              Guest: {order.customer_name} · {formatShortDateTime(order.created_at)}
            </p>
          </div>

          <div className="space-y-2 text-xs">
            {order.items.map((item) => (
              <div key={item.order_item_id} className="flex justify-between gap-3">
                <span className="text-slate-200 print:text-slate-800">
                  <span className="font-mono text-emerald-400 print:text-slate-600 mr-1.5 tabular-nums">
                    {item.quantity}x
                  </span>
                  {item.item_name}
                </span>
                <span className="font-mono text-[#F8FAFC] print:text-slate-900 tabular-nums shrink-0">
                  {formatCurrency(item.line_total)}
                </span>
              </div>
            ))}
          </div>

          <div className="border-t border-dashed border-[#1E293B] print:border-slate-300 pt-3 space-y-1 text-xs">
            <div className="flex justify-between text-[#94A3B8] print:text-slate-600">
              <span>Subtotal</span>
              <span className="font-mono tabular-nums">{formatCurrency(order.subtotal)}</span>
            </div>
            {order.discount_amount > 0 && (
              <div className="flex justify-between text-emerald-400 print:text-emerald-700">
                <span>Discount</span>
                <span className="font-mono tabular-nums">-{formatCurrency(order.discount_amount)}</span>
              </div>
            )}
            <div className="flex justify-between text-[#94A3B8] print:text-slate-600">
              <span>Tax (8.0%)</span>
              <span className="font-mono tabular-nums">{formatCurrency(order.tax_amount)}</span>
            </div>
            {order.payment && order.payment.tip_amount > 0 && (
              <div className="flex justify-between text-[#94A3B8] print:text-slate-600">
                <span>Tip</span>
                <span className="font-mono tabular-nums">{formatCurrency(order.payment.tip_amount)}</span>
              </div>
            )}
            <div className="flex justify-between text-sm font-semibold text-[#F8FAFC] print:text-slate-900 pt-2 border-t border-[#1E293B] print:border-slate-200">
              <span>Total Paid</span>
              <span className="font-mono text-emerald-400 print:text-slate-900 tabular-nums">
                {formatCurrency(order.total_amount + (order.payment?.tip_amount ?? 0))}
              </span>
            </div>
          </div>

          {order.payment && (
            <div className="pt-2 text-center text-xs text-[#94A3B8] print:text-slate-600 font-mono">
              {order.payment.payment_method} · Ref {order.payment.transaction_ref}
            </div>
          )}
        </div>

        <div className="px-6 py-4 border-t border-[#1E293B] bg-[#090D16]/60 flex justify-end gap-2 print:hidden">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-200 bg-slate-800 border border-[#1E293B] rounded-lg hover:bg-slate-700"
          >
            <Printer className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Print Receipt</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-950 bg-emerald-500 rounded-lg hover:bg-emerald-400"
          >
            Done
          </button>
        </div>
      </motion.div>
    </div>
  );
}
