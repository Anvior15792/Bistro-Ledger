export type NemotronStageName =
  | 'PERCEPTION'
  | 'REASONING'
  | 'TOOL_SELECTION'
  | 'EXECUTION'
  | 'OBSERVATION'
  | 'RESPONSE'
  | 'ERROR';

export interface NemotronStageEvent {
  stage: NemotronStageName;
  status: string;
  detail: string;
  tool_name?: string | null;
  iteration?: number | null;
  timestamp: string;
}

export interface NemotronToolTrace {
  iteration: number;
  tool_name: string;
  arguments: Record<string, unknown>;
  status: string;
  result_summary: Record<string, unknown>;
  duration_ms: number;
  timestamp: string;
}

export interface NemotronPendingConfirmation {
  confirmation_id: string;
  action_type: string;
  title: string;
  description: string;
  target_table: string;
  current_value: Record<string, unknown>;
  proposed_value: Record<string, unknown>;
  status: 'Pending' | 'Approved' | 'Rejected';
  created_at: string;
  executed_at?: string | null;
  verified_value?: Record<string, unknown> | null;
}

export interface NemotronChatResponse {
  session_id: string;
  reply: string;
  model: string;
  iterations_used: number;
  stages: NemotronStageEvent[];
  tool_traces: NemotronToolTrace[];
  pending_confirmations: NemotronPendingConfirmation[];
  timestamp: string;
}

export interface NemotronHealthResponse {
  agent_online: boolean;
  status: string;
  nvidia: {
    configured: boolean;
    reachable?: boolean;
    model: string;
    endpoint?: string;
    error?: string | null;
  };
  mysql: {
    connected: boolean;
    host?: string;
    port?: number;
    database?: string;
    tables_count?: number;
    error?: string | null;
  };
}

export interface NemotronStateResponse {
  session_id: string;
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  confirmations: NemotronPendingConfirmation[];
  activity_log: Array<{
    session_id: string;
    user_message: string;
    iterations_used: number;
    tools_called: string[];
    confirmations_proposed: string[];
    timestamp: string;
  }>;
}

export const nemotronApi = {
  getHealth: async (verifyNvidia = false): Promise<NemotronHealthResponse> => {
    const res = await fetch(`/api/nemotron/health${verifyNvidia ? '?verify_nvidia=true' : ''}`);
    return res.json() as Promise<NemotronHealthResponse>;
  },

  getState: async (sessionId = 'default'): Promise<NemotronStateResponse> => {
    const res = await fetch(`/api/nemotron/state?session_id=${encodeURIComponent(sessionId)}`);
    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(err.error || `Failed to load Nemotron state (${res.status})`);
    }
    return res.json() as Promise<NemotronStateResponse>;
  },

  streamChat: async (
    message: string,
    sessionId: string,
    onStage: (ev: NemotronStageEvent) => void
  ): Promise<NemotronChatResponse> => {
    const res = await fetch('/api/nemotron/chat/stream', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, session_id: sessionId }),
    });

    if (!res.ok || !res.body) {
      const err = (await res.json().catch(() => ({}))) as { error?: string; detail?: string };
      throw new Error(err.error || err.detail || `Agent request failed (${res.status})`);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let finalResult: NemotronChatResponse | null = null;

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const chunks = buffer.split('\n\n');
      buffer = chunks.pop() ?? '';

      for (const chunk of chunks) {
        const line = chunk
          .split('\n')
          .find((l) => l.startsWith('data: '));
        if (!line) continue;
        const payload = JSON.parse(line.slice(6)) as {
          type: 'stage' | 'result' | 'error';
          data: unknown;
        };
        if (payload.type === 'stage') {
          onStage(payload.data as NemotronStageEvent);
        } else if (payload.type === 'result') {
          finalResult = payload.data as NemotronChatResponse;
        } else if (payload.type === 'error') {
          const errObj = payload.data as { error?: string };
          throw new Error(errObj.error || 'Nemotron agent failed.');
        }
      }
    }

    if (!finalResult) {
      throw new Error('Agent stream closed before returning a final response.');
    }
    return finalResult;
  },

  confirmAction: async (
    confirmationId: string,
    decision: 'approve' | 'reject',
    sessionId = 'default'
  ): Promise<{
    confirmation: NemotronPendingConfirmation;
    message: string;
    verified_database_state: Record<string, unknown> | null;
  }> => {
    const res = await fetch('/api/nemotron/confirm', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        confirmation_id: confirmationId,
        decision,
        session_id: sessionId,
      }),
    });
    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { error?: string; detail?: string };
      throw new Error(err.error || err.detail || `Confirmation failed (${res.status})`);
    }
    return res.json();
  },
};
