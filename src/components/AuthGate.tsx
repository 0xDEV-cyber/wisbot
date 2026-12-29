import { useState } from 'react';
import { Lock, ShieldCheck } from 'lucide-react';
import { api } from '../utils/api';
import { WisdomLogo } from './WisdomLogo';

interface AuthGateProps {
  setupRequired: boolean;
  authSource: 'env' | 'claimed' | 'unconfigured';
  onAuthenticated: (token: string) => void;
}

export function AuthGate({ setupRequired, authSource, onAuthenticated }: AuthGateProps) {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (setupRequired) {
      if (password.trim().length < 8) {
        setError('Use a password with at least 8 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    } else if (!password.trim()) {
      setError('Enter your admin password.');
      return;
    }

    setSubmitting(true);
    try {
      const result = setupRequired
        ? await api.claimPassword(password)
        : await api.login(password);
      onAuthenticated(result.token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen w-full grid grid-cols-1 lg:grid-cols-12 bg-[#F8FAFC]">
      {/* Left Brand Panel */}
      <div className="relative hidden lg:flex lg:col-span-5 xl:col-span-6 bg-[#0A1628] text-white overflow-hidden flex-col justify-between p-12">
        <img
          src="/src/assets/images/wisdom_auth_panel_1798550096937.jpg"
          alt="Abstract dark blue geometric routing layers"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-80"
        />
        <div
          className="absolute inset-0 bg-gradient-to-t from-[#060F1E]/95 via-[#0A1628]/45 to-[#0A1628]/70"
          aria-hidden="true"
        />

        <div className="relative z-10">
          <WisdomLogo />
        </div>

        <div className="relative z-10 max-w-lg">
          <p className="text-sm font-medium text-blue-200 mb-3">
            Meta WhatsApp Cloud API Automation
          </p>
          <h1 className="font-display text-3xl xl:text-4xl font-semibold tracking-tight leading-tight text-white [text-wrap:balance]">
            Automated WhatsApp replies built for production teams.
          </h1>
          <p className="mt-4 text-[15px] leading-relaxed text-slate-300">
            Verify webhooks, validate signed Meta events, customize automated responses, and monitor every incoming and outgoing conversation from one protected console.
          </p>
          <div className="mt-8 pt-6 border-t border-white/15 grid grid-cols-3 gap-6 text-sm">
            <div>
              <div className="font-display font-semibold text-white">GET /webhook</div>
              <div className="text-slate-400 mt-0.5 text-xs">Meta challenge check</div>
            </div>
            <div>
              <div className="font-display font-semibold text-white">POST /webhook</div>
              <div className="text-slate-400 mt-0.5 text-xs">HMAC-SHA256 verified</div>
            </div>
            <div>
              <div className="font-display font-semibold text-white">GET /health</div>
              <div className="text-slate-400 mt-0.5 text-xs">Public uptime probe</div>
            </div>
          </div>
        </div>
      </div>

      {/* Right Auth Form */}
      <div className="lg:col-span-7 xl:col-span-6 flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-md">
          <div className="lg:hidden mb-8">
            <div className="inline-flex items-center gap-2.5 bg-[#0A1628] px-3.5 py-2 rounded-lg">
              <WisdomLogo />
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-8">
            <div className="w-11 h-11 rounded-lg bg-[#EFF6FF] text-[#1D4ED8] flex items-center justify-center mb-5">
              {setupRequired ? <ShieldCheck className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
            </div>

            <h2 className="font-display text-2xl font-semibold text-slate-900 tracking-tight">
              {setupRequired ? 'Create admin password' : 'Sign in to Wisdom Bot'}
            </h2>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              {setupRequired
                ? 'Set an administrator password to protect the dashboard. Once deployed, you can also override this using the ADMIN_PASSWORD environment variable.'
                : authSource === 'env'
                  ? 'Enter the administrator password configured in your server environment.'
                  : 'Enter your administrator password to access conversations, webhook diagnostics, and reply settings.'}
            </p>

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              <div>
                <label htmlFor="admin-password" className="block text-sm font-medium text-slate-800 mb-1.5">
                  {setupRequired ? 'New password' : 'Admin password'}
                </label>
                <input
                  id="admin-password"
                  type="password"
                  autoComplete={setupRequired ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={setupRequired ? 'Minimum 8 characters' : 'Enter password'}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600 transition-colors"
                  required
                />
              </div>

              {setupRequired && (
                <div>
                  <label htmlFor="confirm-password" className="block text-sm font-medium text-slate-800 mb-1.5">
                    Confirm password
                  </label>
                  <input
                    id="confirm-password"
                    type="password"
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/30 focus:border-blue-600 transition-colors"
                    required
                  />
                </div>
              )}

              {error && (
                <div role="alert" className="rounded-lg bg-red-50 border border-red-200 px-3.5 py-2.5 text-sm text-red-700">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-lg bg-[#0A1628] hover:bg-[#11223D] text-white font-medium text-sm py-2.5 px-4 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 disabled:opacity-60 whitespace-nowrap"
              >
                {submitting
                  ? setupRequired
                    ? 'Saving password...'
                    : 'Signing in...'
                  : setupRequired
                    ? 'Protect dashboard & continue'
                    : 'Sign in'}
              </button>
            </form>
          </div>

          <p className="mt-6 text-xs text-center text-slate-500">
            Session tokens stay in memory only. API credentials remain on the server.
          </p>
        </div>
      </div>
    </div>
  );
}
