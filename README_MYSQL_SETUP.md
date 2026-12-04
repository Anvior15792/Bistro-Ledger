# Bistro Ledger — MySQL Workbench live order mirror

This change keeps the current website UI and SQLite runtime intact, while automatically mirroring all seven application tables into a dedicated MySQL database. New website orders and order items will therefore be visible in MySQL Workbench after the API write completes.

## 1. Install the added dependency

From the project folder, run:

```bash
npm install
```

This installs `mysql2` (added to `package.json`) along with the existing project dependencies.

## 2. Create the dedicated MySQL schema

In MySQL Workbench, open and execute `mysql_schema_live.sql`. It creates a separate database named `bistro_ledger_live` with the same seven tables. Keep your existing `restaurant_oms` database unchanged; it contains the earlier manual demonstration data.

## 3. Configure the project

Copy `.env.example` to `.env` in the project root. Keep your existing Gemini settings if you use them, then set the MySQL values:

```env
MYSQL_SYNC_ENABLED=true
MYSQL_HOST=127.0.0.1
MYSQL_PORT=3306
MYSQL_USER=root
MYSQL_PASSWORD=YOUR_MYSQL_ROOT_PASSWORD
MYSQL_DATABASE=bistro_ledger_live
```

Replace `YOUR_MYSQL_ROOT_PASSWORD` with the password for the MySQL account you use in Workbench. Do not share the `.env` file or commit it to GitHub.

## 4. Start the app

```bash
npm run dev
```

The app still uses `data/restaurant.db` as its primary database. On startup, and after each successful create/update/delete operation, it refreshes the dedicated `bistro_ledger_live` MySQL database from the app's SQLite data. The mirror runs inside a MySQL transaction. If MySQL is unavailable or the schema is missing, the sync fails visibly in the server console/API rather than silently claiming success.

## 5. Verify a website order in Workbench

Place an order through the website, then run in MySQL Workbench:

```sql
USE bistro_ledger_live;

SELECT *
FROM orders
ORDER BY order_id DESC
LIMIT 5;

SELECT
  o.order_id,
  o.order_number,
  c.full_name AS customer_name,
  t.table_number,
  o.order_type,
  m.name AS food_item,
  oi.quantity,
  oi.unit_price,
  oi.line_total,
  o.subtotal,
  o.tax_amount,
  o.discount_amount,
  o.total_amount
FROM orders o
LEFT JOIN customers c ON c.customer_id = o.customer_id
LEFT JOIN dining_tables t ON t.table_id = o.table_id
JOIN order_items oi ON oi.order_id = o.order_id
JOIN menu_items m ON m.item_id = oi.item_id
ORDER BY o.order_id DESC, oi.order_item_id;
```

## Important behavior

- The website interface and its existing SQLite data are preserved. This is a live MySQL mirror, not a full migration of the app's primary database engine.
- `bistro_ledger_live` is dedicated to the mirror. Each sync deletes and recreates its rows from SQLite in a transaction so deletes and updates are reflected accurately. Do not store independent/manual records in this mirror database; they will be replaced by the next sync.
- The earlier `restaurant_oms` database is not modified.
- The mirror includes customers, menu items, dining tables, reservations, orders, order items and payments.
