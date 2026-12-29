// server.ts
import express from "express";
import http from "node:http";
import crypto3 from "node:crypto";
import path2 from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { createServer as createViteServer } from "vite";

// shared/wisdom-logic.ts
var DEFAULT_BOT_CONFIG = {
  botOnline: true,
  businessName: "Wisdom Bot",
  contactEmail: "support@wisdombot.app",
  contactPhone: "+1 (555) 010-2040",
  websiteUrl: "https://wisdombot.app",
  markAsRead: true,
  replies: {
    greeting: "Welcome to Wisdom Bot! How can I help you today?",
    help: [
      "Here are the available commands and services:",
      "\u2022 Hello / Hi \u2014 Start a conversation",
      "\u2022 Help / Menu \u2014 View available commands",
      "\u2022 About \u2014 Learn what Wisdom Bot does",
      "\u2022 Contact \u2014 Reach our support team",
      "",
      "Reply with any command above to get an instant answer."
    ].join("\n"),
    about: "Wisdom Bot is an automated WhatsApp assistant powered by the official Meta WhatsApp Cloud API. It responds instantly to inquiries, shares helpful resources, and keeps conversations moving 24/7.",
    contact: [
      "You can reach the Wisdom Bot team anytime:",
      "\u2022 Email: {email}",
      "\u2022 Phone: {phone}",
      "\u2022 Website: {website}"
    ].join("\n"),
    unknown: `I'm sorry, I didn't quite catch that. Could you please rephrase your question, or type "help" to see the commands I understand?`
  },
  customRules: []
};
var GREETING_TRIGGERS = /* @__PURE__ */ new Set([
  "hi",
  "hello",
  "hey",
  "helo",
  "yo",
  "hola",
  "greetings",
  "start",
  "good morning",
  "good afternoon",
  "good evening",
  "menu start"
]);
var HELP_TRIGGERS = /* @__PURE__ */ new Set([
  "help",
  "commands",
  "command",
  "menu",
  "services",
  "service",
  "options",
  "support",
  "what can you do",
  "info"
]);
var ABOUT_TRIGGERS = /* @__PURE__ */ new Set([
  "about",
  "about us",
  "who are you",
  "what is wisdom bot",
  "wisdom bot",
  "what do you do"
]);
var CONTACT_TRIGGERS = /* @__PURE__ */ new Set([
  "contact",
  "contact us",
  "email",
  "phone",
  "call",
  "reach you",
  "address",
  "talk to human",
  "agent"
]);
function normalizeCommandText(raw) {
  return String(raw || "").trim().toLowerCase().replace(/^[!/]+/, "").replace(/[^\p{L}\p{N}\s'-]/gu, " ").replace(/\s+/g, " ").trim();
}
function interpolateReply(template, config) {
  return template.replace(/\{business\}/gi, config.businessName || "Wisdom Bot").replace(/\{email\}/gi, config.contactEmail || "support@wisdombot.app").replace(/\{phone\}/gi, config.contactPhone || "Not provided").replace(/\{website\}/gi, config.websiteUrl || "Not provided");
}
function matchReplyRule(rawMessage, config) {
  const normalized = normalizeCommandText(rawMessage);
  const words = normalized ? normalized.split(" ") : [];
  if (!normalized) {
    return {
      intent: "unknown",
      reply: interpolateReply(config.replies.unknown, config)
    };
  }
  for (const rule of config.customRules || []) {
    if (!rule.enabled || !rule.reply.trim()) continue;
    for (const rawTrigger of rule.triggers || []) {
      const trigger = normalizeCommandText(rawTrigger);
      if (!trigger) continue;
      if (normalized === trigger || normalized.includes(trigger)) {
        return {
          intent: `custom:${rule.label || rule.id}`,
          reply: interpolateReply(rule.reply, config)
        };
      }
    }
  }
  if (GREETING_TRIGGERS.has(normalized)) {
    return { intent: "greeting", reply: interpolateReply(config.replies.greeting, config) };
  }
  if (HELP_TRIGGERS.has(normalized)) {
    return { intent: "help", reply: interpolateReply(config.replies.help, config) };
  }
  if (ABOUT_TRIGGERS.has(normalized)) {
    return { intent: "about", reply: interpolateReply(config.replies.about, config) };
  }
  if (CONTACT_TRIGGERS.has(normalized)) {
    return { intent: "contact", reply: interpolateReply(config.replies.contact, config) };
  }
  if (words[0] === "hi" || words[0] === "hello" || words[0] === "hey" || normalized.startsWith("good morning") || normalized.startsWith("good afternoon") || normalized.startsWith("good evening")) {
    return { intent: "greeting", reply: interpolateReply(config.replies.greeting, config) };
  }
  if (normalized.includes("help") || normalized.includes("command") || normalized.includes("what can you do") || normalized.includes("services")) {
    return { intent: "help", reply: interpolateReply(config.replies.help, config) };
  }
  if (normalized.includes("about") || normalized.includes("who are you") || normalized.includes("what is wisdom")) {
    return { intent: "about", reply: interpolateReply(config.replies.about, config) };
  }
  if (normalized.includes("contact") || normalized.includes("email") || normalized.includes("phone") || normalized.includes("support") || normalized.includes("reach")) {
    return { intent: "contact", reply: interpolateReply(config.replies.contact, config) };
  }
  return { intent: "unknown", reply: interpolateReply(config.replies.unknown, config) };
}
function normalizePhoneNumber(raw) {
  return String(raw || "").replace(/[^\d]/g, "");
}
function isValidWhatsAppPhone(raw) {
  const digits = normalizePhoneNumber(raw);
  return digits.length >= 7 && digits.length <= 15;
}
function formatPhoneDisplay(raw) {
  const digits = normalizePhoneNumber(raw);
  if (!digits) return raw;
  return `+${digits}`;
}
function parseMetaWebhookPayload(payload) {
  const messages = [];
  const statuses = [];
  if (!payload || typeof payload !== "object") {
    return { messages, statuses };
  }
  const root = payload;
  if (root.object && root.object !== "whatsapp_business_account") {
    return { messages, statuses };
  }
  const entries = Array.isArray(root.entry) ? root.entry : [];
  for (const entry of entries) {
    if (!entry || typeof entry !== "object") continue;
    const changes = Array.isArray(entry.changes) ? entry.changes : [];
    for (const change of changes) {
      if (!change || typeof change !== "object") continue;
      const changeObj = change;
      if (changeObj.field && changeObj.field !== "messages") continue;
      const value = changeObj.value;
      if (!value || typeof value !== "object") continue;
      const val = value;
      const contactMap = /* @__PURE__ */ new Map();
      const contacts = Array.isArray(val.contacts) ? val.contacts : [];
      for (const c of contacts) {
        if (!c || typeof c !== "object") continue;
        const co = c;
        const waId = typeof co.wa_id === "string" ? normalizePhoneNumber(co.wa_id) : "";
        const profile = co.profile && typeof co.profile === "object" ? co.profile : null;
        const name = profile && typeof profile.name === "string" ? profile.name.trim() : "";
        if (waId && name) {
          contactMap.set(waId, name);
        }
      }
      const rawMessages = Array.isArray(val.messages) ? val.messages : [];
      for (const m of rawMessages) {
        if (!m || typeof m !== "object") continue;
        const msg = m;
        const waMessageId = typeof msg.id === "string" ? msg.id : "";
        const from = typeof msg.from === "string" ? normalizePhoneNumber(msg.from) : "";
        if (!waMessageId || !from) continue;
        const type = typeof msg.type === "string" ? msg.type : "unknown";
        let textBody = "";
        if (type === "text" && msg.text && typeof msg.text === "object") {
          const textObj = msg.text;
          textBody = typeof textObj.body === "string" ? textObj.body : "";
        } else if (type === "interactive" && msg.interactive && typeof msg.interactive === "object") {
          const inter = msg.interactive;
          const btnReply = inter.button_reply;
          const listReply = inter.list_reply;
          textBody = (btnReply && typeof btnReply.title === "string" ? btnReply.title : "") || (listReply && typeof listReply.title === "string" ? listReply.title : "") || "[Interactive message]";
        } else if (type === "button" && msg.button && typeof msg.button === "object") {
          const btn = msg.button;
          textBody = typeof btn.text === "string" ? btn.text : "[Button reply]";
        } else {
          textBody = `[Unsupported ${type} message]`;
        }
        const unixSec = typeof msg.timestamp === "string" ? Number(msg.timestamp) : Number(msg.timestamp || 0);
        const timestamp = Number.isFinite(unixSec) && unixSec > 0 ? new Date(unixSec * 1e3).toISOString() : (/* @__PURE__ */ new Date()).toISOString();
        messages.push({
          waMessageId,
          from,
          contactName: contactMap.get(from) || formatPhoneDisplay(from),
          timestamp,
          type,
          textBody
        });
      }
      const rawStatuses = Array.isArray(val.statuses) ? val.statuses : [];
      for (const s of rawStatuses) {
        if (!s || typeof s !== "object") continue;
        const st = s;
        const waMessageId = typeof st.id === "string" ? st.id : "";
        const recipientId = typeof st.recipient_id === "string" ? normalizePhoneNumber(st.recipient_id) : "";
        const statusVal = typeof st.status === "string" ? st.status.toLowerCase() : "";
        if (!waMessageId || !["sent", "delivered", "read", "failed"].includes(statusVal)) continue;
        let errorMessage = null;
        if (Array.isArray(st.errors) && st.errors.length > 0) {
          const first = st.errors[0];
          const title = typeof first.title === "string" ? first.title : "";
          const message = typeof first.message === "string" ? first.message : "";
          errorMessage = [title, message].filter(Boolean).join(": ") || "Delivery failed";
        }
        const unixSec = typeof st.timestamp === "string" ? Number(st.timestamp) : Number(st.timestamp || 0);
        const timestamp = Number.isFinite(unixSec) && unixSec > 0 ? new Date(unixSec * 1e3).toISOString() : (/* @__PURE__ */ new Date()).toISOString();
        statuses.push({
          waMessageId,
          recipientId,
          status: statusVal,
          timestamp,
          errorMessage
        });
      }
    }
  }
  return { messages, statuses };
}
function shouldUpgradeMessageStatus(current, incoming) {
  const rank = {
    received: 0,
    queued: 1,
    sent: 2,
    delivered: 3,
    read: 4,
    failed: 5
  };
  if (incoming === "failed") return current !== "read" && current !== "delivered";
  return rank[incoming] > rank[current];
}
function validateWebhookVerifyParams(mode, token, challenge, expectedToken) {
  if (!expectedToken) {
    return {
      ok: false,
      status: 503,
      body: "WHATSAPP_VERIFY_TOKEN is not configured on this server."
    };
  }
  const modeStr = typeof mode === "string" ? mode : "";
  const tokenStr = typeof token === "string" ? token : "";
  const challengeStr = typeof challenge === "string" ? challenge : "";
  if (modeStr === "subscribe" && tokenStr === expectedToken) {
    return { ok: true, status: 200, body: challengeStr };
  }
  return { ok: false, status: 403, body: "Webhook verification failed." };
}
function buildPublicBaseUrl(appUrl, protocol, host) {
  const trimmedAppUrl = (appUrl || "").trim().replace(/\/+$/, "");
  if (trimmedAppUrl && /^https?:\/\//i.test(trimmedAppUrl)) {
    return trimmedAppUrl;
  }
  const cleanHost = (host || "localhost:3000").trim();
  const isLocal = cleanHost.startsWith("localhost") || cleanHost.startsWith("127.0.0.1");
  const safeProto = isLocal ? "http" : protocol === "http" ? "http" : "https";
  return `${safeProto}://${cleanHost}`;
}
function computeDashboardMetrics(messages, conversations, now = /* @__PURE__ */ new Date()) {
  let totalReceived = 0;
  let totalSent = 0;
  let deliveredCount = 0;
  let readCount = 0;
  let failedCount = 0;
  const bucketMap = /* @__PURE__ */ new Map();
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now);
    d.setUTCHours(0, 0, 0, 0);
    d.setUTCDate(d.getUTCDate() - i);
    const key = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
    bucketMap.set(key, { date: key, label, received: 0, sent: 0 });
  }
  for (const msg of messages) {
    const key = (msg.timestamp || "").slice(0, 10);
    const bucket = bucketMap.get(key);
    if (msg.direction === "inbound") {
      totalReceived += 1;
      if (bucket) bucket.received += 1;
    } else {
      totalSent += 1;
      if (bucket) bucket.sent += 1;
      if (msg.status === "delivered") deliveredCount += 1;
      if (msg.status === "read") {
        deliveredCount += 1;
        readCount += 1;
      }
      if (msg.status === "failed") failedCount += 1;
    }
  }
  return {
    totalReceived,
    totalSent,
    deliveredCount,
    readCount,
    failedCount,
    conversationCount: conversations.length,
    dailyVolume: Array.from(bucketMap.values())
  };
}

