import type {
  BotConfig,
  ChatMessage,
  ConversationSummary,
  DashboardMetrics,
  MessageStatus,
  ParsedMetaIncomingMessage,
  ParsedMetaStatusEvent,
  ParsedMetaWebhook,
  VolumeBucket,
} from './wisdom-types.ts';

export const DEFAULT_BOT_CONFIG: BotConfig = {
  botOnline: true,
  businessName: 'Wisdom Bot',
  contactEmail: 'support@wisdombot.app',
  contactPhone: '+1 (555) 010-2040',
  websiteUrl: 'https://wisdombot.app',
  markAsRead: true,
  replies: {
    greeting: 'Welcome to Wisdom Bot! How can I help you today?',
    help: [
      'Here are the available commands and services:',
      '• Hello / Hi — Start a conversation',
      '• Help / Menu — View available commands',
      '• About — Learn what Wisdom Bot does',
      '• Contact — Reach our support team',
      '',
      'Reply with any command above to get an instant answer.',
    ].join('\n'),
    about:
      'Wisdom Bot is an automated WhatsApp assistant powered by the official Meta WhatsApp Cloud API. It responds instantly to inquiries, shares helpful resources, and keeps conversations moving 24/7.',
    contact: [
      'You can reach the Wisdom Bot team anytime:',
      '• Email: {email}',
      '• Phone: {phone}',
      '• Website: {website}',
    ].join('\n'),
    unknown:
      "I'm sorry, I didn't quite catch that. Could you please rephrase your question, or type \"help\" to see the commands I understand?",
  },
  customRules: [],
};

const GREETING_TRIGGERS = new Set([
  'hi',
  'hello',
  'hey',
  'helo',
  'yo',
  'hola',
  'greetings',
  'start',
  'good morning',
  'good afternoon',
  'good evening',
  'menu start',
]);

const HELP_TRIGGERS = new Set([
  'help',
  'commands',
  'command',
  'menu',
  'services',
  'service',
  'options',
  'support',
  'what can you do',
  'info',
]);

const ABOUT_TRIGGERS = new Set([
  'about',
  'about us',
  'who are you',
  'what is wisdom bot',
  'wisdom bot',
  'what do you do',
]);

const CONTACT_TRIGGERS = new Set([
  'contact',
  'contact us',
  'email',
  'phone',
  'call',
  'reach you',
  'address',
  'talk to human',
  'agent',
]);

