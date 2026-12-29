import { useState } from 'react';
import { Plus, Save, Trash2 } from 'lucide-react';
import type { BotConfig, CustomReplyRule } from '../../shared/wisdom-types';

interface RepliesViewProps {
  config: BotConfig;
  onSave: (next: Partial<BotConfig>) => Promise<void>;
  saving: boolean;
}

export function RepliesView({ config, onSave, saving }: RepliesViewProps) {
  const [draft, setDraft] = useState<BotConfig>(() => structuredClone(config));
  const [newLabel, setNewLabel] = useState('');
  const [newTriggers, setNewTriggers] = useState('');
  const [newReply, setNewReply] = useState('');
  const [ruleError, setRuleError] = useState<string | null>(null);

  const handleBuiltInChange = (key: keyof BotConfig['replies'], value: string) => {
    setDraft((prev) => ({
      ...prev,
      replies: {
        ...prev.replies,
        [key]: value,
      },
    }));
  };

  const handleAddRule = () => {
    setRuleError(null);
    const label = newLabel.trim();
    const triggers = newTriggers
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
    const reply = newReply.trim();

    if (!label) {
      setRuleError('Give the custom rule a short label.');
      return;
    }
    if (triggers.length === 0) {
      setRuleError('Add at least one trigger keyword (comma-separated).');
      return;
    }
    if (!reply) {
      setRuleError('Enter the automated reply message.');
      return;
    }

    const rule: CustomReplyRule = {
      id: `rule_${Date.now()}`,
      label,
      triggers,
      reply,
      enabled: true,
    };

    setDraft((prev) => ({
      ...prev,
      customRules: [...prev.customRules, rule],
    }));
    setNewLabel('');
    setNewTriggers('');
    setNewReply('');
  };

  const handleToggleRule = (id: string) => {
    setDraft((prev) => ({
      ...prev,
      customRules: prev.customRules.map((r) =>
        r.id === id ? { ...r, enabled: !r.enabled } : r
      ),
    }));
  };

  const handleDeleteRule = (id: string) => {
    setDraft((prev) => ({
      ...prev,
      customRules: prev.customRules.filter((r) => r.id !== id),
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSave(draft);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-900">
            Automated replies &amp; business profile
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Customize responses instantly. Placeholders supported: {'{business}'}, {'{email}'}, {'{phone}'}, {'{website}'}.
          </p>
        </div>
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-[#0A1628] hover:bg-[#11223D] text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
        >
          <Save className="w-4 h-4" />
          {saving ? 'Saving...' : 'Save changes'}
        </button>
      </div>

      {/* Business info & toggles */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <h3 className="font-display text-base font-semibold text-slate-900">
          Bot profile &amp; behavior
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="business-name" className="block text-sm font-medium text-slate-700 mb-1.5">
              Business name
            </label>
            <input
              id="business-name"
              type="text"
              value={draft.businessName}
              onChange={(e) => setDraft({ ...draft, businessName: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/25 focus:border-blue-600"
            />
          </div>
          <div>
            <label htmlFor="contact-email" className="block text-sm font-medium text-slate-700 mb-1.5">
              Contact email
            </label>
            <input
              id="contact-email"
              type="email"
              value={draft.contactEmail}
              onChange={(e) => setDraft({ ...draft, contactEmail: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/25 focus:border-blue-600"
            />
          </div>
          <div>
            <label htmlFor="contact-phone" className="block text-sm font-medium text-slate-700 mb-1.5">
              Contact phone
            </label>
            <input
              id="contact-phone"
              type="text"
              value={draft.contactPhone}
              onChange={(e) => setDraft({ ...draft, contactPhone: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/25 focus:border-blue-600"
            />
          </div>
          <div>
            <label htmlFor="website-url" className="block text-sm font-medium text-slate-700 mb-1.5">
              Website URL
            </label>
            <input
              id="website-url"
              type="text"
              value={draft.websiteUrl}
              onChange={(e) => setDraft({ ...draft, websiteUrl: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/25 focus:border-blue-600"
            />
          </div>
        </div>

        <div className="pt-3 border-t border-slate-100 flex flex-wrap gap-6">
          <label className="inline-flex items-center gap-2.5 text-sm text-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={draft.botOnline}
              onChange={(e) => setDraft({ ...draft, botOnline: e.target.checked })}
              className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
            />
            Bot online (send automated replies)
          </label>
          <label className="inline-flex items-center gap-2.5 text-sm text-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={draft.markAsRead}
              onChange={(e) => setDraft({ ...draft, markAsRead: e.target.checked })}
              className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
            />
            Mark incoming messages as read in WhatsApp
          </label>
        </div>
      </div>

      {/* Default Replies */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <h3 className="font-display text-base font-semibold text-slate-900">
          Built-in automated responses
        </h3>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div>
            <label htmlFor="reply-greeting" className="block text-sm font-medium text-slate-800 mb-1">
              Greeting
            </label>
            <p className="text-xs text-slate-500 mb-2">Triggers: hi, hello, hey, start, good morning</p>
            <textarea
              id="reply-greeting"
              rows={3}
              value={draft.replies.greeting}
              onChange={(e) => handleBuiltInChange('greeting', e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/25 focus:border-blue-600"
            />
          </div>

          <div>
            <label htmlFor="reply-about" className="block text-sm font-medium text-slate-800 mb-1">
              About
            </label>
            <p className="text-xs text-slate-500 mb-2">Triggers: about, who are you, what do you do</p>
            <textarea
              id="reply-about"
              rows={3}
              value={draft.replies.about}
              onChange={(e) => handleBuiltInChange('about', e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/25 focus:border-blue-600"
            />
          </div>

          <div>
            <label htmlFor="reply-help" className="block text-sm font-medium text-slate-800 mb-1">
              Help
            </label>
            <p className="text-xs text-slate-500 mb-2">Triggers: help, commands, menu, services</p>
            <textarea
              id="reply-help"
              rows={5}
              value={draft.replies.help}
              onChange={(e) => handleBuiltInChange('help', e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/25 focus:border-blue-600"
            />
          </div>

          <div>
            <label htmlFor="reply-contact" className="block text-sm font-medium text-slate-800 mb-1">
              Contact
            </label>
            <p className="text-xs text-slate-500 mb-2">Triggers: contact, email, phone, support, reach you</p>
            <textarea
              id="reply-contact"
              rows={5}
              value={draft.replies.contact}
              onChange={(e) => handleBuiltInChange('contact', e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/25 focus:border-blue-600"
            />
          </div>

          <div className="lg:col-span-2">
            <label htmlFor="reply-unknown" className="block text-sm font-medium text-slate-800 mb-1">
              Unknown message fallback
            </label>
            <p className="text-xs text-slate-500 mb-2">Sent when no built-in or custom keyword rule matches</p>
            <textarea
              id="reply-unknown"
              rows={2}
              value={draft.replies.unknown}
              onChange={(e) => handleBuiltInChange('unknown', e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600/25 focus:border-blue-600"
            />
          </div>
        </div>
      </div>

      {/* Custom Keyword Rules */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div>
          <h3 className="font-display text-base font-semibold text-slate-900">
            Custom keyword rules
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Custom rules run before built-in commands. Click Save changes after adding or editing rules.
          </p>
        </div>

        {draft.customRules.length > 0 && (
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
            {draft.customRules.map((rule) => (
              <div
                key={rule.id}
                className="px-4 py-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-3 bg-white"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-3">
                    <span className="font-medium text-sm text-slate-900">{rule.label}</span>
                    <span className="text-xs text-slate-500">
                      Triggers: {rule.triggers.join(', ')}
                    </span>
                  </div>
                  <p className="text-sm text-slate-600 mt-1 whitespace-pre-wrap">{rule.reply}</p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={rule.enabled}
                      onChange={() => handleToggleRule(rule.id)}
                      className="w-3.5 h-3.5 rounded border-slate-300 text-blue-600"
                    />
                    {rule.enabled ? 'Enabled' : 'Paused'}
                  </label>
                  <button
                    type="button"
                    onClick={() => handleDeleteRule(rule.id)}
                    aria-label={`Remove rule ${rule.label}`}
                    className="p-1.5 rounded-md text-slate-500 hover:text-red-700 hover:bg-red-50 transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="pt-4 border-t border-slate-100 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label htmlFor="new-rule-label" className="block text-sm font-medium text-slate-700 mb-1.5">
                Rule name
              </label>
              <input
                id="new-rule-label"
                type="text"
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                placeholder="e.g. Pricing"
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/25 focus:border-blue-600"
              />
            </div>
            <div>
              <label htmlFor="new-rule-triggers" className="block text-sm font-medium text-slate-700 mb-1.5">
                Trigger keywords (comma-separated)
              </label>
              <input
                id="new-rule-triggers"
                type="text"
                value={newTriggers}
                onChange={(e) => setNewTriggers(e.target.value)}
                placeholder="e.g. pricing, cost, plans"
                className="w-full rounded-lg border border-slate-300 px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/25 focus:border-blue-600"
              />
            </div>
          </div>
          <div>
            <label htmlFor="new-rule-reply" className="block text-sm font-medium text-slate-700 mb-1.5">
              Automated reply
            </label>
            <textarea
              id="new-rule-reply"
              rows={2}
              value={newReply}
              onChange={(e) => setNewReply(e.target.value)}
              placeholder="Write the message Wisdom Bot should send when matched..."
              className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/25 focus:border-blue-600"
            />
          </div>
          {ruleError && (
            <div role="alert" className="text-xs text-red-700">
              {ruleError}
            </div>
          )}
          <button
            type="button"
            onClick={handleAddRule}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-800 text-sm font-medium transition-colors"
          >
            <Plus className="w-4 h-4" />
            Add custom rule
          </button>
        </div>
      </div>
    </form>
  );
}
