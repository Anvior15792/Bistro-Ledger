import type {
  Customer,
  DailyFinancialReport,
  DashboardSummary,
  DiningTable,
  MenuItem,
  Order,
  OrderStatus,
  OrderType,
  Payment,
  PaymentMethod,
  Reservation,
  ReservationStatus,
  TableStatus,
} from '../types/restaurant.ts';

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers ?? {}),
    },
    ...options,
  });

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (data && typeof data.error === 'string') {
        message = data.error;
      }
    } catch {
      // ignore non-JSON body
    }
    throw new Error(message);
  }

  return res.json() as Promise<T>;
}

export const api = {
  getDashboard: () => request<DashboardSummary>('/api/dashboard'),
  getDailyReport: (date: string) =>
    request<DailyFinancialReport>(`/api/reports/daily?date=${encodeURIComponent(date)}`),

  getMenu: () => request<MenuItem[]>('/api/menu'),
  createMenuItem: (payload: Omit<MenuItem, 'item_id' | 'created_at'>) =>
    request<MenuItem>('/api/menu', { method: 'POST', body: JSON.stringify(payload) }),
  updateMenuItem: (id: number, payload: Partial<Omit<MenuItem, 'item_id' | 'created_at'>>) =>
    request<MenuItem>(`/api/menu/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteMenuItem: (id: number) =>
    request<{ success: boolean }>(`/api/menu/${id}`, { method: 'DELETE' }),

  getCustomers: () => request<Customer[]>('/api/customers'),
  createCustomer: (payload: {
    full_name: string;
    phone: string;
    email?: string;
    loyalty_tier: Customer['loyalty_tier'];
    notes?: string;
  }) => request<Customer>('/api/customers', { method: 'POST', body: JSON.stringify(payload) }),
  updateCustomer: (
    id: number,
    payload: Partial<{
      full_name: string;
      phone: string;
      email: string;
      loyalty_tier: Customer['loyalty_tier'];
      notes: string;
    }>
  ) => request<Customer>(`/api/customers/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteCustomer: (id: number) =>
    request<{ success: boolean }>(`/api/customers/${id}`, { method: 'DELETE' }),

  getTables: () => request<DiningTable[]>('/api/tables'),
  updateTableStatus: (id: number, status: TableStatus) =>
    request<DiningTable>(`/api/tables/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }),

  getReservations: () => request<Reservation[]>('/api/reservations'),
  createReservation: (payload: {
    customer_id: number;
    table_id: number;
    reservation_date: string;
    time_slot: string;
    party_size: number;
    special_requests?: string;
  }) => request<Reservation>('/api/reservations', { method: 'POST', body: JSON.stringify(payload) }),
  updateReservationStatus: (id: number, status: ReservationStatus) =>
    request<Reservation>(`/api/reservations/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }),

  getOrders: () => request<Order[]>('/api/orders'),
  createOrder: (payload: {
    customer_id: number | null;
    table_id: number | null;
    order_type: OrderType;
    discount_amount?: number;
    notes?: string;
    items: Array<{ item_id: number; quantity: number; special_note?: string }>;
  }) => request<Order>('/api/orders', { method: 'POST', body: JSON.stringify(payload) }),
  updateOrderStatus: (id: number, status: OrderStatus) =>
    request<Order>(`/api/orders/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),

  getPayments: () => request<Payment[]>('/api/payments'),
  recordPayment: (payload: {
    order_id: number;
    payment_method: PaymentMethod;
    tip_amount: number;
  }) => request<Payment>('/api/payments', { method: 'POST', body: JSON.stringify(payload) }),
};

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function formatShortDateTime(value: string): string {
  if (!value) return '—';
  const normalized = value.includes('T') ? value : value.replace(' ', 'T');
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return value;
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(d);
}
