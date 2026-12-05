import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bot,
  CalendarClock,
  CalendarDays,
  CreditCard,
  Database,
  LayoutDashboard,
  Menu,
  Plus,
  Receipt,
  Sparkles,
  Users,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import { AICommandCenterView } from './components/AICommandCenterView.tsx';
import { BistroAssistantView } from './components/BistroAssistantView.tsx';
import { CustomersView } from './components/CustomersView.tsx';
import { DailyReportView } from './components/DailyReportView.tsx';
import { MenuView } from './components/MenuView.tsx';
import { NewOrderModal } from './components/NewOrderModal.tsx';
import { OrdersView } from './components/OrdersView.tsx';
import { OverviewView } from './components/OverviewView.tsx';
import { PaymentsView, ReceiptModal, RecordPaymentModal } from './components/PaymentsView.tsx';
import { TablesReservationsView } from './components/TablesReservationsView.tsx';
import { api, formatCurrency } from './lib/api.ts';
import type {
  Customer,
  DailyFinancialReport,
  DashboardSummary,
  DiningTable,
  LoyaltyTier,
  MenuItem,
  Order,
  OrderStatus,
  OrderType,
  Payment,
  PaymentMethod,
  Reservation,
  ReservationStatus,
  TableStatus,
} from './types/restaurant.ts';

type NavTab = 'overview' | 'orders' | 'menu' | 'tables' | 'customers' | 'payments' | 'reports' | 'ai' | 'nemotron';

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'orders', label: 'Orders & POS', icon: Receipt },
  { id: 'menu', label: 'Menu Catalog', icon: UtensilsCrossed },
  { id: 'tables', label: 'Tables & Reservations', icon: CalendarClock },
  { id: 'customers', label: 'Customers', icon: Users },
  { id: 'payments', label: 'Payments & Billing', icon: CreditCard },
  { id: 'reports', label: 'Daily Income & Profit', icon: CalendarDays },
  { id: 'ai', label: 'AI Command Center', icon: Bot },
  { id: 'nemotron', label: 'Bistro AI Assistant', icon: Sparkles },
];

