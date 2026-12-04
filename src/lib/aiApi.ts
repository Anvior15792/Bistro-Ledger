import type {
  AiAuditLogRecord,
  AiDashboardPayload,
  AiExecutionRunRecord,
  AiProposedActionRecord,
  OrchestrationReport,
} from '../types/ai.ts';

async function aiRequest<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers ?? {}),
    },
    ...options,
  });

  if (!res.ok) {
    let message = `AI request failed (${res.status})`;
    try {
      const data = (await res.json()) as { error?: string };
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

export const aiApi = {
  getDashboard: () => aiRequest<AiDashboardPayload>('/api/ai/dashboard'),

  orchestrate: (payload: {
    trigger_event: string;
    party_size?: number;
    preferred_section?: string | null;
    customer_id?: number | null;
  }) =>
    aiRequest<{
      python_online: boolean;
      report: OrchestrationReport;
      proposed_actions: AiProposedActionRecord[];
      execution_history: AiExecutionRunRecord[];
      audit_logs: AiAuditLogRecord[];
    }>('/api/ai/orchestrate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  approveAction: (actionId: number, notes = '') =>
    aiRequest<{ action: AiProposedActionRecord; audit_log: AiAuditLogRecord }>(
      `/api/ai/actions/${actionId}/approve`,
      {
        method: 'POST',
        body: JSON.stringify({ actor: 'Restaurant Manager', notes }),
      }
    ),

  rejectAction: (actionId: number, notes = '') =>
    aiRequest<{ action: AiProposedActionRecord; audit_log: AiAuditLogRecord }>(
      `/api/ai/actions/${actionId}/reject`,
      {
        method: 'POST',
        body: JSON.stringify({ actor: 'Restaurant Manager', notes }),
      }
    ),
};
