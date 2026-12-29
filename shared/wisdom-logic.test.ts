import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_BOT_CONFIG,
  buildPublicBaseUrl,
  computeDashboardMetrics,
  matchReplyRule,
  normalizePhoneNumber,
  parseMetaWebhookPayload,
  shouldUpgradeMessageStatus,
  validateWebhookVerifyParams,
} from './wisdom-logic';
import type { ChatMessage, ConversationSummary } from './wisdom-types';

test('matchReplyRule handles built-in intents accurately', () => {
  assert.equal(matchReplyRule('Hello!', DEFAULT_BOT_CONFIG).intent, 'greeting');
  assert.equal(matchReplyRule('hi there', DEFAULT_BOT_CONFIG).intent, 'greeting');
  assert.equal(matchReplyRule('/help', DEFAULT_BOT_CONFIG).intent, 'help');
  assert.equal(matchReplyRule('What can you do?', DEFAULT_BOT_CONFIG).intent, 'help');
  assert.equal(matchReplyRule('about', DEFAULT_BOT_CONFIG).intent, 'about');
  assert.equal(matchReplyRule('contact us', DEFAULT_BOT_CONFIG).intent, 'contact');
  assert.equal(matchReplyRule('asdfghjkl', DEFAULT_BOT_CONFIG).intent, 'unknown');
  assert.match(matchReplyRule('contact', DEFAULT_BOT_CONFIG).reply, /support@wisdombot\.app/);
});

test('matchReplyRule prioritizes enabled custom keyword rules', () => {
  const customConfig = {
    ...DEFAULT_BOT_CONFIG,
    customRules: [
      {
        id: 'rule-1',
        label: 'Pricing',
        triggers: ['pricing', 'cost'],
        reply: 'Plans start at $29/month.',
        enabled: true,
      },
      {
        id: 'rule-2',
        label: 'Disabled',
        triggers: ['hello'],
        reply: 'Should not fire',
        enabled: false,
      },
    ],
  };

  const pricing = matchReplyRule('Can you share pricing?', customConfig);
  assert.equal(pricing.intent, 'custom:Pricing');
  assert.equal(pricing.reply, 'Plans start at $29/month.');

  const greeting = matchReplyRule('hello', customConfig);
  assert.equal(greeting.intent, 'greeting');
});

test('validateWebhookVerifyParams checks mode, token, and missing env', () => {
  const ok = validateWebhookVerifyParams('subscribe', 'my-token', '12345', 'my-token');
  assert.deepEqual(ok, { ok: true, status: 200, body: '12345' });

  const bad = validateWebhookVerifyParams('subscribe', 'wrong', '12345', 'my-token');
  assert.equal(bad.ok, false);
  assert.equal(bad.status, 403);

  const missing = validateWebhookVerifyParams('subscribe', 'my-token', '12345', '');
  assert.equal(missing.ok, false);
  assert.equal(missing.status, 503);
});

test('parseMetaWebhookPayload extracts incoming messages and status updates', () => {
  const payload = {
    object: 'whatsapp_business_account',
    entry: [
      {
        changes: [
          {
            field: 'messages',
            value: {
              contacts: [{ wa_id: '15551234567', profile: { name: 'Amara Osei' } }],
              messages: [
                {
                  from: '15551234567',
                  id: 'wamid.inbound1',
                  timestamp: '1700000000',
                  type: 'text',
                  text: { body: 'Hello Wisdom Bot' },
                },
              ],
              statuses: [
                {
                  id: 'wamid.outbound1',
                  recipient_id: '15551234567',
                  status: 'read',
                  timestamp: '1700000010',
                },
              ],
            },
          },
        ],
      },
    ],
  };

  const parsed = parseMetaWebhookPayload(payload);
  assert.equal(parsed.messages.length, 1);
  assert.equal(parsed.messages[0].contactName, 'Amara Osei');
  assert.equal(parsed.messages[0].textBody, 'Hello Wisdom Bot');
  assert.equal(parsed.statuses.length, 1);
  assert.equal(parsed.statuses[0].status, 'read');
  assert.equal(parsed.statuses[0].waMessageId, 'wamid.outbound1');
});

test('shouldUpgradeMessageStatus enforces monotonic progression', () => {
  assert.equal(shouldUpgradeMessageStatus('sent', 'delivered'), true);
  assert.equal(shouldUpgradeMessageStatus('delivered', 'read'), true);
  assert.equal(shouldUpgradeMessageStatus('read', 'delivered'), false);
  assert.equal(shouldUpgradeMessageStatus('sent', 'failed'), true);
  assert.equal(shouldUpgradeMessageStatus('read', 'failed'), false);
});

test('normalizePhoneNumber and buildPublicBaseUrl behave safely', () => {
  assert.equal(normalizePhoneNumber('+1 (555) 234-5678'), '15552345678');
  assert.equal(
    buildPublicBaseUrl('https://wisdom.example.com/', 'http', 'localhost:3000'),
    'https://wisdom.example.com'
  );
  assert.equal(buildPublicBaseUrl('', 'https', 'bot.run.app'), 'https://bot.run.app');
  assert.equal(buildPublicBaseUrl('', 'http', 'localhost:3000'), 'http://localhost:3000');
});

test('computeDashboardMetrics aggregates totals and 7-day buckets', () => {
  const now = new Date('2026-06-10T12:00:00.000Z');
  const messages: ChatMessage[] = [
    {
      id: '1',
      conversationId: 'c1',
      waMessageId: 'w1',
      phoneNumber: '15551112222',
      direction: 'inbound',
      body: 'hi',
      messageType: 'text',
      timestamp: '2026-06-10T09:00:00.000Z',
      status: 'received',
    },
    {
      id: '2',
      conversationId: 'c1',
      waMessageId: 'w2',
      phoneNumber: '15551112222',
      direction: 'outbound',
      body: 'Welcome!',
      messageType: 'text',
      timestamp: '2026-06-10T09:00:01.000Z',
      status: 'read',
    },
  ];
  const conversations: ConversationSummary[] = [
    {
      id: 'c1',
      phoneNumber: '15551112222',
      contactName: 'Test User',
      lastMessageBody: 'Welcome!',
      lastMessageDirection: 'outbound',
      lastMessageAt: '2026-06-10T09:00:01.000Z',
      lastMessageStatus: 'read',
      inboundCount: 1,
      outboundCount: 1,
      totalCount: 2,
    },
  ];

  const metrics = computeDashboardMetrics(messages, conversations, now);
  assert.equal(metrics.totalReceived, 1);
  assert.equal(metrics.totalSent, 1);
  assert.equal(metrics.readCount, 1);
  assert.equal(metrics.deliveredCount, 1);
  assert.equal(metrics.dailyVolume.length, 7);
  assert.equal(metrics.dailyVolume[6].received, 1);
  assert.equal(metrics.dailyVolume[6].sent, 1);
});
