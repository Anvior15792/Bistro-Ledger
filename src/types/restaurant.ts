export type MenuCategory = 'Appetizers' | 'Mains' | 'Sides' | 'Desserts' | 'Beverages';
export type DietaryTag = 'Standard' | 'Vegetarian' | 'Vegan' | 'Gluten-Free' | 'Chef Special';
export type LoyaltyTier = 'Regular' | 'Silver' | 'Gold' | 'VIP';
export type TableSection = 'Main Hall' | 'Window' | 'Patio' | 'Private Lounge';
export type TableStatus = 'Available' | 'Occupied' | 'Reserved';
export type ReservationStatus = 'Confirmed' | 'Seated' | 'Completed' | 'Cancelled';
export type OrderType = 'Dine-In' | 'Takeout' | 'Delivery';
export type OrderStatus = 'Pending' | 'Preparing' | 'Served' | 'Completed' | 'Cancelled';
export type PaymentMethod = 'Card' | 'Cash' | 'Digital Wallet' | 'Split';
export type PaymentStatus = 'Paid' | 'Refunded';

export interface MenuItem {
  item_id: number;
  name: string;
  category: MenuCategory;
  description: string;
  price: number;
  prep_time_mins: number;
  is_available: boolean;
  dietary_tag: DietaryTag;
  image_url: string;
  created_at: string;
}

export interface Customer {
  customer_id: number;
  full_name: string;
  phone: string;
  email: string;
  loyalty_tier: LoyaltyTier;
  notes: string;
  created_at: string;
  order_count: number;
  total_spent: number;
  reservation_count: number;
}

export interface DiningTable {
  table_id: number;
  table_number: string;
  capacity: number;
  section: TableSection;
  status: TableStatus;
  active_order_id: number | null;
  active_order_number: string | null;
}

export interface Reservation {
  reservation_id: number;
  customer_id: number;
  customer_name: string;
  customer_phone: string;
  table_id: number;
  table_number: string;
  table_section: TableSection;
  table_capacity: number;
  reservation_date: string;
  time_slot: string;
  party_size: number;
  status: ReservationStatus;
  special_requests: string;
  created_at: string;
}

export interface OrderItem {
  order_item_id: number;
  order_id: number;
  item_id: number;
  item_name: string;
  category: MenuCategory;
  quantity: number;
  unit_price: number;
  line_total: number;
  special_note: string;
}

export interface Payment {
  payment_id: number;
  order_id: number;
  order_number: string;
  customer_name: string;
  order_type: OrderType;
  amount_paid: number;
  tip_amount: number;
  payment_method: PaymentMethod;
  payment_status: PaymentStatus;
  transaction_ref: string;
  paid_at: string;
}

export interface Order {
  order_id: number;
  order_number: string;
  customer_id: number | null;
  customer_name: string;
  table_id: number | null;
  table_number: string | null;
  order_type: OrderType;
  status: OrderStatus;
  subtotal: number;
  tax_amount: number;
  discount_amount: number;
  total_amount: number;
  notes: string;
  created_at: string;
  updated_at: string;
  items: OrderItem[];
  payment: Payment | null;
}

export interface DashboardSummary {
  metrics: {
    totalRevenue: number;
    todayRevenue: number;
    activeOrdersCount: number;
    occupiedTablesCount: number;
    totalTablesCount: number;
    upcomingReservationsCount: number;
    totalCustomersCount: number;
    averageOrderValue: number;
  };
  revenueByCategory: Array<{
    category: string;
    revenue: number;
    unitsSold: number;
  }>;
  topDishes: Array<{
    item_id: number;
    name: string;
    category: string;
    unitsSold: number;
    revenue: number;
  }>;
  statusBreakdown: {
    pending: number;
    preparing: number;
    served: number;
    completed: number;
  };
  recentOrders: Order[];
  recentPayments: Payment[];
  todayReservations: Reservation[];
}

export interface DailyCalendarDay {
  date: string;
  income: number;
  profit: number;
  ordersCount: number;
}

export interface DailyFinancialReport {
  date: string;
  month: string;
  summary: {
    grossIncome: number;
    netSales: number;
    estimatedCost: number;
    netProfit: number;
    profitMarginPct: number;
    taxCollected: number;
    tipsCollected: number;
    ordersCount: number;
    paidOrdersCount: number;
    cancelledCount: number;
    averageTicket: number;
  };
  paymentBreakdown: Array<{
    method: string;
    count: number;
    total: number;
  }>;
  categoryBreakdown: Array<{
    category: string;
    revenue: number;
    cost: number;
    profit: number;
    unitsSold: number;
  }>;
  dayOrders: Order[];
  dayPayments: Payment[];
  monthDays: DailyCalendarDay[];
}
