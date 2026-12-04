import fs from 'fs';
import path from 'path';
import initSqlJs from 'sql.js';
import type { Database, SqlValue } from 'sql.js';
import { syncSqliteSnapshotToMySql } from './mysqlMirror.ts';
import type {
  Customer,
  DailyCalendarDay,
  DailyFinancialReport,
  DashboardSummary,
  DiningTable,
  MenuItem,
  Order,
  OrderItem,
  OrderStatus,
  OrderType,
  Payment,
  PaymentMethod,
  Reservation,
  ReservationStatus,
  TableStatus,
} from '../types/restaurant.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'restaurant.db');
const TAX_RATE = 0.08;

let dbInstance: Database | null = null;
let initPromise: Promise<Database> | null = null;

export function saveSqliteFile(db: Database): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const binary = db.export();
  const tempPath = `${DB_FILE}.tmp`;
  fs.writeFileSync(tempPath, Buffer.from(binary));
  fs.renameSync(tempPath, DB_FILE);
}

async function persistDatabase(db: Database): Promise<void> {
  saveSqliteFile(db);

  // When MySQL mirroring is enabled, keep Workbench in sync with every app write.
  const tables = ['customers', 'menu_items', 'dining_tables', 'table_reservations', 'orders', 'order_items', 'payments'];
  const snapshot: Record<string, Array<Record<string, unknown>>> = {};
  for (const table of tables) {
    snapshot[table] = queryAll<Record<string, unknown>>(db, `SELECT * FROM ${table}`);
  }
  await syncSqliteSnapshotToMySql(snapshot);
}

function queryAll<T>(db: Database, sql: string, params: SqlValue[] = []): T[] {
  const stmt = db.prepare(sql);
  try {
    if (params.length > 0) {
      stmt.bind(params);
    }
    const results: T[] = [];
    while (stmt.step()) {
      results.push(stmt.getAsObject() as unknown as T);
    }
    return results;
  } finally {
    stmt.free();
  }
}

function queryOne<T>(db: Database, sql: string, params: SqlValue[] = []): T | null {
  const rows = queryAll<T>(db, sql, params);
  return rows.length > 0 ? rows[0] : null;
}

function runStatement(db: Database, sql: string, params: SqlValue[] = []): number {
  db.run(sql, params);
  const row = queryOne<{ id: number }>(db, 'SELECT last_insert_rowid() AS id');
  return Number(row?.id ?? 0);
}

function createSchema(db: Database): void {
  db.run(`
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS customers (
      customer_id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      phone TEXT NOT NULL UNIQUE,
      email TEXT DEFAULT '',
      loyalty_tier TEXT NOT NULL DEFAULT 'Regular' CHECK (loyalty_tier IN ('Regular', 'Silver', 'Gold', 'VIP')),
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS menu_items (
      item_id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      category TEXT NOT NULL CHECK (category IN ('Appetizers', 'Mains', 'Sides', 'Desserts', 'Beverages')),
      description TEXT NOT NULL DEFAULT '',
      price REAL NOT NULL CHECK (price >= 0),
      prep_time_mins INTEGER NOT NULL DEFAULT 15 CHECK (prep_time_mins > 0),
      is_available INTEGER NOT NULL DEFAULT 1 CHECK (is_available IN (0, 1)),
      dietary_tag TEXT NOT NULL DEFAULT 'Standard' CHECK (dietary_tag IN ('Standard', 'Vegetarian', 'Vegan', 'Gluten-Free', 'Chef Special')),
      image_url TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
    );

    CREATE TABLE IF NOT EXISTS dining_tables (
      table_id INTEGER PRIMARY KEY AUTOINCREMENT,
      table_number TEXT NOT NULL UNIQUE,
      capacity INTEGER NOT NULL CHECK (capacity > 0),
      section TEXT NOT NULL DEFAULT 'Main Hall' CHECK (section IN ('Main Hall', 'Window', 'Patio', 'Private Lounge')),
      status TEXT NOT NULL DEFAULT 'Available' CHECK (status IN ('Available', 'Occupied', 'Reserved'))
    );

    CREATE TABLE IF NOT EXISTS table_reservations (
      reservation_id INTEGER PRIMARY KEY AUTOINCREMENT,
      customer_id INTEGER NOT NULL,
      table_id INTEGER NOT NULL,
      reservation_date TEXT NOT NULL,
      time_slot TEXT NOT NULL,
      party_size INTEGER NOT NULL CHECK (party_size > 0),
      status TEXT NOT NULL DEFAULT 'Confirmed' CHECK (status IN ('Confirmed', 'Seated', 'Completed', 'Cancelled')),
      special_requests TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      FOREIGN KEY (customer_id) REFERENCES customers(customer_id) ON DELETE CASCADE ON UPDATE CASCADE,
      FOREIGN KEY (table_id) REFERENCES dining_tables(table_id) ON DELETE RESTRICT ON UPDATE CASCADE
    );

    CREATE TABLE IF NOT EXISTS orders (
      order_id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_number TEXT NOT NULL UNIQUE,
      customer_id INTEGER NULL,
      table_id INTEGER NULL,
      order_type TEXT NOT NULL DEFAULT 'Dine-In' CHECK (order_type IN ('Dine-In', 'Takeout', 'Delivery')),
      status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Preparing', 'Served', 'Completed', 'Cancelled')),
      subtotal REAL NOT NULL DEFAULT 0 CHECK (subtotal >= 0),
      tax_amount REAL NOT NULL DEFAULT 0 CHECK (tax_amount >= 0),
      discount_amount REAL NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
      total_amount REAL NOT NULL DEFAULT 0 CHECK (total_amount >= 0),
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      FOREIGN KEY (customer_id) REFERENCES customers(customer_id) ON DELETE SET NULL ON UPDATE CASCADE,
      FOREIGN KEY (table_id) REFERENCES dining_tables(table_id) ON DELETE SET NULL ON UPDATE CASCADE
    );

    CREATE TABLE IF NOT EXISTS order_items (
      order_item_id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL,
      item_id INTEGER NOT NULL,
      quantity INTEGER NOT NULL CHECK (quantity > 0),
      unit_price REAL NOT NULL CHECK (unit_price >= 0),
      line_total REAL NOT NULL CHECK (line_total >= 0),
      special_note TEXT DEFAULT '',
      FOREIGN KEY (order_id) REFERENCES orders(order_id) ON DELETE CASCADE ON UPDATE CASCADE,
      FOREIGN KEY (item_id) REFERENCES menu_items(item_id) ON DELETE RESTRICT ON UPDATE CASCADE
    );

    CREATE TABLE IF NOT EXISTS payments (
      payment_id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL UNIQUE,
      amount_paid REAL NOT NULL CHECK (amount_paid >= 0),
      tip_amount REAL NOT NULL DEFAULT 0 CHECK (tip_amount >= 0),
      payment_method TEXT NOT NULL CHECK (payment_method IN ('Card', 'Cash', 'Digital Wallet', 'Split')),
      payment_status TEXT NOT NULL DEFAULT 'Paid' CHECK (payment_status IN ('Paid', 'Refunded')),
      transaction_ref TEXT NOT NULL UNIQUE,
      paid_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      FOREIGN KEY (order_id) REFERENCES orders(order_id) ON DELETE CASCADE ON UPDATE CASCADE
    );
  `);
}

