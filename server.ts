import express from 'express';
import http from 'node:http';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import {
  buildPublicBaseUrl,
  isValidWhatsAppPhone,
  matchReplyRule,
  normalizePhoneNumber,
  parseMetaWebhookPayload,
  validateWebhookVerifyParams,
} from './shared/wisdom-logic.ts';
import type { ConnectionStatus, DashboardPayload } from './shared/wisdom-types.ts';
import {
  isMetaApiConfigured,
  markWhatsAppMessageRead,
  readMetaConfig,
  sendWhatsAppTextMessage,
  verifyMetaApiConnection,
} from './server/meta-client.ts';
import {
  SessionManager,
  extractBearerToken,
  verifyMetaWebhookSignature,
} from './server/security.ts';
import { WisdomStore } from './server/store.ts';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const isProd = process.env.NODE_ENV === 'production';
const PORT = Number(process.env.PORT || 3000);

const store = new WisdomStore();
const sessions = new SessionManager();

interface RawBodyRequest extends express.Request {
  rawBody?: Buffer;
}

const app = express();
app.set('trust proxy', 1);

// Baseline security headers (avoid X-Frame-Options so preview iframe continues working)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.use(
  express.json({
    limit: '2mb',
    verify: (req: RawBodyRequest, _res, buf) => {
      req.rawBody = Buffer.from(buf);
    },
  })
);

function getPublicUrls(req: express.Request): { publicWebhookUrl: string; healthUrl: string } {
  const forwardedProto = String(req.headers['x-forwarded-proto'] || req.protocol || 'http').split(',')[0].trim();
  const forwardedHost = String(req.headers['x-forwarded-host'] || req.headers.host || `localhost:${PORT}`).split(',')[0].trim();
  const baseUrl = buildPublicBaseUrl(process.env.APP_URL, forwardedProto, forwardedHost);
  return {
    publicWebhookUrl: `${baseUrl}/webhook`,
    healthUrl: `${baseUrl}/health`,
  };
}

function buildConnectionStatus(req: express.Request): ConnectionStatus {
  const meta = readMetaConfig();
  const snap = store.getConnectionSnapshot();
  const { publicWebhookUrl, healthUrl } = getPublicUrls(req);
  const webhookStatus: ConnectionStatus['webhookStatus'] = !meta.verifyToken
    ? 'needs_token'
    : snap.lastWebhookVerifiedAt || snap.lastWebhookAt
      ? 'connected'
      : 'ready';

  return {
    whatsappApiConfigured: isMetaApiConfigured(meta),
    whatsappApiVerified: snap.apiVerified && isMetaApiConfigured(meta),
    whatsappApiLastError: snap.apiLastError,
    verifiedDisplayPhone: snap.verifiedDisplayPhone,
    verifiedBusinessName: snap.verifiedBusinessName,
    lastApiCheckAt: snap.lastApiCheckAt,
    verifyTokenConfigured: Boolean(meta.verifyToken),
    appSecretConfigured: Boolean(meta.appSecret),
    graphApiVersion: meta.graphApiVersion,
    webhookStatus,
    lastWebhookAt: snap.lastWebhookAt,
    lastWebhookVerifiedAt: snap.lastWebhookVerifiedAt,
    publicWebhookUrl,
    healthUrl,
  };
}

function requireAdminAuth(req: express.Request, res: express.Response, next: express.NextFunction): void {
  const token = extractBearerToken(req.headers.authorization);
  if (!sessions.validate(token)) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  next();
}

