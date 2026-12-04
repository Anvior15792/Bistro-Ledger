import 'dotenv/config';
import mysql, { type Pool } from 'mysql2/promise';

export type SqliteSnapshot = Record<string, Array<Record<string, unknown>>>;

let pool: Pool | null = null;

function isEnabled(): boolean {
  return process.env.MYSQL_SYNC_ENABLED === 'true';
}

function getPool(): Pool {
  if (!pool) {
    pool = mysql.createPool({
      host: process.env.MYSQL_HOST || '127.0.0.1',
      port: Number(process.env.MYSQL_PORT || 3306),
      user: process.env.MYSQL_USER || 'root',
      password: process.env.MYSQL_PASSWORD || '',
      database: process.env.MYSQL_DATABASE || 'bistro_ledger_live',
      waitForConnections: true,
      connectionLimit: 5,
      queueLimit: 0,
      decimalNumbers: true,
      dateStrings: true,
    });
  }
  return pool;
}

const TABLE_COLUMNS: Record<string, string[]> = {
  customers: ['customer_id', 'full_name', 'phone', 'email', 'loyalty_tier', 'notes', 'created_at'],
  menu_items: ['item_id', 'name', 'category', 'description', 'price', 'prep_time_mins', 'is_available', 'dietary_tag', 'image_url', 'created_at'],
  dining_tables: ['table_id', 'table_number', 'capacity', 'section', 'status'],
  table_reservations: ['reservation_id', 'customer_id', 'table_id', 'reservation_date', 'time_slot', 'party_size', 'status', 'special_requests', 'created_at'],
  orders: ['order_id', 'order_number', 'customer_id', 'table_id', 'order_type', 'status', 'subtotal', 'tax_amount', 'discount_amount', 'total_amount', 'notes', 'created_at', 'updated_at'],
  order_items: ['order_item_id', 'order_id', 'item_id', 'quantity', 'unit_price', 'line_total', 'special_note'],
  payments: ['payment_id', 'order_id', 'amount_paid', 'tip_amount', 'payment_method', 'payment_status', 'transaction_ref', 'paid_at'],
};

/** Mirrors the app's SQLite snapshot into the MySQL schema using stable primary keys.
 * Parent tables are written before dependent tables and the whole mirror is transactional.
 */
export async function syncSqliteSnapshotToMySql(snapshot: SqliteSnapshot): Promise<void> {
  if (!isEnabled()) return;

  const connection = await getPool().getConnection();
  try {
    await connection.beginTransaction();

    // This is a dedicated mirror database. Clear child rows first so deletes in
    // the app are reflected without violating foreign-key constraints.
    for (const table of ['payments', 'order_items', 'table_reservations', 'orders', 'dining_tables', 'menu_items', 'customers']) {
      await connection.query(`DELETE FROM \`${table}\``);
    }

    for (const table of Object.keys(TABLE_COLUMNS)) {
      const columns = TABLE_COLUMNS[table];
      const rows = snapshot[table] ?? [];
      if (rows.length === 0) continue;

      const columnSql = columns.map((column) => `\`${column}\``).join(', ');
      const placeholders = columns.map(() => '?').join(', ');
      const sql = `INSERT INTO \`${table}\` (${columnSql}) VALUES (${placeholders})`;

      for (const row of rows) {
        const values = columns.map((column) => row[column] === undefined ? null : row[column]);
        await connection.execute(sql, values as any[]);
      }
    }
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function closeMySqlMirror(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
  }
}
