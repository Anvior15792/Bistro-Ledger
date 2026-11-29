import { useMemo, useState } from 'react';
import { Minus, Plus, Search, Trash2, X } from 'lucide-react';
import { motion } from 'motion/react';
import { formatCurrency } from '../lib/api.ts';
import type { Customer, DiningTable, MenuCategory, MenuItem, OrderType } from '../types/restaurant.ts';

interface NewOrderModalProps {
  isOpen: boolean;
  onClose: () => void;
  menuItems: MenuItem[];
  customers: Customer[];
  tables: DiningTable[];
  initialCustomerId?: number | null;
  initialTableId?: number | null;
  onSubmit: (payload: {
    customer_id: number | null;
    table_id: number | null;
    order_type: OrderType;
    discount_amount: number;
    notes: string;
    items: Array<{ item_id: number; quantity: number; special_note?: string }>;
  }) => Promise<void>;
}

interface CartLine {
  item: MenuItem;
  quantity: number;
  special_note: string;
}

const CATEGORIES: Array<'All' | MenuCategory> = ['All', 'Appetizers', 'Mains', 'Sides', 'Desserts', 'Beverages'];

export function NewOrderModal({
  isOpen,
  onClose,
  menuItems,
  customers,
  tables,
  initialCustomerId = null,
  initialTableId = null,
  onSubmit,
}: NewOrderModalProps) {
  const [orderType, setOrderType] = useState<OrderType>('Dine-In');
  const [customerId, setCustomerId] = useState<string>(initialCustomerId ? String(initialCustomerId) : '');
  const [tableId, setTableId] = useState<string>(initialTableId ? String(initialTableId) : '');
  const [category, setCategory] = useState<'All' | MenuCategory>('All');
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [discount, setDiscount] = useState('0');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const availableDishes = useMemo(() => {
    return menuItems.filter((item) => {
      if (!item.is_available) return false;
      if (category !== 'All' && item.category !== category) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return item.name.toLowerCase().includes(q) || item.category.toLowerCase().includes(q);
      }
      return true;
    });
  }, [menuItems, category, search]);

  if (!isOpen) return null;

  const addDish = (item: MenuItem) => {
    setCart((prev) => {
      const existing = prev.find((c) => c.item.item_id === item.item_id);
      if (existing) {
        return prev.map((c) =>
          c.item.item_id === item.item_id ? { ...c, quantity: c.quantity + 1 } : c
        );
      }
      return [...prev, { item, quantity: 1, special_note: '' }];
    });
  };

  const updateQty = (itemId: number, delta: number) => {
    setCart((prev) =>
      prev
        .map((c) => (c.item.item_id === itemId ? { ...c, quantity: c.quantity + delta } : c))
        .filter((c) => c.quantity > 0)
    );
  };

  const updateLineNote = (itemId: number, special_note: string) => {
    setCart((prev) =>
      prev.map((c) => (c.item.item_id === itemId ? { ...c, special_note } : c))
    );
  };

  const subtotal = cart.reduce((acc, c) => acc + c.item.price * c.quantity, 0);
  const parsedDiscount = Math.min(Math.max(0, Number(discount) || 0), subtotal);
  const taxable = Math.max(0, subtotal - parsedDiscount);
  const tax = Number((taxable * 0.08).toFixed(2));
  const total = Number((taxable + tax).toFixed(2));

  const handleConfirm = async () => {
    setError(null);
    if (cart.length === 0) {
      setError('Add at least one dish to the order before submitting.');
      return;
    }
    if (orderType === 'Dine-In' && !tableId) {
      setError('Select a dining table for dine-in service.');
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit({
        customer_id: customerId ? Number(customerId) : null,
        table_id: orderType === 'Dine-In' && tableId ? Number(tableId) : null,
        order_type: orderType,
        discount_amount: parsedDiscount,
        notes,
        items: cart.map((c) => ({
          item_id: c.item.item_id,
          quantity: c.quantity,
          special_note: c.special_note,
        })),
      });
      setCart([]);
      setNotes('');
      setDiscount('0');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create order.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <motion.div
        initial={{ opacity: 0, scale: 0.97, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        className="bg-[#0F172A]/95 backdrop-blur-xl border border-[#1E293B] rounded-xl w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#1E293B]">
          <div>
            <h2 className="text-lg font-semibold text-[#F8FAFC]">Create New Order</h2>
            <p className="text-xs text-[#94A3B8] mt-0.5">
              Select service channel, assign guest &amp; table, and add itemized dishes
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-[#94A3B8] hover:text-[#F8FAFC] rounded-lg hover:bg-slate-800 transition-colors"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[#1E293B]">
          {/* Left: Menu Selection */}
          <div className="lg:col-span-7 p-5 flex flex-col gap-4">
            <div className="relative">
              <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search available dishes..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-[#0B1120] text-[#F8FAFC] placeholder:text-slate-500 border border-[#1E293B] rounded-lg focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
              />
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors ${
                    category === cat
                      ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                      : 'bg-[#0B1120] text-[#94A3B8] border border-[#1E293B] hover:text-[#F8FAFC]'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 overflow-y-auto max-h-[380px] pr-1">
              {availableDishes.map((dish) => {
                const inCart = cart.find((c) => c.item.item_id === dish.item_id);
                return (
                  <button
                    key={dish.item_id}
                    type="button"
                    onClick={() => addDish(dish)}
                    className={`text-left p-3.5 rounded-lg border transition-colors flex flex-col justify-between gap-2 ${
                      inCart
                        ? 'border-emerald-500/50 bg-emerald-500/10'
                        : 'border-[#1E293B] hover:border-slate-600 bg-[#0B1120]/70'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-sm font-medium text-[#F8FAFC] leading-snug">{dish.name}</span>
                      <span className="font-mono text-xs font-semibold text-emerald-400 tabular-nums shrink-0">
                        {formatCurrency(dish.price)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-xs text-[#94A3B8]">
                      <span>
                        {dish.category} · {dish.prep_time_mins}m
                      </span>
                      {inCart ? (
                        <span className="font-mono font-semibold text-emerald-300 tabular-nums">
                          {inCart.quantity} in order
                        </span>
                      ) : (
                        <span className="text-emerald-400 font-medium">+ Add</span>
                      )}
                    </div>
                  </button>
                );
              })}
              {availableDishes.length === 0 && (
                <div className="col-span-full py-10 text-center text-sm text-[#94A3B8]">
                  No available dishes match your filter.
                </div>
              )}
            </div>
          </div>

          {/* Right: Order Ticket Builder */}
          <div className="lg:col-span-5 p-5 flex flex-col justify-between gap-4 bg-[#090D16]/60">
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#94A3B8] mb-1.5">Order Type</label>
                <div className="grid grid-cols-3 gap-1 p-1 bg-[#0B1120] border border-[#1E293B] rounded-lg">
                  {(['Dine-In', 'Takeout', 'Delivery'] as OrderType[]).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setOrderType(t)}
                      className={`py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        orderType === t
                          ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                          : 'text-[#94A3B8] hover:text-[#F8FAFC] border border-transparent'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#94A3B8] mb-1">Customer</label>
                  <select
                    value={customerId}
                    onChange={(e) => setCustomerId(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-[#0B1120] text-[#F8FAFC] border border-[#1E293B] rounded-lg focus:outline-none focus:border-emerald-500"
                  >
                    <option value="">Walk-In Guest</option>
                    {customers.map((c) => (
                      <option key={c.customer_id} value={c.customer_id}>
                        {c.full_name} ({c.loyalty_tier})
                      </option>
                    ))}
                  </select>
                </div>

                {orderType === 'Dine-In' && (
                  <div>
                    <label className="block text-xs font-medium text-[#94A3B8] mb-1">Dining Table</label>
                    <select
                      value={tableId}
                      onChange={(e) => setTableId(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-[#0B1120] text-[#F8FAFC] border border-[#1E293B] rounded-lg focus:outline-none focus:border-emerald-500"
                    >
                      <option value="">Select Table...</option>
                      {tables.map((t) => (
                        <option key={t.table_id} value={t.table_id}>
                          {t.table_number} · {t.section} ({t.capacity} seats · {t.status})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-medium text-[#94A3B8]">Order Items ({cart.length})</span>
                  {cart.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setCart([])}
                      className="text-xs text-rose-400 hover:text-rose-300"
                    >
                      Clear Ticket
                    </button>
                  )}
                </div>

                {cart.length === 0 ? (
                  <div className="p-6 bg-[#0B1120] border border-dashed border-slate-700 rounded-lg text-center text-xs text-[#94A3B8]">
                    Click dishes on the left to build the order ticket.
                  </div>
                ) : (
                  <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                    {cart.map((line) => (
                      <div key={line.item.item_id} className="p-2.5 bg-[#0B1120] border border-[#1E293B] rounded-lg">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-[#F8FAFC] truncate">{line.item.name}</span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => updateQty(line.item.item_id, -1)}
                              className="p-1 text-[#94A3B8] hover:text-[#F8FAFC] border border-[#1E293B] rounded bg-slate-900"
                              aria-label="Decrease quantity"
                            >
                              {line.quantity === 1 ? <Trash2 className="w-3 h-3" /> : <Minus className="w-3 h-3" />}
                            </button>
                            <span className="font-mono text-xs w-5 text-center text-[#F8FAFC] tabular-nums">
                              {line.quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() => updateQty(line.item.item_id, 1)}
                              className="p-1 text-[#94A3B8] hover:text-[#F8FAFC] border border-[#1E293B] rounded bg-slate-900"
                              aria-label="Increase quantity"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                            <span className="font-mono text-xs font-medium text-[#F8FAFC] w-16 text-right tabular-nums">
                              {formatCurrency(line.item.price * line.quantity)}
                            </span>
                          </div>
                        </div>
                        <input
                          type="text"
                          value={line.special_note}
                          onChange={(e) => updateLineNote(line.item.item_id, e.target.value)}
                          placeholder="Kitchen note (optional, e.g. no onions)"
                          className="mt-1.5 w-full px-2 py-1 text-xs text-slate-200 placeholder:text-slate-500 bg-slate-900/70 border border-[#1E293B] rounded focus:outline-none focus:border-emerald-500"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#94A3B8] mb-1">Discount ($)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.50"
                    value={discount}
                    onChange={(e) => setDiscount(e.target.value)}
                    className="w-full px-3 py-1.5 text-sm font-mono bg-[#0B1120] text-[#F8FAFC] border border-[#1E293B] rounded-lg focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#94A3B8] mb-1">Order Notes</label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Allergy or pacing notes"
                    className="w-full px-3 py-1.5 text-sm bg-[#0B1120] text-[#F8FAFC] placeholder:text-slate-500 border border-[#1E293B] rounded-lg focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>
            </div>

            {/* Totals & Action */}
            <div className="pt-3 border-t border-[#1E293B] space-y-3">
              <div className="space-y-1 text-xs">
                <div className="flex justify-between text-[#94A3B8]">
                  <span>Subtotal</span>
                  <span className="font-mono tabular-nums text-slate-200">{formatCurrency(subtotal)}</span>
                </div>
                {parsedDiscount > 0 && (
                  <div className="flex justify-between text-emerald-400">
                    <span>Discount</span>
                    <span className="font-mono tabular-nums">-{formatCurrency(parsedDiscount)}</span>
                  </div>
                )}
                <div className="flex justify-between text-[#94A3B8]">
                  <span>Tax (8.0%)</span>
                  <span className="font-mono tabular-nums text-slate-200">{formatCurrency(tax)}</span>
                </div>
                <div className="flex justify-between text-sm font-semibold text-[#F8FAFC] pt-1 border-t border-[#1E293B]">
                  <span>Order Total</span>
                  <span className="font-mono tabular-nums text-emerald-400">{formatCurrency(total)}</span>
                </div>
              </div>

              {error && (
                <div className="p-2.5 text-xs text-rose-300 bg-rose-500/12 border border-rose-500/30 rounded-lg">
                  {error}
                </div>
              )}

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-medium text-slate-300 bg-slate-800/80 border border-[#1E293B] rounded-lg hover:bg-slate-800"
                >
                  Cancel
                </button>
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.96 }}
                  disabled={submitting}
                  onClick={handleConfirm}
                  className="px-4 py-2 text-xs font-semibold text-slate-950 bg-emerald-500 rounded-lg hover:bg-emerald-400 shadow-[0_0_18px_rgba(16,185,129,0.25)] disabled:opacity-50 transition-colors"
                >
                  {submitting ? 'Submitting...' : 'Submit Order'}
                </motion.button>
              </div>
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
