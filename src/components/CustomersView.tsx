import { useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Edit2, Search, Trash2, UserPlus, X } from 'lucide-react';
import { motion } from 'motion/react';
import { formatCurrency, formatShortDateTime } from '../lib/api.ts';
import type { Customer, LoyaltyTier, Order, Reservation } from '../types/restaurant.ts';
import { OrderStatusBadge } from './StatusLabel.tsx';

interface CustomersViewProps {
  customers: Customer[];
  orders: Order[];
  reservations: Reservation[];
  loading: boolean;
  onCreateCustomer: (payload: {
    full_name: string;
    phone: string;
    email?: string;
    loyalty_tier: LoyaltyTier;
    notes?: string;
  }) => Promise<void>;
  onUpdateCustomer: (
    id: number,
    payload: Partial<{
      full_name: string;
      phone: string;
      email: string;
      loyalty_tier: LoyaltyTier;
      notes: string;
    }>
  ) => Promise<void>;
  onDeleteCustomer: (id: number) => Promise<void>;
}

const TIERS: LoyaltyTier[] = ['Regular', 'Silver', 'Gold', 'VIP'];

export function CustomersView({
  customers,
  orders,
  reservations,
  loading,
  onCreateCustomer,
  onUpdateCustomer,
  onDeleteCustomer,
}: CustomersViewProps) {
  const [search, setSearch] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState<number | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [addExpanded, setAddExpanded] = useState(true);
  const nameInputRef = useRef<HTMLInputElement | null>(null);

  // Inline Add Customer Section state
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newTier, setNewTier] = useState<LoyaltyTier>('Regular');
  const [newNotes, setNewNotes] = useState('');
  const [addError, setAddError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  // Edit Customer Modal state
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editTier, setEditTier] = useState<LoyaltyTier>('Regular');
  const [editNotes, setEditNotes] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const filtered = useMemo(() => {
    if (!search.trim()) return customers;
    const q = search.toLowerCase();
    return customers.filter(
      (c) =>
        c.full_name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.loyalty_tier.toLowerCase().includes(q)
    );
  }, [customers, search]);

  const selectedCustomer = useMemo(() => {
    if (selectedCustomerId) {
      const found = filtered.find((c) => c.customer_id === selectedCustomerId);
      if (found) return found;
    }
    return filtered[0] ?? null;
  }, [filtered, selectedCustomerId]);

  const customerOrders = useMemo(() => {
    if (!selectedCustomer) return [];
    return orders.filter((o) => o.customer_id === selectedCustomer.customer_id);
  }, [orders, selectedCustomer]);

  const customerReservations = useMemo(() => {
    if (!selectedCustomer) return [];
    return reservations.filter((r) => r.customer_id === selectedCustomer.customer_id);
  }, [reservations, selectedCustomer]);

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddError(null);
    if (newName.trim().length < 2) {
      setAddError('Customer name must be at least 2 characters.');
      return;
    }
    if (newPhone.trim().length < 5) {
      setAddError('Valid phone number is required.');
      return;
    }

    setAdding(true);
    try {
      await onCreateCustomer({
        full_name: newName.trim(),
        phone: newPhone.trim(),
        email: newEmail.trim(),
        loyalty_tier: newTier,
        notes: newNotes.trim(),
      });
      setNewName('');
      setNewPhone('');
      setNewEmail('');
      setNewTier('Regular');
      setNewNotes('');
    } catch (err) {
      setAddError(err instanceof Error ? err.message : 'Unable to add customer.');
    } finally {
      setAdding(false);
    }
  };

  const openEditModal = (c: Customer) => {
    setEditingCustomer(c);
    setEditName(c.full_name);
    setEditPhone(c.phone);
    setEditEmail(c.email);
    setEditTier(c.loyalty_tier);
    setEditNotes(c.notes);
    setEditError(null);
    setEditModalOpen(true);
  };

  const handleEditSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCustomer) return;
    setEditError(null);
    if (editName.trim().length < 2) {
      setEditError('Customer name must be at least 2 characters.');
      return;
    }
    if (editPhone.trim().length < 5) {
      setEditError('Valid phone number is required.');
      return;
    }

    setSavingEdit(true);
    try {
      await onUpdateCustomer(editingCustomer.customer_id, {
        full_name: editName.trim(),
        phone: editPhone.trim(),
        email: editEmail.trim(),
        loyalty_tier: editTier,
        notes: editNotes.trim(),
      });
      setEditModalOpen(false);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Unable to update customer.');
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Dedicated Inline Add New Customer Section */}
      <section className="glass-panel border border-[#1E293B] hover:border-emerald-500/35 rounded-xl overflow-hidden transition-colors">
        <div className="px-5 py-4 border-b border-[#1E293B] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0">
              <UserPlus className="w-4 h-4 text-emerald-400" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[#F8FAFC]">Add New Customer</h2>
              <p className="text-xs text-[#94A3B8]">
                Register guest contact details, loyalty tier, and dining preferences directly to the database
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setAddExpanded((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#94A3B8] hover:text-[#F8FAFC] bg-[#0B1120] border border-[#1E293B] rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <span>{addExpanded ? 'Hide Form' : 'Show Form'}</span>
            {addExpanded ? (
              <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
            )}
          </button>
        </div>

        {addExpanded && (
          <form onSubmit={handleAddSubmit} className="p-5 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
              <div>
                <label htmlFor="add-customer-name" className="block text-xs font-medium text-[#94A3B8] mb-1.5">
                  Full Name *
                </label>
                <input
                  id="add-customer-name"
                  ref={nameInputRef}
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g. Sophia Laurent"
                  className="w-full px-3 py-2 text-sm bg-[#0B1120] text-[#F8FAFC] placeholder:text-slate-500 border border-[#1E293B] rounded-lg focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                />
              </div>

              <div>
                <label htmlFor="add-customer-phone" className="block text-xs font-medium text-[#94A3B8] mb-1.5">
                  Phone Number *
                </label>
                <input
                  id="add-customer-phone"
                  type="text"
                  required
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  placeholder="+1 (415) 555-0199"
                  className="w-full px-3 py-2 text-sm font-mono bg-[#0B1120] text-[#F8FAFC] placeholder:text-slate-500 border border-[#1E293B] rounded-lg focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                />
              </div>

              <div>
                <label htmlFor="add-customer-email" className="block text-xs font-medium text-[#94A3B8] mb-1.5">
                  Email Address
                </label>
                <input
                  id="add-customer-email"
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="sophia@example.com"
                  className="w-full px-3 py-2 text-sm bg-[#0B1120] text-[#F8FAFC] placeholder:text-slate-500 border border-[#1E293B] rounded-lg focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                />
              </div>

              <div>
                <label htmlFor="add-customer-tier" className="block text-xs font-medium text-[#94A3B8] mb-1.5">
                  Loyalty Tier
                </label>
                <select
                  id="add-customer-tier"
                  value={newTier}
                  onChange={(e) => setNewTier(e.target.value as LoyaltyTier)}
                  className="w-full px-3 py-2 text-sm bg-[#0B1120] text-[#F8FAFC] border border-[#1E293B] rounded-lg focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                >
                  {TIERS.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-col md:flex-row md:items-end gap-4">
              <div className="flex-1">
                <label htmlFor="add-customer-notes" className="block text-xs font-medium text-[#94A3B8] mb-1.5">
                  Dietary &amp; Seating Preferences
                </label>
                <input
                  id="add-customer-notes"
                  type="text"
                  value={newNotes}
                  onChange={(e) => setNewNotes(e.target.value)}
                  placeholder="Allergies, preferred table section, celebratory notes..."
                  className="w-full px-3 py-2 text-sm bg-[#0B1120] text-[#F8FAFC] placeholder:text-slate-500 border border-[#1E293B] rounded-lg focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                />
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {(newName || newPhone || newEmail || newNotes) && (
                  <button
                    type="button"
                    onClick={() => {
                      setNewName('');
                      setNewPhone('');
                      setNewEmail('');
                      setNewTier('Regular');
                      setNewNotes('');
                      setAddError(null);
                    }}
                    className="px-3.5 py-2 text-xs font-medium text-[#94A3B8] hover:text-[#F8FAFC] bg-[#0B1120] border border-[#1E293B] rounded-lg transition-colors"
                  >
                    Clear
                  </button>
                )}
                <motion.button
                  type="submit"
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.96 }}
                  disabled={adding}
                  className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-slate-950 bg-emerald-500 rounded-lg hover:bg-emerald-400 shadow-[0_0_18px_rgba(16,185,129,0.24)] disabled:opacity-50 whitespace-nowrap transition-colors"
                >
                  <UserPlus className="w-4 h-4" aria-hidden="true" />
                  <span>{adding ? 'Adding Customer...' : 'Add Customer'}</span>
                </motion.button>
              </div>
            </div>

            {addError && (
              <div className="p-2.5 text-xs text-rose-300 bg-rose-500/12 border border-rose-500/30 rounded-lg">
                {addError}
              </div>
            )}
          </form>
        )}
      </section>

      {/* Directory Search Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-[#F8FAFC]">Customer Directory</h2>
          <p className="text-xs text-[#94A3B8] mt-0.5 tabular-nums">
            {customers.length} registered guests · Aggregated order counts and lifetime spend
          </p>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, phone, email..."
            className="pl-9 pr-3 py-2 text-sm bg-[#0B1120] text-[#F8FAFC] placeholder:text-slate-500 border border-[#1E293B] rounded-lg focus:outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 w-full sm:w-64"
          />
        </div>
      </div>

      {/* Directory + Profile Split */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <section className="xl:col-span-8 glass-panel border border-[#1E293B] hover:border-slate-700 rounded-xl overflow-hidden transition-colors">
          {loading && customers.length === 0 ? (
            <div className="p-8 space-y-3">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-12 bg-slate-800/70 rounded animate-pulse" />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm font-medium text-[#F8FAFC]">No customers found</p>
              <p className="text-xs text-[#94A3B8] mt-1">
                Use the Add New Customer section above to register a guest profile.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#1E293B] bg-slate-900/50 text-xs font-medium text-[#94A3B8]">
                    <th className="py-2.5 px-5">Customer</th>
                    <th className="py-2.5 px-4">Phone &amp; Email</th>
                    <th className="py-2.5 px-4">Tier</th>
                    <th className="py-2.5 px-4 text-right">Orders</th>
                    <th className="py-2.5 px-5 text-right">Lifetime Spend</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E293B] text-sm">
                  {filtered.map((c) => {
                    const isSelected = selectedCustomer?.customer_id === c.customer_id;
                    return (
                      <tr
                        key={c.customer_id}
                        onClick={() => setSelectedCustomerId(c.customer_id)}
                        className={`cursor-pointer transition-colors duration-150 ${
                          isSelected ? 'bg-emerald-500/10' : 'hover:bg-slate-800/45'
                        }`}
                      >
                        <td className="py-3 px-5 font-medium text-[#F8FAFC]">{c.full_name}</td>
                        <td className="py-3 px-4">
                          <div className="font-mono text-xs text-slate-300 tabular-nums">{c.phone}</div>
                          <div className="text-xs text-[#94A3B8]">{c.email || 'No email'}</div>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-300">{c.loyalty_tier}</td>
                        <td className="py-3 px-4 text-right font-mono text-xs text-slate-300 tabular-nums">
                          {c.order_count}
                        </td>
                        <td className="py-3 px-5 text-right font-mono font-medium text-emerald-400 tabular-nums">
                          {formatCurrency(c.total_spent)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Customer History Drawer */}
        <aside className="xl:col-span-4 glass-panel border border-[#1E293B] hover:border-slate-700 rounded-xl p-5 transition-colors">
          {!selectedCustomer ? (
            <div className="py-12 text-center text-sm text-[#94A3B8]">
              Select a customer to view preferences and order history.
            </div>
          ) : (
            <div className="space-y-5">
              <div className="flex items-start justify-between gap-3 pb-4 border-b border-[#1E293B]">
                <div>
                  <h3 className="text-base font-semibold text-[#F8FAFC]">{selectedCustomer.full_name}</h3>
                  <div className="text-xs text-[#94A3B8] mt-1">
                    {selectedCustomer.loyalty_tier} Member · {selectedCustomer.order_count} orders ·{' '}
                    {selectedCustomer.reservation_count} bookings
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => openEditModal(selectedCustomer)}
                    className="p-1.5 text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-slate-800 rounded-md"
                    aria-label="Edit customer"
                  >
                    <Edit2 className="w-4 h-4" />
                  </button>
                  {confirmDeleteId === selectedCustomer.customer_id ? (
                    <button
                      type="button"
                      onClick={async () => {
                        await onDeleteCustomer(selectedCustomer.customer_id);
                        setConfirmDeleteId(null);
                      }}
                      className="px-2 py-1 text-xs font-medium text-white bg-rose-600 rounded hover:bg-rose-500"
                    >
                      Confirm Delete
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(selectedCustomer.customer_id)}
                      className="p-1.5 text-[#94A3B8] hover:text-rose-400 hover:bg-rose-500/10 rounded-md"
                      aria-label="Delete customer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-[#94A3B8]">Phone</span>
                  <span className="font-mono text-slate-200 tabular-nums">{selectedCustomer.phone}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#94A3B8]">Email</span>
                  <span className="text-slate-200">{selectedCustomer.email || '—'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#94A3B8]">Lifetime Spend</span>
                  <span className="font-mono font-semibold text-emerald-400 tabular-nums">
                    {formatCurrency(selectedCustomer.total_spent)}
                  </span>
                </div>
              </div>

              {selectedCustomer.notes && (
                <div className="p-3 bg-[#0B1120] border border-[#1E293B] rounded-lg text-xs text-[#94A3B8]">
                  <span className="font-medium text-[#F8FAFC]">Guest Notes:</span> {selectedCustomer.notes}
                </div>
              )}

              <div>
                <h4 className="text-xs font-medium text-[#94A3B8] mb-2">Recent Orders</h4>
                {customerOrders.length === 0 ? (
                  <p className="text-xs text-slate-500">No orders recorded for this guest.</p>
                ) : (
                  <div className="divide-y divide-[#1E293B] border border-[#1E293B] rounded-lg overflow-hidden bg-[#0B1120]/70">
                    {customerOrders.slice(0, 5).map((o) => (
                      <div key={o.order_id} className="px-3 py-2.5 flex items-center justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs font-semibold text-[#F8FAFC]">{o.order_number}</span>
                            <OrderStatusBadge status={o.status} />
                          </div>
                          <div className="text-xs text-[#94A3B8] mt-0.5">{formatShortDateTime(o.created_at)}</div>
                        </div>
                        <span className="font-mono text-xs font-medium text-[#F8FAFC] tabular-nums">
                          {formatCurrency(o.total_amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {customerReservations.length > 0 && (
                <div>
                  <h4 className="text-xs font-medium text-[#94A3B8] mb-2">Reservations</h4>
                  <div className="space-y-1.5">
                    {customerReservations.slice(0, 3).map((r) => (
                      <div key={r.reservation_id} className="text-xs text-slate-300 flex justify-between">
                        <span className="font-mono tabular-nums">
                          {r.reservation_date} {r.time_slot} · {r.table_number}
                        </span>
                        <span className="text-[#94A3B8]">{r.status}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </aside>
      </div>

      {/* Edit Customer Modal */}
      {editModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <motion.form
            initial={{ opacity: 0, scale: 0.97, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            onSubmit={handleEditSave}
            className="bg-[#0F172A]/95 backdrop-blur-xl border border-[#1E293B] rounded-xl w-full max-w-md overflow-hidden shadow-2xl"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#1E293B]">
              <h2 className="text-base font-semibold text-[#F8FAFC]">Edit Customer Profile</h2>
              <button
                type="button"
                onClick={() => setEditModalOpen(false)}
                className="p-1.5 text-[#94A3B8] hover:text-[#F8FAFC] rounded-lg"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#94A3B8] mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-[#0B1120] text-[#F8FAFC] border border-[#1E293B] rounded-lg focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#94A3B8] mb-1">Phone Number</label>
                  <input
                    type="text"
                    required
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-[#0B1120] text-[#F8FAFC] border border-[#1E293B] rounded-lg focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#94A3B8] mb-1">Loyalty Tier</label>
                  <select
                    value={editTier}
                    onChange={(e) => setEditTier(e.target.value as LoyaltyTier)}
                    className="w-full px-3 py-2 text-sm bg-[#0B1120] text-[#F8FAFC] border border-[#1E293B] rounded-lg focus:outline-none focus:border-emerald-500"
                  >
                    {TIERS.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#94A3B8] mb-1">Email (optional)</label>
                <input
                  type="email"
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-[#0B1120] text-[#F8FAFC] border border-[#1E293B] rounded-lg focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#94A3B8] mb-1">Dietary &amp; Seating Notes</label>
                <textarea
                  rows={2}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-[#0B1120] text-[#F8FAFC] border border-[#1E293B] rounded-lg focus:outline-none focus:border-emerald-500"
                />
              </div>

              {editError && (
                <div className="p-2.5 text-xs text-rose-300 bg-rose-500/12 border border-rose-500/30 rounded-lg">
                  {editError}
                </div>
              )}
            </div>

            <div className="px-6 py-4 border-t border-[#1E293B] bg-[#090D16]/60 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditModalOpen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-300 bg-slate-800 border border-[#1E293B] rounded-lg hover:bg-slate-700"
              >
                Cancel
              </button>
              <motion.button
                type="submit"
                whileTap={{ scale: 0.96 }}
                disabled={savingEdit}
                className="px-4 py-2 text-xs font-semibold text-slate-950 bg-emerald-500 rounded-lg hover:bg-emerald-400 disabled:opacity-50"
              >
                {savingEdit ? 'Saving...' : 'Save Changes'}
              </motion.button>
            </div>
          </motion.form>
        </div>
      )}
    </div>
  );
}
