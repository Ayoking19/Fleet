import React, { useCallback, useEffect, useRef, useState } from 'react';
import { DashboardView } from './components/DashboardView.tsx';
import { DriverView } from './components/DriverView.tsx';
import { ConfirmSheet, ToastBanner, type ConfirmState, type ToastState } from './components/FeedbackBar.tsx';
import { LoginView } from './components/LoginView.tsx';
import { OfflineIndicator } from './components/OfflineIndicator.tsx';
import { api, setMemoryToken } from './lib/api.ts';
import { readDraft, writeDraft } from './lib/draft.ts';
import type { Role, SessionInfo } from './types.ts';

export default function App() {
  const [company, setCompany] = useState('FleetTrack Logistics');
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [booting, setBooting] = useState(true);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);
  const [loginDraft, setLoginDraft] = useState<{ role: Role; username: string }>(() => {
    const d = readDraft();
    return { role: d.loginRole || 'user', username: d.loginUsername || '' };
  });
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((message: string, tone: 'info' | 'success' | 'error' = 'info') => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast({ id: Date.now(), message, tone });
    toastTimer.current = setTimeout(() => setToast(null), 4500);
  }, []);

  const ask = useCallback((message: string, confirmLabel = 'Confirm', destructive = false) => {
    return new Promise<boolean>((resolve) => {
      setConfirmState({
        message,
        confirmLabel,
        destructive,
        onConfirm: () => {
          setConfirmState(null);
          resolve(true);
        },
        onCancel: () => {
          setConfirmState(null);
          resolve(false);
        },
      });
    });
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      api<{ company: string }>('/api/config').catch(() => ({ company: 'FleetTrack Logistics' })),
      api<SessionInfo>('/api/auth/me').catch(() => null),
    ]).then(([cfg, me]) => {
      if (!active) return;
      if (cfg?.company) {
        setCompany(cfg.company);
        document.title = cfg.company;
      }
      if (me) setSession(me);
      setBooting(false);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleLogout = async () => {
    try {
      await api('/api/logout', { method: 'POST' });
    } catch {
      // ignore logout network errors
    }
    setMemoryToken('');
    setSession(null);
    showToast('Signed out.', 'info');
  };

  if (booting) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f4f6f9]">
        <div className="rounded-xl border border-[#e2e8f0] bg-white px-6 py-4 text-sm font-semibold text-[#0f2238]">
          Loading {company}…
        </div>
      </div>
    );
  }

  return (
    <>
      {!session ? (
        <LoginView
          company={company}
          initialRole={loginDraft.role}
          initialUsername={loginDraft.username}
          onDraftChange={(role, username) => {
            setLoginDraft({ role, username });
            const cur = readDraft();
            writeDraft({ ...cur, loginRole: role, loginUsername: username });
          }}
          onLogin={(info) => {
            setSession(info);
            showToast(`Welcome, ${info.name}.`, 'success');
          }}
          onToast={showToast}
        />
      ) : session.role === 'driver' ? (
        <DriverView
          company={company}
          onLogout={handleLogout}
          onToast={showToast}
        />
      ) : (
        <DashboardView
          company={company}
          session={session}
          onLogout={handleLogout}
          onToast={showToast}
          onAsk={ask}
        />
      )}

      <ToastBanner toast={toast} onClose={() => setToast(null)} />
      <ConfirmSheet state={confirmState} />
      <OfflineIndicator />
    </>
  );
}
