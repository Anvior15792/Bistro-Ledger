import type { Database, SqlValue } from 'sql.js';
import type { OrderStatus, ReservationStatus, TableStatus } from '../types/restaurant.ts';
import {
  getDb,
  listCustomers,
  listMenuItems,
  listOrders,
  listPayments,
  listReservations,
  listTables,
  saveSqliteFile,
  updateOrderStatus,
  updateReservationStatus,
  updateTableStatus,
} from './database.ts';

export type AiActionStatus = 'Pending' | 'Approved' | 'Rejected';

export interface AiProposedActionRecord {
  action_id: number;
  run_id: string;
  action_key: string;
  agent_id: string;
  agent_name: string;
  action_type: string;
  title: string;
  input_summary: Record<string, unknown>;
  algorithm_used: string;
  decision: string;
  reasoning: string;
  proposed_payload: Record<string, unknown>;
  confidence: number;
  status: AiActionStatus;
  created_at: string;
  decided_at: string | null;
  executed_at: string | null;
  execution_result: string | null;
}

export interface AiExecutionRunRecord {
  run_id: string;
  trigger_event: string;
  executed_at: string;
  duration_ms: number;
  overall_status: string;
  agents_executed: string[];
  summary: string;
  report_json: Record<string, unknown>;
}

export interface AiAuditLogRecord {
  audit_id: number;
  action_id: number;
  run_id: string;
  agent_id: string;
  agent_name: string;
  action_type: string;
  decision_status: 'Approved' | 'Rejected';
  actor: string;
  notes: string;
  execution_result: string;
  created_at: string;
}

let aiSchemaReady = false;

function queryAllRows<T>(db: Database, sql: string, params: SqlValue[] = []): T[] {
  const stmt = db.prepare(sql);
  try {
    if (params.length > 0) {
      stmt.bind(params);
    }
    const rows: T[] = [];
    while (stmt.step()) {
      rows.push(stmt.getAsObject() as unknown as T);
    }
    return rows;
  } finally {
    stmt.free();
  }
}

function queryOneRow<T>(db: Database, sql: string, params: SqlValue[] = []): T | null {
  const rows = queryAllRows<T>(db, sql, params);
  return rows.length > 0 ? rows[0] : null;
}

function safeJsonParse<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string' || !raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

async function getAiDb(): Promise<Database> {
  const db = await getDb();
  if (!aiSchemaReady) {
    db.run(`
      CREATE TABLE IF NOT EXISTS ai_execution_runs (
        run_id TEXT PRIMARY KEY,
        trigger_event TEXT NOT NULL,
        executed_at TEXT NOT NULL,
        duration_ms REAL NOT NULL DEFAULT 0,
        overall_status TEXT NOT NULL,
        agents_executed_json TEXT NOT NULL,
        summary TEXT NOT NULL DEFAULT '',
        report_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS ai_proposed_actions (
        action_id INTEGER PRIMARY KEY AUTOINCREMENT,
        run_id TEXT NOT NULL,
        action_key TEXT NOT NULL,
        agent_id TEXT NOT NULL,
        agent_name TEXT NOT NULL,
        action_type TEXT NOT NULL,
        title TEXT NOT NULL,
        input_summary_json TEXT NOT NULL,
        algorithm_used TEXT NOT NULL,
        decision TEXT NOT NULL,
        reasoning TEXT NOT NULL,
        proposed_payload_json TEXT NOT NULL,
        confidence REAL NOT NULL DEFAULT 0.85,
        status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Approved', 'Rejected')),
        created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
        decided_at TEXT NULL,
        executed_at TEXT NULL,
        execution_result TEXT NULL
      );

      CREATE TABLE IF NOT EXISTS ai_audit_logs (
        audit_id INTEGER PRIMARY KEY AUTOINCREMENT,
        action_id INTEGER NOT NULL,
        run_id TEXT NOT NULL,
        agent_id TEXT NOT NULL,
        agent_name TEXT NOT NULL,
        action_type TEXT NOT NULL,
        decision_status TEXT NOT NULL CHECK (decision_status IN ('Approved', 'Rejected')),
        actor TEXT NOT NULL DEFAULT 'Restaurant Manager',
        notes TEXT NOT NULL DEFAULT '',
        execution_result TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
      );
    `);
    saveSqliteFile(db);
    aiSchemaReady = true;
  }
  return db;
}

export async function getOperationalSnapshotForAi() {
  const [menu_items, customers, dining_tables, reservations, orders, payments] = await Promise.all([
    listMenuItems(),
    listCustomers(),
    listTables(),
    listReservations(),
    listOrders(),
    listPayments(),
  ]);

  return {
    captured_at: new Date().toISOString(),
    menu_items,
    customers,
    dining_tables,
    reservations,
    orders,
    payments,
  };
}