// server/meta-client.ts
function readMetaConfig() {
  const versionRaw = (process.env.GRAPH_API_VERSION || "v22.0").trim();
  const safeVersion = /^v\d+\.\d+$/.test(versionRaw) ? versionRaw : "v22.0";
  return {
    accessToken: (process.env.WHATSAPP_ACCESS_TOKEN || "").trim(),
    phoneNumberId: (process.env.WHATSAPP_PHONE_NUMBER_ID || "").trim(),
    verifyToken: (process.env.WHATSAPP_VERIFY_TOKEN || "").trim(),
    appSecret: (process.env.META_APP_SECRET || "").trim(),
    graphApiVersion: safeVersion
  };
}
function isMetaApiConfigured(cfg = readMetaConfig()) {
  return Boolean(cfg.accessToken && cfg.phoneNumberId);
}
async function sendWhatsAppTextMessage(to, body, cfg = readMetaConfig()) {
  if (!isMetaApiConfigured(cfg)) {
    return {
      ok: false,
      waMessageId: null,
      error: "WhatsApp Cloud API credentials are not configured on the server.",
      httpStatus: 503
    };
  }
  const endpoint = `https://graph.facebook.com/${cfg.graphApiVersion}/${encodeURIComponent(cfg.phoneNumberId)}/messages`;
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${cfg.accessToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to,
        type: "text",
        text: {
          preview_url: false,
          body: body.slice(0, 4096)
        }
      })
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const msg = data.error?.message || `Meta Graph API returned HTTP ${response.status}.`;
      return {
        ok: false,
        waMessageId: null,
        error: msg,
        httpStatus: response.status
      };
    }
    const waMessageId = data.messages?.[0]?.id || null;
    return {
      ok: true,
      waMessageId,
      error: null,
      httpStatus: response.status
    };
  } catch (err) {
    return {
      ok: false,
      waMessageId: null,
      error: err instanceof Error ? err.message : "Network error calling Meta Graph API.",
      httpStatus: 502
    };
  }
}
async function markWhatsAppMessageRead(waMessageId, cfg = readMetaConfig()) {
  if (!isMetaApiConfigured(cfg) || !waMessageId) {
    return false;
  }
  const endpoint = `https://graph.facebook.com/${cfg.graphApiVersion}/${encodeURIComponent(cfg.phoneNumberId)}/messages`;
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${cfg.accessToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        status: "read",
        message_id: waMessageId
      })
    });
    return response.ok;
  } catch {
    return false;
  }
}
async function verifyMetaApiConnection(cfg = readMetaConfig()) {
  if (!isMetaApiConfigured(cfg)) {
    return {
      ok: false,
      displayPhoneNumber: null,
      verifiedName: null,
      error: "Set WHATSAPP_ACCESS_TOKEN and WHATSAPP_PHONE_NUMBER_ID in your server environment."
    };
  }
  const endpoint = `https://graph.facebook.com/${cfg.graphApiVersion}/${encodeURIComponent(cfg.phoneNumberId)}?fields=id,display_phone_number,verified_name`;
  try {
    const response = await fetch(endpoint, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${cfg.accessToken}`
      }
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      return {
        ok: false,
        displayPhoneNumber: null,
        verifiedName: null,
        error: data.error?.message || `Meta Graph API returned HTTP ${response.status}.`
      };
    }
    return {
      ok: true,
      displayPhoneNumber: data.display_phone_number || null,
      verifiedName: data.verified_name || null,
      error: null
    };
  } catch (err) {
    return {
      ok: false,
      displayPhoneNumber: null,
      verifiedName: null,
      error: err instanceof Error ? err.message : "Unable to reach Meta Graph API."
    };
  }
}

// server/security.ts
import crypto from "node:crypto";
function hashPassword(plain) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(plain, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}
function verifyPasswordHash(plain, storedHash) {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const expected = Buffer.from(keyHex, "hex");
  const actual = crypto.scryptSync(plain, salt, expected.length);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}
function timingSafeEqualStrings(a, b) {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}
function verifyMetaWebhookSignature(rawBody, signatureHeader, appSecret) {
  if (!appSecret) {
    return true;
  }
  if (!rawBody || !signatureHeader || !signatureHeader.startsWith("sha256=")) {
    return false;
  }
  const providedHex = signatureHeader.slice(7).trim().toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(providedHex)) {
    return false;
  }
  const expectedHex = crypto.createHmac("sha256", appSecret).update(rawBody).digest("hex");
  const providedBuf = Buffer.from(providedHex, "hex");
  const expectedBuf = Buffer.from(expectedHex, "hex");
  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(providedBuf, expectedBuf);
}
var SESSION_TTL_MS = 24 * 60 * 60 * 1e3;
var SessionManager = class {
  constructor() {
    this.sessions = /* @__PURE__ */ new Map();
  }
  create() {
    this.prune();
    const token = crypto.randomBytes(32).toString("base64url");
    const now = Date.now();
    this.sessions.set(token, {
      createdAt: now,
      expiresAt: now + SESSION_TTL_MS
    });
    return token;
  }
  validate(token) {
    if (!token) return false;
    const rec = this.sessions.get(token);
    if (!rec) return false;
    if (Date.now() > rec.expiresAt) {
      this.sessions.delete(token);
      return false;
    }
    return true;
  }
  revoke(token) {
    if (token) this.sessions.delete(token);
  }
  revokeAll() {
    this.sessions.clear();
  }
  prune() {
    const now = Date.now();
    for (const [token, rec] of this.sessions.entries()) {
      if (now > rec.expiresAt) {
        this.sessions.delete(token);
      }
    }
  }
};
function extractBearerToken(headerValue) {
  if (!headerValue || !headerValue.startsWith("Bearer ")) return null;
  const token = headerValue.slice(7).trim();
  return token || null;
}

// server/store.ts
import crypto2 from "node:crypto";
import fs from "node:fs";
import path from "node:path";
var MAX_MESSAGES = 5e3;
var MAX_EVENTS = 250;
function createDefaultState() {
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
    verifiedBusinessName: null
  };
}
var WisdomStore = class {
  constructor(dataDir = path.resolve(process.cwd(), "data")) {
    fs.mkdirSync(dataDir, { recursive: true });
    this.filePath = path.join(dataDir, "wisdom-bot-state.json");
    this.state = this.load();
  }
  load() {
    if (!fs.existsSync(this.filePath)) {
      return createDefaultState();
    }
    try {
      const raw = fs.readFileSync(this.filePath, "utf8");
      const parsed = JSON.parse(raw);
      const defaults = createDefaultState();
      return {
        ...defaults,
        ...parsed,
        config: {
          ...defaults.config,
          ...parsed.config || {},
          replies: {
            ...defaults.config.replies,
            ...parsed.config?.replies || {}
          },
          customRules: Array.isArray(parsed.config?.customRules) ? parsed.config.customRules : []
        },
        conversations: Array.isArray(parsed.conversations) ? parsed.conversations : [],
        messages: Array.isArray(parsed.messages) ? parsed.messages : [],
        events: Array.isArray(parsed.events) ? parsed.events : []
      };
    } catch (err) {
      console.error("Failed to read persisted state, initializing fresh store:", err);
      return createDefaultState();
    }
  }
  persist() {
    const tmpPath = `${this.filePath}.${process.pid}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(this.state, null, 2), "utf8");
    fs.renameSync(tmpPath, this.filePath);
  }
  // --- Auth ---
  getAuthSource() {
    if ((process.env.ADMIN_PASSWORD || "").trim().length > 0) {
      return "env";
    }
    if (this.state.adminPasswordHash) {
      return "claimed";
    }
    return "unconfigured";
  }
  verifyAdminPassword(password) {
    const envPass = (process.env.ADMIN_PASSWORD || "").trim();
    if (envPass) {
      return timingSafeEqualStrings(password, envPass);
    }
    if (this.state.adminPasswordHash) {
      return verifyPasswordHash(password, this.state.adminPasswordHash);
    }
    return false;
  }
  claimAdminPassword(password) {
    const source = this.getAuthSource();
    if (source === "env") {
      throw new Error("Admin password is already managed by the ADMIN_PASSWORD environment variable.");
    }
    if (source === "claimed") {
      throw new Error("Admin password has already been claimed. Sign in instead.");
    }
    const clean = String(password || "").trim();
    if (clean.length < 8) {
      throw new Error("Choose an admin password with at least 8 characters.");
    }
    this.state.adminPasswordHash = hashPassword(clean);
    this.persist();
  }
  // --- Config ---
  getConfig() {
    return structuredClone(this.state.config);
  }
  updateConfig(input) {
    const current = this.state.config;
    const nextReplies = {
      greeting: typeof input.replies?.greeting === "string" && input.replies.greeting.trim() ? input.replies.greeting.trim().slice(0, 2e3) : current.replies.greeting,
      help: typeof input.replies?.help === "string" && input.replies.help.trim() ? input.replies.help.trim().slice(0, 2e3) : current.replies.help,
      about: typeof input.replies?.about === "string" && input.replies.about.trim() ? input.replies.about.trim().slice(0, 2e3) : current.replies.about,
      contact: typeof input.replies?.contact === "string" && input.replies.contact.trim() ? input.replies.contact.trim().slice(0, 2e3) : current.replies.contact,
      unknown: typeof input.replies?.unknown === "string" && input.replies.unknown.trim() ? input.replies.unknown.trim().slice(0, 2e3) : current.replies.unknown
    };
    let nextRules = current.customRules;
    if (Array.isArray(input.customRules)) {
      const sanitized = [];
      for (const raw of input.customRules.slice(0, 50)) {
        if (!raw || typeof raw !== "object") continue;
        const label = String(raw.label || "").trim().slice(0, 60);
        const triggers = Array.isArray(raw.triggers) ? raw.triggers.map((t) => String(t || "").trim().slice(0, 60)).filter(Boolean).slice(0, 12) : [];
        const reply = String(raw.reply || "").trim().slice(0, 2e3);
        if (!label || triggers.length === 0 || !reply) continue;
        sanitized.push({
          id: typeof raw.id === "string" && raw.id.trim() ? raw.id.trim().slice(0, 64) : `rule_${crypto2.randomUUID().slice(0, 8)}`,
          label,
          triggers,
          reply,
          enabled: raw.enabled !== false
        });
      }
      nextRules = sanitized;
    }
    this.state.config = {
      botOnline: typeof input.botOnline === "boolean" ? input.botOnline : current.botOnline,
      businessName: typeof input.businessName === "string" && input.businessName.trim() ? input.businessName.trim().slice(0, 80) : current.businessName,
      contactEmail: typeof input.contactEmail === "string" ? input.contactEmail.trim().slice(0, 120) : current.contactEmail,
      contactPhone: typeof input.contactPhone === "string" ? input.contactPhone.trim().slice(0, 40) : current.contactPhone,
      websiteUrl: typeof input.websiteUrl === "string" ? input.websiteUrl.trim().slice(0, 200) : current.websiteUrl,
      markAsRead: typeof input.markAsRead === "boolean" ? input.markAsRead : current.markAsRead,
      replies: nextReplies,
      customRules: nextRules
    };
    this.persist();
    return this.getConfig();
  }
  // --- Connection Status ---
  recordWebhookVerified() {
    const now = (/* @__PURE__ */ new Date()).toISOString();
    this.state.lastWebhookVerifiedAt = now;
    this.state.lastWebhookAt = now;
    this.persist();
  }
  recordWebhookReceived() {
    this.state.lastWebhookAt = (/* @__PURE__ */ new Date()).toISOString();
    this.persist();
  }
  recordApiCheck(result) {
    this.state.lastApiCheckAt = (/* @__PURE__ */ new Date()).toISOString();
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
      verifiedBusinessName: this.state.verifiedBusinessName
    };
  }
  // --- Conversations & Messages ---
  hasMessageWithWaId(waMessageId) {
    if (!waMessageId) return false;
    return this.state.messages.some((m) => m.waMessageId === waMessageId);
  }
  ensureConversation(phoneNumber, contactName) {
    const cleanPhone = normalizePhoneNumber(phoneNumber);
    let conv = this.state.conversations.find((c) => c.phoneNumber === cleanPhone);
    const now = (/* @__PURE__ */ new Date()).toISOString();
    if (!conv) {
      conv = {
        id: `conv_${cleanPhone}`,
        phoneNumber: cleanPhone,
        contactName: (contactName || "").trim() || formatPhoneDisplay(cleanPhone),
        createdAt: now,
        updatedAt: now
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
  appendMessage(params) {
    const conv = this.ensureConversation(params.phoneNumber, params.contactName);
    const message = {
      id: `msg_${crypto2.randomUUID().slice(0, 12)}`,
      conversationId: conv.id,
      waMessageId: params.waMessageId,
      phoneNumber: conv.phoneNumber,
      direction: params.direction,
      body: String(params.body || "").slice(0, 4096),
      messageType: params.messageType || "text",
      timestamp: params.timestamp || (/* @__PURE__ */ new Date()).toISOString(),
      status: params.status,
      matchedIntent: params.matchedIntent,
      errorMessage: params.errorMessage ?? null,
      simulated: Boolean(params.simulated)
    };
    this.state.messages.push(message);
    if (this.state.messages.length > MAX_MESSAGES) {
      this.state.messages = this.state.messages.slice(-MAX_MESSAGES);
    }
    conv.updatedAt = message.timestamp;
    this.persist();
    return message;
  }
  updateMessageStatusByWaId(waMessageId, status, errorMessage) {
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
  listConversations(search) {
    const query = (search || "").trim().toLowerCase();
    const summaries = [];
    for (const conv of this.state.conversations) {
      const msgs = this.state.messages.filter((m) => m.conversationId === conv.id);
      if (msgs.length === 0) continue;
      msgs.sort((a, b) => a.timestamp.localeCompare(b.timestamp));
      const last = msgs[msgs.length - 1];
      const inboundCount = msgs.filter((m) => m.direction === "inbound").length;
      const outboundCount = msgs.filter((m) => m.direction === "outbound").length;
      const summary = {
        id: conv.id,
        phoneNumber: conv.phoneNumber,
        contactName: conv.contactName,
        lastMessageBody: last.body,
        lastMessageDirection: last.direction,
        lastMessageAt: last.timestamp,
        lastMessageStatus: last.status,
        inboundCount,
        outboundCount,
        totalCount: msgs.length
      };
      if (query) {
        const hay = `${summary.contactName} ${summary.phoneNumber} ${summary.lastMessageBody}`.toLowerCase();
        if (!hay.includes(query)) continue;
      }
      summaries.push(summary);
    }
    return summaries.sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt));
  }
  getConversationDetail(conversationId) {
    const conv = this.state.conversations.find((c) => c.id === conversationId);
    if (!conv) return null;
    const messages = this.state.messages.filter((m) => m.conversationId === conv.id).sort((a, b) => a.timestamp.localeCompare(b.timestamp));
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
        inboundCount: messages.filter((m) => m.direction === "inbound").length,
        outboundCount: messages.filter((m) => m.direction === "outbound").length,
        totalCount: messages.length
      },
      messages
    };
  }
  deleteConversation(conversationId) {
    const before = this.state.conversations.length;
    this.state.conversations = this.state.conversations.filter((c) => c.id !== conversationId);
    this.state.messages = this.state.messages.filter((m) => m.conversationId !== conversationId);
    if (this.state.conversations.length === before) return false;
    this.persist();
    return true;
  }
  getMetrics() {
    return computeDashboardMetrics(this.state.messages, this.listConversations());
  }
  // --- Events Log ---
  recordEvent(kind, summary, httpStatus, simulated) {
    const entry = {
      id: `evt_${crypto2.randomUUID().slice(0, 10)}`,
      kind,
      summary: summary.slice(0, 260),
      timestamp: (/* @__PURE__ */ new Date()).toISOString(),
      httpStatus,
      simulated: Boolean(simulated)
    };
    this.state.events.unshift(entry);
    if (this.state.events.length > MAX_EVENTS) {
      this.state.events = this.state.events.slice(0, MAX_EVENTS);
    }
    this.persist();
    return entry;
  }
  listEvents(limit = 50) {
    return this.state.events.slice(0, Math.min(Math.max(limit, 1), MAX_EVENTS));
  }
  clearEvents() {
    this.state.events = [];
    this.persist();
  }
};

