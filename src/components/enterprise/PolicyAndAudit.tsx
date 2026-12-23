import React, { useEffect, useState } from 'react';
import { CheckCircle2, FileCheck2, History, Search, ShieldCheck } from 'lucide-react';
import { api, formatDateTime } from '../../lib/api.ts';
import type { ApprovalRuleRecord, AuditLogRecord, PolicyResponse } from '../../types.ts';

type ToastFn = (msg: string, tone?: 'info' | 'success' | 'error') => void;

export const PolicyPanel: React.FC<{ onToast: ToastFn; onAccepted?: (ts: number) => void }> = ({
  onToast,
  onAccepted,
}) => {
  const [policy, setPolicy] = useState<PolicyResponse | null>(null);
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = () =>
    api<PolicyResponse>('/api/enterprise/policy')
      .then(setPolicy)
      .catch((e) => onToast(e.message, 'error'));

  useEffect(() => {
    load();
  }, []);

  const handleAccept = async () => {
    if (!checked) return onToast('Tick the declaration checkbox first.', 'error');
    setSaving(true);
    try {
      const res = await api<{ ok: boolean; acceptedAt: number }>('/api/enterprise/policy/accept', {
        method: 'POST',
      });
      setPolicy((prev) => (prev ? { ...prev, acceptedAt: res.acceptedAt } : prev));
      onAccepted?.(res.acceptedAt);
      onToast('Vehicle Usage Policy digitally acknowledged.', 'success');
    } catch (err: any) {
      onToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  if (!policy) return <div className="p-8 text-center text-xs text-[#526072]">Loading vehicle usage policy…</div>;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 font-display text-lg font-bold text-[#0f2238]">
            <FileCheck2 className="h-5 w-5 text-[#f57c1f]" />
            Digital Vehicle Usage Policy
          </h2>
          <p className="text-xs text-[#526072]">
            Mandatory fleet governance rules for {policy.company} staff, officials, and drivers.
          </p>
        </div>
        {policy.acceptedAt && (
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-1.5 text-xs font-semibold text-[#15803d]">
            <CheckCircle2 className="h-4 w-4" />
            Accepted {formatDateTime(policy.acceptedAt)}
          </span>
        )}
      </div>

      <div className="overflow-x-auto rounded-xl border border-[#e2e8f0] bg-white">
        <table className="w-full text-left text-xs">
          <thead className="bg-[#f8fafc] text-[11px] font-semibold uppercase tracking-wide text-[#526072]">
            <tr>
              <th className="px-4 py-2.5 w-44">Policy Area</th>
              <th className="px-4 py-2.5">Mandatory Standard</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#eef2f6]">
            {policy.items.map((item) => (
              <tr key={item.area}>
                <td className="px-4 py-2.5 font-semibold text-[#0f2238]">{item.area}</td>
                <td className="px-4 py-2.5 text-[#334155]">{item.rule}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="rounded-xl border border-[#e2e8f0] bg-white p-4 space-y-3 text-xs">
        <label className="flex items-start gap-2.5 text-[#0f2238]">
          <input
            type="checkbox"
            className="mt-0.5"
            checked={checked || Boolean(policy.acceptedAt)}
            disabled={Boolean(policy.acceptedAt)}
            onChange={(e) => setChecked(e.target.checked)}
          />
          <span>
            I confirm that I have read, understood, and agree to comply with the {policy.company} Vehicle Usage Policy. I understand that any unauthorised use, false mileage entry, fuel irregularity, or safety violation will be logged in the audit trail and may result in disciplinary action.
          </span>
        </label>
        {!policy.acceptedAt && (
          <button
            type="button"
            disabled={saving}
            onClick={handleAccept}
            className="rounded-lg bg-[#f57c1f] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#de6c15] disabled:opacity-60 cursor-pointer"
          >
            {saving ? 'Recording…' : 'Sign & Accept Policy'}
          </button>
        )}
      </div>
    </div>
  );
};

export const AuditPanel: React.FC<{ onToast: ToastFn }> = ({ onToast }) => {
  const [logs, setLogs] = useState<AuditLogRecord[]>([]);
  const [rules, setRules] = useState<ApprovalRuleRecord[]>([]);
  const [query, setQuery] = useState('');
  const [sub, setSub] = useState<'audit' | 'doa'>('audit');

  useEffect(() => {
    api<AuditLogRecord[]>('/api/enterprise/audit').then(setLogs).catch((e) => onToast(e.message, 'error'));
    api<ApprovalRuleRecord[]>('/api/enterprise/approval-rules').then(setRules).catch(() => {});
  }, []);

  const filtered = logs.filter((l) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      l.actor.toLowerCase().includes(q) ||
      l.module.toLowerCase().includes(q) ||
      l.action.toLowerCase().includes(q) ||
      l.detail.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 font-display text-lg font-bold text-[#0f2238]">
            <History className="h-5 w-5 text-[#f57c1f]" />
            Audit Trail &amp; Approval Matrix (DoA)
          </h2>
          <p className="text-xs text-[#526072]">
            Read-only record of all sensitive actions, approvals, dispatches, returns, holds, and policy acknowledgements.
          </p>
        </div>
        <div className="flex gap-1.5 rounded-lg bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setSub('audit')}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer ${sub === 'audit' ? 'bg-[#0f2238] text-white' : 'text-[#526072]'}`}
          >
            Audit Log ({logs.length})
          </button>
          <button
            type="button"
            onClick={() => setSub('doa')}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer ${sub === 'doa' ? 'bg-[#0f2238] text-white' : 'text-[#526072]'}`}
          >
            Approval Matrix ({rules.length})
          </button>
        </div>
      </div>

      {sub === 'audit' ? (
        <div className="space-y-3">
          <div className="relative">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-[#64748b]" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter by actor, module, action, or detail…"
              className="w-full rounded-xl border border-[#cbd5e1] bg-white py-2 pr-3 pl-9 text-xs text-[#0f2238] outline-none focus:border-[#0f2238]"
            />
          </div>
          <div className="overflow-x-auto rounded-xl border border-[#e2e8f0] bg-white">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#f8fafc] text-[11px] font-semibold uppercase tracking-wide text-[#526072]">
                <tr>
                  <th className="px-3.5 py-2.5">Timestamp</th>
                  <th className="px-3.5 py-2.5">Actor</th>
                  <th className="px-3.5 py-2.5">Module / Action</th>
                  <th className="px-3.5 py-2.5">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eef2f6]">
                {filtered.map((l) => (
                  <tr key={l.id}>
                    <td className="px-3.5 py-2 font-mono-num text-[11px] text-[#526072] whitespace-nowrap">
                      {formatDateTime(l.at)}
                    </td>
                    <td className="px-3.5 py-2">
                      <span className="font-semibold text-[#0f2238]">{l.actor}</span>
                      <span className="ml-1 text-[10px] uppercase text-[#64748b]">({l.role})</span>
                    </td>
                    <td className="px-3.5 py-2 whitespace-nowrap font-mono-num text-[11px]">
                      <span className="font-semibold text-[#0f2238]">{l.module}</span> · {l.action}
                    </td>
                    <td className="px-3.5 py-2 text-[#334155]">{l.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="overflow-x-auto rounded-xl border border-[#e2e8f0] bg-white">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#f8fafc] text-[11px] font-semibold uppercase tracking-wide text-[#526072]">
                <tr>
                  <th className="px-4 py-2.5">Request Category (Module 7)</th>
                  <th className="px-4 py-2.5">Required Approval Chain (comma-separated)</th>
                  <th className="px-4 py-2.5">Target SLA (h)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eef2f6]">
                {rules.map((r, idx) => (
                  <tr key={r.id}>
                    <td className="px-4 py-2.5 font-semibold text-[#0f2238]">{r.label}</td>
                    <td className="px-4 py-2.5">
                      <input
                        value={r.levels.join(', ')}
                        onChange={(e) => {
                          const next = [...rules];
                          next[idx] = {
                            ...r,
                            levels: e.target.value.split(',').map((s) => s.trim()).filter(Boolean),
                          };
                          setRules(next);
                        }}
                        className="w-full rounded-lg border border-[#cbd5e1] bg-[#f8fafc] px-2.5 py-1.5 text-xs text-[#0f2238]"
                      />
                    </td>
                    <td className="px-4 py-2.5 w-28">
                      <input
                        type="number"
                        min={1}
                        max={168}
                        value={r.slaHours}
                        onChange={(e) => {
                          const next = [...rules];
                          next[idx] = { ...r, slaHours: Math.max(1, Number(e.target.value) || 1) };
                          setRules(next);
                        }}
                        className="w-20 rounded-lg border border-[#cbd5e1] bg-[#f8fafc] px-2 py-1.5 font-mono-num text-xs text-[#0f2238]"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              onClick={async () => {
                try {
                  await api('/api/enterprise/approval-rules', { method: 'PUT', body: { rules } });
                  onToast('Approval Matrix saved.', 'success');
                } catch (err: any) {
                  onToast(err.message, 'error');
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#f57c1f] px-4 py-2 text-xs font-semibold text-white hover:bg-[#de6c15] cursor-pointer"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Save Approval Matrix
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
