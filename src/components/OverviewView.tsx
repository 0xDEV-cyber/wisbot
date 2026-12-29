import { useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  Power,
  RefreshCw,
} from 'lucide-react';
import type { DashboardPayload } from '../../shared/wisdom-types';
import { formatRelativeTime } from '../utils/api';

interface OverviewViewProps {
  data: DashboardPayload;
  onToggleBot: (online: boolean) => Promise<void>;
  onTestConnection: () => Promise<void>;
  onOpenConversation: (conversationId: string) => void;
  onNavigate: (tab: 'conversations' | 'replies' | 'webhook' | 'setup') => void;
  testingConnection: boolean;
  togglingBot: boolean;
}

export function OverviewView({
  data,
  onToggleBot,
  onTestConnection,
  onOpenConversation,
  onNavigate,
  testingConnection,
  togglingBot,
}: OverviewViewProps) {
  const [copiedUrl, setCopiedUrl] = useState(false);

  const handleCopyWebhook = async () => {
    try {
      await navigator.clipboard.writeText(data.connection.publicWebhookUrl);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  const maxBar = Math.max(
    1,
    ...data.metrics.dailyVolume.map((b) => Math.max(b.received, b.sent))
  );

  const webhookLabel =
    data.connection.webhookStatus === 'connected'
      ? 'Connected'
      : data.connection.webhookStatus === 'ready'
        ? 'Ready for verification'
        : 'Needs verify token';

  const webhookColor =
    data.connection.webhookStatus === 'connected'
      ? 'text-emerald-700'
      : data.connection.webhookStatus === 'ready'
        ? 'text-blue-700'
        : 'text-amber-700';

  const apiLabel = data.connection.whatsappApiVerified
    ? 'Connected'
    : data.connection.whatsappApiConfigured
      ? 'Credentials set'
      : 'Not configured';

  const apiColor = data.connection.whatsappApiVerified
    ? 'text-emerald-700'
    : data.connection.whatsappApiConfigured
      ? 'text-blue-700'
      : 'text-amber-700';

  return (
    <div className="space-y-6">
      {/* KPI Metrics Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-sm font-medium text-slate-500">Messages received</div>
          <div className="mt-2 font-display text-3xl font-semibold text-slate-900 tabular-nums">
            {data.metrics.totalReceived.toLocaleString()}
          </div>
          <div className="mt-2 text-xs text-slate-500 tabular-nums">
            {data.metrics.conversationCount} active conversation{data.metrics.conversationCount === 1 ? '' : 's'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-sm font-medium text-slate-500">Messages sent</div>
          <div className="mt-2 font-display text-3xl font-semibold text-slate-900 tabular-nums">
            {data.metrics.totalSent.toLocaleString()}
          </div>
          <div className="mt-2 text-xs text-slate-500 tabular-nums">
            {data.metrics.deliveredCount} delivered · {data.metrics.readCount} read
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium text-slate-500">Bot status</span>
            <button
              type="button"
              disabled={togglingBot}
              onClick={() => onToggleBot(!data.botOnline)}
              aria-label={data.botOnline ? 'Turn bot offline' : 'Turn bot online'}
              className={`inline-flex items-center gap-1.5 text-xs font-medium px-2.5 py-1 rounded-md border transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 ${
                data.botOnline
                  ? 'border-slate-200 text-slate-700 hover:bg-slate-50'
                  : 'border-blue-600 bg-blue-600 text-white hover:bg-blue-700'
              }`}
            >
              <Power className="w-3.5 h-3.5" />
              {data.botOnline ? 'Pause' : 'Go online'}
            </button>
          </div>
          <div
            className={`mt-2 font-display text-2xl font-semibold ${
              data.botOnline ? 'text-emerald-700' : 'text-amber-700'
            }`}
          >
            {data.botOnline ? 'Online' : 'Offline'}
          </div>
          <div className="mt-2 text-xs text-slate-500">
            {data.botOnline ? 'Auto-replies active' : 'Replies paused'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-sm font-medium text-slate-500">WhatsApp API</div>
          <div className={`mt-2 font-display text-2xl font-semibold ${apiColor}`}>
            {apiLabel}
          </div>
          <div className="mt-2 text-xs text-slate-500 truncate">
            {data.connection.verifiedDisplayPhone ||
              (data.connection.whatsappApiConfigured
                ? `Graph ${data.connection.graphApiVersion}`
                : 'Add Meta credentials in env')}
          </div>
        </div>
      </div>

      {/* Callback URL Banner */}
      <div className="bg-[#0A1628] text-white rounded-xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="text-xs font-medium text-blue-200">Public webhook callback URL</div>
          <div className="mt-1.5 font-mono text-xs sm:text-sm md:text-[15px] text-white break-all leading-relaxed">
            {data.connection.publicWebhookUrl}
          </div>
          <div className="mt-2 text-xs text-slate-300">
            GET verification · POST incoming messages &amp; status updates · Health check at /health
          </div>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleCopyWebhook}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0"
          >
            {copiedUrl ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            {copiedUrl ? 'Copied' : 'Copy URL'}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('webhook')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-white/20 hover:bg-white/10 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0"
          >
            Test webhook
          </button>
        </div>
      </div>

      {/* Volume Chart + Connection Status */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 flex flex-col">
          <div className="flex items-center justify-between gap-4 mb-6">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Message volume
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">Last 7 days · UTC</p>
            </div>
            <div className="flex items-center gap-4 text-xs text-slate-600 shrink-0">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#0A1628]" aria-hidden="true" />
                Received
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#2563EB]" aria-hidden="true" />
                Sent
              </span>
            </div>
          </div>

          <div className="flex-1 min-h-[210px] flex items-end gap-3 pt-4">
            {data.metrics.dailyVolume.map((bucket) => {
              const recvHeight = Math.round((bucket.received / maxBar) * 100);
              const sentHeight = Math.round((bucket.sent / maxBar) * 100);
              const totalDay = bucket.received + bucket.sent;
              return (
                <div key={bucket.date} className="flex-1 flex flex-col items-center gap-2 h-full justify-end">
                  <div className="text-[11px] font-medium text-slate-500 tabular-nums h-4">
                    {totalDay > 0 ? totalDay : ''}
                  </div>
                  <div className="w-full flex items-end justify-center gap-1.5 h-[156px] border-b border-slate-100 pb-0">
                    <div
                      title={`${bucket.label}: ${bucket.received} received`}
                      className="w-3 sm:w-4 bg-[#0A1628] rounded-t-sm transition-all"
                      style={{ height: bucket.received > 0 ? `${Math.max(recvHeight, 6)}%` : '2px', opacity: bucket.received > 0 ? 1 : 0.15 }}
                    />
                    <div
                      title={`${bucket.label}: ${bucket.sent} sent`}
                      className="w-3 sm:w-4 bg-[#2563EB] rounded-t-sm transition-all"
                      style={{ height: bucket.sent > 0 ? `${Math.max(sentHeight, 6)}%` : '2px', opacity: bucket.sent > 0 ? 1 : 0.15 }}
                    />
                  </div>
                  <span className="text-[11px] text-slate-500 tabular-nums whitespace-nowrap">
                    {bucket.label}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Connection status
            </h2>
            <button
              type="button"
              disabled={testingConnection}
              onClick={onTestConnection}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${testingConnection ? 'animate-spin' : ''}`} />
              {testingConnection ? 'Checking...' : 'Check API'}
            </button>
          </div>

          <dl className="divide-y divide-slate-100 text-sm flex-1">
            <div className="py-3 flex items-center justify-between gap-4">
              <dt className="text-slate-600">Webhook status</dt>
              <dd className={`font-medium ${webhookColor}`}>{webhookLabel}</dd>
            </div>
            <div className="py-3 flex items-center justify-between gap-4">
              <dt className="text-slate-600">WhatsApp Cloud API</dt>
              <dd className={`font-medium ${apiColor}`}>{apiLabel}</dd>
            </div>
            <div className="py-3 flex items-center justify-between gap-4">
              <dt className="text-slate-600">Verify token</dt>
              <dd className="font-medium text-slate-800">
                {data.connection.verifyTokenConfigured ? 'Configured' : 'Missing'}
              </dd>
            </div>
            <div className="py-3 flex items-center justify-between gap-4">
              <dt className="text-slate-600">Signature check</dt>
              <dd className="font-medium text-slate-800">
                {data.connection.appSecretConfigured ? 'Enabled (HMAC)' : 'Optional (unset)'}
              </dd>
            </div>
            <div className="py-3 flex items-center justify-between gap-4">
              <dt className="text-slate-600">Last webhook event</dt>
              <dd className="text-slate-700 tabular-nums">
                {formatRelativeTime(data.connection.lastWebhookAt)}
              </dd>
            </div>
            <div className="py-3 flex items-center justify-between gap-4">
              <dt className="text-slate-600">Failed deliveries</dt>
              <dd className={`font-medium tabular-nums ${data.metrics.failedCount > 0 ? 'text-red-700' : 'text-slate-800'}`}>
                {data.metrics.failedCount}
              </dd>
            </div>
          </dl>

          {data.connection.whatsappApiLastError && (
            <div className="mt-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {data.connection.whatsappApiLastError}
            </div>
          )}
        </div>
      </div>

      {/* Recent Conversations */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-4">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Recent conversations
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('conversations')}
            className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap shrink-0"
          >
            View all
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {data.recentConversations.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-900">No conversations recorded yet</p>
            <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
              Incoming WhatsApp messages sent to your webhook will appear here automatically. You can also send a test message to verify your automated replies.
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate('webhook')}
                className="px-4 py-2 rounded-lg bg-[#0A1628] hover:bg-[#11223D] text-white text-sm font-medium transition-colors whitespace-nowrap"
              >
                Send test message
              </button>
              <button
                type="button"
                onClick={() => onNavigate('setup')}
                className="px-4 py-2 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-700 text-sm font-medium transition-colors whitespace-nowrap"
              >
                Open Meta setup guide
              </button>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="border-b border-slate-100 text-xs font-medium text-slate-500">
                  <th className="px-6 py-3">Contact</th>
                  <th className="px-6 py-3">Last message</th>
                  <th className="px-6 py-3">Status</th>
                  <th className="px-6 py-3 text-right">Messages</th>
                  <th className="px-6 py-3 text-right">Updated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.recentConversations.map((conv) => (
                  <tr
                    key={conv.id}
                    onClick={() => onOpenConversation(conv.id)}
                    className="hover:bg-slate-50 cursor-pointer transition-colors"
                  >
                    <td className="px-6 py-3.5 whitespace-nowrap">
                      <div className="font-medium text-slate-900">{conv.contactName}</div>
                      <div className="text-xs text-slate-500 tabular-nums">+{conv.phoneNumber}</div>
                    </td>
                    <td className="px-6 py-3.5 max-w-md">
                      <div className="text-slate-700 truncate">
                        {conv.lastMessageDirection === 'outbound' ? 'Bot: ' : ''}
                        {conv.lastMessageBody}
                      </div>
                    </td>
                    <td className="px-6 py-3.5 whitespace-nowrap text-xs font-medium capitalize">
                      <span
                        className={
                          conv.lastMessageStatus === 'failed'
                            ? 'text-red-700'
                            : conv.lastMessageStatus === 'read' || conv.lastMessageStatus === 'delivered'
                              ? 'text-emerald-700'
                              : 'text-slate-600'
                        }
                      >
                        {conv.lastMessageStatus}
                      </span>
                    </td>
                    <td className="px-6 py-3.5 text-right tabular-nums text-slate-700">
                      {conv.totalCount}
                    </td>
                    <td className="px-6 py-3.5 text-right tabular-nums text-slate-500 whitespace-nowrap">
                      {formatRelativeTime(conv.lastMessageAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
