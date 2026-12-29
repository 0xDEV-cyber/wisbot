import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  DEFAULT_BOT_CONFIG,
  computeDashboardMetrics,
  formatPhoneDisplay,
  normalizePhoneNumber,
  shouldUpgradeMessageStatus,
} from '../shared/wisdom-logic.ts';
import type {
  BotConfig,
  ChatMessage,
  ConversationSummary,
  CustomReplyRule,
  DashboardMetrics,
  MessageStatus,
  WebhookEventKind,
  WebhookEventLog,
} from '../shared/wisdom-types.ts';
import { hashPassword, timingSafeEqualStrings, verifyPasswordHash } from './security.ts';

interface StoredConversation {
  id: string;
  phoneNumber: string;
  contactName: string;
  createdAt: string;
  updatedAt: string;
}

interface PersistedState {
  adminPasswordHash: string | null;
  config: BotConfig;
  conversations: StoredConversation[];
  messages: ChatMessage[];
  events: WebhookEventLog[];
  lastWebhookAt: string | null;
  lastWebhookVerifiedAt: string | null;
  lastApiCheckAt: string | null;
  apiVerified: boolean;
  apiLastError: string | null;
  verifiedDisplayPhone: string | null;
  verifiedBusinessName: string | null;
}

const MAX_MESSAGES = 5000;
const MAX_EVENTS = 250;

function createDefaultState(): PersistedState {
  return {
    adminPasswordHash: null,
    config: structuredClone(DEFAULT_BOT_CONFIG),
    conversations: [],
    messages: [],
    events: [],
    lastWebhookAt: null,
    lastWebhookVerifiedAt: null,
    lastApiCheckAt: null,
    apiVerified: false,
    apiLastError: null,
    verifiedDisplayPhone: null,
    verifiedBusinessName: null,
  };
}

export class WisdomStore {
  private readonly filePath: string;
  private state: PersistedState;

  constructor(
    dataDir: string = process.env.VERCEL
      ? path.join(os.tmpdir(), 'wisdom-bot-data')
      : path.resolve(process.cwd(), 'data')
  ) {
    fs.mkdirSync(dataDir, { recursive: true });
    this.filePath = path.join(dataDir, 'wisdom-bot-state.json');
    this.state = this.load();
  }

  private load(): PersistedState {
    if (!fs.existsSync(this.filePath)) {
      return createDefaultState();
    }
    try {
      const raw = fs.readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedState>;
      const defaults = createDefaultState();
      return {
        ...defaults,
        ...parsed,
        config: {
          ...defaults.config,
          ...(parsed.config || {}),
          replies: {
            ...defaults.config.replies,
            ...(parsed.config?.replies || {}),
          },
          customRules: Array.isArray(parsed.config?.customRules) ? parsed.config.customRules : [],
        },
        conversations: Array.isArray(parsed.conversations) ? parsed.conversations : [],
        messages: Array.isArray(parsed.messages) ? parsed.messages : [],
        events: Array.isArray(parsed.events) ? parsed.events : [],
      };
    } catch (err) {
      console.error('Failed to read persisted state, initializing fresh store:', err);
      return createDefaultState();
    }
  }

