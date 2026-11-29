import { useMemo, useState } from 'react';
import { Calendar, Plus, Users, X } from 'lucide-react';
import { motion } from 'motion/react';
import type {
  Customer,
  DiningTable,
  Reservation,
  ReservationStatus,
  TableSection,
  TableStatus,
} from '../types/restaurant.ts';
import { ReservationStatusBadge, TableStatusBadge } from './StatusLabel.tsx';

interface TablesReservationsViewProps {
  tables: DiningTable[];
  reservations: Reservation[];
  customers: Customer[];
  loading: boolean;
  onUpdateTableStatus: (tableId: number, status: TableStatus) => Promise<void>;
  onCreateReservation: (payload: {
    customer_id: number;
    table_id: number;
    reservation_date: string;
    time_slot: string;
    party_size: number;
    special_requests?: string;
  }) => Promise<void>;
  onUpdateReservationStatus: (reservationId: number, status: ReservationStatus) => Promise<void>;
  onStartOrderForTable: (customerId: number | null, tableId: number) => void;
}

const SECTIONS: Array<'All' | TableSection> = ['All', 'Main Hall', 'Window', 'Patio', 'Private Lounge'];

function getTodayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function TablesReservationsView({
  tables,
  reservations,
  customers,
  loading,
  onUpdateTableStatus,
  onCreateReservation,
  onUpdateReservationStatus,
  onStartOrderForTable,
}: TablesReservationsViewProps) {
  const [sectionFilter, setSectionFilter] = useState<'All' | TableSection>('All');
  const [resFilter, setResFilter] = useState<'All' | ReservationStatus>('All');
  const [modalOpen, setModalOpen] = useState(false);

  const [customerId, setCustomerId] = useState('');
  const [tableId, setTableId] = useState('');
  const [resDate, setResDate] = useState(getTodayDateString());
  const [timeSlot, setTimeSlot] = useState('19:00');
  const [partySize, setPartySize] = useState('2');
  const [specialRequests, setSpecialRequests] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const filteredTables = useMemo(() => {
    if (sectionFilter === 'All') return tables;
    return tables.filter((t) => t.section === sectionFilter);
  }, [tables, sectionFilter]);

  const filteredReservations = useMemo(() => {
    if (resFilter === 'All') return reservations;
    return reservations.filter((r) => r.status === resFilter);
  }, [reservations, resFilter]);

  const openModalForTable = (prefillTableId?: number) => {
    setCustomerId(customers[0] ? String(customers[0].customer_id) : '');
    setTableId(prefillTableId ? String(prefillTableId) : tables[0] ? String(tables[0].table_id) : '');
    setResDate(getTodayDateString());
    setTimeSlot('19:30');
    setPartySize('2');
    setSpecialRequests('');
    setFormError(null);
    setModalOpen(true);
  };

  const handleSubmitReservation = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!customerId || !tableId) {
      setFormError('Select both a customer and a dining table.');
      return;
    }
    setSubmitting(true);
    try {
      await onCreateReservation({
        customer_id: Number(customerId),
        table_id: Number(tableId),
        reservation_date: resDate,
        time_slot: timeSlot,
        party_size: Number(partySize),
        special_requests: specialRequests,
      });
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to book reservation.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Section 1: Dining Floor Grid */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[#F8FAFC]">Dining Floor Overview</h2>
            <p className="text-xs text-[#94A3B8] mt-0.5">
              Live table occupancy, seating capacities, and instant order assignment
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-[#0B1120] border border-[#1E293B] rounded-lg overflow-x-auto">
            {SECTIONS.map((sec) => (
              <button
                key={sec}
                type="button"
                onClick={() => setSectionFilter(sec)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors ${
                  sectionFilter === sec
                    ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                    : 'text-[#94A3B8] hover:text-[#F8FAFC] border border-transparent'
                }`}
              >
                {sec}
              </button>
            ))}
          </div>
        </div>

        {loading && tables.length === 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-36 glass-panel border border-[#1E293B] rounded-xl animate-pulse" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            {filteredTables.map((table) => (
              <motion.div
                key={table.table_id}
                whileHover={{ scale: 1.01 }}
                transition={{ duration: 0.15 }}
                className="glass-panel border border-[#1E293B] hover:border-emerald-500/40 rounded-xl p-4 flex flex-col justify-between gap-3 transition-colors"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-base font-semibold text-[#F8FAFC]">
                      {table.table_number}
                    </span>
                    <TableStatusBadge status={table.status} />
                  </div>
                  <div className="mt-1.5 flex items-center gap-2 text-xs text-[#94A3B8]">
                    <span className="inline-flex items-center gap-1">
                      <Users className="w-3.5 h-3.5" aria-hidden="true" />
                      <span className="tabular-nums">{table.capacity} seats</span>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{table.section}</span>
                  </div>
                  {table.active_order_number && (
                    <div className="mt-2 text-xs font-mono text-emerald-400 font-medium">
                      Active: {table.active_order_number}
                    </div>
                  )}
                </div>

                <div className="pt-2.5 border-t border-[#1E293B] flex items-center justify-between gap-2">
                  {table.status === 'Available' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => onStartOrderForTable(null, table.table_id)}
                        className="text-xs font-medium text-emerald-400 hover:text-emerald-300"
                      >
                        Seat &amp; Order
                      </button>
                      <button
                        type="button"
                        onClick={() => openModalForTable(table.table_id)}
                        className="text-xs text-[#94A3B8] hover:text-[#F8FAFC]"
                      >
                        Reserve
                      </button>
                    </>
                  ) : (
                    <>
                      <select
                        aria-label={`Change status for ${table.table_number}`}
                        value={table.status}
                        onChange={(e) => onUpdateTableStatus(table.table_id, e.target.value as TableStatus)}
                        className="text-xs bg-[#0B1120] border border-[#1E293B] rounded px-2 py-1 text-slate-200 focus:outline-none focus:border-emerald-500"
                      >
                        <option value="Available">Available</option>
                        <option value="Occupied">Occupied</option>
                        <option value="Reserved">Reserved</option>
                      </select>
                      {!table.active_order_number && (
                        <button
                          type="button"
                          onClick={() => onStartOrderForTable(null, table.table_id)}
                          className="text-xs font-medium text-emerald-400 hover:text-emerald-300"
                        >
                          New Order
                        </button>
                      )}
                    </>
                  )}
                </div>
              </motion.div>
            ))}
          </div>
        )}
      </section>

      {/* Section 2: Reservations Ledger */}
      <section className="glass-panel border border-[#1E293B] hover:border-slate-700 rounded-xl overflow-hidden transition-colors">
        <div className="px-5 py-4 border-b border-[#1E293B] flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[#F8FAFC]">Table Reservations</h2>
            <p className="text-xs text-[#94A3B8] mt-0.5">
              Scheduled bookings with party size validation and table conflict protection
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 p-1 bg-[#0B1120] border border-[#1E293B] rounded-lg">
              {(['All', 'Confirmed', 'Seated', 'Completed', 'Cancelled'] as Array<'All' | ReservationStatus>).map(
                (st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setResFilter(st)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                      resFilter === st
                        ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                        : 'text-[#94A3B8] hover:text-[#F8FAFC] border border-transparent'
                    }`}
                  >
                    {st}
                  </button>
                )
              )}
            </div>
            <motion.button
              type="button"
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.96 }}
              onClick={() => openModalForTable()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-950 bg-emerald-500 rounded-lg hover:bg-emerald-400 shadow-[0_0_18px_rgba(16,185,129,0.22)] whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Book Reservation</span>
            </motion.button>
          </div>
        </div>

        {filteredReservations.length === 0 ? (
          <div className="p-10 text-center">
            <Calendar className="w-6 h-6 text-[#94A3B8] mx-auto mb-2" aria-hidden="true" />
            <p className="text-sm font-medium text-[#F8FAFC]">No reservations found</p>
            <p className="text-xs text-[#94A3B8] mt-1">Create a booking to reserve a table for upcoming guests.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#1E293B] bg-slate-900/50 text-xs font-medium text-[#94A3B8]">
                  <th className="py-2.5 px-5">Date &amp; Time</th>
                  <th className="py-2.5 px-4">Guest</th>
                  <th className="py-2.5 px-4">Table</th>
                  <th className="py-2.5 px-4">Party</th>
                  <th className="py-2.5 px-4">Special Requests</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E293B] text-sm">
                {filteredReservations.map((res) => (
                  <tr key={res.reservation_id} className="hover:bg-slate-800/45 transition-colors">
                    <td className="py-3 px-5 font-mono text-xs text-[#F8FAFC] tabular-nums whitespace-nowrap">
                      {res.reservation_date} · {res.time_slot}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-[#F8FAFC]">{res.customer_name}</div>
                      <div className="text-xs text-[#94A3B8] font-mono tabular-nums">{res.customer_phone}</div>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-300 whitespace-nowrap">
                      <span className="font-mono font-semibold text-[#F8FAFC]">{res.table_number}</span>
                      {' · '}
                      {res.table_section}
                    </td>
                    <td className="py-3 px-4 text-xs font-mono text-slate-300 tabular-nums">
                      {res.party_size} / {res.table_capacity}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#94A3B8] max-w-xs truncate">
                      {res.special_requests || '—'}
                    </td>
                    <td className="py-3 px-4">
                      <ReservationStatusBadge status={res.status} />
                    </td>
                    <td className="py-3 px-5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        {res.status === 'Confirmed' && (
                          <>
                            <button
                              type="button"
                              onClick={async () => {
                                await onUpdateReservationStatus(res.reservation_id, 'Seated');
                                onStartOrderForTable(res.customer_id, res.table_id);
                              }}
                              className="px-2.5 py-1 text-xs font-medium text-emerald-300 bg-emerald-500/12 border border-emerald-500/30 rounded hover:bg-emerald-500/20"
                            >
                              Seat &amp; Order
                            </button>
                            <button
                              type="button"
                              onClick={() => onUpdateReservationStatus(res.reservation_id, 'Cancelled')}
                              className="px-2.5 py-1 text-xs font-medium text-rose-300 hover:bg-rose-500/15 rounded"
                            >
                              Cancel
                            </button>
                          </>
                        )}
                        {res.status === 'Seated' && (
                          <button
                            type="button"
                            onClick={() => onUpdateReservationStatus(res.reservation_id, 'Completed')}
                            className="px-2.5 py-1 text-xs font-medium text-slate-200 bg-slate-800 border border-[#1E293B] rounded hover:bg-slate-700"
                          >
                            Complete
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Book Reservation Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <motion.form
            initial={{ opacity: 0, scale: 0.97, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            onSubmit={handleSubmitReservation}
            className="bg-[#0F172A]/95 backdrop-blur-xl border border-[#1E293B] rounded-xl w-full max-w-md overflow-hidden shadow-2xl"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#1E293B]">
              <h2 className="text-base font-semibold text-[#F8FAFC]">New Table Reservation</h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 text-[#94A3B8] hover:text-[#F8FAFC] rounded-lg"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#94A3B8] mb-1">Guest</label>
                <select
                  required
                  value={customerId}
                  onChange={(e) => setCustomerId(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-[#0B1120] text-[#F8FAFC] border border-[#1E293B] rounded-lg focus:outline-none focus:border-emerald-500"
                >
                  <option value="">Select customer...</option>
                  {customers.map((c) => (
                    <option key={c.customer_id} value={c.customer_id}>
                      {c.full_name} ({c.phone})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#94A3B8] mb-1">Dining Table</label>
                <select
                  required
                  value={tableId}
                  onChange={(e) => setTableId(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-[#0B1120] text-[#F8FAFC] border border-[#1E293B] rounded-lg focus:outline-none focus:border-emerald-500"
                >
                  <option value="">Select table...</option>
                  {tables.map((t) => (
                    <option key={t.table_id} value={t.table_id}>
                      {t.table_number} · {t.section} (Max {t.capacity} seats)
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-1">
                  <label className="block text-xs font-medium text-[#94A3B8] mb-1">Party Size</label>
                  <input
                    type="number"
                    min="1"
                    max="20"
                    required
                    value={partySize}
                    onChange={(e) => setPartySize(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono bg-[#0B1120] text-[#F8FAFC] border border-[#1E293B] rounded-lg focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div className="col-span-1">
                  <label className="block text-xs font-medium text-[#94A3B8] mb-1">Date</label>
                  <input
                    type="date"
                    required
                    value={resDate}
                    onChange={(e) => setResDate(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs font-mono bg-[#0B1120] text-[#F8FAFC] border border-[#1E293B] rounded-lg focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div className="col-span-1">
                  <label className="block text-xs font-medium text-[#94A3B8] mb-1">Time</label>
                  <input
                    type="time"
                    required
                    value={timeSlot}
                    onChange={(e) => setTimeSlot(e.target.value)}
                    className="w-full px-2.5 py-2 text-xs font-mono bg-[#0B1120] text-[#F8FAFC] border border-[#1E293B] rounded-lg focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#94A3B8] mb-1">Special Requests</label>
                <textarea
                  rows={2}
                  value={specialRequests}
                  onChange={(e) => setSpecialRequests(e.target.value)}
                  placeholder="Allergies, seating preference, occasion..."
                  className="w-full px-3 py-2 text-sm bg-[#0B1120] text-[#F8FAFC] placeholder:text-slate-500 border border-[#1E293B] rounded-lg focus:outline-none focus:border-emerald-500"
                />
              </div>

              {formError && (
                <div className="p-2.5 text-xs text-rose-300 bg-rose-500/12 border border-rose-500/30 rounded-lg">
                  {formError}
                </div>
              )}
            </div>

            <div className="px-6 py-4 border-t border-[#1E293B] bg-[#090D16]/60 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-300 bg-slate-800 border border-[#1E293B] rounded-lg hover:bg-slate-700"
              >
                Cancel
              </button>
              <motion.button
                type="submit"
                whileTap={{ scale: 0.96 }}
                disabled={submitting}
                className="px-4 py-2 text-xs font-semibold text-slate-950 bg-emerald-500 rounded-lg hover:bg-emerald-400 disabled:opacity-50"
              >
                {submitting ? 'Booking...' : 'Confirm Reservation'}
              </motion.button>
            </div>
          </motion.form>
        </div>
      )}
    </div>
  );
}