function mapActionRow(row: Record<string, unknown>): AiProposedActionRecord {
  return {
    action_id: Number(row.action_id),
    run_id: String(row.run_id),
    action_key: String(row.action_key),
    agent_id: String(row.agent_id),
    agent_name: String(row.agent_name),
    action_type: String(row.action_type),
    title: String(row.title),
    input_summary: safeJsonParse<Record<string, unknown>>(row.input_summary_json, {}),
    algorithm_used: String(row.algorithm_used),
    decision: String(row.decision),
    reasoning: String(row.reasoning),
    proposed_payload: safeJsonParse<Record<string, unknown>>(row.proposed_payload_json, {}),
    confidence: Number(row.confidence ?? 0.85),
    status: String(row.status) as AiActionStatus,
    created_at: String(row.created_at),
    decided_at: row.decided_at ? String(row.decided_at) : null,
    executed_at: row.executed_at ? String(row.executed_at) : null,
    execution_result: row.execution_result ? String(row.execution_result) : null,
  };
}

export async function saveOrchestrationReport(report: Record<string, unknown>): Promise<void> {
  const db = await getAiDb();
  const runId = String(report.run_id ?? '');
  const triggerEvent = String(report.trigger_event ?? 'full_analysis');
  const executedAt = String(report.executed_at ?? new Date().toISOString());
  const durationMs = Number(report.duration_ms ?? 0);
  const overallStatus = String(report.orchestrator_status ?? 'Completed');
  const agents = Array.isArray(report.agents) ? (report.agents as Array<Record<string, unknown>>) : [];
  const agentsExecuted = agents
    .filter((a) => a.status !== 'Idle')
    .map((a) => String(a.agent_id));
  const summary = agents
    .filter((a) => a.status !== 'Idle' && a.decision)
    .map((a) => `${String(a.agent_name)}: ${String(a.decision)}`)
    .join(' | ');

  db.run(
    `INSERT OR REPLACE INTO ai_execution_runs
      (run_id, trigger_event, executed_at, duration_ms, overall_status, agents_executed_json, summary, report_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      runId,
      triggerEvent,
      executedAt,
      durationMs,
      overallStatus,
      JSON.stringify(agentsExecuted),
      summary,
      JSON.stringify(report),
    ]
  );

  const proposedActions = Array.isArray(report.proposed_actions)
    ? (report.proposed_actions as Array<Record<string, unknown>>)
    : [];

  for (const act of proposedActions) {
    const actionKey = String(act.action_key ?? '');
    if (!actionKey) continue;
    // Prevent duplicate pending proposals for the exact same operational state key
    const existingPending = queryOneRow<{ action_id: number }>(
      db,
      `SELECT action_id FROM ai_proposed_actions WHERE action_key = ? AND status = 'Pending'`,
      [actionKey]
    );
    if (existingPending) {
      continue;
    }

    db.run(
      `INSERT INTO ai_proposed_actions
        (run_id, action_key, agent_id, agent_name, action_type, title, input_summary_json,
         algorithm_used, decision, reasoning, proposed_payload_json, confidence, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending')`,
      [
        runId,
        actionKey,
        String(act.agent_id ?? ''),
        String(act.agent_name ?? ''),
        String(act.action_type ?? ''),
        String(act.title ?? ''),
        JSON.stringify(act.input_summary ?? {}),
        String(act.algorithm_used ?? ''),
        String(act.decision ?? ''),
        String(act.reasoning ?? ''),
        JSON.stringify(act.proposed_payload ?? {}),
        Number(act.confidence ?? 0.85),
      ]
    );
  }

  saveSqliteFile(db);
}

export async function listAiProposedActions(): Promise<AiProposedActionRecord[]> {
  const db = await getAiDb();
  const rows = queryAllRows<Record<string, unknown>>(
    db,
    `SELECT * FROM ai_proposed_actions
     ORDER BY CASE status WHEN 'Pending' THEN 0 WHEN 'Approved' THEN 1 ELSE 2 END, action_id DESC
     LIMIT 60`
  );
  return rows.map(mapActionRow);
}

export async function listAiExecutionHistory(): Promise<AiExecutionRunRecord[]> {
  const db = await getAiDb();
  const rows = queryAllRows<Record<string, unknown>>(
    db,
    `SELECT * FROM ai_execution_runs ORDER BY rowid DESC LIMIT 25`
  );
  return rows.map((row) => ({
    run_id: String(row.run_id),
    trigger_event: String(row.trigger_event),
    executed_at: String(row.executed_at),
    duration_ms: Number(row.duration_ms ?? 0),
    overall_status: String(row.overall_status),
    agents_executed: safeJsonParse<string[]>(row.agents_executed_json, []),
    summary: String(row.summary ?? ''),
    report_json: safeJsonParse<Record<string, unknown>>(row.report_json, {}),
  }));
}