export function normalizeCommandText(raw: string): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/^[!/]+/, '')
    .replace(/[^\p{L}\p{N}\s'-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function interpolateReply(template: string, config: BotConfig): string {
  return template
    .replace(/\{business\}/gi, config.businessName || 'Wisdom Bot')
    .replace(/\{email\}/gi, config.contactEmail || 'support@wisdombot.app')
    .replace(/\{phone\}/gi, config.contactPhone || 'Not provided')
    .replace(/\{website\}/gi, config.websiteUrl || 'Not provided');
}

export interface ReplyMatchResult {
  intent: string;
  reply: string;
}

export function matchReplyRule(rawMessage: string, config: BotConfig): ReplyMatchResult {
  const normalized = normalizeCommandText(rawMessage);
  const words = normalized ? normalized.split(' ') : [];

  if (!normalized) {
    return {
      intent: 'unknown',
      reply: interpolateReply(config.replies.unknown, config),
    };
  }

  // 1. Check user-defined custom rules first (highest priority)
  for (const rule of config.customRules || []) {
    if (!rule.enabled || !rule.reply.trim()) continue;
    for (const rawTrigger of rule.triggers || []) {
      const trigger = normalizeCommandText(rawTrigger);
      if (!trigger) continue;
      if (normalized === trigger || normalized.includes(trigger)) {
        return {
          intent: `custom:${rule.label || rule.id}`,
          reply: interpolateReply(rule.reply, config),
        };
      }
    }
  }

  // 2. Built-in exact matches
  if (GREETING_TRIGGERS.has(normalized)) {
    return { intent: 'greeting', reply: interpolateReply(config.replies.greeting, config) };
  }
  if (HELP_TRIGGERS.has(normalized)) {
    return { intent: 'help', reply: interpolateReply(config.replies.help, config) };
  }
  if (ABOUT_TRIGGERS.has(normalized)) {
    return { intent: 'about', reply: interpolateReply(config.replies.about, config) };
  }
  if (CONTACT_TRIGGERS.has(normalized)) {
    return { intent: 'contact', reply: interpolateReply(config.replies.contact, config) };
  }

  // 3. Conversational phrase matching
  if (
    words[0] === 'hi' ||
    words[0] === 'hello' ||
    words[0] === 'hey' ||
    normalized.startsWith('good morning') ||
    normalized.startsWith('good afternoon') ||
    normalized.startsWith('good evening')
  ) {
    return { intent: 'greeting', reply: interpolateReply(config.replies.greeting, config) };
  }

  if (
    normalized.includes('help') ||
    normalized.includes('command') ||
    normalized.includes('what can you do') ||
    normalized.includes('services')
  ) {
    return { intent: 'help', reply: interpolateReply(config.replies.help, config) };
  }

  if (
    normalized.includes('about') ||
    normalized.includes('who are you') ||
    normalized.includes('what is wisdom')
  ) {
    return { intent: 'about', reply: interpolateReply(config.replies.about, config) };
  }

  if (
    normalized.includes('contact') ||
    normalized.includes('email') ||
    normalized.includes('phone') ||
    normalized.includes('support') ||
    normalized.includes('reach')
  ) {
    return { intent: 'contact', reply: interpolateReply(config.replies.contact, config) };
  }

  return { intent: 'unknown', reply: interpolateReply(config.replies.unknown, config) };
}

export function normalizePhoneNumber(raw: string): string {
  return String(raw || '').replace(/[^\d]/g, '');
}

export function isValidWhatsAppPhone(raw: string): boolean {
  const digits = normalizePhoneNumber(raw);
  return digits.length >= 7 && digits.length <= 15;
}

export function formatPhoneDisplay(raw: string): string {
  const digits = normalizePhoneNumber(raw);
  if (!digits) return raw;
  return `+${digits}`;
}

export function parseMetaWebhookPayload(payload: unknown): ParsedMetaWebhook {
  const messages: ParsedMetaIncomingMessage[] = [];
  const statuses: ParsedMetaStatusEvent[] = [];

  if (!payload || typeof payload !== 'object') {
    return { messages, statuses };
  }

  const root = payload as Record<string, unknown>;
  if (root.object && root.object !== 'whatsapp_business_account') {
    return { messages, statuses };
  }

  const entries = Array.isArray(root.entry) ? root.entry : [];
  for (const entry of entries) {
    if (!entry || typeof entry !== 'object') continue;
    const changes = Array.isArray((entry as Record<string, unknown>).changes)
      ? ((entry as Record<string, unknown>).changes as unknown[])
      : [];

    for (const change of changes) {
      if (!change || typeof change !== 'object') continue;
      const changeObj = change as Record<string, unknown>;
      if (changeObj.field && changeObj.field !== 'messages') continue;
      const value = changeObj.value;
      if (!value || typeof value !== 'object') continue;
      const val = value as Record<string, unknown>;

      const contactMap = new Map<string, string>();
      const contacts = Array.isArray(val.contacts) ? val.contacts : [];
      for (const c of contacts) {
        if (!c || typeof c !== 'object') continue;
        const co = c as Record<string, unknown>;
        const waId = typeof co.wa_id === 'string' ? normalizePhoneNumber(co.wa_id) : '';
        const profile = co.profile && typeof co.profile === 'object' ? (co.profile as Record<string, unknown>) : null;
        const name = profile && typeof profile.name === 'string' ? profile.name.trim() : '';
        if (waId && name) {
          contactMap.set(waId, name);
        }
      }

      const rawMessages = Array.isArray(val.messages) ? val.messages : [];
      for (const m of rawMessages) {
        if (!m || typeof m !== 'object') continue;
        const msg = m as Record<string, unknown>;
        const waMessageId = typeof msg.id === 'string' ? msg.id : '';
        const from = typeof msg.from === 'string' ? normalizePhoneNumber(msg.from) : '';
        if (!waMessageId || !from) continue;

        const type = typeof msg.type === 'string' ? msg.type : 'unknown';
        let textBody = '';
        if (type === 'text' && msg.text && typeof msg.text === 'object') {
          const textObj = msg.text as Record<string, unknown>;
          textBody = typeof textObj.body === 'string' ? textObj.body : '';
        } else if (type === 'interactive' && msg.interactive && typeof msg.interactive === 'object') {
          const inter = msg.interactive as Record<string, unknown>;
          const btnReply = inter.button_reply as Record<string, unknown> | undefined;
          const listReply = inter.list_reply as Record<string, unknown> | undefined;
          textBody =
            (btnReply && typeof btnReply.title === 'string' ? btnReply.title : '') ||
            (listReply && typeof listReply.title === 'string' ? listReply.title : '') ||
            '[Interactive message]';
        } else if (type === 'button' && msg.button && typeof msg.button === 'object') {
          const btn = msg.button as Record<string, unknown>;
          textBody = typeof btn.text === 'string' ? btn.text : '[Button reply]';
        } else {
          textBody = `[Unsupported ${type} message]`;
        }

        const unixSec = typeof msg.timestamp === 'string' ? Number(msg.timestamp) : Number(msg.timestamp || 0);
        const timestamp = Number.isFinite(unixSec) && unixSec > 0 ? new Date(unixSec * 1000).toISOString() : new Date().toISOString();

        messages.push({
          waMessageId,
          from,
          contactName: contactMap.get(from) || formatPhoneDisplay(from),
          timestamp,
          type,
          textBody,
        });
      }

      const rawStatuses = Array.isArray(val.statuses) ? val.statuses : [];
      for (const s of rawStatuses) {
        if (!s || typeof s !== 'object') continue;
        const st = s as Record<string, unknown>;
        const waMessageId = typeof st.id === 'string' ? st.id : '';
        const recipientId = typeof st.recipient_id === 'string' ? normalizePhoneNumber(st.recipient_id) : '';
        const statusVal = typeof st.status === 'string' ? st.status.toLowerCase() : '';
        if (!waMessageId || !['sent', 'delivered', 'read', 'failed'].includes(statusVal)) continue;

        let errorMessage: string | null = null;
        if (Array.isArray(st.errors) && st.errors.length > 0) {
          const first = st.errors[0] as Record<string, unknown>;
          const title = typeof first.title === 'string' ? first.title : '';
          const message = typeof first.message === 'string' ? first.message : '';
          errorMessage = [title, message].filter(Boolean).join(': ') || 'Delivery failed';
        }

        const unixSec = typeof st.timestamp === 'string' ? Number(st.timestamp) : Number(st.timestamp || 0);
        const timestamp = Number.isFinite(unixSec) && unixSec > 0 ? new Date(unixSec * 1000).toISOString() : new Date().toISOString();

        statuses.push({
          waMessageId,
          recipientId,
          status: statusVal as ParsedMetaStatusEvent['status'],
          timestamp,
          errorMessage,
        });
      }
    }
  }

  return { messages, statuses };
}

export function shouldUpgradeMessageStatus(current: MessageStatus, incoming: MessageStatus): boolean {
  const rank: Record<MessageStatus, number> = {
    received: 0,
    queued: 1,
    sent: 2,
    delivered: 3,
    read: 4,
    failed: 5,
  };
  if (incoming === 'failed') return current !== 'read' && current !== 'delivered';
  return rank[incoming] > rank[current];
}

export function validateWebhookVerifyParams(
  mode: unknown,
  token: unknown,
  challenge: unknown,
  expectedToken: string
): { ok: boolean; status: number; body: string } {
  if (!expectedToken) {
    return {
      ok: false,
      status: 503,
      body: 'WHATSAPP_VERIFY_TOKEN is not configured on this server.',
    };
  }
  const modeStr = typeof mode === 'string' ? mode : '';
  const tokenStr = typeof token === 'string' ? token : '';
  const challengeStr = typeof challenge === 'string' ? challenge : '';

  if (modeStr === 'subscribe' && tokenStr === expectedToken) {
    return { ok: true, status: 200, body: challengeStr };
  }
  return { ok: false, status: 403, body: 'Webhook verification failed.' };
}

export function buildPublicBaseUrl(appUrl: string | undefined, protocol: string, host: string | undefined): string {
  const trimmedAppUrl = (appUrl || '').trim().replace(/\/+$/, '');
  if (trimmedAppUrl && /^https?:\/\//i.test(trimmedAppUrl)) {
    return trimmedAppUrl;
  }
  const cleanHost = (host || 'localhost:3000').trim();
  const isLocal = cleanHost.startsWith('localhost') || cleanHost.startsWith('127.0.0.1');
  const safeProto = isLocal ? 'http' : protocol === 'http' ? 'http' : 'https';
  return `${safeProto}://${cleanHost}`;
}

export function computeDashboardMetrics(
  messages: ChatMessage[],
  conversations: ConversationSummary[],
  now: Date = new Date()
): DashboardMetrics {
  let totalReceived = 0;
  let totalSent = 0;
  let deliveredCount = 0;
  let readCount = 0;
  let failedCount = 0;

  const bucketMap = new Map<string, VolumeBucket>();
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now);
    d.setUTCHours(0, 0, 0, 0);
    d.setUTCDate(d.getUTCDate() - i);
    const key = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
    bucketMap.set(key, { date: key, label, received: 0, sent: 0 });
  }

  for (const msg of messages) {
    const key = (msg.timestamp || '').slice(0, 10);
    const bucket = bucketMap.get(key);
    if (msg.direction === 'inbound') {
      totalReceived += 1;
      if (bucket) bucket.received += 1;
    } else {
      totalSent += 1;
      if (bucket) bucket.sent += 1;
      if (msg.status === 'delivered') deliveredCount += 1;
      if (msg.status === 'read') {
        deliveredCount += 1;
        readCount += 1;
      }
      if (msg.status === 'failed') failedCount += 1;
    }
  }

  return {
    totalReceived,
    totalSent,
    deliveredCount,
    readCount,
    failedCount,
    conversationCount: conversations.length,
    dailyVolume: Array.from(bucketMap.values()),
  };
}