async function processWebhookPayload(
  payload: unknown,
  options: { simulated: boolean; sendViaMeta: boolean }
): Promise<{
  processedMessages: number;
  processedStatuses: number;
  repliesSent: number;
  lastReplyText: string | null;
  lastIntent: string | null;
}> {
  const parsed = parseMetaWebhookPayload(payload);
  const config = store.getConfig();
  const meta = readMetaConfig();

  let processedMessages = 0;
  let processedStatuses = 0;
  let repliesSent = 0;
  let lastReplyText: string | null = null;
  let lastIntent: string | null = null;

  for (const incoming of parsed.messages) {
    if (store.hasMessageWithWaId(incoming.waMessageId)) {
      continue;
    }

    const inboundMs = options.simulated
      ? Date.now()
      : new Date(incoming.timestamp).getTime() || Date.now();
    const inboundIso = new Date(inboundMs).toISOString();

    store.appendMessage({
      phoneNumber: incoming.from,
      contactName: incoming.contactName,
      waMessageId: incoming.waMessageId,
      direction: 'inbound',
      body: incoming.textBody,
      messageType: incoming.type,
      timestamp: inboundIso,
      status: 'received',
      simulated: options.simulated,
    });
    processedMessages += 1;

    store.recordEvent(
      'message_in',
      `Received ${incoming.type} message from +${incoming.from}${options.simulated ? ' (test)' : ''}`,
      200,
      options.simulated
    );

    if (options.sendViaMeta && !options.simulated && config.markAsRead && isMetaApiConfigured(meta)) {
      void markWhatsAppMessageRead(incoming.waMessageId, meta);
    }

    if (!config.botOnline) {
      store.recordEvent(
        'status',
        `Bot is offline; skipped auto-reply to +${incoming.from}`,
        200,
        options.simulated
      );
      continue;
    }

    const replyBodyText =
      incoming.type === 'text' || incoming.type === 'interactive' || incoming.type === 'button'
        ? matchReplyRule(incoming.textBody, config)
        : {
            intent: 'unknown',
            reply: config.replies.unknown,
          };

    lastReplyText = replyBodyText.reply;
    lastIntent = replyBodyText.intent;
    const outboundIso = new Date(Math.max(Date.now(), inboundMs + 1)).toISOString();

    if (options.sendViaMeta && !options.simulated) {
      const sendResult = await sendWhatsAppTextMessage(incoming.from, replyBodyText.reply, meta);
      store.appendMessage({
        phoneNumber: incoming.from,
        contactName: incoming.contactName,
        waMessageId: sendResult.waMessageId || `local_${crypto.randomUUID().slice(0, 10)}`,
        direction: 'outbound',
        body: replyBodyText.reply,
        messageType: 'text',
        timestamp: outboundIso,
        status: sendResult.ok ? 'sent' : 'failed',
        matchedIntent: replyBodyText.intent,
        errorMessage: sendResult.error,
        simulated: false,
      });

      if (sendResult.ok) {
        repliesSent += 1;
        store.recordEvent(
          'message_out',
          `Auto-replied (${replyBodyText.intent}) to +${incoming.from}`,
          sendResult.httpStatus,
          false
        );
      } else {
        store.recordEvent(
          'error',
          `Failed auto-reply to +${incoming.from}: ${sendResult.error || 'Unknown error'}`,
          sendResult.httpStatus,
          false
        );
      }
    } else {
      // Simulated test run — logs outbound response cleanly without calling Meta Graph API
      store.appendMessage({
        phoneNumber: incoming.from,
        contactName: incoming.contactName,
        waMessageId: `sim_out_${crypto.randomUUID().slice(0, 10)}`,
        direction: 'outbound',
        body: replyBodyText.reply,
        messageType: 'text',
        timestamp: outboundIso,
        status: 'delivered',
        matchedIntent: replyBodyText.intent,
        simulated: true,
      });
      repliesSent += 1;
      store.recordEvent(
        'message_out',
        `Test auto-reply (${replyBodyText.intent}) to +${incoming.from}`,
        200,
        true
      );
    }
  }

  for (const statusEvent of parsed.statuses) {
    const updated = store.updateMessageStatusByWaId(
      statusEvent.waMessageId,
      statusEvent.status,
      statusEvent.errorMessage
    );
    processedStatuses += 1;
    const detail = updated ? `Message ${statusEvent.status}` : `Status ${statusEvent.status} received`;
    store.recordEvent(
      'status',
      `${detail} for +${statusEvent.recipientId || 'unknown'}${statusEvent.errorMessage ? ` (${statusEvent.errorMessage})` : ''}`,
      200,
      options.simulated
    );
  }

  return {
    processedMessages,
    processedStatuses,
    repliesSent,
    lastReplyText,
    lastIntent,
  };
}

// =========================================================================
// PUBLIC ENDPOINTS: GET /health, GET /webhook, POST /webhook
// =========================================================================

app.get('/health', (req, res) => {
  const meta = readMetaConfig();
  const { publicWebhookUrl } = getPublicUrls(req);
  res.status(200).json({
    status: 'ok',
    service: 'WISDOM BOT',
    botOnline: store.getConfig().botOnline,
    whatsappApiConfigured: isMetaApiConfigured(meta),
    webhookVerifyTokenConfigured: Boolean(meta.verifyToken),
    signatureVerificationEnabled: Boolean(meta.appSecret),
    webhookUrl: publicWebhookUrl,
    uptimeSeconds: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
  });
});