// server.ts
dotenv.config();
var __dirname = path2.dirname(fileURLToPath(import.meta.url));
var isProd = process.env.NODE_ENV === "production";
var PORT = Number(process.env.PORT || 3e3);
var store = new WisdomStore();
var sessions = new SessionManager();
var app = express();
app.set("trust proxy", 1);
app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  next();
});
app.use(
  express.json({
    limit: "2mb",
    verify: (req, _res, buf) => {
      req.rawBody = Buffer.from(buf);
    }
  })
);
function getPublicUrls(req) {
  const forwardedProto = String(req.headers["x-forwarded-proto"] || req.protocol || "http").split(",")[0].trim();
  const forwardedHost = String(req.headers["x-forwarded-host"] || req.headers.host || `localhost:${PORT}`).split(",")[0].trim();
  const baseUrl = buildPublicBaseUrl(process.env.APP_URL, forwardedProto, forwardedHost);
  return {
    publicWebhookUrl: `${baseUrl}/webhook`,
    healthUrl: `${baseUrl}/health`
  };
}
function buildConnectionStatus(req) {
  const meta = readMetaConfig();
  const snap = store.getConnectionSnapshot();
  const { publicWebhookUrl, healthUrl } = getPublicUrls(req);
  const webhookStatus = !meta.verifyToken ? "needs_token" : snap.lastWebhookVerifiedAt || snap.lastWebhookAt ? "connected" : "ready";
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
    healthUrl
  };
}
function requireAdminAuth(req, res, next) {
  const token = extractBearerToken(req.headers.authorization);
  if (!sessions.validate(token)) {
    res.status(401).json({ error: "Authentication required. Please sign in." });
    return;
  }
  next();
}
async function processWebhookPayload(payload, options) {
  const parsed = parseMetaWebhookPayload(payload);
  const config = store.getConfig();
  const meta = readMetaConfig();
  let processedMessages = 0;
  let processedStatuses = 0;
  let repliesSent = 0;
  let lastReplyText = null;
  let lastIntent = null;
  for (const incoming of parsed.messages) {
    if (store.hasMessageWithWaId(incoming.waMessageId)) {
      continue;
    }
    const inboundMs = options.simulated ? Date.now() : new Date(incoming.timestamp).getTime() || Date.now();
    const inboundIso = new Date(inboundMs).toISOString();
    store.appendMessage({
      phoneNumber: incoming.from,
      contactName: incoming.contactName,
      waMessageId: incoming.waMessageId,
      direction: "inbound",
      body: incoming.textBody,
      messageType: incoming.type,
      timestamp: inboundIso,
      status: "received",
      simulated: options.simulated
    });
    processedMessages += 1;
    store.recordEvent(
      "message_in",
      `Received ${incoming.type} message from +${incoming.from}${options.simulated ? " (test)" : ""}`,
      200,
      options.simulated
    );
    if (options.sendViaMeta && !options.simulated && config.markAsRead && isMetaApiConfigured(meta)) {
      void markWhatsAppMessageRead(incoming.waMessageId, meta);
    }
    if (!config.botOnline) {
      store.recordEvent(
        "status",
        `Bot is offline; skipped auto-reply to +${incoming.from}`,
        200,
        options.simulated
      );
      continue;
    }
    const replyBodyText = incoming.type === "text" || incoming.type === "interactive" || incoming.type === "button" ? matchReplyRule(incoming.textBody, config) : {
      intent: "unknown",
      reply: config.replies.unknown
    };
    lastReplyText = replyBodyText.reply;
    lastIntent = replyBodyText.intent;
    const outboundIso = new Date(Math.max(Date.now(), inboundMs + 1)).toISOString();
    if (options.sendViaMeta && !options.simulated) {
      const sendResult = await sendWhatsAppTextMessage(incoming.from, replyBodyText.reply, meta);
      store.appendMessage({
        phoneNumber: incoming.from,
        contactName: incoming.contactName,
        waMessageId: sendResult.waMessageId || `local_${crypto3.randomUUID().slice(0, 10)}`,
        direction: "outbound",
        body: replyBodyText.reply,
        messageType: "text",
        timestamp: outboundIso,
        status: sendResult.ok ? "sent" : "failed",
        matchedIntent: replyBodyText.intent,
        errorMessage: sendResult.error,
        simulated: false
      });
      if (sendResult.ok) {
        repliesSent += 1;
        store.recordEvent(
          "message_out",
          `Auto-replied (${replyBodyText.intent}) to +${incoming.from}`,
          sendResult.httpStatus,
          false
        );
      } else {
        store.recordEvent(
          "error",
          `Failed auto-reply to +${incoming.from}: ${sendResult.error || "Unknown error"}`,
          sendResult.httpStatus,
          false
        );
      }
    } else {
      store.appendMessage({
        phoneNumber: incoming.from,
        contactName: incoming.contactName,
        waMessageId: `sim_out_${crypto3.randomUUID().slice(0, 10)}`,
        direction: "outbound",
        body: replyBodyText.reply,
        messageType: "text",
        timestamp: outboundIso,
        status: "delivered",
        matchedIntent: replyBodyText.intent,
        simulated: true
      });
      repliesSent += 1;
      store.recordEvent(
        "message_out",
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
      "status",
      `${detail} for +${statusEvent.recipientId || "unknown"}${statusEvent.errorMessage ? ` (${statusEvent.errorMessage})` : ""}`,
      200,
      options.simulated
    );
  }
  return {
    processedMessages,
    processedStatuses,
    repliesSent,
    lastReplyText,
    lastIntent
  };
}
app.get("/health", (req, res) => {
  const meta = readMetaConfig();
  const { publicWebhookUrl } = getPublicUrls(req);
  res.status(200).json({
    status: "ok",
    service: "WISDOM BOT",
    botOnline: store.getConfig().botOnline,
    whatsappApiConfigured: isMetaApiConfigured(meta),
    webhookVerifyTokenConfigured: Boolean(meta.verifyToken),
    signatureVerificationEnabled: Boolean(meta.appSecret),
    webhookUrl: publicWebhookUrl,
    uptimeSeconds: Math.floor(process.uptime()),
    timestamp: (/* @__PURE__ */ new Date()).toISOString()
  });
});
app.get("/webhook", (req, res) => {
  const meta = readMetaConfig();
  const result = validateWebhookVerifyParams(
    req.query["hub.mode"],
    req.query["hub.verify_token"],
    req.query["hub.challenge"],
    meta.verifyToken
  );
  if (result.ok) {
    store.recordWebhookVerified();
    store.recordEvent("verify_ok", "Meta webhook verification challenge succeeded.", 200);
    console.log("[webhook] Verification challenge succeeded.");
    res.status(200).type("text/plain").send(result.body);
    return;
  }
  store.recordEvent("verify_fail", `Webhook verification rejected (HTTP ${result.status}).`, result.status);
  console.warn(`[webhook] Verification failed (HTTP ${result.status}).`);
  res.status(result.status).type("text/plain").send(result.body);
});
app.post("/webhook", async (req, res) => {
  const meta = readMetaConfig();
  const signature = req.headers["x-hub-signature-256"];
  const signatureValue = typeof signature === "string" ? signature : void 0;
  if (meta.appSecret) {
    const valid = verifyMetaWebhookSignature(req.rawBody, signatureValue, meta.appSecret);
    if (!valid) {
      store.recordEvent("signature_fail", "Rejected webhook POST: invalid X-Hub-Signature-256 signature.", 401);
      console.warn("[webhook] Invalid X-Hub-Signature-256 signature.");
      res.status(401).json({ error: "Invalid webhook signature." });
      return;
    }
  } else {
    console.warn("[webhook] META_APP_SECRET not set; skipping HMAC signature check.");
  }
  store.recordWebhookReceived();
  res.status(200).json({ received: true });
  try {
    await processWebhookPayload(req.body, {
      simulated: false,
      sendViaMeta: true
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unexpected webhook processing error.";
    store.recordEvent("error", `Webhook processing error: ${msg}`, 500);
    console.error("[webhook] Processing error:", err);
  }
});
app.get("/api/auth/status", (req, res) => {
  const authSource = store.getAuthSource();
  const token = extractBearerToken(req.headers.authorization);
  res.json({
    authSource,
    setupRequired: authSource === "unconfigured",
    authenticated: sessions.validate(token)
  });
});
app.post("/api/auth/claim", (req, res) => {
  try {
    const password = String(req.body?.password || "");
    store.claimAdminPassword(password);
    const token = sessions.create();
    res.status(201).json({ token, authenticated: true });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Could not set admin password." });
  }
});
app.post("/api/auth/login", (req, res) => {
  const authSource = store.getAuthSource();
  if (authSource === "unconfigured") {
    res.status(409).json({ error: "First-time admin setup is required before signing in." });
    return;
  }
  const password = String(req.body?.password || "");
  if (!store.verifyAdminPassword(password)) {
    res.status(401).json({ error: "Invalid admin password." });
    return;
  }
  const token = sessions.create();
  res.json({ token, authenticated: true });
});
app.post("/api/auth/logout", (req, res) => {
  sessions.revoke(extractBearerToken(req.headers.authorization));
  res.json({ ok: true });
});
app.get("/api/dashboard", requireAdminAuth, (req, res) => {
  const payload = {
    metrics: store.getMetrics(),
    botOnline: store.getConfig().botOnline,
    config: store.getConfig(),
    connection: buildConnectionStatus(req),
    recentConversations: store.listConversations().slice(0, 8),
    recentEvents: store.listEvents(12)
  };
  res.json(payload);
});
app.get("/api/conversations", requireAdminAuth, (req, res) => {
  const search = typeof req.query.search === "string" ? req.query.search : "";
  res.json({ conversations: store.listConversations(search) });
});
app.get("/api/conversations/:conversationId", requireAdminAuth, (req, res) => {
  const detail = store.getConversationDetail(req.params.conversationId);
  if (!detail) {
    res.status(404).json({ error: "Conversation not found." });
    return;
  }
  res.json(detail);
});
app.delete("/api/conversations/:conversationId", requireAdminAuth, (req, res) => {
  const deleted = store.deleteConversation(req.params.conversationId);
  if (!deleted) {
    res.status(404).json({ error: "Conversation not found." });
    return;
  }
  res.json({ ok: true });
});
app.post("/api/messages/send", requireAdminAuth, async (req, res) => {
  const rawTo = String(req.body?.to || "").trim();
  const body = String(req.body?.body || "").trim();
  if (!isValidWhatsAppPhone(rawTo)) {
    res.status(400).json({ error: "Enter a valid WhatsApp phone number including country code." });
    return;
  }
  if (!body) {
    res.status(400).json({ error: "Message text cannot be empty." });
    return;
  }
  const to = normalizePhoneNumber(rawTo);
  const result = await sendWhatsAppTextMessage(to, body);
  const saved = store.appendMessage({
    phoneNumber: to,
    waMessageId: result.waMessageId || `local_${crypto3.randomUUID().slice(0, 10)}`,
    direction: "outbound",
    body,
    messageType: "text",
    status: result.ok ? "sent" : "failed",
    matchedIntent: "manual",
    errorMessage: result.error,
    simulated: false
  });
  if (!result.ok) {
    store.recordEvent("error", `Manual send failed to +${to}: ${result.error || "Error"}`, result.httpStatus);
    res.status(result.httpStatus >= 400 ? result.httpStatus : 502).json({
      error: result.error || "Failed to send WhatsApp message.",
      message: saved
    });
    return;
  }
  store.recordEvent("message_out", `Manual reply sent to +${to}`, result.httpStatus);
  res.status(201).json({ message: saved });
});
app.get("/api/settings", requireAdminAuth, (req, res) => {
  res.json({
    config: store.getConfig(),
    connection: buildConnectionStatus(req)
  });
});
app.put("/api/settings", requireAdminAuth, (req, res) => {
  const updated = store.updateConfig(req.body || {});
  res.json({
    config: updated,
    connection: buildConnectionStatus(req)
  });
});
app.post("/api/settings/test-connection", requireAdminAuth, async (req, res) => {
  const result = await verifyMetaApiConnection();
  store.recordApiCheck(result);
  res.json({
    result,
    connection: buildConnectionStatus(req)
  });
});
app.post("/api/webhook/simulate", requireAdminAuth, async (req, res) => {
  const rawFrom = String(req.body?.from || "15550199999").trim();
  const contactName = String(req.body?.contactName || "Test Customer").trim().slice(0, 80);
  const text = String(req.body?.text || "").trim();
  if (!isValidWhatsAppPhone(rawFrom)) {
    res.status(400).json({ error: "Enter a valid test phone number (digits with country code)." });
    return;
  }
  if (!text) {
    res.status(400).json({ error: "Enter a message to test." });
    return;
  }
  const from = normalizePhoneNumber(rawFrom);
  const waMessageId = `sim_in_${crypto3.randomUUID().slice(0, 12)}`;
  const metaPayload = {
    object: "whatsapp_business_account",
    entry: [
      {
        id: "0",
        changes: [
          {
            field: "messages",
            value: {
              messaging_product: "whatsapp",
              metadata: { display_phone_number: "15550000000", phone_number_id: "0" },
              contacts: [{ profile: { name: contactName || "Test Customer" }, wa_id: from }],
              messages: [
                {
                  from,
                  id: waMessageId,
                  timestamp: String(Math.floor(Date.now() / 1e3)),
                  type: "text",
                  text: { body: text }
                }
              ]
            }
          }
        ]
      }
    ]
  };
  const outcome = await processWebhookPayload(metaPayload, {
    simulated: true,
    sendViaMeta: false
  });
  res.status(200).json({
    ok: true,
    conversationId: `conv_${from}`,
    ...outcome,
    payload: metaPayload
  });
});
app.get("/api/events", requireAdminAuth, (req, res) => {
  const limit = Number(req.query.limit || 60);
  res.json({ events: store.listEvents(Number.isFinite(limit) ? limit : 60) });
});
app.delete("/api/events", requireAdminAuth, (_req, res) => {
  store.clearEvents();
  res.json({ ok: true });
});
async function boot() {
  const server = http.createServer(app);
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path2.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (req, res) => {
      if (req.path.startsWith("/api/")) {
        res.status(404).json({ error: "API route not found." });
        return;
      }
      res.sendFile(path2.join(distDir, "index.html"));
    });
  }
  server.listen(PORT, "0.0.0.0", () => {
    const meta = readMetaConfig();
    console.log(`WISDOM BOT listening on http://0.0.0.0:${PORT}`);
    console.log(
      `[config] API configured: ${isMetaApiConfigured(meta)} | Verify token set: ${Boolean(meta.verifyToken)} | App secret set: ${Boolean(meta.appSecret)}`
    );
  });
  const shutdown = () => {
    server.close(() => process.exit(0));
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}
boot().catch((err) => {
  console.error("Failed to start WISDOM BOT server:", err);
  process.exit(1);
});
