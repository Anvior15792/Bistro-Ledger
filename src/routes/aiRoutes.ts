import type { Express, NextFunction, Request, Response } from 'express';
import {
  approveAndExecuteAiAction,
  getOperationalSnapshotForAi,
  listAiAuditLogs,
  listAiExecutionHistory,
  listAiProposedActions,
  rejectAiAction,
  saveOrchestrationReport,
} from '../db/aiRepository.ts';

const PYTHON_AI_BASE_URL = (process.env.BISTRO_AI_URL || 'http://127.0.0.1:8001').replace(/\/$/, '');
const INTERNAL_KEY = process.env.BISTRO_AI_INTERNAL_KEY || 'bistro-ai-internal-dev-key';

function requireInternalKey(req: Request, res: Response, next: NextFunction) {
  const provided = req.header('X-Bistro-Internal-Key');
  if (!provided || provided !== INTERNAL_KEY) {
    return res.status(401).json({ error: 'Unauthorized internal AI service request.' });
  }
  next();
}

async function checkPythonHealth(): Promise<{ online: boolean; detail: Record<string, unknown> | null }> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    const resp = await fetch(`${PYTHON_AI_BASE_URL}/health`, { signal: controller.signal });
    clearTimeout(timer);
    if (!resp.ok) {
      return { online: false, detail: null };
    }
    const detail = (await resp.json()) as Record<string, unknown>;
    return { online: true, detail };
  } catch {
    return { online: false, detail: null };
  }
}

