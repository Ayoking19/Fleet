import React from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

export interface ToastState {
  id: number;
  message: string;
  tone: 'info' | 'success' | 'error';
}

export interface ConfirmState {
  message: string;
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ToastBanner: React.FC<{ toast: ToastState | null; onClose: () => void }> = ({
  toast,
  onClose,
}) => {
  if (!toast) return null;

  const styles =
    toast.tone === 'error'
      ? 'bg-[#7f1d1d] border-[#991b1b] text-white'
      : toast.tone === 'success'
        ? 'bg-[#14532d] border-[#166534] text-white'
        : 'bg-[#0f2238] border-[#1e3a5f] text-white';

  const Icon =
    toast.tone === 'error' ? AlertCircle : toast.tone === 'success' ? CheckCircle2 : Info;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`no-print fixed bottom-4 left-1/2 z-[2300] flex w-[min(460px,calc(100vw-24px))] -translate-x-1/2 items-start gap-2.5 rounded-xl border px-4 py-3 text-sm font-medium shadow-xl transition-all ${styles}`}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <span className="flex-1 leading-snug">{toast.message}</span>
      <button
        type="button"
        onClick={onClose}
        aria-label="Dismiss message"
        className="rounded p-0.5 opacity-80 hover:opacity-100 cursor-pointer"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
};

export const ConfirmSheet: React.FC<{ state: ConfirmState | null }> = ({ state }) => {
  if (!state) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="no-print fixed inset-x-0 bottom-4 z-[2400] mx-auto w-[min(400px,calc(100vw-24px))] rounded-xl border border-[#0f2238] bg-white p-4 shadow-2xl"
    >
      <p className="text-sm font-semibold text-[#0f2238]">{state.message}</p>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={state.onCancel}
          className="flex-1 rounded-lg bg-slate-100 px-3 py-2.5 text-sm font-semibold text-[#0f2238] transition hover:bg-slate-200 min-h-[42px] cursor-pointer"
        >
          No, go back
        </button>
        <button
          type="button"
          onClick={state.onConfirm}
          className={`flex-1 rounded-lg px-3 py-2.5 text-sm font-semibold text-white transition min-h-[42px] cursor-pointer ${
            state.destructive ? 'bg-[#b91c1c] hover:bg-[#991b1b]' : 'bg-[#f57c1f] hover:bg-[#de6c15]'
          }`}
        >
          {state.confirmLabel}
        </button>
      </div>
    </div>
  );
};
