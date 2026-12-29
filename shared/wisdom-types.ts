export type MessageDirection = 'inbound' | 'outbound';

export type MessageStatus = 'received' | 'queued' | 'sent' | 'delivered' | 'read' | 'failed';

export type BuiltInIntent = 'greeting' | 'help' | 'about' | 'contact' | 'unknown';

export interface CustomReplyRule {
  id: string;
  label: string;
  triggers: string[];
  reply: string;
  enabled: boolean;
}

export interface BotConfig {
  botOnline: boolean;
  businessName: string;
  contactEmail: string;
  contactPhone: string;
  websiteUrl: string;
  markAsRead: boolean;
  replies: {
    greeting: string;
    help: string;
    about: string;
    contact: string;
    unknown: string;
  };
  customRules: CustomReplyRule[];
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  waMessageId: string | null;
  phoneNumber: string;
  direction: MessageDirection;
  body: string;
  messageType: string;
  timestamp: string;
  status: MessageStatus;
  matchedIntent?: string;
  errorMessage?: string | null;
  simulated?: boolean;
}

export interface ConversationSummary {
  id: string;
  phoneNumber: string;
  contactName: string;
  lastMessageBody: string;
  lastMessageDirection: MessageDirection;
  lastMessageAt: string;
  lastMessageStatus: MessageStatus;
  inboundCount: number;
  outboundCount: number;
  totalCount: number;
}

export interface ConversationDetail {
  conversation: ConversationSummary;
  messages: ChatMessage[];
}

export type WebhookEventKind = 'verify_ok' | 'verify_fail' | 'message_in' | 'message_out' | 'status' | 'signature_fail' | 'error';

export interface WebhookEventLog {
  id: string;
  kind: WebhookEventKind;
  summary: string;
  timestamp: string;
  httpStatus?: number;
  simulated?: boolean;
}

export interface ConnectionStatus {
  whatsappApiConfigured: boolean;
  whatsappApiVerified: boolean;
  whatsappApiLastError: string | null;
  verifiedDisplayPhone: string | null;
  verifiedBusinessName: string | null;
  lastApiCheckAt: string | null;
  verifyTokenConfigured: boolean;
  appSecretConfigured: boolean;
  graphApiVersion: string;
  webhookStatus: 'connected' | 'ready' | 'needs_token';
  lastWebhookAt: string | null;
  lastWebhookVerifiedAt: string | null;
  publicWebhookUrl: string;
  healthUrl: string;
}

export interface VolumeBucket {
  date: string;
  label: string;
  received: number;
  sent: number;
}

export interface DashboardMetrics {
  totalReceived: number;
  totalSent: number;
  deliveredCount: number;
  readCount: number;
  failedCount: number;
  conversationCount: number;
  dailyVolume: VolumeBucket[];
}

export interface DashboardPayload {
  metrics: DashboardMetrics;
  botOnline: boolean;
  config: BotConfig;
  connection: ConnectionStatus;
  recentConversations: ConversationSummary[];
  recentEvents: WebhookEventLog[];
}

export interface AuthStatusPayload {
  authSource: 'env' | 'claimed' | 'unconfigured';
  setupRequired: boolean;
  authenticated: boolean;
}

export interface ParsedMetaIncomingMessage {
  waMessageId: string;
  from: string;
  contactName: string;
  timestamp: string;
  type: string;
  textBody: string;
}

export interface ParsedMetaStatusEvent {
  waMessageId: string;
  recipientId: string;
  status: 'sent' | 'delivered' | 'read' | 'failed';
  timestamp: string;
  errorMessage: string | null;
}

export interface ParsedMetaWebhook {
  messages: ParsedMetaIncomingMessage[];
  statuses: ParsedMetaStatusEvent[];
}