  private persist(): void {
    const tmpPath = `${this.filePath}.${process.pid}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(this.state, null, 2), 'utf8');
    fs.renameSync(tmpPath, this.filePath);
  }

  // --- Auth ---
  getAuthSource(): 'env' | 'claimed' | 'unconfigured' {
    if ((process.env.ADMIN_PASSWORD || '').trim().length > 0) {
      return 'env';
    }
    if (this.state.adminPasswordHash) {
      return 'claimed';
    }
    return 'unconfigured';
  }

  verifyAdminPassword(password: string): boolean {
    const envPass = (process.env.ADMIN_PASSWORD || '').trim();
    if (envPass) {
      return timingSafeEqualStrings(password, envPass);
    }
    if (this.state.adminPasswordHash) {
      return verifyPasswordHash(password, this.state.adminPasswordHash);
    }
    return false;
  }

  claimAdminPassword(password: string): void {
    const source = this.getAuthSource();
    if (source === 'env') {
      throw new Error('Admin password is already managed by the ADMIN_PASSWORD environment variable.');
    }
    if (source === 'claimed') {
      throw new Error('Admin password has already been claimed. Sign in instead.');
    }
    const clean = String(password || '').trim();
    if (clean.length < 8) {
      throw new Error('Choose an admin password with at least 8 characters.');
    }
    this.state.adminPasswordHash = hashPassword(clean);
    this.persist();
  }

  // --- Config ---
  getConfig(): BotConfig {
    return structuredClone(this.state.config);
  }

  updateConfig(input: Partial<BotConfig>): BotConfig {
    const current = this.state.config;
    const nextReplies = {
      greeting:
        typeof input.replies?.greeting === 'string' && input.replies.greeting.trim()
          ? input.replies.greeting.trim().slice(0, 2000)
          : current.replies.greeting,
      help:
        typeof input.replies?.help === 'string' && input.replies.help.trim()
          ? input.replies.help.trim().slice(0, 2000)
          : current.replies.help,
      about:
        typeof input.replies?.about === 'string' && input.replies.about.trim()
          ? input.replies.about.trim().slice(0, 2000)
          : current.replies.about,
      contact:
        typeof input.replies?.contact === 'string' && input.replies.contact.trim()
          ? input.replies.contact.trim().slice(0, 2000)
          : current.replies.contact,
      unknown:
        typeof input.replies?.unknown === 'string' && input.replies.unknown.trim()
          ? input.replies.unknown.trim().slice(0, 2000)
          : current.replies.unknown,
    };

    let nextRules = current.customRules;
    if (Array.isArray(input.customRules)) {
      const sanitized: CustomReplyRule[] = [];
      for (const raw of input.customRules.slice(0, 50)) {
        if (!raw || typeof raw !== 'object') continue;
        const label = String(raw.label || '').trim().slice(0, 60);
        const triggers = Array.isArray(raw.triggers)
          ? raw.triggers.map((t) => String(t || '').trim().slice(0, 60)).filter(Boolean).slice(0, 12)
          : [];
        const reply = String(raw.reply || '').trim().slice(0, 2000);
        if (!label || triggers.length === 0 || !reply) continue;
        sanitized.push({
          id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim().slice(0, 64) : `rule_${crypto.randomUUID().slice(0, 8)}`,
          label,
          triggers,
          reply,
          enabled: raw.enabled !== false,
        });
      }
      nextRules = sanitized;
    }

    this.state.config = {
      botOnline: typeof input.botOnline === 'boolean' ? input.botOnline : current.botOnline,
      businessName:
        typeof input.businessName === 'string' && input.businessName.trim()
          ? input.businessName.trim().slice(0, 80)
          : current.businessName,
      contactEmail:
        typeof input.contactEmail === 'string' ? input.contactEmail.trim().slice(0, 120) : current.contactEmail,
      contactPhone:
        typeof input.contactPhone === 'string' ? input.contactPhone.trim().slice(0, 40) : current.contactPhone,
      websiteUrl:
        typeof input.websiteUrl === 'string' ? input.websiteUrl.trim().slice(0, 200) : current.websiteUrl,
      markAsRead: typeof input.markAsRead === 'boolean' ? input.markAsRead : current.markAsRead,
      replies: nextReplies,
      customRules: nextRules,
    };

    this.persist();
    return this.getConfig();
  }

  // --- Connection Status ---
  recordWebhookVerified(): void {
    const now = new Date().toISOString();
    this.state.lastWebhookVerifiedAt = now;
    this.state.lastWebhookAt = now;
    this.persist();
  }

  recordWebhookReceived(): void {
    this.state.lastWebhookAt = new Date().toISOString();
    this.persist();
  }

  recordApiCheck(result: {
    ok: boolean;
    displayPhoneNumber: string | null;
    verifiedName: string | null;
    error: string | null;
  }): void {
    this.state.lastApiCheckAt = new Date().toISOString();
    this.state.apiVerified = result.ok;
    this.state.apiLastError = result.error;
    if (result.ok) {
      this.state.verifiedDisplayPhone = result.displayPhoneNumber;
      this.state.verifiedBusinessName = result.verifiedName;
    }
    this.persist();
  }

  getConnectionSnapshot() {
    return {
      lastWebhookAt: this.state.lastWebhookAt,
      lastWebhookVerifiedAt: this.state.lastWebhookVerifiedAt,
      lastApiCheckAt: this.state.lastApiCheckAt,
      apiVerified: this.state.apiVerified,
      apiLastError: this.state.apiLastError,
      verifiedDisplayPhone: this.state.verifiedDisplayPhone,
      verifiedBusinessName: this.state.verifiedBusinessName,
    };
  }

  // --- Conversations & Messages ---
  hasMessageWithWaId(waMessageId: string): boolean {
    if (!waMessageId) return false;
    return this.state.messages.some((m) => m.waMessageId === waMessageId);
  }

  private ensureConversation(phoneNumber: string, contactName?: string): StoredConversation {
    const cleanPhone = normalizePhoneNumber(phoneNumber);
    let conv = this.state.conversations.find((c) => c.phoneNumber === cleanPhone);
    const now = new Date().toISOString();
    if (!conv) {
      conv = {
        id: `conv_${cleanPhone}`,
        phoneNumber: cleanPhone,
        contactName: (contactName || '').trim() || formatPhoneDisplay(cleanPhone),
        createdAt: now,
        updatedAt: now,
      };
      this.state.conversations.push(conv);
    } else {
      if (contactName && contactName.trim() && contactName.trim() !== formatPhoneDisplay(cleanPhone)) {
        conv.contactName = contactName.trim().slice(0, 80);
      }
      conv.updatedAt = now;
    }
    return conv;
  }

  appendMessage(params: {
    phoneNumber: string;
    contactName?: string;
    waMessageId: string | null;
    direction: 'inbound' | 'outbound';
    body: string;
    messageType?: string;
    timestamp?: string;
    status: MessageStatus;
    matchedIntent?: string;
    errorMessage?: string | null;
    simulated?: boolean;
  }): ChatMessage {
    const conv = this.ensureConversation(params.phoneNumber, params.contactName);
    const message: ChatMessage = {
      id: `msg_${crypto.randomUUID().slice(0, 12)}`,
      conversationId: conv.id,
      waMessageId: params.waMessageId,
      phoneNumber: conv.phoneNumber,
      direction: params.direction,
      body: String(params.body || '').slice(0, 4096),
      messageType: params.messageType || 'text',
      timestamp: params.timestamp || new Date().toISOString(),
      status: params.status,
      matchedIntent: params.matchedIntent,
      errorMessage: params.errorMessage ?? null,
      simulated: Boolean(params.simulated),
    };
    this.state.messages.push(message);
    if (this.state.messages.length > MAX_MESSAGES) {
      this.state.messages = this.state.messages.slice(-MAX_MESSAGES);
    }
    conv.updatedAt = message.timestamp;
    this.persist();
    return message;
  }

  updateMessageStatusByWaId(
    waMessageId: string,
    status: MessageStatus,
    errorMessage?: string | null
  ): ChatMessage | null {
    const msg = this.state.messages.find((m) => m.waMessageId === waMessageId);
    if (!msg) return null;
    if (!shouldUpgradeMessageStatus(msg.status, status)) {
      return msg;
    }
    msg.status = status;
    if (errorMessage) {
      msg.errorMessage = errorMessage;
    }
    this.persist();
    return msg;
  }

  listConversations(search?: string): ConversationSummary[] {
    const query = (search || '').trim().toLowerCase();
    const summaries: ConversationSummary[] = [];

    for (const conv of this.state.conversations) {
      const msgs = this.state.messages.filter((m) => m.conversationId === conv.id);
      if (msgs.length === 0) continue;
      msgs.sort((a, b) => a.timestamp.localeCompare(b.timestamp));
      const last = msgs[msgs.length - 1];
      const inboundCount = msgs.filter((m) => m.direction === 'inbound').length;
      const outboundCount = msgs.filter((m) => m.direction === 'outbound').length;

      const summary: ConversationSummary = {
        id: conv.id,
        phoneNumber: conv.phoneNumber,
        contactName: conv.contactName,
        lastMessageBody: last.body,
        lastMessageDirection: last.direction,
        lastMessageAt: last.timestamp,
        lastMessageStatus: last.status,
        inboundCount,
        outboundCount,
        totalCount: msgs.length,
      };

      if (query) {
        const hay = `${summary.contactName} ${summary.phoneNumber} ${summary.lastMessageBody}`.toLowerCase();
        if (!hay.includes(query)) continue;
      }
      summaries.push(summary);
    }

    return summaries.sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt));
  }

  getConversationDetail(conversationId: string): { conversation: ConversationSummary; messages: ChatMessage[] } | null {
    const conv = this.state.conversations.find((c) => c.id === conversationId);
    if (!conv) return null;
    const messages = this.state.messages
      .filter((m) => m.conversationId === conv.id)
      .sort((a, b) => a.timestamp.localeCompare(b.timestamp));
    if (messages.length === 0) return null;
    const last = messages[messages.length - 1];
    return {
      conversation: {
        id: conv.id,
        phoneNumber: conv.phoneNumber,
        contactName: conv.contactName,
        lastMessageBody: last.body,
        lastMessageDirection: last.direction,
        lastMessageAt: last.timestamp,
        lastMessageStatus: last.status,
        inboundCount: messages.filter((m) => m.direction === 'inbound').length,
        outboundCount: messages.filter((m) => m.direction === 'outbound').length,
        totalCount: messages.length,
      },
      messages,
    };
  }

  deleteConversation(conversationId: string): boolean {
    const before = this.state.conversations.length;
    this.state.conversations = this.state.conversations.filter((c) => c.id !== conversationId);
    this.state.messages = this.state.messages.filter((m) => m.conversationId !== conversationId);
    if (this.state.conversations.length === before) return false;
    this.persist();
    return true;
  }

  getMetrics(): DashboardMetrics {
    return computeDashboardMetrics(this.state.messages, this.listConversations());
  }

  // --- Events Log ---
  recordEvent(kind: WebhookEventKind, summary: string, httpStatus?: number, simulated?: boolean): WebhookEventLog {
    const entry: WebhookEventLog = {
      id: `evt_${crypto.randomUUID().slice(0, 10)}`,
      kind,
      summary: summary.slice(0, 260),
      timestamp: new Date().toISOString(),
      httpStatus,
      simulated: Boolean(simulated),
    };
    this.state.events.unshift(entry);
    if (this.state.events.length > MAX_EVENTS) {
      this.state.events = this.state.events.slice(0, MAX_EVENTS);
    }
    this.persist();
    return entry;
  }

  listEvents(limit = 50): WebhookEventLog[] {
    return this.state.events.slice(0, Math.min(Math.max(limit, 1), MAX_EVENTS));
  }

  clearEvents(): void {
    this.state.events = [];
    this.persist();
  }
}
