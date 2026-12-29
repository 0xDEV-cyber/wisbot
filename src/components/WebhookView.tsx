import { useState } from 'react';
import { Activity, Check, Copy, Play, Trash2 } from 'lucide-react';
import type { ConnectionStatus, WebhookEventLog } from '../../shared/wisdom-types';
import { api, formatRelativeTime } from '../utils/api';

interface WebhookViewProps {
  connection: ConnectionStatus;
  events: WebhookEventLog[];
  onRefresh: () => Promise<void>;
  onOpenConversation: (conversationId: string) => void;
  onNotify: (kind: 'success' | 'error', text: string) => void;
}

export function WebhookView({
  connection,
  events,
  onRefresh,
  onOpenConversation,
  onNotify,
}: WebhookViewProps) {
  const [copiedField, setCopiedField] = useState<'webhook' | 'health' | null>(null);
  const [healthOutput, setHealthOutput] = useState<string | null>(null);
  const [checkingHealth, setCheckingHealth] = useState(false);

  const [simPhone, setSimPhone] = useState('15550199999');
  const [simName, setSimName] = useState('Sample Customer');
  const [simText, setSimText] = useState('Hello');
  const [simulating, setSimulating] = useState(false);
  const [lastResult, setLastResult] = useState<{
    conversationId: string;
    intent: string | null;
    reply: string | null;
  } | null>(null);

  const copyText = async (value: string, field: 'webhook' | 'health') => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      window.setTimeout(() => setCopiedField(null), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleCheckHealth = async () => {
    setCheckingHealth(true);
    try {
      const res = await api.checkHealth();
      setHealthOutput(JSON.stringify(res, null, 2));
      onNotify('success', 'Health endpoint responded with HTTP 200.');
    } catch (err) {
      setHealthOutput(null);
      onNotify('error', err instanceof Error ? err.message : 'Health check failed.');
    } finally {
      setCheckingHealth(false);
    }
  };

  const handleSimulate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSimulating(true);
    try {
      const res = await api.simulateIncoming({
        from: simPhone,
        contactName: simName,
        text: simText,
      });
      setLastResult({
        conversationId: res.conversationId,
        intent: res.lastIntent,
        reply: res.lastReplyText,
      });
      onNotify('success', 'Test webhook message processed and recorded.');
      await onRefresh();
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Test simulation failed.');
    } finally {
      setSimulating(false);
    }
  };

  const handleClearEvents = async () => {
    try {
      await api.clearEvents();
      await onRefresh();
      onNotify('success', 'Webhook event log cleared.');
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Failed to clear logs.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Endpoints Card */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-900">
            Webhook endpoints
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Enter the callback URL below in your Meta Developer Dashboard under WhatsApp &rarr; Configuration.
          </p>
        </div>

        <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
          <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-medium text-slate-500">
                GET &amp; POST · Meta Webhook Callback URL
              </div>
              <div className="font-mono text-sm text-slate-900 break-all mt-1">
                {connection.publicWebhookUrl}
              </div>
            </div>
            <button
              type="button"
              onClick={() => copyText(connection.publicWebhookUrl, 'webhook')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0A1628] hover:bg-[#11223D] text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0"
            >
              {copiedField === 'webhook' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedField === 'webhook' ? 'Copied' : 'Copy URL'}
            </button>
          </div>

          <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-medium text-slate-500">
                GET · Public Health Check Endpoint
              </div>
              <div className="font-mono text-sm text-slate-900 break-all mt-1">
                {connection.healthUrl}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleCheckHealth}
                disabled={checkingHealth}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-medium transition-colors whitespace-nowrap"
              >
                <Activity className="w-3.5 h-3.5" />
                {checkingHealth ? 'Checking...' : 'Check /health'}
              </button>
              <button
                type="button"
                onClick={() => copyText(connection.healthUrl, 'health')}
                aria-label="Copy health endpoint URL"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-medium transition-colors"
              >
                {copiedField === 'health' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>
        </div>

        {healthOutput && (
          <pre className="rounded-lg bg-[#0A1628] text-blue-100 p-4 text-xs font-mono overflow-x-auto">
            {healthOutput}
          </pre>
        )}
      </div>

      {/* Incoming Webhook Test Simulator */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div>
          <h3 className="font-display text-base font-semibold text-slate-900">
            Test incoming webhook message
          </h3>
          <p className="text-sm text-slate-500 mt-0.5">
            Run a realistic Meta webhook payload through the live reply engine without sending a billable WhatsApp message.
          </p>
        </div>

        <form onSubmit={handleSimulate} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label htmlFor="sim-phone" className="block text-sm font-medium text-slate-700 mb-1.5">
                Sender phone number
              </label>
              <input
                id="sim-phone"
                type="text"
                value={simPhone}
                onChange={(e) => setSimPhone(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-600/25 focus:border-blue-600"
              />
            </div>
            <div>
              <label htmlFor="sim-name" className="block text-sm font-medium text-slate-700 mb-1.5">
                Profile name
              </label>
              <input
                id="sim-name"
                type="text"
                value={simName}
                onChange={(e) => setSimName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/25 focus:border-blue-600"
              />
            </div>
            <div>
              <label htmlFor="sim-text" className="block text-sm font-medium text-slate-700 mb-1.5">
                Incoming text
              </label>
              <input
                id="sim-text"
                type="text"
                value={simText}
                onChange={(e) => setSimText(e.target.value)}
                placeholder="Try: Hello, Help, About, Contact"
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/25 focus:border-blue-600"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {['Hello', 'Help', 'About', 'Contact', 'Random question'].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setSimText(preset)}
                className="px-3 py-1.5 rounded-md border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700 transition-colors"
              >
                {preset}
              </button>
            ))}
          </div>

          <button
            type="submit"
            disabled={simulating || !simText.trim()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors whitespace-nowrap disabled:opacity-60"
          >
            <Play className="w-4 h-4" />
            {simulating ? 'Processing...' : 'Send test webhook'}
          </button>
        </form>

        {lastResult && (
          <div className="rounded-lg bg-slate-50 border border-slate-200 p-4 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-700">
                Matched intent: <strong className="text-slate-900">{lastResult.intent || 'None (bot offline)'}</strong>
              </span>
              <button
                type="button"
                onClick={() => onOpenConversation(lastResult.conversationId)}
                className="text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap"
              >
                Open conversation
              </button>
            </div>
            {lastResult.reply && (
              <p className="text-sm text-slate-800 whitespace-pre-wrap">{lastResult.reply}</p>
            )}
          </div>
        )}
      </div>

      {/* Event Logs */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-4">
          <h3 className="font-display text-base font-semibold text-slate-900">
            Recent webhook activity
          </h3>
          {events.length > 0 && (
            <button
              type="button"
              onClick={handleClearEvents}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-red-700 whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear log
            </button>
          )}
        </div>

        {events.length === 0 ? (
          <div className="px-6 py-10 text-center text-sm text-slate-500">
            No webhook requests recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="border-b border-slate-100 text-xs font-medium text-slate-500">
                  <th className="px-6 py-3">Event</th>
                  <th className="px-6 py-3">Summary</th>
                  <th className="px-6 py-3">HTTP</th>
                  <th className="px-6 py-3 text-right">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {events.map((evt) => (
                  <tr key={evt.id} className="hover:bg-slate-50">
                    <td className="px-6 py-3 whitespace-nowrap font-mono text-xs text-slate-700">
                      {evt.kind}
                    </td>
                    <td className="px-6 py-3 text-slate-800">{evt.summary}</td>
                    <td
                      className={`px-6 py-3 whitespace-nowrap tabular-nums text-xs font-medium ${
                        (evt.httpStatus || 200) >= 400 ? 'text-red-700' : 'text-emerald-700'
                      }`}
                    >
                      {evt.httpStatus || '—'}
                    </td>
                    <td className="px-6 py-3 text-right whitespace-nowrap tabular-nums text-xs text-slate-500">
                      {formatRelativeTime(evt.timestamp)}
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
