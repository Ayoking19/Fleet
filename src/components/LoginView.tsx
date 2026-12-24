import React, { useState } from 'react';
import { Truck, ShieldCheck, Briefcase, Navigation, ArrowRight } from 'lucide-react';
import { api, setMemoryToken } from '../lib/api.ts';
import type { Role, SessionInfo } from '../types.ts';
import { PWAInstallButton } from './PWAInstallButton.tsx';

interface Props {
  company: string;
  initialRole: Role;
  initialUsername: string;
  onDraftChange: (role: Role, username: string) => void;
  onLogin: (session: SessionInfo) => void;
  onToast: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

const ROLE_META: Record<Role, { label: string; hint: string; icon: React.FC<{ className?: string }> }> = {
  user: {
    label: 'Official',
    hint: 'Sign in with your username or Staff ID to request vehicles and view your trip reports.',
    icon: Briefcase,
  },
  driver: {
    label: 'Driver',
    hint: 'Share live phone GPS, open turn-by-turn directions, and download your history.',
    icon: Navigation,
  },
  admin: {
    label: 'Administrator',
    hint: 'Primary admin signs in with "admin". Other administrators can use username or Staff ID.',
    icon: ShieldCheck,
  },
};

export const LoginView: React.FC<Props> = ({
  company,
  initialRole,
  initialUsername,
  onDraftChange,
  onLogin,
  onToast,
}) => {
  const [role, setRole] = useState<Role>(initialRole || 'user');
  const [username, setUsername] = useState(initialUsername || '');
  const [secret, setSecret] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const isDriver = role === 'driver';

  const handleRoleChange = (next: Role) => {
    setRole(next);
    setSecret('');
    onDraftChange(next, username);
  };

  const handleUsernameChange = (val: string) => {
    setUsername(val);
    onDraftChange(role, val);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUser = username.trim();
    if (!cleanUser) {
      onToast(`Please fill in: ${isDriver ? 'Plate number' : 'Username or Staff ID'}`, 'error');
      return;
    }
    if (!secret) {
      onToast(`Please fill in: ${isDriver ? 'PIN' : 'Password'}`, 'error');
      return;
    }
    setSubmitting(true);
    try {
      if (isDriver) {
        const res = await api<{ token: string; role: 'driver'; plate: string; name: string; vehicleId: number }>(
          '/api/driver/login',
          { method: 'POST', body: { plate: cleanUser, pin: secret } },
        );
        setMemoryToken(res.token);
        onLogin({ role: 'driver', name: res.name, plate: res.plate, vehicleId: res.vehicleId });
      } else {
        const res = await api<{
          token: string;
          role: 'admin' | 'user';
          name: string;
          username?: string;
          staffId?: string;
          isPrimary?: boolean;
        }>('/api/login', {
          method: 'POST',
          body: { role, username: cleanUser, password: secret },
        });
        setMemoryToken(res.token);
        onLogin({
          role: res.role,
          name: res.name,
          username: res.username || cleanUser,
          staffId: res.staffId,
          isPrimary: res.isPrimary,
        });
      }
      setSecret('');
    } catch (err: any) {
      onToast(err.message || 'Could not log in.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f4f6f9] flex flex-col">
      <header className="flex items-center justify-between gap-2 sm:gap-4 bg-[#0f2238] px-3.5 py-3 sm:px-6 sm:py-3.5 text-white border-b border-white/10">
        <div className="flex items-center gap-2 min-w-0">
          <Truck className="h-5 w-5 text-[#f57c1f] shrink-0" />
          <span className="truncate text-sm sm:text-base font-bold tracking-tight" style={{ fontFamily: 'var(--font-display)' }}>
            {company}
          </span>
        </div>
        <PWAInstallButton variant="header" />
      </header>

      <main className="flex-1 flex items-center justify-center px-3 py-5 sm:px-6 sm:py-10 lg:px-10">
        <div className="grid w-full max-w-5xl items-stretch overflow-hidden rounded-2xl border border-[#e2e8f0] bg-white shadow-sm lg:grid-cols-12">
          {/* Brand & overview panel */}
          <div className="relative flex flex-col justify-between bg-[#0f2238] p-5 sm:p-8 text-white lg:col-span-6 lg:p-10">
            <div>
              <p className="text-xs font-medium tracking-wide text-[#f57c1f]">
                Dispatch & Live Fleet Operations
              </p>
              <h1
                className="mt-2.5 text-2xl sm:text-3xl font-bold leading-tight tracking-tight lg:text-4xl"
                style={{ textWrap: 'balance' }}
              >
                Track every vehicle, trip, and stop in one place.
              </h1>
              <p className="mt-3 sm:mt-4 max-w-md text-xs sm:text-sm leading-relaxed text-slate-300">
                Built for transport offices, company officials, and drivers—with multi-stop route check-offs,
                automatic double-booking protection, and printable PDF reports with charts.
              </p>
            </div>

            {/* Clean geometric dispatch schematic SVG */}
            <div className="my-5 sm:my-8 rounded-xl border border-white/10 bg-[#173252]/65 p-3.5 sm:p-5">
              <svg viewBox="0 0 360 110" className="w-full h-auto" aria-hidden="true">
                <defs>
                  <linearGradient id="ftRoute" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#2563c9" />
                    <stop offset="50%" stopColor="#f57c1f" />
                    <stop offset="100%" stopColor="#168a4a" />
                  </linearGradient>
                </defs>
                <g stroke="#ffffff" strokeOpacity="0.06" strokeWidth="1">
                  <line x1="0" y1="28" x2="360" y2="28" />
                  <line x1="0" y1="55" x2="360" y2="55" />
                  <line x1="0" y1="82" x2="360" y2="82" />
                  <line x1="90" y1="0" x2="90" y2="110" />
                  <line x1="180" y1="0" x2="180" y2="110" />
                  <line x1="270" y1="0" x2="270" y2="110" />
                </g>
                <path
                  d="M 36 78 C 95 78, 108 32, 176 36 C 238 40, 252 68, 324 28"
                  fill="none"
                  stroke="url(#ftRoute)"
                  strokeWidth="4"
                  strokeLinecap="round"
                  strokeDasharray="6 6"
                />
                <circle cx="36" cy="78" r="8" fill="#0f2238" stroke="#2563c9" strokeWidth="3.5" />
                <circle cx="176" cy="36" r="8" fill="#0f2238" stroke="#f57c1f" strokeWidth="3.5" />
                <circle cx="324" cy="28" r="8" fill="#0f2238" stroke="#168a4a" strokeWidth="3.5" />
                <text x="20" y="100" fill="#cbd5e1" fontSize="10" fontFamily="DM Sans, sans-serif">Pickup</text>
                <text x="150" y="18" fill="#cbd5e1" fontSize="10" fontFamily="DM Sans, sans-serif">Stop 1 · Live ETA</text>
                <text x="275" y="50" fill="#cbd5e1" fontSize="10" fontFamily="DM Sans, sans-serif">Destination</text>
              </svg>
            </div>

            <div className="space-y-1.5 border-t border-white/10 pt-5 text-xs text-slate-300">
              <p className="font-semibold text-white">Pre-loaded workspace accounts</p>
              <p>
                Primary Admin: <span className="font-mono-num text-slate-100">admin</span> /{' '}
                <span className="font-mono-num text-slate-100">admin123</span>
              </p>
              <p>
                Driver: <span className="font-mono-num text-slate-100">AKD179ER</span> / PIN{' '}
                <span className="font-mono-num text-slate-100">2007</span>
              </p>
              <p>
                Official: <span className="font-mono-num text-slate-100">ayo</span> or Staff ID
              </p>
            </div>
          </div>

          {/* Sign-in form */}
          <form onSubmit={handleSubmit} className="flex flex-col justify-center p-5 sm:p-8 lg:col-span-6 lg:p-10" noValidate>
            <h2 className="text-xl sm:text-2xl font-bold text-[#0f2238]">Sign in to {company}</h2>
            <p className="mt-1.5 text-xs sm:text-sm text-[#526072]">Choose your role and enter your credentials.</p>

            {/* Role selector segmented control */}
            <div className="mt-5 sm:mt-6 grid grid-cols-3 gap-1 sm:gap-1.5 rounded-xl bg-slate-100 p-1">
              {(['user', 'driver', 'admin'] as Role[]).map((r) => {
                const Icon = ROLE_META[r].icon;
                const active = role === r;
                return (
                  <button
                    key={r}
                    type="button"
                    onClick={() => handleRoleChange(r)}
                    className={`flex min-w-0 flex-col sm:flex-row items-center justify-center gap-1 sm:gap-1.5 rounded-lg px-1 sm:px-2 py-2 sm:py-2.5 text-[10.5px] sm:text-xs font-semibold leading-tight text-center transition min-h-[44px] sm:min-h-[42px] overflow-hidden cursor-pointer ${
                      active
                        ? 'bg-[#0f2238] text-white shadow-sm'
                        : 'text-[#526072] hover:bg-white/70 hover:text-[#0f2238]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span className="max-w-full truncate">{ROLE_META[r].label}</span>
                  </button>
                );
              })}
            </div>

            <p className="mt-3 text-xs leading-relaxed text-[#526072]">{ROLE_META[role].hint}</p>

            <div className="mt-5 space-y-4">
              <div>
                <label htmlFor="login-id" className="block text-xs font-semibold text-[#0f2238]">
                  {isDriver ? 'Plate number' : 'Username or Staff ID'}
                </label>
                <input
                  id="login-id"
                  type="text"
                  autoComplete={isDriver ? 'off' : 'username'}
                  value={username}
                  onChange={(e) => handleUsernameChange(e.target.value)}
                  placeholder={
                    isDriver
                      ? 'e.g. AKD179ER'
                      : role === 'admin'
                        ? 'admin, username, or Staff ID'
                        : 'e.g. ayo or STF-0001'
                  }
                  className="mt-1.5 w-full rounded-lg border border-[#cbd5e1] bg-white px-3.5 py-2.5 text-sm text-[#0f2238] outline-none transition focus:border-[#0f2238] focus:ring-2 focus:ring-[#0f2238]/10 min-h-[44px]"
                />
              </div>

              <div>
                <label htmlFor="login-secret" className="block text-xs font-semibold text-[#0f2238]">
                  {isDriver ? 'Driver PIN' : 'Password'}
                </label>
                <input
                  id="login-secret"
                  type="password"
                  autoComplete={isDriver ? 'off' : 'current-password'}
                  value={secret}
                  onChange={(e) => setSecret(e.target.value)}
                  placeholder={isDriver ? '4+ digit PIN' : 'Enter password'}
                  className="mt-1.5 w-full rounded-lg border border-[#cbd5e1] bg-white px-3.5 py-2.5 text-sm text-[#0f2238] outline-none transition focus:border-[#0f2238] focus:ring-2 focus:ring-[#0f2238]/10 min-h-[44px]"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#f57c1f] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#de6c15] disabled:opacity-60 min-h-[46px] cursor-pointer"
              >
                <span>{submitting ? 'Signing in…' : `Log in as ${ROLE_META[role].label}`}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 sm:hidden">
              <PWAInstallButton variant="card" />
            </div>
          </form>
        </div>
      </main>
    </div>
  );
};