function getTodayLocalDate(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function getYesterdayLocalDate(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [loading, setLoading] = useState(true);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [tables, setTables] = useState<DiningTable[]>([]);
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);

  const [selectedReportDate, setSelectedReportDate] = useState<string>(getTodayLocalDate);
  const selectedReportDateRef = useRef(selectedReportDate);
  selectedReportDateRef.current = selectedReportDate;
  const [dailyReport, setDailyReport] = useState<DailyFinancialReport | null>(null);
  const [dailyReportLoading, setDailyReportLoading] = useState(false);

  const [newOrderOpen, setNewOrderOpen] = useState(false);
  const [orderPrefill, setOrderPrefill] = useState<{ customerId: number | null; tableId: number | null }>({
    customerId: null,
    tableId: null,
  });
  const [paymentOrder, setPaymentOrder] = useState<Order | null>(null);
  const [receiptOrder, setReceiptOrder] = useState<Order | null>(null);

  const notify = useCallback((type: 'success' | 'error', message: string) => {
    setToast({ type, message });
    window.setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 3600);
  }, []);

  const loadDailyReport = useCallback(async (dateStr: string) => {
    setDailyReportLoading(true);
    try {
      const reportData = await api.getDailyReport(dateStr);
      setDailyReport(reportData);
    } catch {
      // Keep main error banner for fatal initial load errors
    } finally {
      setDailyReportLoading(false);
    }
  }, []);

  const refreshAll = useCallback(async () => {
    try {
      setErrorBanner(null);
      const [dash, menu, cust, tbl, resv, ord, pay, reportData] = await Promise.all([
        api.getDashboard(),
        api.getMenu(),
        api.getCustomers(),
        api.getTables(),
        api.getReservations(),
        api.getOrders(),
        api.getPayments(),
        api.getDailyReport(selectedReportDateRef.current),
      ]);
      setSummary(dash);
      setMenuItems(menu);
      setCustomers(cust);
      setTables(tbl);
      setReservations(resv);
      setOrders(ord);
      setPayments(pay);
      setDailyReport(reportData);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to load restaurant data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  const isFirstDateRender = useRef(true);
  useEffect(() => {
    if (isFirstDateRender.current) {
      isFirstDateRender.current = false;
      return;
    }
    void loadDailyReport(selectedReportDate);
  }, [selectedReportDate, loadDailyReport]);

  const openNewOrder = (customerId: number | null = null, tableId: number | null = null) => {
    setOrderPrefill({ customerId, tableId });
    setNewOrderOpen(true);
  };

  const handleCreateOrder = async (payload: {
    customer_id: number | null;
    table_id: number | null;
    order_type: OrderType;
    discount_amount: number;
    notes: string;
    items: Array<{ item_id: number; quantity: number; special_note?: string }>;
  }) => {
    const created = await api.createOrder(payload);
    await refreshAll();
    notify('success', `Order ${created.order_number} created and sent to kitchen.`);
  };

  const handleUpdateOrderStatus = async (orderId: number, status: OrderStatus) => {
    const updated = await api.updateOrderStatus(orderId, status);
    await refreshAll();
    notify('success', `Order ${updated.order_number} updated to ${status}.`);
  };

  const handleRecordPayment = async (payload: {
    order_id: number;
    payment_method: PaymentMethod;
    tip_amount: number;
  }) => {
    const created = await api.recordPayment(payload);
    await refreshAll();
    notify('success', `Payment ${created.transaction_ref} recorded.`);
  };

  const handleCreateMenuItem = async (payload: Omit<MenuItem, 'item_id' | 'created_at'>) => {
    const created = await api.createMenuItem(payload);
    await refreshAll();
    notify('success', `${created.name} added to menu.`);
  };

  const handleUpdateMenuItem = async (
    id: number,
    payload: Partial<Omit<MenuItem, 'item_id' | 'created_at'>>
  ) => {
    const updated = await api.updateMenuItem(id, payload);
    await refreshAll();
    notify('success', `${updated.name} updated.`);
  };

  const handleDeleteMenuItem = async (id: number) => {
    try {
      await api.deleteMenuItem(id);
      await refreshAll();
      notify('success', 'Dish removed from menu.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to delete dish.');
    }
  };

  const handleUpdateTableStatus = async (tableId: number, status: TableStatus) => {
    const updated = await api.updateTableStatus(tableId, status);
    await refreshAll();
    notify('success', `Table ${updated.table_number} marked ${status}.`);
  };

  const handleCreateReservation = async (payload: {
    customer_id: number;
    table_id: number;
    reservation_date: string;
    time_slot: string;
    party_size: number;
    special_requests?: string;
  }) => {
    const created = await api.createReservation(payload);
    await refreshAll();
    notify('success', `Reservation confirmed for ${created.customer_name} at Table ${created.table_number}.`);
  };

  const handleUpdateReservationStatus = async (reservationId: number, status: ReservationStatus) => {
    await api.updateReservationStatus(reservationId, status);
    await refreshAll();
    notify('success', `Reservation updated to ${status}.`);
  };

  const handleCreateCustomer = async (payload: {
    full_name: string;
    phone: string;
    email?: string;
    loyalty_tier: LoyaltyTier;
    notes?: string;
  }) => {
    const created = await api.createCustomer(payload);
    await refreshAll();
    notify('success', `${created.full_name} added to customer directory.`);
  };

  const handleUpdateCustomer = async (
    id: number,
    payload: Partial<{
      full_name: string;
      phone: string;
      email: string;
      loyalty_tier: LoyaltyTier;
      notes: string;
    }>
  ) => {
    const updated = await api.updateCustomer(id, payload);
    await refreshAll();
    notify('success', `${updated.full_name} profile updated.`);
  };

  const handleDeleteCustomer = async (id: number) => {
    try {
      await api.deleteCustomer(id);
      await refreshAll();
      notify('success', 'Customer record deleted.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to delete customer.');
    }
  };

  const activeNavMeta = NAV_ITEMS.find((n) => n.id === activeTab) ?? NAV_ITEMS[0];

  const renderSidebar = (pillLayoutId: string) => (
    <div className="flex flex-col h-full glass-panel border-r border-[#1E293B]">
      <div className="px-5 h-16 flex items-center justify-between border-b border-[#1E293B]">
        <span className="font-display text-lg font-bold tracking-tight text-[#F8FAFC] whitespace-nowrap">
          Bistro Ledger
        </span>
        <button
          type="button"
          onClick={() => setMobileNavOpen(false)}
          className="lg:hidden p-1.5 text-[#94A3B8] hover:text-[#F8FAFC] rounded-md"
          aria-label="Close navigation"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="Primary Navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveTab(item.id);
                setMobileNavOpen(false);
              }}
              className={`relative w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                isActive ? 'text-emerald-300' : 'text-[#94A3B8] hover:text-[#F8FAFC]'
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId={pillLayoutId}
                  transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                  className="absolute inset-0 rounded-lg bg-emerald-500/15 border border-emerald-500/30 shadow-[0_0_16px_rgba(16,185,129,0.14)]"
                  aria-hidden="true"
                />
              )}
              <Icon
                className={`relative z-10 w-4 h-4 shrink-0 transition-colors ${
                  isActive ? 'text-emerald-400' : 'text-slate-500'
                }`}
                aria-hidden="true"
              />
              <span className="relative z-10">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Sidebar Calendar Selection for Daily Income & Profit */}
      <div className="px-3 pb-3">
        <div className="p-3 rounded-xl bg-[#0B1120]/90 border border-[#1E293B] space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#F8FAFC]">
              <CalendarDays className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
              <span>Income Calendar</span>
            </div>
            {dailyReport && (
              <span className="font-mono text-[11px] font-semibold text-emerald-400 tabular-nums">
                {formatCurrency(dailyReport.summary.grossIncome)}
              </span>
            )}
          </div>

          <input
            type="date"
            aria-label="Select calendar date for daily income and profit"
            value={selectedReportDate}
            onChange={(e) => {
              if (!e.target.value) return;
              setSelectedReportDate(e.target.value);
              setActiveTab('reports');
              setMobileNavOpen(false);
            }}
            style={{ colorScheme: 'dark' }}
            className="w-full px-2.5 py-1.5 text-xs font-mono bg-[#090D16] text-[#F8FAFC] border border-[#1E293B] rounded-lg focus:outline-none focus:border-emerald-500 transition-colors"
          />

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => {
                setSelectedReportDate(getTodayLocalDate());
                setActiveTab('reports');
                setMobileNavOpen(false);
              }}
              className={`px-2 py-1 text-[11px] font-medium rounded-md border transition-colors ${
                selectedReportDate === getTodayLocalDate() && activeTab === 'reports'
                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                  : 'bg-[#090D16] text-[#94A3B8] border-[#1E293B] hover:text-[#F8FAFC]'
              }`}
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedReportDate(getYesterdayLocalDate());
                setActiveTab('reports');
                setMobileNavOpen(false);
              }}
              className={`px-2 py-1 text-[11px] font-medium rounded-md border transition-colors ${
                selectedReportDate === getYesterdayLocalDate() && activeTab === 'reports'
                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                  : 'bg-[#090D16] text-[#94A3B8] border-[#1E293B] hover:text-[#F8FAFC]'
              }`}
            >
              Yesterday
            </button>
          </div>
        </div>
      </div>

      <div className="p-4 border-t border-[#1E293B]">
        <a
          href="/api/schema/mysql"
          download="restaurant_oms_mysql_schema.sql"
          className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-300 bg-[#0B1120] border border-[#1E293B] rounded-lg hover:border-emerald-500/40 hover:text-[#F8FAFC] transition-colors whitespace-nowrap"
        >
          <Database className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
          <span>Export MySQL Schema (.sql)</span>
        </a>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#090D16] text-[#F8FAFC] flex relative">
      {/* Subtle Ambient Radial Glow in Top-Right Corner */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
      >
        <div
          className="absolute -top-40 -right-40 w-[640px] h-[640px] rounded-full opacity-60"
          style={{
            background:
              'radial-gradient(circle, rgba(16, 185, 129, 0.14) 0%, rgba(6, 182, 212, 0.05) 40%, transparent 70%)',
          }}
        />
      </div>

      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen z-20">
        {renderSidebar('desktop-sidebar-pill')}
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/65 backdrop-blur-sm"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-64 h-full">{renderSidebar('mobile-sidebar-pill')}</div>
        </div>
      )}

      {/* Main Viewport */}
      <div className="flex-1 flex flex-col min-w-0 relative z-10">
        {/* Top Bar: Clean Single Title Left — Primary CTA Right */}
        <header className="h-16 glass-panel border-b border-[#1E293B] px-4 sm:px-8 flex items-center justify-between gap-8 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-2 -ml-2 text-[#94A3B8] hover:text-[#F8FAFC] rounded-lg"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="font-display text-lg font-semibold text-[#F8FAFC] truncate tracking-tight">
              {activeNavMeta.label}
            </h1>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <motion.button
              type="button"
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.96 }}
              onClick={() => openNewOrder(null, null)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-950 bg-emerald-500 rounded-lg hover:bg-emerald-400 shadow-[0_0_20px_rgba(16,185,129,0.28)] transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>New Order</span>
            </motion.button>
          </div>
        </header>

        {/* Main Content */}
        <main className="flex-1 p-4 sm:p-8 max-w-[1440px] w-full mx-auto">
          {errorBanner && (
            <div className="mb-6 p-4 bg-rose-500/12 border border-rose-500/30 rounded-xl flex items-center justify-between gap-4">
              <p className="text-xs font-medium text-rose-300">{errorBanner}</p>
              <button
                type="button"
                onClick={() => refreshAll()}
                className="px-3 py-1.5 text-xs font-medium text-rose-200 bg-rose-500/20 border border-rose-500/30 rounded-md hover:bg-rose-500/30"
              >
                Retry
              </button>
            </div>
          )}

          <motion.div
            key={activeTab}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          >
            {activeTab === 'overview' && (
              <OverviewView
                summary={summary}
                tables={tables}
                loading={loading}
                onNavigate={setActiveTab}
                onOpenNewOrder={() => openNewOrder(null, null)}
                onAdvanceOrder={handleUpdateOrderStatus}
                onOpenPaymentForOrder={(ord) => setPaymentOrder(ord)}
              />
            )}

            {activeTab === 'orders' && (
              <OrdersView
                orders={orders}
                loading={loading}
                onOpenNewOrder={() => openNewOrder(null, null)}
                onUpdateStatus={handleUpdateOrderStatus}
                onOpenPayment={(ord) => setPaymentOrder(ord)}
                onViewReceipt={(ord) => setReceiptOrder(ord)}
              />
            )}

            {activeTab === 'menu' && (
              <MenuView
                items={menuItems}
                loading={loading}
                onCreateItem={handleCreateMenuItem}
                onUpdateItem={handleUpdateMenuItem}
                onDeleteItem={handleDeleteMenuItem}
              />
            )}

            {activeTab === 'tables' && (
              <TablesReservationsView
                tables={tables}
                reservations={reservations}
                customers={customers}
                loading={loading}
                onUpdateTableStatus={handleUpdateTableStatus}
                onCreateReservation={handleCreateReservation}
                onUpdateReservationStatus={handleUpdateReservationStatus}
                onStartOrderForTable={(custId, tblId) => openNewOrder(custId, tblId)}
              />
            )}

            {activeTab === 'customers' && (
              <CustomersView
                customers={customers}
                orders={orders}
                reservations={reservations}
                loading={loading}
                onCreateCustomer={handleCreateCustomer}
                onUpdateCustomer={handleUpdateCustomer}
                onDeleteCustomer={handleDeleteCustomer}
              />
            )}

            {activeTab === 'payments' && (
              <PaymentsView
                orders={orders}
                payments={payments}
                loading={loading}
                onOpenPaymentModal={(ord) => setPaymentOrder(ord)}
                onViewReceipt={(ord) => setReceiptOrder(ord)}
              />
            )}

            {activeTab === 'reports' && (
              <DailyReportView
                selectedDate={selectedReportDate}
                onSelectDate={(dateStr) => setSelectedReportDate(dateStr)}
                report={dailyReport}
                loading={dailyReportLoading}
                orders={orders}
                onViewReceipt={(ord) => setReceiptOrder(ord)}
              />
            )}

            {activeTab === 'ai' && (
              <AICommandCenterView
                customers={customers}
                onRefreshRestaurant={refreshAll}
                onNotify={notify}
              />
            )}

            {activeTab === 'nemotron' && (
              <BistroAssistantView
                onRefreshRestaurant={refreshAll}
                onNotify={notify}
              />
            )}
          </motion.div>
        </main>
      </div>

      {/* Modals */}
      <NewOrderModal
        key={`${newOrderOpen}-${orderPrefill.customerId ?? 'none'}-${orderPrefill.tableId ?? 'none'}`}
        isOpen={newOrderOpen}
        onClose={() => setNewOrderOpen(false)}
        menuItems={menuItems}
        customers={customers}
        tables={tables}
        initialCustomerId={orderPrefill.customerId}
        initialTableId={orderPrefill.tableId}
        onSubmit={handleCreateOrder}
      />

      <RecordPaymentModal
        order={paymentOrder}
        onClose={() => setPaymentOrder(null)}
        onSubmit={handleRecordPayment}
      />

      <ReceiptModal order={receiptOrder} onClose={() => setReceiptOrder(null)} />

      {/* Toast Notification */}
      {toast && (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          role="status"
          className={`fixed bottom-5 right-5 z-50 px-4 py-3 rounded-lg border text-xs font-medium shadow-2xl backdrop-blur-md ${
            toast.type === 'success'
              ? 'bg-[#0F172A]/95 text-emerald-300 border-emerald-500/40 shadow-[0_0_20px_rgba(16,185,129,0.2)]'
              : 'bg-rose-950/95 text-rose-200 border-rose-500/40'
          }`}
        >
          {toast.message}
        </motion.div>
      )}
    </div>
  );
}
