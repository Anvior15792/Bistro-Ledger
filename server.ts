import express from 'express';
import fs from 'fs';
import path from 'path';
import {
  createCustomer,
  createMenuItem,
  createOrder,
  createReservation,
  deleteCustomer,
  deleteMenuItem,
  getDailyFinancialReport,
  getDashboardSummary,
  getDb,
  listCustomers,
  listMenuItems,
  listOrders,
  listPayments,
  listReservations,
  listTables,
  recordPayment,
  updateCustomer,
  updateMenuItem,
  updateOrderStatus,
  updateReservationStatus,
  updateTableStatus,
} from './src/db/database.ts';
import { registerAiRoutes } from './src/routes/aiRoutes.ts';
import type {
  DietaryTag,
  LoyaltyTier,
  MenuCategory,
  OrderStatus,
  OrderType,
  PaymentMethod,
  ReservationStatus,
  TableStatus,
} from './src/types/restaurant.ts';

const PORT = 3000;
const MENU_CATEGORIES = new Set<MenuCategory>(['Appetizers', 'Mains', 'Sides', 'Desserts', 'Beverages']);
const DIETARY_TAGS = new Set<DietaryTag>(['Standard', 'Vegetarian', 'Vegan', 'Gluten-Free', 'Chef Special']);
const LOYALTY_TIERS = new Set<LoyaltyTier>(['Regular', 'Silver', 'Gold', 'VIP']);
const TABLE_STATUSES = new Set<TableStatus>(['Available', 'Occupied', 'Reserved']);
const RESERVATION_STATUSES = new Set<ReservationStatus>(['Confirmed', 'Seated', 'Completed', 'Cancelled']);
const ORDER_TYPES = new Set<OrderType>(['Dine-In', 'Takeout', 'Delivery']);
const ORDER_STATUSES = new Set<OrderStatus>(['Pending', 'Preparing', 'Served', 'Completed', 'Cancelled']);
const PAYMENT_METHODS = new Set<PaymentMethod>(['Card', 'Cash', 'Digital Wallet', 'Split']);