export async function listAiAuditLogs(): Promise<AiAuditLogRecord[]> {
  const db = await getAiDb();
  const rows = queryAllRows<Record<string, unknown>>(
    db,
    `SELECT * FROM ai_audit_logs ORDER BY audit_id DESC LIMIT 60`
  );
  return rows.map((row) => ({
    audit_id: Number(row.audit_id),
    action_id: Number(row.action_id),
    run_id: String(row.run_id),
    agent_id: String(row.agent_id),
    agent_name: String(row.agent_name),
    action_type: String(row.action_type),
    decision_status: String(row.decision_status) as 'Approved' | 'Rejected',
    actor: String(row.actor),
    notes: String(row.notes ?? ''),
    execution_result: String(row.execution_result ?? ''),
    created_at: String(row.created_at),
  }));
}

export async function approveAndExecuteAiAction(
  actionId: number,
  actor = 'Restaurant Manager',
  notes = ''
): Promise<{ action: AiProposedActionRecord; audit_log: AiAuditLogRecord }> {
  const db = await getAiDb();
  const raw = queryOneRow<Record<string, unknown>>(
    db,
    `SELECT * FROM ai_proposed_actions WHERE action_id = ?`,
    [actionId]
  );
  if (!raw) {
    throw new Error('ACTION_NOT_FOUND');
  }
  const action = mapActionRow(raw);
  if (action.status !== 'Pending') {
    throw new Error('ACTION_ALREADY_PROCESSED');
  }

  let executionResult = '';
  const payload = action.proposed_payload;

  if (action.action_type === 'ADVANCE_ORDER_STATUS') {
    const orderId = Number(payload.order_id);
    const targetStatus = String(payload.target_status) as OrderStatus;
    if (!Number.isInteger(orderId) || !['Preparing', 'Served', 'Completed'].includes(targetStatus)) {
      throw new Error('INVALID_ACTION_PAYLOAD');
    }
    const updatedOrder = await updateOrderStatus(orderId, targetStatus);
    if (!updatedOrder) throw new Error('TARGET_ORDER_NOT_FOUND');
    executionResult = `Order ${updatedOrder.order_number} transitioned to ${updatedOrder.status}.`;
  } else if (action.action_type === 'UPDATE_TABLE_STATUS') {
    const tableId = Number(payload.table_id);
    const targetStatus = String(payload.target_status) as TableStatus;
    if (!Number.isInteger(tableId) || !['Available', 'Occupied', 'Reserved'].includes(targetStatus)) {
      throw new Error('INVALID_ACTION_PAYLOAD');
    }
    const updatedTable = await updateTableStatus(tableId, targetStatus);
    if (!updatedTable) throw new Error('TARGET_TABLE_NOT_FOUND');
    executionResult = `Table ${updatedTable.table_number} updated to ${updatedTable.status}.`;
  } else if (action.action_type === 'UPDATE_RESERVATION_STATUS') {
    const reservationId = Number(payload.reservation_id);
    const targetStatus = String(payload.target_status) as ReservationStatus;
    if (!Number.isInteger(reservationId) || !['Confirmed', 'Seated', 'Completed', 'Cancelled'].includes(targetStatus)) {
      throw new Error('INVALID_ACTION_PAYLOAD');
    }
    const updatedResv = await updateReservationStatus(reservationId, targetStatus);
    if (!updatedResv) throw new Error('TARGET_RESERVATION_NOT_FOUND');
    executionResult = `Reservation #${updatedResv.reservation_id} (${updatedResv.customer_name}) updated to ${updatedResv.status}.`;
  } else if (action.action_type === 'ACKNOWLEDGE_DEMAND_PREP') {
    const itemId = Number(payload.item_id);
    const menuItems = await listMenuItems();
    const item = menuItems.find((m) => m.item_id === itemId);
    if (!item) throw new Error('TARGET_MENU_ITEM_NOT_FOUND');
    executionResult = `Kitchen prep alert acknowledged for ${item.name} (${String(payload.demand_level ?? 'High')} demand).`;
  } else if (action.action_type === 'ACTIVATE_COMBO_RECOMMENDATION') {
    const primaryId = Number(payload.primary_item_id);
    const pairedId = Number(payload.paired_item_id);
    const menuItems = await listMenuItems();
    const primary = menuItems.find((m) => m.item_id === primaryId);
    const paired = menuItems.find((m) => m.item_id === pairedId);
    if (!primary || !paired) throw new Error('TARGET_MENU_ITEM_NOT_FOUND');
    executionResult = `Staff upsell pairing activated: ${primary.name} + ${paired.name}.`;
  } else {
    throw new Error('UNSUPPORTED_ACTION_TYPE');
  }

  db.run(
    `UPDATE ai_proposed_actions
     SET status = 'Approved',
         decided_at = datetime('now', 'localtime'),
         executed_at = datetime('now', 'localtime'),
         execution_result = ?
     WHERE action_id = ?`,
    [executionResult, actionId]
  );

  db.run(
    `INSERT INTO ai_audit_logs
      (action_id, run_id, agent_id, agent_name, action_type, decision_status, actor, notes, execution_result)
     VALUES (?, ?, ?, ?, ?, 'Approved', ?, ?, ?)`,
    [
      actionId,
      action.run_id,
      action.agent_id,
      action.agent_name,
      action.action_type,
      actor.trim() || 'Restaurant Manager',
      notes.trim(),
      executionResult,
    ]
  );

  saveSqliteFile(db);

  const updatedRow = queryOneRow<Record<string, unknown>>(
    db,
    `SELECT * FROM ai_proposed_actions WHERE action_id = ?`,
    [actionId]
  );
  const latestAudit = queryOneRow<Record<string, unknown>>(
    db,
    `SELECT * FROM ai_audit_logs ORDER BY audit_id DESC LIMIT 1`
  );

  return {
    action: mapActionRow(updatedRow!),
    audit_log: {
      audit_id: Number(latestAudit!.audit_id),
      action_id: Number(latestAudit!.action_id),
      run_id: String(latestAudit!.run_id),
      agent_id: String(latestAudit!.agent_id),
      agent_name: String(latestAudit!.agent_name),
      action_type: String(latestAudit!.action_type),
      decision_status: 'Approved',
      actor: String(latestAudit!.actor),
      notes: String(latestAudit!.notes ?? ''),
      execution_result: String(latestAudit!.execution_result ?? ''),
      created_at: String(latestAudit!.created_at),
    },
  };
}