app.get('/webhook', (req, res) => {
  const meta = readMetaConfig();
  const result = validateWebhookVerifyParams(
    req.query['hub.mode'],
    req.query['hub.verify_token'],
    req.query['hub.challenge'],
    meta.verifyToken
  );

  if (result.ok) {
    store.recordWebhookVerified();
    store.recordEvent('verify_ok', 'Meta webhook verification challenge succeeded.', 200);
    console.log('[webhook] Verification challenge succeeded.');
    res.status(200).type('text/plain').send(result.body);
    return;
  }

  store.recordEvent('verify_fail', `Webhook verification rejected (HTTP ${result.status}).`, result.status);
  console.warn(`[webhook] Verification failed (HTTP ${result.status}).`);
  res.status(result.status).type('text/plain').send(result.body);
});

app.post('/webhook', async (req: RawBodyRequest, res) => {
  const meta = readMetaConfig();
  const signature = req.headers['x-hub-signature-256'];
  const signatureValue = typeof signature === 'string' ? signature : undefined;

  if (meta.appSecret) {
    const valid = verifyMetaWebhookSignature(req.rawBody, signatureValue, meta.appSecret);
    if (!valid) {
      store.recordEvent('signature_fail', 'Rejected webhook POST: invalid X-Hub-Signature-256 signature.', 401);
      console.warn('[webhook] Invalid X-Hub-Signature-256 signature.');
      res.status(401).json({ error: 'Invalid webhook signature.' });
      return;
    }
  } else {
    console.warn('[webhook] META_APP_SECRET not set; skipping HMAC signature check.');
  }

  store.recordWebhookReceived();

  const processPromise = (async () => {
    try {
      await processWebhookPayload(req.body, {
        simulated: false,
        sendViaMeta: true,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unexpected webhook processing error.';
      store.recordEvent('error', `Webhook processing error: ${msg}`, 500);
      console.error('[webhook] Processing error:', err);
    }
  })();

  if (process.env.VERCEL) {
    await processPromise;
    res.status(200).json({ received: true });
    return;
  }

  // On persistent servers, acknowledge Meta immediately while processing completes
  res.status(200).json({ received: true });
  void processPromise;
});

// =========================================================================
// AUTH ENDPOINTS
// =========================================================================

app.get('/api/auth/status', (req, res) => {
  const authSource = store.getAuthSource();
  const token = extractBearerToken(req.headers.authorization);
  res.json({
    authSource,
    setupRequired: authSource === 'unconfigured',
    authenticated: sessions.validate(token),
  });
});

app.post('/api/auth/claim', (req, res) => {
  try {
    const password = String(req.body?.password || '');
    store.claimAdminPassword(password);
    const token = sessions.create();
    res.status(201).json({ token, authenticated: true });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Could not set admin password.' });
  }
});

app.post('/api/auth/login', (req, res) => {
  const authSource = store.getAuthSource();
  if (authSource === 'unconfigured') {
    res.status(409).json({ error: 'First-time admin setup is required before signing in.' });
    return;
  }
  const password = String(req.body?.password || '');
  if (!store.verifyAdminPassword(password)) {
    res.status(401).json({ error: 'Invalid admin password.' });
    return;
  }
  const token = sessions.create();
  res.json({ token, authenticated: true });
});

app.post('/api/auth/logout', (req, res) => {
  sessions.revoke(extractBearerToken(req.headers.authorization));
  res.json({ ok: true });
});

// =========================================================================
// PROTECTED ADMIN API ENDPOINTS
// =========================================================================

app.get('/api/dashboard', requireAdminAuth, (req, res) => {
  const payload: DashboardPayload = {
    metrics: store.getMetrics(),
    botOnline: store.getConfig().botOnline,
    config: store.getConfig(),
    connection: buildConnectionStatus(req),
    recentConversations: store.listConversations().slice(0, 8),
    recentEvents: store.listEvents(12),
  };
  res.json(payload);
});

app.get('/api/conversations', requireAdminAuth, (req, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search : '';
  res.json({ conversations: store.listConversations(search) });
});

app.get('/api/conversations/:conversationId', requireAdminAuth, (req, res) => {
  const detail = store.getConversationDetail(req.params.conversationId);
  if (!detail) {
    res.status(404).json({ error: 'Conversation not found.' });
    return;
  }
  res.json(detail);
});

app.delete('/api/conversations/:conversationId', requireAdminAuth, (req, res) => {
  const deleted = store.deleteConversation(req.params.conversationId);
  if (!deleted) {
    res.status(404).json({ error: 'Conversation not found.' });
    return;
  }
  res.json({ ok: true });
});

app.post('/api/messages/send', requireAdminAuth, async (req, res) => {
  const rawTo = String(req.body?.to || '').trim();
  const body = String(req.body?.body || '').trim();
  if (!isValidWhatsAppPhone(rawTo)) {
    res.status(400).json({ error: 'Enter a valid WhatsApp phone number including country code.' });
    return;
  }
  if (!body) {
    res.status(400).json({ error: 'Message text cannot be empty.' });
    return;
  }
  const to = normalizePhoneNumber(rawTo);
  const result = await sendWhatsAppTextMessage(to, body);
  const saved = store.appendMessage({
    phoneNumber: to,
    waMessageId: result.waMessageId || `local_${crypto.randomUUID().slice(0, 10)}`,
    direction: 'outbound',
    body,
    messageType: 'text',
    status: result.ok ? 'sent' : 'failed',
    matchedIntent: 'manual',
    errorMessage: result.error,
    simulated: false,
  });

  if (!result.ok) {
    store.recordEvent('error', `Manual send failed to +${to}: ${result.error || 'Error'}`, result.httpStatus);
    res.status(result.httpStatus >= 400 ? result.httpStatus : 502).json({
      error: result.error || 'Failed to send WhatsApp message.',
      message: saved,
    });
    return;
  }

  store.recordEvent('message_out', `Manual reply sent to +${to}`, result.httpStatus);
  res.status(201).json({ message: saved });
});

app.get('/api/settings', requireAdminAuth, (req, res) => {
  res.json({
    config: store.getConfig(),
    connection: buildConnectionStatus(req),
  });
});

app.put('/api/settings', requireAdminAuth, (req, res) => {
  const updated = store.updateConfig(req.body || {});
  res.json({
    config: updated,
    connection: buildConnectionStatus(req),
  });
});

app.post('/api/settings/test-connection', requireAdminAuth, async (req, res) => {
  const result = await verifyMetaApiConnection();
  store.recordApiCheck(result);
  res.json({
    result,
    connection: buildConnectionStatus(req),
  });
});

app.post('/api/webhook/simulate', requireAdminAuth, async (req, res) => {
  const rawFrom = String(req.body?.from || '15550199999').trim();
  const contactName = String(req.body?.contactName || 'Test Customer').trim().slice(0, 80);
  const text = String(req.body?.text || '').trim();
  if (!isValidWhatsAppPhone(rawFrom)) {
    res.status(400).json({ error: 'Enter a valid test phone number (digits with country code).' });
    return;
  }
  if (!text) {
    res.status(400).json({ error: 'Enter a message to test.' });
    return;
  }
  const from = normalizePhoneNumber(rawFrom);
  const waMessageId = `sim_in_${crypto.randomUUID().slice(0, 12)}`;
  const metaPayload = {
    object: 'whatsapp_business_account',
    entry: [
      {
        id: '0',
        changes: [
          {
            field: 'messages',
            value: {
              messaging_product: 'whatsapp',
              metadata: { display_phone_number: '15550000000', phone_number_id: '0' },
              contacts: [{ profile: { name: contactName || 'Test Customer' }, wa_id: from }],
              messages: [
                {
                  from,
                  id: waMessageId,
                  timestamp: String(Math.floor(Date.now() / 1000)),
                  type: 'text',
                  text: { body: text },
                },
              ],
            },
          },
        ],
      },
    ],
  };

  const outcome = await processWebhookPayload(metaPayload, {
    simulated: true,
    sendViaMeta: false,
  });

  res.status(200).json({
    ok: true,
    conversationId: `conv_${from}`,
    ...outcome,
    payload: metaPayload,
  });
});

app.get('/api/events', requireAdminAuth, (req, res) => {
  const limit = Number(req.query.limit || 60);
  res.json({ events: store.listEvents(Number.isFinite(limit) ? limit : 60) });
});

app.delete('/api/events', requireAdminAuth, (_req, res) => {
  store.clearEvents();
  res.json({ ok: true });
});

// =========================================================================
// FRONTEND SERVING (Vite dev middleware in dev, dist/ static in production)
// =========================================================================

async function boot() {
  const server = http.createServer(app);

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'API route not found.' });
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    const meta = readMetaConfig();
    console.log(`WISDOM BOT listening on http://0.0.0.0:${PORT}`);
    console.log(
      `[config] API configured: ${isMetaApiConfigured(meta)} | Verify token set: ${Boolean(meta.verifyToken)} | App secret set: ${Boolean(meta.appSecret)}`
    );
  });

  const shutdown = () => {
    server.close(() => process.exit(0));
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

export default app;

if (!process.env.VERCEL) {
  boot().catch((err) => {
    console.error('Failed to start WISDOM BOT server:', err);
    process.exit(1);
  });
}
