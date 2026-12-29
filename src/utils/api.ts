import type {
  AuthStatusPayload,
  BotConfig,
  ChatMessage,
  ConnectionStatus,
  ConversationDetail,
  ConversationSummary,
  DashboardPayload,
  WebhookEventLog,
} from '../../shared/wisdom-types';

let inMemoryToken: string | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (inMemoryToken) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }
  const response = await fetch(path, { ...init, headers });
  const isJson = response.headers.get('content-type')?.includes('application/json');
  const data = isJson ? await response.json().catch(() => ({})) : {};
  if (!response.ok) {
    const message =
      data && typeof data.error === 'string'
        ? data.error
        : `Request failed with status ${response.status}.`;
    throw new ApiError(message, response.status);
  }
  return data as T;
}

export const api = {
  getAuthStatus: () => request<AuthStatusPayload>('/api/auth/status'),
  claimPassword: (password: string) =>
    request<{ token: string; authenticated: boolean }>('/api/auth/claim', {
      method: 'POST',
      body: JSON.stringify({ password }),
    }),
  login: (password: string) =>
    request<{ token: string; authenticated: boolean }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ password }),
    }),
  logout: () =>
    request<{ ok: boolean }>('/api/auth/logout', {
      method: 'POST',
    }),
  getDashboard: () => request<DashboardPayload>('/api/dashboard'),
  getConversations: (search = '') =>
    request<{ conversations: ConversationSummary[] }>(
      `/api/conversations${search ? `?search=${encodeURIComponent(search)}` : ''}`
    ),
  getConversation: (id: string) =>
    request<ConversationDetail>(`/api/conversations/${encodeURIComponent(id)}`),
  deleteConversation: (id: string) =>
    request<{ ok: boolean }>(`/api/conversations/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  sendMessage: (to: string, body: string) =>
    request<{ message: ChatMessage }>('/api/messages/send', {
      method: 'POST',
      body: JSON.stringify({ to, body }),
    }),
  getSettings: () =>
    request<{ config: BotConfig; connection: ConnectionStatus }>('/api/settings'),
  updateSettings: (payload: Partial<BotConfig>) =>
    request<{ config: BotConfig; connection: ConnectionStatus }>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  testConnection: () =>
    request<{
      result: {
        ok: boolean;
        displayPhoneNumber: string | null;
        verifiedName: string | null;
        error: string | null;
      };
      connection: ConnectionStatus;
    }>('/api/settings/test-connection', {
      method: 'POST',
    }),
  simulateIncoming: (params: { from: string; contactName: string; text: string }) =>
    request<{
      ok: boolean;
      conversationId: string;
      processedMessages: number;
      repliesSent: number;
      lastReplyText: string | null;
      lastIntent: string | null;
      payload: unknown;
    }>('/api/webhook/simulate', {
      method: 'POST',
      body: JSON.stringify(params),
    }),
  getEvents: (limit = 60) => request<{ events: WebhookEventLog[] }>(`/api/events?limit=${limit}`),
  clearEvents: () => request<{ ok: boolean }>('/api/events', { method: 'DELETE' }),
  checkHealth: () =>
    request<{
      status: string;
      service: string;
      botOnline: boolean;
      whatsappApiConfigured: boolean;
      webhookVerifyTokenConfigured: boolean;
      signatureVerificationEnabled: boolean;
      webhookUrl: string;
      uptimeSeconds: number;
      timestamp: string;
    }>('/health'),
};

export function formatRelativeTime(iso: string | null): string {
  if (!iso) return 'Never';
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) return 'Unknown';
  const diffSec = Math.floor((Date.now() - ts) / 1000);
  if (diffSec < 10) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function formatTimeShort(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}
