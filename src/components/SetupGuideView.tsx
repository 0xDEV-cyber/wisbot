import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import type { ConnectionStatus } from '../../shared/wisdom-types';

interface SetupGuideViewProps {
  connection: ConnectionStatus;
}

const ENV_TEMPLATE = `WHATSAPP_ACCESS_TOKEN=your_meta_permanent_or_temp_token
WHATSAPP_PHONE_NUMBER_ID=your_phone_number_id
WHATSAPP_VERIFY_TOKEN=choose_a_long_random_verify_token
META_APP_SECRET=your_meta_app_secret
GRAPH_API_VERSION=v22.0
ADMIN_PASSWORD=your_strong_admin_password
APP_URL=https://your-published-domain.example.com`;

export function SetupGuideView({ connection }: SetupGuideViewProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const handleCopy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const steps = [
    {
      num: '01',
      title: 'Configure environment variables',
      body: 'Open your hosting platform secrets/environment settings and add the required Meta WhatsApp Cloud API variables below. Never commit real tokens to source control or place them in frontend code.',
      code: ENV_TEMPLATE,
      copyKey: 'env',
    },
    {
      num: '02',
      title: 'Publish the application',
      body: 'Build with npm run build and start in production mode with npm start. The Express server automatically binds to the hosting platform PORT variable (default 3000) and exposes /webhook and /health.',
      code: 'npm run build\nnpm start',
      copyKey: 'cmd',
    },
    {
      num: '03',
      title: 'Obtain the public HTTPS webhook URL',
      body: 'Once published, your public HTTPS callback URL is your live domain followed by /webhook. Copy the exact URL below.',
      code: connection.publicWebhookUrl,
      copyKey: 'webhook',
    },
    {
      num: '04',
      title: 'Connect the webhook in Meta Developers',
      body: 'Go to developers.facebook.com -> Your App -> WhatsApp -> Configuration. Under Webhook, click Edit. Paste your public callback URL above and enter the exact value of WHATSAPP_VERIFY_TOKEN into Verify token, then click Verify and save.',
      code: null,
      copyKey: null,
    },
    {
      num: '05',
      title: 'Subscribe to WhatsApp message events',
      body: 'In the same Configuration page, scroll to Webhook fields, click Manage, and subscribe to the "messages" field. This delivers incoming user text messages plus sent, delivered, read, and failed status callbacks to POST /webhook.',
      code: null,
      copyKey: null,
    },
    {
      num: '06',
      title: 'Test incoming and outgoing WhatsApp messages',
      body: 'First click "Check API" on the Overview screen to confirm your access token and Phone Number ID are valid. Next send "Hello", "Help", "About", or "Contact" from a verified test WhatsApp number to your WhatsApp Business number and confirm the reply appears inside Conversations.',
      code: null,
      copyKey: null,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <h2 className="font-display text-lg font-semibold text-slate-900">
          Meta WhatsApp Cloud API setup &amp; deployment guide
        </h2>
        <p className="text-sm text-slate-600 mt-1">
          Follow these six steps to connect your live WhatsApp Business number to Wisdom Bot.
        </p>
      </div>

      <div className="space-y-4">
        {steps.map((step) => (
          <section key={step.num} className="bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex items-start gap-4">
              <div className="font-mono text-sm font-semibold text-blue-700 bg-[#EFF6FF] rounded-lg px-2.5 py-1.5 shrink-0">
                {step.num}
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="font-display text-base font-semibold text-slate-900">
                  {step.title}
                </h3>
                <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
                  {step.body}
                </p>
                {step.code && step.copyKey && (
                  <div className="mt-4 relative">
                    <pre className="rounded-lg bg-[#0A1628] text-blue-100 p-4 pr-20 text-xs font-mono overflow-x-auto leading-relaxed">
                      {step.code}
                    </pre>
                    <button
                      type="button"
                      onClick={() => handleCopy(step.code!, step.copyKey!)}
                      className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-white/10 hover:bg-white/20 text-white text-xs font-medium transition-colors"
                    >
                      {copiedKey === step.copyKey ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      {copiedKey === step.copyKey ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