export async function rejectAiAction(
  actionId: number,
  actor = 'Restaurant Manager',
  notes = ''
): Promise<{ action: AiProposedActionRecord; audit_log: AiAuditLogRecord }> {
  const db = await getAiDb();
  const raw = queryOneRow<Record<string, unknown>>(
    db,
    `SELECT * FROM ai_proposed_actions WHERE action_id = ?`,
    [actionId]
  );
  if (!raw) {
    throw new Error('ACTION_NOT_FOUND');
  }
  const action = mapActionRow(raw);
  if (action.status !== 'Pending') {
    throw new Error('ACTION_ALREADY_PROCESSED');
  }

  const executionResult = 'Rejected by staff — no database change executed.';
  db.run(
    `UPDATE ai_proposed_actions
     SET status = 'Rejected',
         decided_at = datetime('now', 'localtime'),
         execution_result = ?
     WHERE action_id = ?`,
    [executionResult, actionId]
  );

  db.run(
    `INSERT INTO ai_audit_logs
      (action_id, run_id, agent_id, agent_name, action_type, decision_status, actor, notes, execution_result)
     VALUES (?, ?, ?, ?, ?, 'Rejected', ?, ?, ?)`,
    [
      actionId,
      action.run_id,
      action.agent_id,
      action.agent_name,
      action.action_type,
      actor.trim() || 'Restaurant Manager',
      notes.trim(),
      executionResult,
    ]
  );

  saveSqliteFile(db);

  const updatedRow = queryOneRow<Record<string, unknown>>(
    db,
    `SELECT * FROM ai_proposed_actions WHERE action_id = ?`,
    [actionId]
  );
  const latestAudit = queryOneRow<Record<string, unknown>>(
    db,
    `SELECT * FROM ai_audit_logs ORDER BY audit_id DESC LIMIT 1`
  );

  return {
    action: mapActionRow(updatedRow!),
    audit_log: {
      audit_id: Number(latestAudit!.audit_id),
      action_id: Number(latestAudit!.action_id),
      run_id: String(latestAudit!.run_id),
      agent_id: String(latestAudit!.agent_id),
      agent_name: String(latestAudit!.agent_name),
      action_type: String(latestAudit!.action_type),
      decision_status: 'Rejected',
      actor: String(latestAudit!.actor),
      notes: String(latestAudit!.notes ?? ''),
      execution_result: String(latestAudit!.execution_result ?? ''),
      created_at: String(latestAudit!.created_at),
    },
  };
}