export function registerAiRoutes(app: Express): void {
  // Secured internal endpoint consumed exclusively by the Python FastAPI AI Engine
  app.get('/api/internal/ai/snapshot', requireInternalKey, async (_req, res) => {
    try {
      const snapshot = await getOperationalSnapshotForAi();
      res.json(snapshot);
    } catch (err) {
      console.error('Failed to build internal AI snapshot:', err);
      res.status(500).json({ error: 'Unable to export operational snapshot for Bistro AI.' });
    }
  });

  // Frontend AI health & overview endpoint
  app.get('/api/ai/status', async (_req, res) => {
    try {
      const [health, actions, history] = await Promise.all([
        checkPythonHealth(),
        listAiProposedActions(),
        listAiExecutionHistory(),
      ]);
      res.json({
        python_online: health.online,
        python_url: PYTHON_AI_BASE_URL,
        python_health: health.detail,
        pending_actions_count: actions.filter((a) => a.status === 'Pending').length,
        latest_run: history[0] ?? null,
      });
    } catch (err) {
      console.error('Failed to fetch AI status:', err);
      res.status(500).json({ error: 'Unable to check AI engine status.' });
    }
  });

  // Load persisted AI dashboard state (latest report, proposed actions, history, audit log)
  app.get('/api/ai/dashboard', async (_req, res) => {
    try {
      const [health, proposed_actions, execution_history, audit_logs] = await Promise.all([
        checkPythonHealth(),
        listAiProposedActions(),
        listAiExecutionHistory(),
        listAiAuditLogs(),
      ]);
      const latestReport = execution_history[0]?.report_json ?? null;
      res.json({
        python_online: health.online,
        python_url: PYTHON_AI_BASE_URL,
        latest_report: latestReport,
        proposed_actions,
        execution_history,
        audit_logs,
      });
    } catch (err) {
      console.error('Failed to load AI Command Center state:', err);
      res.status(500).json({ error: 'Unable to load AI Command Center data.' });
    }
  });

  // Trigger Central Agent Orchestrator in Python FastAPI
  app.post('/api/ai/orchestrate', async (req, res) => {
    try {
      const body = req.body ?? {};
      const payload = {
        trigger_event: typeof body.trigger_event === 'string' ? body.trigger_event : 'full_analysis',
        party_size: Number.isInteger(Number(body.party_size)) && Number(body.party_size) > 0 ? Number(body.party_size) : 4,
        preferred_section: typeof body.preferred_section === 'string' && body.preferred_section ? body.preferred_section : null,
        reservation_date: typeof body.reservation_date === 'string' && body.reservation_date ? body.reservation_date : null,
        time_slot: typeof body.time_slot === 'string' && body.time_slot ? body.time_slot : null,
        customer_id: body.customer_id !== null && body.customer_id !== undefined && body.customer_id !== '' ? Number(body.customer_id) : null,
      };

      const pyResp = await fetch(`${PYTHON_AI_BASE_URL}/ai/orchestrate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Bistro-Internal-Key': INTERNAL_KEY,
        },
        body: JSON.stringify(payload),
      });

      if (!pyResp.ok) {
        const errText = await pyResp.text();
        return res.status(pyResp.status).json({
          error: `Bistro AI Engine returned ${pyResp.status}: ${errText}`,
        });
      }

      const report = (await pyResp.json()) as Record<string, unknown>;
      await saveOrchestrationReport(report);

      const [proposed_actions, execution_history, audit_logs] = await Promise.all([
        listAiProposedActions(),
        listAiExecutionHistory(),
        listAiAuditLogs(),
      ]);

      res.json({
        python_online: true,
        report,
        proposed_actions,
        execution_history,
        audit_logs,
      });
    } catch (err) {
      console.error('Failed to run AI orchestration:', err);
      res.status(503).json({
        error: `Bistro AI Python Engine is unreachable at ${PYTHON_AI_BASE_URL}. Start it with: cd bistro-ai-engine && python main.py`,
      });
    }
  });

  // Human Approval: Execute approved action through existing Express logic & log audit record
  app.post('/api/ai/actions/:id/approve', async (req, res) => {
    try {
      const actionId = Number(req.params.id);
      if (!Number.isInteger(actionId) || actionId <= 0) {
        return res.status(400).json({ error: 'Invalid AI action ID.' });
      }
      const actor = typeof req.body?.actor === 'string' ? req.body.actor : 'Restaurant Manager';
      const notes = typeof req.body?.notes === 'string' ? req.body.notes : '';
      const result = await approveAndExecuteAiAction(actionId, actor, notes);
      res.json(result);
    } catch (err) {
      if (err instanceof Error) {
        if (err.message === 'ACTION_NOT_FOUND') return res.status(404).json({ error: 'Proposed action not found.' });
        if (err.message === 'ACTION_ALREADY_PROCESSED') {
          return res.status(409).json({ error: 'This proposed action has already been approved or rejected.' });
        }
        if (
          err.message === 'INVALID_ACTION_PAYLOAD' ||
          err.message === 'UNSUPPORTED_ACTION_TYPE' ||
          err.message.startsWith('TARGET_')
        ) {
          return res.status(400).json({ error: `Cannot execute action: ${err.message}` });
        }
      }
      console.error('Failed to approve AI action:', err);
      res.status(500).json({ error: 'Unable to execute approved AI action.' });
    }
  });

  // Human Rejection: Mark rejected without mutating restaurant data & log audit record
  app.post('/api/ai/actions/:id/reject', async (req, res) => {
    try {
      const actionId = Number(req.params.id);
      if (!Number.isInteger(actionId) || actionId <= 0) {
        return res.status(400).json({ error: 'Invalid AI action ID.' });
      }
      const actor = typeof req.body?.actor === 'string' ? req.body.actor : 'Restaurant Manager';
      const notes = typeof req.body?.notes === 'string' ? req.body.notes : '';
      const result = await rejectAiAction(actionId, actor, notes);
      res.json(result);
    } catch (err) {
      if (err instanceof Error) {
        if (err.message === 'ACTION_NOT_FOUND') return res.status(404).json({ error: 'Proposed action not found.' });
        if (err.message === 'ACTION_ALREADY_PROCESSED') {
          return res.status(409).json({ error: 'This proposed action has already been processed.' });
        }
      }
      console.error('Failed to reject AI action:', err);
      res.status(500).json({ error: 'Unable to reject AI action.' });
    }
  });
}