function getLocalDateStr(offsetDays = 0): string {
  const date = new Date();
  date.setDate(date.getDate() + offsetDays);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function seedInitialData(db: Database): void {
  const existingMenu = queryOne<{ cnt: number }>(db, 'SELECT COUNT(*) AS cnt FROM menu_items');
  if ((existingMenu?.cnt ?? 0) > 0) {
    return;
  }

  const today = getLocalDateStr(0);
  const tomorrow = getLocalDateStr(1);

  db.run('BEGIN TRANSACTION;');
  try {
    // 1. Seed Customers
    const customersData: Array<[string, string, string, string, string]> = [
      ['Elena Rostova', '+1 (415) 555-0142', 'elena.rostova@example.com', 'VIP', 'Prefers corner window seating, sparkling water'],
      ['Marcus Vance', '+1 (415) 555-0188', 'm.vance@example.com', 'Gold', 'Allergic to shellfish'],
      ['Priya Nair', '+1 (415) 555-0193', 'priya.nair@example.com', 'Silver', 'Vegetarian tasting menu enthusiast'],
      ['Daniel Cho', '+1 (415) 555-0211', 'dcho@example.com', 'Regular', 'Frequent lunch takeout guest'],
      ['Clara Lindqvist', '+1 (415) 555-0247', 'clara.l@example.com', 'Gold', 'Celebrates monthly anniversaries here'],
      ['Mateo Alvarez', '+1 (415) 555-0279', 'mateo.alvarez@example.com', 'Regular', 'Prefers patio seating'],
    ];
    for (const c of customersData) {
      db.run(
        `INSERT INTO customers (full_name, phone, email, loyalty_tier, notes) VALUES (?, ?, ?, ?, ?)`,
        c,
      );
    }

    // 2. Seed Menu Items (including the 4 generated studio culinary images)
    const menuData: Array<[string, string, string, number, number, number, string, string]> = [
      [
        'Wild Mushroom Truffle Risotto',
        'Mains',
        'Carnaroli rice slow-simmered with porcini stock, Parmigiano-Reggiano, shaved black truffle, and garden thyme.',
        28.00,
        22,
        1,
        'Vegetarian',
        '/src/assets/images/dish_truffle_risotto_1795968696385.jpg',
      ],
      [
        'Pan-Seared Atlantic Salmon',
        'Mains',
        'Crispy-skin salmon fillet served with charred asparagus spears and delicate saffron beurre blanc.',
        32.50,
        18,
        1,
        'Gluten-Free',
        '/src/assets/images/dish_seared_salmon_1795968696556.jpg',
      ],
      [
        'Prime Wagyu Ribeye Steak',
        'Mains',
        '12oz cast-iron seared ribeye with roasted garlic confit, fresh rosemary, flaky sea salt, and red wine jus.',
        54.00,
        24,
        1,
        'Chef Special',
        '/src/assets/images/dish_wagyu_steak_1795968696848.jpg',
      ],
      [
        'Artisan Espresso Tiramisu',
        'Desserts',
        'Mascarpone sabayon layered with espresso-soaked savoiardi and Valrhona dark cocoa dusting.',
        14.00,
        8,
        1,
        'Vegetarian',
        '/src/assets/images/dish_artisan_tiramisu_1795968696861.jpg',
      ],
      [
        'Heirloom Burrata & Fig Salad',
        'Appetizers',
        'Creamy Pugliese burrata, roasted black mission figs, toasted pistachios, aged balsamic glaze, and sourdough.',
        16.50,
        10,
        1,
        'Vegetarian',
        '',
      ],
      [
        'Crispy Calamari & Meyer Lemon',
        'Appetizers',
        'Lightly dusted tender calamari with blistered shishito peppers and smoked paprika aioli.',
        15.00,
        12,
        1,
        'Standard',
        '',
      ],
      [
        'Charred Broccolini & Chili Oil',
        'Sides',
        'Wood-roasted broccolini finished with Calabrian chili crisp, toasted garlic, and lemon zest.',
        11.00,
        9,
        1,
        'Vegan',
        '',
      ],
      [
        'Truffle Parmesan Pommes Frites',
        'Sides',
        'Hand-cut Kennebec fries tossed in white truffle oil, aged parmesan, and parsley.',
        10.50,
        10,
        1,
        'Gluten-Free',
        '',
      ],
      [
        'Blood Orange Rosemary Spritz',
        'Beverages',
        'Fresh Sicilian blood orange juice, botanical zero-proof aperitivo, soda, and torched rosemary.',
        9.50,
        4,
        1,
        'Vegan',
        '',
      ],
      [
        'Single-Origin Cold Brew Tonic',
        'Beverages',
        'Slow-steeped Ethiopian coffee layered over artisanal quinine tonic and expressed grapefruit peel.',
        7.50,
        3,
        1,
        'Vegan',
        '',
      ],
    ];
    for (const m of menuData) {
      db.run(
        `INSERT INTO menu_items (name, category, description, price, prep_time_mins, is_available, dietary_tag, image_url)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        m,
      );
    }

    // 3. Seed Dining Tables
    const tablesData: Array<[string, number, string, string]> = [
      ['T-01', 2, 'Window', 'Occupied'],
      ['T-02', 2, 'Window', 'Available'],
      ['T-03', 4, 'Main Hall', 'Occupied'],
      ['T-04', 4, 'Main Hall', 'Reserved'],
      ['T-05', 4, 'Main Hall', 'Available'],
      ['T-06', 6, 'Main Hall', 'Available'],
      ['T-07', 2, 'Patio', 'Available'],
      ['T-08', 4, 'Patio', 'Reserved'],
      ['T-09', 6, 'Private Lounge', 'Available'],
      ['T-10', 8, 'Private Lounge', 'Occupied'],
    ];
    for (const t of tablesData) {
      db.run(
        `INSERT INTO dining_tables (table_number, capacity, section, status) VALUES (?, ?, ?, ?)`,
        t,
      );
    }

    // 4. Seed Table Reservations
    const reservationsData: Array<[number, number, string, string, number, string, string]> = [
      [1, 1, today, '18:30', 2, 'Seated', 'Window corner table ready'],
      [2, 4, today, '19:30', 4, 'Confirmed', 'No shellfish at the table'],
      [5, 8, today, '20:00', 4, 'Confirmed', 'Anniversary dessert candle requested'],
      [3, 5, tomorrow, '19:00', 3, 'Confirmed', 'Vegetarian tasting options'],
      [6, 9, tomorrow, '20:30', 6, 'Confirmed', 'Private lounge dinner'],
    ];
    for (const r of reservationsData) {
      db.run(
        `INSERT INTO table_reservations (customer_id, table_id, reservation_date, time_slot, party_size, status, special_requests)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        r,
      );
    }

    // 5. Seed Orders, Order Items, and Payments
    // Order 1: Completed & Paid (Dine-In, historical earlier today)
    db.run(
      `INSERT INTO orders (order_number, customer_id, table_id, order_type, status, subtotal, tax_amount, discount_amount, total_amount, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now', 'localtime', '-3 hours'), datetime('now', 'localtime', '-2 hours'))`,
      ['ORD-1001', 2, 2, 'Dine-In', 'Completed', 86.50, 6.92, 0, 93.42, 'No shellfish allergy confirmed', ],
    );
    db.run(
      `INSERT INTO order_items (order_id, item_id, quantity, unit_price, line_total, special_note) VALUES
       (1, 3, 1, 54.00, 54.00, 'Medium-rare'),
       (1, 2, 1, 32.50, 32.50, 'Sauce on side')`
    );
    db.run(
      `INSERT INTO payments (order_id, amount_paid, tip_amount, payment_method, payment_status, transaction_ref, paid_at)
       VALUES (1, 93.42, 16.00, 'Card', 'Paid', 'TXN-904218', datetime('now', 'localtime', '-2 hours'))`
    );

    // Order 2: Completed & Paid (Takeout)
    db.run(
      `INSERT INTO orders (order_number, customer_id, table_id, order_type, status, subtotal, tax_amount, discount_amount, total_amount, notes, created_at, updated_at)
       VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, datetime('now', 'localtime', '-2 hours'), datetime('now', 'localtime', '-90 minutes'))`,
      ['ORD-1002', 4, 'Takeout', 'Completed', 38.50, 3.08, 0, 41.58, 'Extra napkins in bag']
    );
    db.run(
      `INSERT INTO order_items (order_id, item_id, quantity, unit_price, line_total, special_note) VALUES
       (2, 1, 1, 28.00, 28.00, ''),
       (2, 8, 1, 10.50, 10.50, '')`
    );
    db.run(
      `INSERT INTO payments (order_id, amount_paid, tip_amount, payment_method, payment_status, transaction_ref, paid_at)
       VALUES (2, 41.58, 5.00, 'Digital Wallet', 'Paid', 'TXN-904219', datetime('now', 'localtime', '-90 minutes'))`
    );

    // Order 3: Served & Awaiting Payment (Table T-01)
    db.run(
      `INSERT INTO orders (order_number, customer_id, table_id, order_type, status, subtotal, tax_amount, discount_amount, total_amount, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now', 'localtime', '-40 minutes'), datetime('now', 'localtime', '-12 minutes'))`,
      ['ORD-1003', 1, 1, 'Dine-In', 'Served', 77.50, 6.20, 0, 83.70, 'VIP guest table']
    );
    db.run(
      `INSERT INTO order_items (order_id, item_id, quantity, unit_price, line_total, special_note) VALUES
       (3, 5, 1, 16.50, 16.50, ''),
       (3, 1, 1, 28.00, 28.00, 'Extra shaved truffle'),
       (3, 4, 1, 14.00, 14.00, 'Serve with espresso'),
       (3, 9, 2, 9.50, 19.00, '')`
    );

    // Order 4: Preparing in Kitchen (Table T-03)
    db.run(
      `INSERT INTO orders (order_number, customer_id, table_id, order_type, status, subtotal, tax_amount, discount_amount, total_amount, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now', 'localtime', '-18 minutes'), datetime('now', 'localtime', '-10 minutes'))`,
      ['ORD-1004', 3, 3, 'Dine-In', 'Preparing', 55.50, 4.44, 0, 59.94, 'All courses together']
    );
    db.run(
      `INSERT INTO order_items (order_id, item_id, quantity, unit_price, line_total, special_note) VALUES
       (4, 5, 1, 16.50, 16.50, ''),
       (4, 1, 1, 28.00, 28.00, ''),
       (4, 7, 1, 11.00, 11.00, '')`
    );

    // Order 5: Pending (Table T-10 Private Lounge)
    db.run(
      `INSERT INTO orders (order_number, customer_id, table_id, order_type, status, subtotal, tax_amount, discount_amount, total_amount, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now', 'localtime', '-6 minutes'), datetime('now', 'localtime', '-6 minutes'))`,
      ['ORD-1005', 5, 10, 'Dine-In', 'Pending', 148.00, 11.84, 0, 159.84, 'Corporate group dinner']
    );
    db.run(
      `INSERT INTO order_items (order_id, item_id, quantity, unit_price, line_total, special_note) VALUES
       (5, 3, 2, 54.00, 108.00, '1 Medium-rare, 1 Medium'),
       (5, 6, 2, 15.00, 30.00, ''),
       (5, 7, 1, 10.00, 10.00, '')`
    );
    // Fix unit price for item 7 in order 5 to match menu price 11.00
    db.run(`UPDATE order_items SET unit_price = 11.00, line_total = 11.00 WHERE order_id = 5 AND item_id = 7`);
    db.run(`UPDATE orders SET subtotal = 149.00, tax_amount = 11.92, total_amount = 160.92 WHERE order_id = 5`);

    // Order 6: Completed & Paid (Delivery yesterday)
    db.run(
      `INSERT INTO orders (order_number, customer_id, table_id, order_type, status, subtotal, tax_amount, discount_amount, total_amount, notes, created_at, updated_at)
       VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, datetime('now', 'localtime', '-1 day'), datetime('now', 'localtime', '-1 day'))`,
      ['ORD-1000', 6, 'Delivery', 'Completed', 66.50, 5.32, 0, 71.82, 'Leave at concierge desk']
    );
    db.run(
      `INSERT INTO order_items (order_id, item_id, quantity, unit_price, line_total, special_note) VALUES
       (6, 2, 2, 32.50, 65.00, ''),
       (6, 10, 1, 7.50, 7.50, '')`
    );
    // Sync totals accurately
    db.run(`UPDATE orders SET subtotal = 72.50, tax_amount = 5.80, total_amount = 78.30 WHERE order_id = 6`);
    db.run(
      `INSERT INTO payments (order_id, amount_paid, tip_amount, payment_method, payment_status, transaction_ref, paid_at)
       VALUES (6, 78.30, 12.00, 'Card', 'Paid', 'TXN-904185', datetime('now', 'localtime', '-1 day'))`
    );

    db.run('COMMIT;');
  } catch (err) {
    db.run('ROLLBACK;');
    throw err;
  }
}

function ensureActiveQueueSeeded(db: Database): void {
  const alreadySeeded = queryOne<{ cnt: number }>(
    db,
    `SELECT COUNT(*) AS cnt FROM orders WHERE order_number = 'ORD-1008'`
  );
  if ((alreadySeeded?.cnt ?? 0) > 0) {
    return;
  }

  const customers = queryAll<{ customer_id: number }>(db, 'SELECT customer_id FROM customers ORDER BY customer_id ASC');
  const menuRows = queryAll<{ item_id: number; price: number }>(db, 'SELECT item_id, price FROM menu_items ORDER BY item_id ASC');
  const tables = queryAll<{ table_id: number; table_number: string }>(db, 'SELECT table_id, table_number FROM dining_tables ORDER BY table_id ASC');

  if (menuRows.length < 4) return;

  const custAt = (idx: number): number | null =>
    customers.length > 0 ? customers[idx % customers.length].customer_id : null;
  const tableByNum = (num: string): number | null =>
    tables.find((t) => t.table_number === num)?.table_id ?? null;
  const itemAt = (idx: number) => menuRows[idx % menuRows.length];

  const queueSpecs: Array<{
    orderNumber: string;
    custIdx: number;
    tableNum: string | null;
    orderType: OrderType;
    status: OrderStatus;
    notes: string;
    minsAgo: number;
    lines: Array<{ itemIdx: number; qty: number; note: string }>;
  }> = [
    {
      orderNumber: 'ORD-1008',
      custIdx: 1,
      tableNum: 'T-05',
      orderType: 'Dine-In',
      status: 'Pending',
      notes: 'Fire appetizers before mains',
      minsAgo: 4,
      lines: [
        { itemIdx: 5, qty: 1, note: 'Extra lemon wedge' },
        { itemIdx: 2, qty: 1, note: 'Medium-rare' },
        { itemIdx: 8, qty: 2, note: '' },
      ],
    },
    {
      orderNumber: 'ORD-1009',
      custIdx: 3,
      tableNum: 'T-06',
      orderType: 'Dine-In',
      status: 'Preparing',
      notes: 'No nuts at table',
      minsAgo: 9,
      lines: [
        { itemIdx: 1, qty: 2, note: 'Crispy skin' },
        { itemIdx: 7, qty: 1, note: '' },
        { itemIdx: 9, qty: 1, note: 'Over ice' },
      ],
    },
    {
      orderNumber: 'ORD-1010',
      custIdx: 5,
      tableNum: null,
      orderType: 'Takeout',
      status: 'Pending',
      notes: 'Include extra cutlery',
      minsAgo: 12,
      lines: [
        { itemIdx: 0, qty: 1, note: 'Extra shaved truffle' },
        { itemIdx: 6, qty: 1, note: '' },
      ],
    },
    {
      orderNumber: 'ORD-1011',
      custIdx: 0,
      tableNum: 'T-02',
      orderType: 'Dine-In',
      status: 'Preparing',
      notes: 'Window seating request',
      minsAgo: 17,
      lines: [
        { itemIdx: 4, qty: 1, note: '' },
        { itemIdx: 1, qty: 1, note: 'Sauce on side' },
        { itemIdx: 3, qty: 1, note: '' },
      ],
    },
    {
      orderNumber: 'ORD-1012',
      custIdx: 2,
      tableNum: null,
      orderType: 'Delivery',
      status: 'Preparing',
      notes: 'Ring bell on arrival',
      minsAgo: 23,
      lines: [
        { itemIdx: 0, qty: 2, note: '' },
        { itemIdx: 6, qty: 1, note: 'Light chili crisp' },
        { itemIdx: 8, qty: 2, note: '' },
      ],
    },
    {
      orderNumber: 'ORD-1013',
      custIdx: 4,
      tableNum: 'T-07',
      orderType: 'Dine-In',
      status: 'Served',
      notes: 'Patio sunset table',
      minsAgo: 29,
      lines: [
        { itemIdx: 4, qty: 1, note: '' },
        { itemIdx: 2, qty: 1, note: 'Medium' },
        { itemIdx: 3, qty: 2, note: 'Serve with spoons' },
      ],
    },
  ];

  db.run('BEGIN TRANSACTION;');
  try {
    for (const spec of queueSpecs) {
      const tableId = spec.tableNum ? tableByNum(spec.tableNum) : null;
      const customerId = custAt(spec.custIdx);
      let subtotal = 0;
      const computedLines = spec.lines.map((l) => {
        const menuItem = itemAt(l.itemIdx);
        const lineTotal = Number((menuItem.price * l.qty).toFixed(2));
        subtotal += lineTotal;
        return { itemId: menuItem.item_id, price: menuItem.price, qty: l.qty, lineTotal, note: l.note };
      });
      subtotal = Number(subtotal.toFixed(2));
      const taxAmount = Number((subtotal * TAX_RATE).toFixed(2));
      const totalAmount = Number((subtotal + taxAmount).toFixed(2));
      const offsetModifier = `-${spec.minsAgo} minutes`;

      const orderId = runStatement(
        db,
        `INSERT INTO orders (order_number, customer_id, table_id, order_type, status, subtotal, tax_amount, discount_amount, total_amount, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, datetime('now', 'localtime', ?), datetime('now', 'localtime', ?))`,
        [
          spec.orderNumber,
          customerId,
          tableId,
          spec.orderType,
          spec.status,
          subtotal,
          taxAmount,
          totalAmount,
          spec.notes,
          offsetModifier,
          offsetModifier,
        ]
      );

      for (const line of computedLines) {
        db.run(
          `INSERT INTO order_items (order_id, item_id, quantity, unit_price, line_total, special_note)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [orderId, line.itemId, line.qty, line.price, line.lineTotal, line.note]
        );
      }

      if (tableId !== null) {
        db.run(`UPDATE dining_tables SET status = 'Occupied' WHERE table_id = ?`, [tableId]);
      }
    }
    db.run('COMMIT;');
  } catch (err) {
    db.run('ROLLBACK;');
    throw err;
  }
}

export async function getDb(): Promise<Database> {
  if (dbInstance) {
    return dbInstance;
  }
  if (!initPromise) {
    initPromise = (async () => {
      const SQL = await initSqlJs();
      let db: Database;
      if (fs.existsSync(DB_FILE)) {
        const buffer = fs.readFileSync(DB_FILE);
        db = new SQL.Database(buffer);
      } else {
        db = new SQL.Database();
      }
      db.run('PRAGMA foreign_keys = ON;');
      createSchema(db);
      seedInitialData(db);
      ensureActiveQueueSeeded(db);
      await persistDatabase(db);
      dbInstance = db;
      return db;
    })();
  }
  return initPromise;
}

// ============================================================================
// Repository Operations (Parameterized SQL)
// ============================================================================

export async function listMenuItems(): Promise<MenuItem[]> {
  const db = await getDb();
  const rows = queryAll<Record<string, unknown>>(
    db,
    `SELECT item_id, name, category, description, price, prep_time_mins, is_available, dietary_tag, image_url, created_at
     FROM menu_items
     ORDER BY CASE category
       WHEN 'Appetizers' THEN 1
       WHEN 'Mains' THEN 2
       WHEN 'Sides' THEN 3
       WHEN 'Desserts' THEN 4
       WHEN 'Beverages' THEN 5
       ELSE 6 END, name ASC`
  );
  return rows.map((r) => ({
    item_id: Number(r.item_id),
    name: String(r.name),
    category: String(r.category) as MenuItem['category'],
    description: String(r.description ?? ''),
    price: Number(r.price),
    prep_time_mins: Number(r.prep_time_mins),
    is_available: Number(r.is_available) === 1,
    dietary_tag: String(r.dietary_tag) as MenuItem['dietary_tag'],
    image_url: String(r.image_url ?? ''),
    created_at: String(r.created_at),
  }));
}

export async function createMenuItem(input: {
  name: string;
  category: MenuItem['category'];
  description: string;
  price: number;
  prep_time_mins: number;
  is_available: boolean;
  dietary_tag: MenuItem['dietary_tag'];
  image_url?: string;
}): Promise<MenuItem> {
  const db = await getDb();
  const id = runStatement(
    db,
    `INSERT INTO menu_items (name, category, description, price, prep_time_mins, is_available, dietary_tag, image_url)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      input.name.trim(),
      input.category,
      input.description.trim(),
      Number(input.price.toFixed(2)),
      input.prep_time_mins,
      input.is_available ? 1 : 0,
      input.dietary_tag,
      (input.image_url ?? '').trim(),
    ]
  );
  await persistDatabase(db);
  const items = await listMenuItems();
  const created = items.find((i) => i.item_id === id);
  if (!created) throw new Error('Failed to load created menu item');
  return created;
}

export async function updateMenuItem(
  itemId: number,
  input: Partial<{
    name: string;
    category: MenuItem['category'];
    description: string;
    price: number;
    prep_time_mins: number;
    is_available: boolean;
    dietary_tag: MenuItem['dietary_tag'];
    image_url: string;
  }>
): Promise<MenuItem | null> {
  const db = await getDb();
  const existing = queryOne<{ item_id: number }>(db, 'SELECT item_id FROM menu_items WHERE item_id = ?', [itemId]);
  if (!existing) return null;

  const fields: string[] = [];
  const params: SqlValue[] = [];

  if (input.name !== undefined) {
    fields.push('name = ?');
    params.push(input.name.trim());
  }
  if (input.category !== undefined) {
    fields.push('category = ?');
    params.push(input.category);
  }
  if (input.description !== undefined) {
    fields.push('description = ?');
    params.push(input.description.trim());
  }
  if (input.price !== undefined) {
    fields.push('price = ?');
    params.push(Number(input.price.toFixed(2)));
  }
  if (input.prep_time_mins !== undefined) {
    fields.push('prep_time_mins = ?');
    params.push(input.prep_time_mins);
  }
  if (input.is_available !== undefined) {
    fields.push('is_available = ?');
    params.push(input.is_available ? 1 : 0);
  }
  if (input.dietary_tag !== undefined) {
    fields.push('dietary_tag = ?');
    params.push(input.dietary_tag);
  }
  if (input.image_url !== undefined) {
    fields.push('image_url = ?');
    params.push(input.image_url.trim());
  }

  if (fields.length > 0) {
    params.push(itemId);
    db.run(`UPDATE menu_items SET ${fields.join(', ')} WHERE item_id = ?`, params);
    await persistDatabase(db);
  }

  const items = await listMenuItems();
  return items.find((i) => i.item_id === itemId) ?? null;
}

export async function deleteMenuItem(itemId: number): Promise<{ deleted: boolean; reason?: string }> {
  const db = await getDb();
  const ref = queryOne<{ cnt: number }>(
    db,
    'SELECT COUNT(*) AS cnt FROM order_items WHERE item_id = ?',
    [itemId]
  );
  if ((ref?.cnt ?? 0) > 0) {
    return {
      deleted: false,
      reason: 'This dish is referenced in existing orders. Mark it as unavailable instead of deleting.',
    };
  }
  db.run('DELETE FROM menu_items WHERE item_id = ?', [itemId]);
  await persistDatabase(db);
  return { deleted: true };
}

export async function listCustomers(): Promise<Customer[]> {
  const db = await getDb();
  const rows = queryAll<Record<string, unknown>>(
    db,
    `SELECT
       c.customer_id,
       c.full_name,
       c.phone,
       c.email,
       c.loyalty_tier,
       c.notes,
       c.created_at,
       COUNT(DISTINCT CASE WHEN o.status != 'Cancelled' THEN o.order_id END) AS order_count,
       COALESCE(SUM(CASE WHEN p.payment_status = 'Paid' THEN p.amount_paid ELSE 0 END), 0) AS total_spent,
       COUNT(DISTINCT CASE WHEN r.status != 'Cancelled' THEN r.reservation_id END) AS reservation_count
     FROM customers c
     LEFT JOIN orders o ON o.customer_id = c.customer_id
     LEFT JOIN payments p ON p.order_id = o.order_id
     LEFT JOIN table_reservations r ON r.customer_id = c.customer_id
     GROUP BY c.customer_id
     ORDER BY total_spent DESC, c.full_name ASC`
  );
  return rows.map((r) => ({
    customer_id: Number(r.customer_id),
    full_name: String(r.full_name),
    phone: String(r.phone),
    email: String(r.email ?? ''),
    loyalty_tier: String(r.loyalty_tier) as Customer['loyalty_tier'],
    notes: String(r.notes ?? ''),
    created_at: String(r.created_at),
    order_count: Number(r.order_count ?? 0),
    total_spent: Number(Number(r.total_spent ?? 0).toFixed(2)),
    reservation_count: Number(r.reservation_count ?? 0),
  }));
}

export async function createCustomer(input: {
  full_name: string;
  phone: string;
  email?: string;
  loyalty_tier: Customer['loyalty_tier'];
  notes?: string;
}): Promise<Customer> {
  const db = await getDb();
  const existingPhone = queryOne<{ customer_id: number }>(
    db,
    'SELECT customer_id FROM customers WHERE phone = ?',
    [input.phone.trim()]
  );
  if (existingPhone) {
    throw new Error('DUPLICATE_PHONE');
  }

  const id = runStatement(
    db,
    `INSERT INTO customers (full_name, phone, email, loyalty_tier, notes)
     VALUES (?, ?, ?, ?, ?)`,
    [
      input.full_name.trim(),
      input.phone.trim(),
      (input.email ?? '').trim(),
      input.loyalty_tier,
      (input.notes ?? '').trim(),
    ]
  );
  await persistDatabase(db);
  const all = await listCustomers();
  const found = all.find((c) => c.customer_id === id);
  if (!found) throw new Error('Failed to load created customer');
  return found;
}

export async function updateCustomer(
  customerId: number,
  input: Partial<{
    full_name: string;
    phone: string;
    email: string;
    loyalty_tier: Customer['loyalty_tier'];
    notes: string;
  }>
): Promise<Customer | null> {
  const db = await getDb();
  const existing = queryOne<{ customer_id: number }>(
    db,
    'SELECT customer_id FROM customers WHERE customer_id = ?',
    [customerId]
  );
  if (!existing) return null;

  if (input.phone !== undefined) {
    const conflict = queryOne<{ customer_id: number }>(
      db,
      'SELECT customer_id FROM customers WHERE phone = ? AND customer_id != ?',
      [input.phone.trim(), customerId]
    );
    if (conflict) throw new Error('DUPLICATE_PHONE');
  }

  const fields: string[] = [];
  const params: SqlValue[] = [];
  if (input.full_name !== undefined) {
    fields.push('full_name = ?');
    params.push(input.full_name.trim());
  }
  if (input.phone !== undefined) {
    fields.push('phone = ?');
    params.push(input.phone.trim());
  }
  if (input.email !== undefined) {
    fields.push('email = ?');
    params.push(input.email.trim());
  }
  if (input.loyalty_tier !== undefined) {
    fields.push('loyalty_tier = ?');
    params.push(input.loyalty_tier);
  }
  if (input.notes !== undefined) {
    fields.push('notes = ?');
    params.push(input.notes.trim());
  }

  if (fields.length > 0) {
    params.push(customerId);
    db.run(`UPDATE customers SET ${fields.join(', ')} WHERE customer_id = ?`, params);
    await persistDatabase(db);
  }
  const all = await listCustomers();
  return all.find((c) => c.customer_id === customerId) ?? null;
}

export async function deleteCustomer(customerId: number): Promise<boolean> {
  const db = await getDb();
  const existing = queryOne<{ customer_id: number }>(
    db,
    'SELECT customer_id FROM customers WHERE customer_id = ?',
    [customerId]
  );
  if (!existing) return false;
  db.run('DELETE FROM customers WHERE customer_id = ?', [customerId]);
  await persistDatabase(db);
  return true;
}

export async function listTables(): Promise<DiningTable[]> {
  const db = await getDb();
  const rows = queryAll<Record<string, unknown>>(
    db,
    `SELECT
       t.table_id,
       t.table_number,
       t.capacity,
       t.section,
       t.status,
       o.order_id AS active_order_id,
       o.order_number AS active_order_number
     FROM dining_tables t
     LEFT JOIN orders o
       ON o.table_id = t.table_id
      AND o.status IN ('Pending', 'Preparing', 'Served')
     ORDER BY t.table_number ASC`
  );
  return rows.map((r) => ({
    table_id: Number(r.table_id),
    table_number: String(r.table_number),
    capacity: Number(r.capacity),
    section: String(r.section) as DiningTable['section'],
    status: String(r.status) as TableStatus,
    active_order_id: r.active_order_id ? Number(r.active_order_id) : null,
    active_order_number: r.active_order_number ? String(r.active_order_number) : null,
  }));
}

export async function updateTableStatus(tableId: number, status: TableStatus): Promise<DiningTable | null> {
  const db = await getDb();
  const existing = queryOne<{ table_id: number }>(db, 'SELECT table_id FROM dining_tables WHERE table_id = ?', [tableId]);
  if (!existing) return null;
  db.run('UPDATE dining_tables SET status = ? WHERE table_id = ?', [status, tableId]);
  await persistDatabase(db);
  const all = await listTables();
  return all.find((t) => t.table_id === tableId) ?? null;
}

export async function listReservations(): Promise<Reservation[]> {
  const db = await getDb();
  const rows = queryAll<Record<string, unknown>>(
    db,
    `SELECT
       r.reservation_id,
       r.customer_id,
       c.full_name AS customer_name,
       c.phone AS customer_phone,
       r.table_id,
       t.table_number,
       t.section AS table_section,
       t.capacity AS table_capacity,
       r.reservation_date,
       r.time_slot,
       r.party_size,
       r.status,
       r.special_requests,
       r.created_at
     FROM table_reservations r
     INNER JOIN customers c ON c.customer_id = r.customer_id
     INNER JOIN dining_tables t ON t.table_id = r.table_id
     ORDER BY r.reservation_date ASC, r.time_slot ASC`
  );
  return rows.map((r) => ({
    reservation_id: Number(r.reservation_id),
    customer_id: Number(r.customer_id),
    customer_name: String(r.customer_name),
    customer_phone: String(r.customer_phone),
    table_id: Number(r.table_id),
    table_number: String(r.table_number),
    table_section: String(r.table_section) as Reservation['table_section'],
    table_capacity: Number(r.table_capacity),
    reservation_date: String(r.reservation_date),
    time_slot: String(r.time_slot),
    party_size: Number(r.party_size),
    status: String(r.status) as ReservationStatus,
    special_requests: String(r.special_requests ?? ''),
    created_at: String(r.created_at),
  }));
}

export async function createReservation(input: {
  customer_id: number;
  table_id: number;
  reservation_date: string;
  time_slot: string;
  party_size: number;
  special_requests?: string;
}): Promise<Reservation> {
  const db = await getDb();

  const cust = queryOne<{ customer_id: number }>(db, 'SELECT customer_id FROM customers WHERE customer_id = ?', [input.customer_id]);
  if (!cust) throw new Error('CUSTOMER_NOT_FOUND');

  const table = queryOne<{ table_id: number; capacity: number }>(
    db,
    'SELECT table_id, capacity FROM dining_tables WHERE table_id = ?',
    [input.table_id]
  );
  if (!table) throw new Error('TABLE_NOT_FOUND');
  if (input.party_size > table.capacity) {
    throw new Error(`CAPACITY_EXCEEDED:${table.capacity}`);
  }

  const conflict = queryOne<{ reservation_id: number }>(
    db,
    `SELECT reservation_id FROM table_reservations
     WHERE table_id = ? AND reservation_date = ? AND time_slot = ? AND status IN ('Confirmed', 'Seated')`,
    [input.table_id, input.reservation_date, input.time_slot]
  );
  if (conflict) {
    throw new Error('SLOT_CONFLICT');
  }

  db.run('BEGIN TRANSACTION;');
  let newId = 0;
  try {
    newId = runStatement(
      db,
      `INSERT INTO table_reservations (customer_id, table_id, reservation_date, time_slot, party_size, status, special_requests)
       VALUES (?, ?, ?, ?, ?, 'Confirmed', ?)`,
      [
        input.customer_id,
        input.table_id,
        input.reservation_date,
        input.time_slot,
        input.party_size,
        (input.special_requests ?? '').trim(),
      ]
    );
    const today = getLocalDateStr(0);
    if (input.reservation_date === today) {
      db.run(`UPDATE dining_tables SET status = 'Reserved' WHERE table_id = ? AND status = 'Available'`, [
        input.table_id,
      ]);
    }
    db.run('COMMIT;');
  } catch (err) {
    db.run('ROLLBACK;');
    throw err;
  }

  await persistDatabase(db);
  const all = await listReservations();
  const created = all.find((r) => r.reservation_id === newId);
  if (!created) throw new Error('Failed to load created reservation');
  return created;
}

export async function updateReservationStatus(
  reservationId: number,
  status: ReservationStatus
): Promise<Reservation | null> {
  const db = await getDb();
  const existing = queryOne<{ reservation_id: number; table_id: number }>(
    db,
    'SELECT reservation_id, table_id FROM table_reservations WHERE reservation_id = ?',
    [reservationId]
  );
  if (!existing) return null;

  db.run('BEGIN TRANSACTION;');
  try {
    db.run('UPDATE table_reservations SET status = ? WHERE reservation_id = ?', [status, reservationId]);
    if (status === 'Seated') {
      db.run(`UPDATE dining_tables SET status = 'Occupied' WHERE table_id = ?`, [existing.table_id]);
    } else if (status === 'Completed' || status === 'Cancelled') {
      const activeOrder = queryOne<{ order_id: number }>(
        db,
        `SELECT order_id FROM orders WHERE table_id = ? AND status IN ('Pending', 'Preparing', 'Served')`,
        [existing.table_id]
      );
      if (!activeOrder) {
        db.run(`UPDATE dining_tables SET status = 'Available' WHERE table_id = ?`, [existing.table_id]);
      }
    }
    db.run('COMMIT;');
  } catch (err) {
    db.run('ROLLBACK;');
    throw err;
  }

  await persistDatabase(db);
  const all = await listReservations();
  return all.find((r) => r.reservation_id === reservationId) ?? null;
}

export async function listOrders(): Promise<Order[]> {
  const db = await getDb();
  const orderRows = queryAll<Record<string, unknown>>(
    db,
    `SELECT
       o.order_id,
       o.order_number,
       o.customer_id,
       COALESCE(c.full_name, 'Walk-In Guest') AS customer_name,
       o.table_id,
       t.table_number,
       o.order_type,
       o.status,
       o.subtotal,
       o.tax_amount,
       o.discount_amount,
       o.total_amount,
       o.notes,
       o.created_at,
       o.updated_at
     FROM orders o
     LEFT JOIN customers c ON c.customer_id = o.customer_id
     LEFT JOIN dining_tables t ON t.table_id = o.table_id
     ORDER BY o.order_id DESC`
  );

  const itemRows = queryAll<Record<string, unknown>>(
    db,
    `SELECT
       oi.order_item_id,
       oi.order_id,
       oi.item_id,
       m.name AS item_name,
       m.category,
       oi.quantity,
       oi.unit_price,
       oi.line_total,
       oi.special_note
     FROM order_items oi
     INNER JOIN menu_items m ON m.item_id = oi.item_id
     ORDER BY oi.order_item_id ASC`
  );

  const paymentRows = await listPayments();
  const paymentByOrderId = new Map<number, Payment>();
  for (const p of paymentRows) {
    paymentByOrderId.set(p.order_id, p);
  }

  const itemsByOrderId = new Map<number, OrderItem[]>();
  for (const r of itemRows) {
    const orderId = Number(r.order_id);
    const list = itemsByOrderId.get(orderId) ?? [];
    list.push({
      order_item_id: Number(r.order_item_id),
      order_id: orderId,
      item_id: Number(r.item_id),
      item_name: String(r.item_name),
      category: String(r.category) as OrderItem['category'],
      quantity: Number(r.quantity),
      unit_price: Number(r.unit_price),
      line_total: Number(r.line_total),
      special_note: String(r.special_note ?? ''),
    });
    itemsByOrderId.set(orderId, list);
  }

  return orderRows.map((o) => {
    const orderId = Number(o.order_id);
    return {
      order_id: orderId,
      order_number: String(o.order_number),
      customer_id: o.customer_id ? Number(o.customer_id) : null,
      customer_name: String(o.customer_name),
      table_id: o.table_id ? Number(o.table_id) : null,
      table_number: o.table_number ? String(o.table_number) : null,
      order_type: String(o.order_type) as OrderType,
      status: String(o.status) as OrderStatus,
      subtotal: Number(o.subtotal),
      tax_amount: Number(o.tax_amount),
      discount_amount: Number(o.discount_amount),
      total_amount: Number(o.total_amount),
      notes: String(o.notes ?? ''),
      created_at: String(o.created_at),
      updated_at: String(o.updated_at),
      items: itemsByOrderId.get(orderId) ?? [],
      payment: paymentByOrderId.get(orderId) ?? null,
    };
  });
}

export async function createOrder(input: {
  customer_id: number | null;
  table_id: number | null;
  order_type: OrderType;
  discount_amount?: number;
  notes?: string;
  items: Array<{ item_id: number; quantity: number; special_note?: string }>;
}): Promise<Order> {
  const db = await getDb();

  if (input.items.length === 0) {
    throw new Error('EMPTY_ITEMS');
  }

  if (input.customer_id !== null) {
    const cust = queryOne<{ customer_id: number }>(
      db,
      'SELECT customer_id FROM customers WHERE customer_id = ?',
      [input.customer_id]
    );
    if (!cust) throw new Error('CUSTOMER_NOT_FOUND');
  }

  if (input.order_type === 'Dine-In' && input.table_id !== null) {
    const table = queryOne<{ table_id: number }>(
      db,
      'SELECT table_id FROM dining_tables WHERE table_id = ?',
      [input.table_id]
    );
    if (!table) throw new Error('TABLE_NOT_FOUND');
  }

  // Look up authoritative menu prices from SQL
  const resolvedItems: Array<{ item_id: number; quantity: number; unit_price: number; line_total: number; special_note: string }> = [];
  let subtotal = 0;

  for (const reqItem of input.items) {
    const menu = queryOne<{ item_id: number; price: number; is_available: number }>(
      db,
      'SELECT item_id, price, is_available FROM menu_items WHERE item_id = ?',
      [reqItem.item_id]
    );
    if (!menu) throw new Error('MENU_ITEM_NOT_FOUND');
    if (Number(menu.is_available) !== 1) throw new Error('MENU_ITEM_UNAVAILABLE');
    const unitPrice = Number(menu.price);
    const lineTotal = Number((unitPrice * reqItem.quantity).toFixed(2));
    subtotal = Number((subtotal + lineTotal).toFixed(2));
    resolvedItems.push({
      item_id: reqItem.item_id,
      quantity: reqItem.quantity,
      unit_price: unitPrice,
      line_total: lineTotal,
      special_note: (reqItem.special_note ?? '').trim(),
    });
  }

  const discount = Math.min(Math.max(0, Number((input.discount_amount ?? 0).toFixed(2))), subtotal);
  const taxableBase = Math.max(0, subtotal - discount);
  const taxAmount = Number((taxableBase * TAX_RATE).toFixed(2));
  const totalAmount = Number((taxableBase + taxAmount).toFixed(2));

  const existingOrderNumbers = queryAll<{ order_number: string }>(
    db,
    `SELECT order_number FROM orders WHERE order_number LIKE 'ORD-%'`
  );
  let maxOrderNum = 1000;
  const usedOrderNumbers = new Set<string>();
  for (const row of existingOrderNumbers) {
    usedOrderNumbers.add(row.order_number);
    const match = /^ORD-(\d+)$/.exec(row.order_number);
    if (match) {
      const parsed = Number(match[1]);
      if (Number.isFinite(parsed) && parsed > maxOrderNum) {
        maxOrderNum = parsed;
      }
    }
  }
  const maxRow = queryOne<{ max_id: number }>(db, 'SELECT COALESCE(MAX(order_id), 0) AS max_id FROM orders');
  let nextNumber = Math.max(maxOrderNum + 1, 1000 + Number(maxRow?.max_id ?? 0) + 1);
  while (usedOrderNumbers.has(`ORD-${nextNumber}`)) {
    nextNumber += 1;
  }
  const orderNumber = `ORD-${nextNumber}`;

  const effectiveTableId = input.order_type === 'Dine-In' ? input.table_id : null;

  db.run('BEGIN TRANSACTION;');
  let orderId = 0;
  try {
    orderId = runStatement(
      db,
      `INSERT INTO orders (order_number, customer_id, table_id, order_type, status, subtotal, tax_amount, discount_amount, total_amount, notes)
       VALUES (?, ?, ?, ?, 'Pending', ?, ?, ?, ?, ?)`,
      [
        orderNumber,
        input.customer_id,
        effectiveTableId,
        input.order_type,
        subtotal,
        taxAmount,
        discount,
        totalAmount,
        (input.notes ?? '').trim(),
      ]
    );

    for (const item of resolvedItems) {
      db.run(
        `INSERT INTO order_items (order_id, item_id, quantity, unit_price, line_total, special_note)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [orderId, item.item_id, item.quantity, item.unit_price, item.line_total, item.special_note]
      );
    }

    if (effectiveTableId !== null) {
      db.run(`UPDATE dining_tables SET status = 'Occupied' WHERE table_id = ?`, [effectiveTableId]);
    }

    db.run('COMMIT;');
  } catch (err) {
    db.run('ROLLBACK;');
    throw err;
  }

  await persistDatabase(db);
  const orders = await listOrders();
  const created = orders.find((o) => o.order_id === orderId);
  if (!created) throw new Error('Failed to load created order');
  return created;
}

export async function updateOrderStatus(orderId: number, status: OrderStatus): Promise<Order | null> {
  const db = await getDb();
  const existing = queryOne<{ order_id: number; table_id: number | null }>(
    db,
    'SELECT order_id, table_id FROM orders WHERE order_id = ?',
    [orderId]
  );
  if (!existing) return null;

  db.run('BEGIN TRANSACTION;');
  try {
    db.run(`UPDATE orders SET status = ?, updated_at = datetime('now', 'localtime') WHERE order_id = ?`, [
      status,
      orderId,
    ]);

    if ((status === 'Completed' || status === 'Cancelled') && existing.table_id !== null) {
      const otherActive = queryOne<{ cnt: number }>(
        db,
        `SELECT COUNT(*) AS cnt FROM orders
         WHERE table_id = ? AND order_id != ? AND status IN ('Pending', 'Preparing', 'Served')`,
        [existing.table_id, orderId]
      );
      if ((otherActive?.cnt ?? 0) === 0) {
        db.run(`UPDATE dining_tables SET status = 'Available' WHERE table_id = ?`, [existing.table_id]);
      }
    }

    db.run('COMMIT;');
  } catch (err) {
    db.run('ROLLBACK;');
    throw err;
  }

  await persistDatabase(db);
  const orders = await listOrders();
  return orders.find((o) => o.order_id === orderId) ?? null;
}

export async function listPayments(): Promise<Payment[]> {
  const db = await getDb();
  const rows = queryAll<Record<string, unknown>>(
    db,
    `SELECT
       p.payment_id,
       p.order_id,
       o.order_number,
       COALESCE(c.full_name, 'Walk-In Guest') AS customer_name,
       o.order_type,
       p.amount_paid,
       p.tip_amount,
       p.payment_method,
       p.payment_status,
       p.transaction_ref,
       p.paid_at
     FROM payments p
     INNER JOIN orders o ON o.order_id = p.order_id
     LEFT JOIN customers c ON c.customer_id = o.customer_id
     ORDER BY p.payment_id DESC`
  );
  return rows.map((r) => ({
    payment_id: Number(r.payment_id),
    order_id: Number(r.order_id),
    order_number: String(r.order_number),
    customer_name: String(r.customer_name),
    order_type: String(r.order_type) as OrderType,
    amount_paid: Number(r.amount_paid),
    tip_amount: Number(r.tip_amount),
    payment_method: String(r.payment_method) as PaymentMethod,
    payment_status: String(r.payment_status) as Payment['payment_status'],
    transaction_ref: String(r.transaction_ref),
    paid_at: String(r.paid_at),
  }));
}

export async function recordPayment(input: {
  order_id: number;
  payment_method: PaymentMethod;
  tip_amount: number;
}): Promise<Payment> {
  const db = await getDb();
  const order = queryOne<{ order_id: number; total_amount: number; table_id: number | null; status: string }>(
    db,
    'SELECT order_id, total_amount, table_id, status FROM orders WHERE order_id = ?',
    [input.order_id]
  );
  if (!order) throw new Error('ORDER_NOT_FOUND');
  if (order.status === 'Cancelled') throw new Error('ORDER_CANCELLED');

  const existingPay = queryOne<{ payment_id: number }>(
    db,
    'SELECT payment_id FROM payments WHERE order_id = ?',
    [input.order_id]
  );
  if (existingPay) throw new Error('ALREADY_PAID');

  const txnRef = `TXN-${Math.floor(100000 + Math.random() * 900000)}`;
  const tip = Math.max(0, Number(input.tip_amount.toFixed(2)));
  const amountPaid = Number(order.total_amount);

  db.run('BEGIN TRANSACTION;');
  let paymentId = 0;
  try {
    paymentId = runStatement(
      db,
      `INSERT INTO payments (order_id, amount_paid, tip_amount, payment_method, payment_status, transaction_ref)
       VALUES (?, ?, ?, ?, 'Paid', ?)`,
      [input.order_id, amountPaid, tip, input.payment_method, txnRef]
    );
    db.run(`UPDATE orders SET status = 'Completed', updated_at = datetime('now', 'localtime') WHERE order_id = ?`, [
      input.order_id,
    ]);
    if (order.table_id !== null) {
      const otherActive = queryOne<{ cnt: number }>(
        db,
        `SELECT COUNT(*) AS cnt FROM orders
         WHERE table_id = ? AND order_id != ? AND status IN ('Pending', 'Preparing', 'Served')`,
        [order.table_id, input.order_id]
      );
      if ((otherActive?.cnt ?? 0) === 0) {
        db.run(`UPDATE dining_tables SET status = 'Available' WHERE table_id = ?`, [order.table_id]);
      }
    }
    db.run('COMMIT;');
  } catch (err) {
    db.run('ROLLBACK;');
    throw err;
  }

  await persistDatabase(db);
  const all = await listPayments();
  const created = all.find((p) => p.payment_id === paymentId);
  if (!created) throw new Error('Failed to load created payment');
  return created;
}

export async function getDashboardSummary(): Promise<DashboardSummary> {
  const db = await getDb();
  const today = getLocalDateStr(0);

  const revenueAgg = queryOne<{ total_rev: number; today_rev: number; avg_order: number }>(
    db,
    `SELECT
       COALESCE(SUM(CASE WHEN payment_status = 'Paid' THEN amount_paid + tip_amount ELSE 0 END), 0) AS total_rev,
       COALESCE(SUM(CASE WHEN payment_status = 'Paid' AND date(paid_at) = date('now', 'localtime') THEN amount_paid + tip_amount ELSE 0 END), 0) AS today_rev,
       COALESCE(AVG(CASE WHEN payment_status = 'Paid' THEN amount_paid END), 0) AS avg_order
     FROM payments`
  );

  const activeOrdersRow = queryOne<{ cnt: number }>(
    db,
    `SELECT COUNT(*) AS cnt FROM orders WHERE status IN ('Pending', 'Preparing', 'Served')`
  );

  const tableStats = queryOne<{ occupied: number; total: number }>(
    db,
    `SELECT
       SUM(CASE WHEN status = 'Occupied' THEN 1 ELSE 0 END) AS occupied,
       COUNT(*) AS total
     FROM dining_tables`
  );

  const resRow = queryOne<{ cnt: number }>(
    db,
    `SELECT COUNT(*) AS cnt FROM table_reservations
     WHERE reservation_date >= ? AND status IN ('Confirmed', 'Seated')`,
    [today]
  );

  const custRow = queryOne<{ cnt: number }>(db, 'SELECT COUNT(*) AS cnt FROM customers');

  const categoryRows = queryAll<Record<string, unknown>>(
    db,
    `SELECT
       m.category,
       COALESCE(SUM(CASE WHEN o.status != 'Cancelled' THEN oi.line_total ELSE 0 END), 0) AS revenue,
       COALESCE(SUM(CASE WHEN o.status != 'Cancelled' THEN oi.quantity ELSE 0 END), 0) AS units_sold
     FROM menu_items m
     LEFT JOIN order_items oi ON oi.item_id = m.item_id
     LEFT JOIN orders o ON o.order_id = oi.order_id
     GROUP BY m.category
     ORDER BY revenue DESC`
  );

  const topDishRows = queryAll<Record<string, unknown>>(
    db,
    `SELECT
       m.item_id,
       m.name,
       m.category,
       COALESCE(SUM(oi.quantity), 0) AS units_sold,
       COALESCE(SUM(oi.line_total), 0) AS revenue
     FROM order_items oi
     INNER JOIN menu_items m ON m.item_id = oi.item_id
     INNER JOIN orders o ON o.order_id = oi.order_id
     WHERE o.status != 'Cancelled'
     GROUP BY m.item_id
     ORDER BY units_sold DESC, revenue DESC
     LIMIT 4`
  );

  const statusCounts = queryOne<{
    pending_cnt: number;
    preparing_cnt: number;
    served_cnt: number;
    completed_cnt: number;
  }>(
    db,
    `SELECT
       SUM(CASE WHEN status = 'Pending' THEN 1 ELSE 0 END) AS pending_cnt,
       SUM(CASE WHEN status = 'Preparing' THEN 1 ELSE 0 END) AS preparing_cnt,
       SUM(CASE WHEN status = 'Served' THEN 1 ELSE 0 END) AS served_cnt,
       SUM(CASE WHEN status = 'Completed' THEN 1 ELSE 0 END) AS completed_cnt
     FROM orders`
  );

  const allOrders = await listOrders();
  const allPayments = await listPayments();
  const allReservations = await listReservations();

  return {
    metrics: {
      totalRevenue: Number(Number(revenueAgg?.total_rev ?? 0).toFixed(2)),
      todayRevenue: Number(Number(revenueAgg?.today_rev ?? 0).toFixed(2)),
      activeOrdersCount: Number(activeOrdersRow?.cnt ?? 0),
      occupiedTablesCount: Number(tableStats?.occupied ?? 0),
      totalTablesCount: Number(tableStats?.total ?? 0),
      upcomingReservationsCount: Number(resRow?.cnt ?? 0),
      totalCustomersCount: Number(custRow?.cnt ?? 0),
      averageOrderValue: Number(Number(revenueAgg?.avg_order ?? 0).toFixed(2)),
    },
    revenueByCategory: categoryRows.map((c) => ({
      category: String(c.category),
      revenue: Number(Number(c.revenue ?? 0).toFixed(2)),
      unitsSold: Number(c.units_sold ?? 0),
    })),
    topDishes: topDishRows.map((d) => ({
      item_id: Number(d.item_id),
      name: String(d.name),
      category: String(d.category),
      unitsSold: Number(d.units_sold ?? 0),
      revenue: Number(Number(d.revenue ?? 0).toFixed(2)),
    })),
    statusBreakdown: {
      pending: Number(statusCounts?.pending_cnt ?? 0),
      preparing: Number(statusCounts?.preparing_cnt ?? 0),
      served: Number(statusCounts?.served_cnt ?? 0),
      completed: Number(statusCounts?.completed_cnt ?? 0),
    },
    recentOrders: allOrders
      .filter((o) => o.status !== 'Completed' && o.status !== 'Cancelled')
      .slice(0, 10),
    recentPayments: allPayments.slice(0, 6),
    todayReservations: allReservations.filter((r) => r.reservation_date === today),
  };
}

export async function getDailyFinancialReport(dateStr: string): Promise<DailyFinancialReport> {
  const db = await getDb();
  const monthStr = dateStr.slice(0, 7); // YYYY-MM
  const FOOD_COST_RATIO = 0.32;

  const dayPayAgg = queryOne<{
    gross_income: number;
    net_sales: number;
    tax_collected: number;
    tips_collected: number;
    paid_count: number;
    avg_ticket: number;
  }>(
    db,
    `SELECT
       COALESCE(SUM(p.amount_paid + p.tip_amount), 0) AS gross_income,
       COALESCE(SUM(o.subtotal - o.discount_amount), 0) AS net_sales,
       COALESCE(SUM(o.tax_amount), 0) AS tax_collected,
       COALESCE(SUM(p.tip_amount), 0) AS tips_collected,
       COUNT(p.payment_id) AS paid_count,
       COALESCE(AVG(p.amount_paid), 0) AS avg_ticket
     FROM payments p
     INNER JOIN orders o ON o.order_id = p.order_id
     WHERE p.payment_status = 'Paid'
       AND date(p.paid_at) = ?`,
    [dateStr]
  );

  const dayOrdersAgg = queryOne<{ total_orders: number; cancelled_orders: number }>(
    db,
    `SELECT
       COUNT(*) AS total_orders,
       SUM(CASE WHEN status = 'Cancelled' THEN 1 ELSE 0 END) AS cancelled_orders
     FROM orders
     WHERE date(created_at) = ?`,
    [dateStr]
  );

  const paymentMethodRows = queryAll<{ method: string; cnt: number; total: number }>(
    db,
    `SELECT
       payment_method AS method,
       COUNT(*) AS cnt,
       COALESCE(SUM(amount_paid + tip_amount), 0) AS total
     FROM payments
     WHERE payment_status = 'Paid'
       AND date(paid_at) = ?
     GROUP BY payment_method
     ORDER BY total DESC`,
    [dateStr]
  );

  const categoryRows = queryAll<{ category: string; revenue: number; units_sold: number }>(
    db,
    `SELECT
       m.category AS category,
       COALESCE(SUM(oi.line_total), 0) AS revenue,
       COALESCE(SUM(oi.quantity), 0) AS units_sold
     FROM payments p
     INNER JOIN orders o ON o.order_id = p.order_id
     INNER JOIN order_items oi ON oi.order_id = o.order_id
     INNER JOIN menu_items m ON m.item_id = oi.item_id
     WHERE p.payment_status = 'Paid'
       AND date(p.paid_at) = ?
       AND o.status != 'Cancelled'
     GROUP BY m.category
     ORDER BY revenue DESC`,
    [dateStr]
  );

  const monthRows = queryAll<{
    day_date: string;
    income: number;
    net_sales: number;
    orders_count: number;
  }>(
    db,
    `SELECT
       date(p.paid_at) AS day_date,
       COALESCE(SUM(p.amount_paid + p.tip_amount), 0) AS income,
       COALESCE(SUM(o.subtotal - o.discount_amount), 0) AS net_sales,
       COUNT(p.payment_id) AS orders_count
     FROM payments p
     INNER JOIN orders o ON o.order_id = p.order_id
     WHERE p.payment_status = 'Paid'
       AND strftime('%Y-%m', p.paid_at) = ?
     GROUP BY date(p.paid_at)
     ORDER BY day_date ASC`,
    [monthStr]
  );

  const allOrders = await listOrders();
  const allPayments = await listPayments();

  const dayOrders = allOrders.filter((o) => o.created_at.slice(0, 10) === dateStr);
  const dayPayments = allPayments.filter((p) => p.paid_at.slice(0, 10) === dateStr);

  const netSales = Number(Number(dayPayAgg?.net_sales ?? 0).toFixed(2));
  const estimatedCost = Number((netSales * FOOD_COST_RATIO).toFixed(2));
  const netProfit = Number((netSales - estimatedCost).toFixed(2));
  const profitMarginPct = netSales > 0 ? Number(((netProfit / netSales) * 100).toFixed(1)) : 0;

  const monthDays: DailyCalendarDay[] = monthRows.map((row) => {
    const rowNetSales = Number(row.net_sales ?? 0);
    const rowProfit = Number((rowNetSales * (1 - FOOD_COST_RATIO)).toFixed(2));
    return {
      date: String(row.day_date),
      income: Number(Number(row.income ?? 0).toFixed(2)),
      profit: rowProfit,
      ordersCount: Number(row.orders_count ?? 0),
    };
  });

  return {
    date: dateStr,
    month: monthStr,
    summary: {
      grossIncome: Number(Number(dayPayAgg?.gross_income ?? 0).toFixed(2)),
      netSales,
      estimatedCost,
      netProfit,
      profitMarginPct,
      taxCollected: Number(Number(dayPayAgg?.tax_collected ?? 0).toFixed(2)),
      tipsCollected: Number(Number(dayPayAgg?.tips_collected ?? 0).toFixed(2)),
      ordersCount: Number(dayOrdersAgg?.total_orders ?? 0),
      paidOrdersCount: Number(dayPayAgg?.paid_count ?? 0),
      cancelledCount: Number(dayOrdersAgg?.cancelled_orders ?? 0),
      averageTicket: Number(Number(dayPayAgg?.avg_ticket ?? 0).toFixed(2)),
    },
    paymentBreakdown: paymentMethodRows.map((p) => ({
      method: String(p.method),
      count: Number(p.cnt ?? 0),
      total: Number(Number(p.total ?? 0).toFixed(2)),
    })),
    categoryBreakdown: categoryRows.map((c) => {
      const rev = Number(Number(c.revenue ?? 0).toFixed(2));
      const cost = Number((rev * FOOD_COST_RATIO).toFixed(2));
      const profit = Number((rev - cost).toFixed(2));
      return {
        category: String(c.category),
        revenue: rev,
        cost,
        profit,
        unitsSold: Number(c.units_sold ?? 0),
      };
    }),
    dayOrders,
    dayPayments,
    monthDays,
  };
}