async function startServer(): Promise<void> {
  // Ensure database initializes cleanly on startup
  await getDb();

  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // Dashboard Summary
  app.get('/api/dashboard', async (_req, res) => {
    try {
      const summary = await getDashboardSummary();
      res.json(summary);
    } catch (err) {
      console.error('Failed to load dashboard summary:', err);
      res.status(500).json({ error: 'Unable to load dashboard metrics.' });
    }
  });

  // Daily Income & Profit Financial Report
  app.get('/api/reports/daily', async (req, res) => {
    try {
      const rawDate = typeof req.query.date === 'string' ? req.query.date.trim() : '';
      const now = new Date();
      const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      const targetDate = rawDate || today;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) {
        return res.status(400).json({ error: 'Date must be in YYYY-MM-DD format.' });
      }
      const report = await getDailyFinancialReport(targetDate);
      res.json(report);
    } catch (err) {
      console.error('Failed to load daily financial report:', err);
      res.status(500).json({ error: 'Unable to load daily financial report.' });
    }
  });

  // Download MySQL Schema (.sql)
  app.get('/api/schema/mysql', (_req, res) => {
    try {
      const schemaPath = path.resolve(process.cwd(), 'mysql_schema.sql');
      const sqlContent = fs.readFileSync(schemaPath, 'utf-8');
      res.setHeader('Content-Type', 'application/sql; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="restaurant_oms_mysql_schema.sql"');
      res.send(sqlContent);
    } catch (err) {
      console.error('Failed to read MySQL schema file:', err);
      res.status(500).json({ error: 'Unable to load MySQL schema export.' });
    }
  });

  // Menu Items Routes
  app.get('/api/menu', async (_req, res) => {
    try {
      const items = await listMenuItems();
      res.json(items);
    } catch (err) {
      console.error('Failed to list menu items:', err);
      res.status(500).json({ error: 'Unable to load menu catalog.' });
    }
  });

  app.post('/api/menu', async (req, res) => {
    try {
      const { name, category, description, price, prep_time_mins, is_available, dietary_tag, image_url } = req.body ?? {};
      if (typeof name !== 'string' || name.trim().length < 2 || name.trim().length > 140) {
        return res.status(400).json({ error: 'Dish name must be between 2 and 140 characters.' });
      }
      if (!MENU_CATEGORIES.has(category)) {
        return res.status(400).json({ error: 'Invalid menu category.' });
      }
      const parsedPrice = Number(price);
      if (!Number.isFinite(parsedPrice) || parsedPrice < 0 || parsedPrice > 10000) {
        return res.status(400).json({ error: 'Price must be a valid positive number.' });
      }
      const parsedPrep = Number(prep_time_mins ?? 15);
      if (!Number.isInteger(parsedPrep) || parsedPrep < 1 || parsedPrep > 240) {
        return res.status(400).json({ error: 'Preparation time must be between 1 and 240 minutes.' });
      }
      const tag: DietaryTag = DIETARY_TAGS.has(dietary_tag) ? dietary_tag : 'Standard';

      const created = await createMenuItem({
        name,
        category,
        description: typeof description === 'string' ? description : '',
        price: parsedPrice,
        prep_time_mins: parsedPrep,
        is_available: is_available !== false,
        dietary_tag: tag,
        image_url: typeof image_url === 'string' ? image_url : '',
      });
      res.status(201).json(created);
    } catch (err) {
      console.error('Failed to create menu item:', err);
      res.status(500).json({ error: 'Unable to create menu item.' });
    }
  });

  app.patch('/api/menu/:id', async (req, res) => {
    try {
      const itemId = Number(req.params.id);
      if (!Number.isInteger(itemId) || itemId <= 0) {
        return res.status(400).json({ error: 'Invalid menu item ID.' });
      }
      const body = req.body ?? {};
      const updates: Parameters<typeof updateMenuItem>[1] = {};

      if (body.name !== undefined) {
        if (typeof body.name !== 'string' || body.name.trim().length < 2) {
          return res.status(400).json({ error: 'Dish name must be at least 2 characters.' });
        }
        updates.name = body.name;
      }
      if (body.category !== undefined) {
        if (!MENU_CATEGORIES.has(body.category)) {
          return res.status(400).json({ error: 'Invalid menu category.' });
        }
        updates.category = body.category;
      }
      if (body.description !== undefined && typeof body.description === 'string') {
        updates.description = body.description;
      }
      if (body.price !== undefined) {
        const parsedPrice = Number(body.price);
        if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
          return res.status(400).json({ error: 'Price must be non-negative.' });
        }
        updates.price = parsedPrice;
      }
      if (body.prep_time_mins !== undefined) {
        const parsedPrep = Number(body.prep_time_mins);
        if (!Number.isInteger(parsedPrep) || parsedPrep < 1) {
          return res.status(400).json({ error: 'Preparation time must be a positive integer.' });
        }
        updates.prep_time_mins = parsedPrep;
      }
      if (body.is_available !== undefined) {
        updates.is_available = Boolean(body.is_available);
      }
      if (body.dietary_tag !== undefined) {
        if (!DIETARY_TAGS.has(body.dietary_tag)) {
          return res.status(400).json({ error: 'Invalid dietary tag.' });
        }
        updates.dietary_tag = body.dietary_tag;
      }

      const updated = await updateMenuItem(itemId, updates);
      if (!updated) return res.status(404).json({ error: 'Menu item not found.' });
      res.json(updated);
    } catch (err) {
      console.error('Failed to update menu item:', err);
      res.status(500).json({ error: 'Unable to update menu item.' });
    }
  });

  app.delete('/api/menu/:id', async (req, res) => {
    try {
      const itemId = Number(req.params.id);
      if (!Number.isInteger(itemId) || itemId <= 0) {
        return res.status(400).json({ error: 'Invalid menu item ID.' });
      }
      const result = await deleteMenuItem(itemId);
      if (!result.deleted) {
        return res.status(409).json({ error: result.reason });
      }
      res.json({ success: true });
    } catch (err) {
      console.error('Failed to delete menu item:', err);
      res.status(500).json({ error: 'Unable to delete menu item.' });
    }
  });

  // Customer Routes
  app.get('/api/customers', async (_req, res) => {
    try {
      const customers = await listCustomers();
      res.json(customers);
    } catch (err) {
      console.error('Failed to list customers:', err);
      res.status(500).json({ error: 'Unable to load customers.' });
    }
  });

  app.post('/api/customers', async (req, res) => {
    try {
      const { full_name, phone, email, loyalty_tier, notes } = req.body ?? {};
      if (typeof full_name !== 'string' || full_name.trim().length < 2) {
        return res.status(400).json({ error: 'Customer name must be at least 2 characters.' });
      }
      if (typeof phone !== 'string' || phone.trim().length < 5) {
        return res.status(400).json({ error: 'Valid phone number is required.' });
      }
      const tier: LoyaltyTier = LOYALTY_TIERS.has(loyalty_tier) ? loyalty_tier : 'Regular';
      const created = await createCustomer({
        full_name,
        phone,
        email: typeof email === 'string' ? email : '',
        loyalty_tier: tier,
        notes: typeof notes === 'string' ? notes : '',
      });
      res.status(201).json(created);
    } catch (err) {
      if (err instanceof Error && err.message === 'DUPLICATE_PHONE') {
        return res.status(409).json({ error: 'A customer with this phone number already exists.' });
      }
      console.error('Failed to create customer:', err);
      res.status(500).json({ error: 'Unable to save customer.' });
    }
  });

  app.patch('/api/customers/:id', async (req, res) => {
    try {
      const customerId = Number(req.params.id);
      if (!Number.isInteger(customerId) || customerId <= 0) {
        return res.status(400).json({ error: 'Invalid customer ID.' });
      }
      const body = req.body ?? {};
      const updates: Parameters<typeof updateCustomer>[1] = {};
      if (body.full_name !== undefined) {
        if (typeof body.full_name !== 'string' || body.full_name.trim().length < 2) {
          return res.status(400).json({ error: 'Customer name must be at least 2 characters.' });
        }
        updates.full_name = body.full_name;
      }
      if (body.phone !== undefined) {
        if (typeof body.phone !== 'string' || body.phone.trim().length < 5) {
          return res.status(400).json({ error: 'Valid phone number is required.' });
        }
        updates.phone = body.phone;
      }
      if (body.email !== undefined && typeof body.email === 'string') {
        updates.email = body.email;
      }
      if (body.loyalty_tier !== undefined) {
        if (!LOYALTY_TIERS.has(body.loyalty_tier)) {
          return res.status(400).json({ error: 'Invalid loyalty tier.' });
        }
        updates.loyalty_tier = body.loyalty_tier;
      }
      if (body.notes !== undefined && typeof body.notes === 'string') {
        updates.notes = body.notes;
      }
      const updated = await updateCustomer(customerId, updates);
      if (!updated) return res.status(404).json({ error: 'Customer not found.' });
      res.json(updated);
    } catch (err) {
      if (err instanceof Error && err.message === 'DUPLICATE_PHONE') {
        return res.status(409).json({ error: 'A customer with this phone number already exists.' });
      }
      console.error('Failed to update customer:', err);
      res.status(500).json({ error: 'Unable to update customer.' });
    }
  });

  app.delete('/api/customers/:id', async (req, res) => {
    try {
      const customerId = Number(req.params.id);
      if (!Number.isInteger(customerId) || customerId <= 0) {
        return res.status(400).json({ error: 'Invalid customer ID.' });
      }
      const deleted = await deleteCustomer(customerId);
      if (!deleted) return res.status(404).json({ error: 'Customer not found.' });
      res.json({ success: true });
    } catch (err) {
      console.error('Failed to delete customer:', err);
      res.status(500).json({ error: 'Unable to delete customer.' });
    }
  });

  // Dining Tables Routes
  app.get('/api/tables', async (_req, res) => {
    try {
      const tables = await listTables();
      res.json(tables);
    } catch (err) {
      console.error('Failed to list tables:', err);
      res.status(500).json({ error: 'Unable to load dining tables.' });
    }
  });

  app.patch('/api/tables/:id', async (req, res) => {
    try {
      const tableId = Number(req.params.id);
      if (!Number.isInteger(tableId) || tableId <= 0) {
        return res.status(400).json({ error: 'Invalid table ID.' });
      }
      const { status } = req.body ?? {};
      if (!TABLE_STATUSES.has(status)) {
        return res.status(400).json({ error: 'Invalid table status.' });
      }
      const updated = await updateTableStatus(tableId, status);
      if (!updated) return res.status(404).json({ error: 'Table not found.' });
      res.json(updated);
    } catch (err) {
      console.error('Failed to update table status:', err);
      res.status(500).json({ error: 'Unable to update table status.' });
    }
  });

  // Reservations Routes
  app.get('/api/reservations', async (_req, res) => {
    try {
      const reservations = await listReservations();
      res.json(reservations);
    } catch (err) {
      console.error('Failed to list reservations:', err);
      res.status(500).json({ error: 'Unable to load reservations.' });
    }
  });

  app.post('/api/reservations', async (req, res) => {
    try {
      const { customer_id, table_id, reservation_date, time_slot, party_size, special_requests } = req.body ?? {};
      const parsedCustId = Number(customer_id);
      const parsedTableId = Number(table_id);
      const parsedParty = Number(party_size);
      if (!Number.isInteger(parsedCustId) || parsedCustId <= 0) {
        return res.status(400).json({ error: 'Please select a valid customer.' });
      }
      if (!Number.isInteger(parsedTableId) || parsedTableId <= 0) {
        return res.status(400).json({ error: 'Please select a valid table.' });
      }
      if (typeof reservation_date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(reservation_date)) {
        return res.status(400).json({ error: 'Reservation date must be in YYYY-MM-DD format.' });
      }
      if (typeof time_slot !== 'string' || !/^\d{2}:\d{2}$/.test(time_slot)) {
        return res.status(400).json({ error: 'Time slot must be in HH:MM format.' });
      }
      if (!Number.isInteger(parsedParty) || parsedParty <= 0) {
        return res.status(400).json({ error: 'Party size must be a positive integer.' });
      }

      const created = await createReservation({
        customer_id: parsedCustId,
        table_id: parsedTableId,
        reservation_date,
        time_slot,
        party_size: parsedParty,
        special_requests: typeof special_requests === 'string' ? special_requests : '',
      });
      res.status(201).json(created);
    } catch (err) {
      if (err instanceof Error) {
        if (err.message === 'CUSTOMER_NOT_FOUND') return res.status(404).json({ error: 'Selected customer not found.' });
        if (err.message === 'TABLE_NOT_FOUND') return res.status(404).json({ error: 'Selected table not found.' });
        if (err.message === 'SLOT_CONFLICT') {
          return res.status(409).json({ error: 'This table already has a reservation at that date and time.' });
        }
        if (err.message.startsWith('CAPACITY_EXCEEDED:')) {
          const cap = err.message.split(':')[1];
          return res.status(400).json({ error: `Party size exceeds the selected table capacity (${cap} seats).` });
        }
      }
      console.error('Failed to create reservation:', err);
      res.status(500).json({ error: 'Unable to create reservation.' });
    }
  });

  app.patch('/api/reservations/:id', async (req, res) => {
    try {
      const resId = Number(req.params.id);
      if (!Number.isInteger(resId) || resId <= 0) {
        return res.status(400).json({ error: 'Invalid reservation ID.' });
      }
      const { status } = req.body ?? {};
      if (!RESERVATION_STATUSES.has(status)) {
        return res.status(400).json({ error: 'Invalid reservation status.' });
      }
      const updated = await updateReservationStatus(resId, status);
      if (!updated) return res.status(404).json({ error: 'Reservation not found.' });
      res.json(updated);
    } catch (err) {
      console.error('Failed to update reservation:', err);
      res.status(500).json({ error: 'Unable to update reservation status.' });
    }
  });

  // Orders Routes
  app.get('/api/orders', async (_req, res) => {
    try {
      const orders = await listOrders();
      res.json(orders);
    } catch (err) {
      console.error('Failed to list orders:', err);
      res.status(500).json({ error: 'Unable to load orders.' });
    }
  });

  app.post('/api/orders', async (req, res) => {
    try {
      const { customer_id, table_id, order_type, discount_amount, notes, items } = req.body ?? {};
      if (!ORDER_TYPES.has(order_type)) {
        return res.status(400).json({ error: 'Invalid order type.' });
      }
      if (!Array.isArray(items) || items.length === 0) {
        return res.status(400).json({ error: 'Order must contain at least one menu item.' });
      }

      const parsedCustomerId = customer_id === null || customer_id === undefined || customer_id === '' ? null : Number(customer_id);
      if (parsedCustomerId !== null && (!Number.isInteger(parsedCustomerId) || parsedCustomerId <= 0)) {
        return res.status(400).json({ error: 'Invalid customer ID.' });
      }

      const parsedTableId = table_id === null || table_id === undefined || table_id === '' ? null : Number(table_id);
      if (order_type === 'Dine-In' && (parsedTableId === null || !Number.isInteger(parsedTableId) || parsedTableId <= 0)) {
        return res.status(400).json({ error: 'Dine-in orders require a dining table selection.' });
      }

      const normalizedItems: Array<{ item_id: number; quantity: number; special_note?: string }> = [];
      for (const item of items) {
        const itemId = Number(item?.item_id);
        const qty = Number(item?.quantity);
        if (!Number.isInteger(itemId) || itemId <= 0 || !Number.isInteger(qty) || qty <= 0) {
          return res.status(400).json({ error: 'Each order item requires a valid dish ID and positive quantity.' });
        }
        normalizedItems.push({
          item_id: itemId,
          quantity: qty,
          special_note: typeof item?.special_note === 'string' ? item.special_note : '',
        });
      }

      const parsedDiscount = Number(discount_amount ?? 0);
      if (!Number.isFinite(parsedDiscount) || parsedDiscount < 0) {
        return res.status(400).json({ error: 'Discount must be zero or positive.' });
      }

      const created = await createOrder({
        customer_id: parsedCustomerId,
        table_id: parsedTableId,
        order_type,
        discount_amount: parsedDiscount,
        notes: typeof notes === 'string' ? notes : '',
        items: normalizedItems,
      });
      res.status(201).json(created);
    } catch (err) {
      if (err instanceof Error) {
        if (err.message === 'CUSTOMER_NOT_FOUND') return res.status(404).json({ error: 'Customer not found.' });
        if (err.message === 'TABLE_NOT_FOUND') return res.status(404).json({ error: 'Table not found.' });
        if (err.message === 'MENU_ITEM_NOT_FOUND') return res.status(404).json({ error: 'One or more menu items no longer exist.' });
        if (err.message === 'MENU_ITEM_UNAVAILABLE') return res.status(400).json({ error: 'One or more selected menu items are currently unavailable.' });
      }
      console.error('Failed to create order:', err);
      res.status(500).json({ error: 'Unable to create order.' });
    }
  });

  app.patch('/api/orders/:id/status', async (req, res) => {
    try {
      const orderId = Number(req.params.id);
      if (!Number.isInteger(orderId) || orderId <= 0) {
        return res.status(400).json({ error: 'Invalid order ID.' });
      }
      const { status } = req.body ?? {};
      if (!ORDER_STATUSES.has(status)) {
        return res.status(400).json({ error: 'Invalid order status.' });
      }
      const updated = await updateOrderStatus(orderId, status);
      if (!updated) return res.status(404).json({ error: 'Order not found.' });
      res.json(updated);
    } catch (err) {
      console.error('Failed to update order status:', err);
      res.status(500).json({ error: 'Unable to update order status.' });
    }
  });

  // Payments Routes
  app.get('/api/payments', async (_req, res) => {
    try {
      const payments = await listPayments();
      res.json(payments);
    } catch (err) {
      console.error('Failed to list payments:', err);
      res.status(500).json({ error: 'Unable to load payment records.' });
    }
  });

  app.post('/api/payments', async (req, res) => {
    try {
      const { order_id, payment_method, tip_amount } = req.body ?? {};
      const parsedOrderId = Number(order_id);
      if (!Number.isInteger(parsedOrderId) || parsedOrderId <= 0) {
        return res.status(400).json({ error: 'Valid order ID is required.' });
      }
      if (!PAYMENT_METHODS.has(payment_method)) {
        return res.status(400).json({ error: 'Invalid payment method.' });
      }
      const parsedTip = Number(tip_amount ?? 0);
      if (!Number.isFinite(parsedTip) || parsedTip < 0 || parsedTip > 10000) {
        return res.status(400).json({ error: 'Tip amount must be a valid non-negative number.' });
      }

      const created = await recordPayment({
        order_id: parsedOrderId,
        payment_method,
        tip_amount: parsedTip,
      });
      res.status(201).json(created);
    } catch (err) {
      if (err instanceof Error) {
        if (err.message === 'ORDER_NOT_FOUND') return res.status(404).json({ error: 'Order not found.' });
        if (err.message === 'ORDER_CANCELLED') return res.status(400).json({ error: 'Cannot record payment for a cancelled order.' });
        if (err.message === 'ALREADY_PAID') return res.status(409).json({ error: 'Payment has already been recorded for this order.' });
      }
      console.error('Failed to record payment:', err);
      res.status(500).json({ error: 'Unable to record payment.' });
    }
  });

  // Additive Bistro AI routes (secured internal snapshot + AI Command Center integration)
  registerAiRoutes(app);

  // Vite dev middleware vs static production serving
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Restaurant Order Management System listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup failure:', err);
  process.exit(1);
});
