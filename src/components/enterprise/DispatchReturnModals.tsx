import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, ClipboardCheck, ShieldCheck, X } from 'lucide-react';
import { api } from '../../lib/api.ts';
import type { Trip } from '../../types.ts';

interface ReadinessResp {
  ready: boolean;
  blockers: string[];
  warnings: string[];
  currentOdometer: number;
  plate: string;
  vehicleName: string;
  driver: { name: string } | null;
}

interface DispatchModalProps {
  trip: Trip;
  onClose: () => void;
  onSuccess: (tripCode: string) => void;
  onToast: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

export const DispatchModal: React.FC<DispatchModalProps> = ({ trip, onClose, onSuccess, onToast }) => {
  const [readiness, setReadiness] = useState<ReadinessResp | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [openingOdometer, setOpeningOdometer] = useState('');
  const [fuelLevelPct, setFuelLevelPct] = useState('75');
  const [driverName, setDriverName] = useState('');
  const [regConfirmed, setRegConfirmed] = useState(true);
  const [exteriorOk, setExteriorOk] = useState(true);
  const [interiorOk, setInteriorOk] = useState(true);
  const [tyresBrakesLightsOk, setTyresBrakesLightsOk] = useState(true);
  const [spareAndSafetyOk, setSpareAndSafetyOk] = useState(true);
  const [damageNotes, setDamageNotes] = useState('');
  const [driverAcknowledged, setDriverAcknowledged] = useState(false);

  useEffect(() => {
    setLoading(true);
    api<ReadinessResp>(`/api/admin/trips/${trip.id}/readiness`)
      .then((r) => {
        setReadiness(r);
        setOpeningOdometer(String(r.currentOdometer || 0));
        setDriverName(r.driver?.name || '');
      })
      .catch((err: any) => onToast(err.message || 'Could not check dispatch readiness.', 'error'))
      .finally(() => setLoading(false));
  }, [trip.id]);

  const handleDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!readiness?.ready) return;
    if (!driverAcknowledged) {
      return onToast('Driver acknowledgement is required before handover.', 'error');
    }
    setSubmitting(true);
    try {
      const res = await api<{ ok: boolean; tripCode: string }>(`/api/admin/trips/${trip.id}/dispatch`, {
        method: 'POST',
        body: {
          openingOdometer: Number(openingOdometer),
          fuelLevelPct: Number(fuelLevelPct),
          driverName,
          regConfirmed,
          exteriorOk,
          interiorOk,
          tyresBrakesLightsOk,
          spareAndSafetyOk,
          damageNotes,
          driverAcknowledged,
        },
      });
      onSuccess(res.tripCode);
    } catch (err: any) {
      onToast(err.message || 'Dispatch blocked.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[1300] flex items-center justify-center bg-[#0f2238]/60 p-3 sm:p-4 backdrop-blur-xs">
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-4 sm:p-5 shadow-xl">
        <div className="flex items-start justify-between gap-3 border-b border-[#eef2f6] pb-3">
          <div>
            <h3 className="flex items-center gap-2 font-display text-base font-bold text-[#0f2238]">
              <ClipboardCheck className="h-5 w-5 text-[#f57c1f]" />
              Digital Dispatch &amp; Handover (Module 8)
            </h3>
            <p className="text-xs text-[#526072]">
              Trip #{trip.id} · {readiness?.plate || 'Loading vehicle…'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dispatch modal"
            className="rounded-lg p-1.5 text-[#526072] hover:bg-slate-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {loading ? (
          <p className="py-8 text-center text-xs text-[#526072]">Running compliance &amp; maintenance checks…</p>
        ) : (
          <form onSubmit={handleDispatch} className="mt-4 space-y-3 text-xs">
            {readiness && !readiness.ready && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-[#991b1b] space-y-1">
                <p className="flex items-center gap-1.5 font-semibold">
                  <AlertTriangle className="h-4 w-4" />
                  Dispatch BLOCKED until resolved
                </p>
                <ul className="list-disc pl-5 space-y-0.5 text-[11px]">
                  {readiness.blockers.map((b) => <li key={b}>{b}</li>)}
                </ul>
              </div>
            )}
            {readiness?.ready && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-2.5 text-[#15803d] flex items-center gap-2 font-medium">
                <ShieldCheck className="h-4 w-4 shrink-0" />
                Compliance, licence, and maintenance clearance passed.
              </div>
            )}
            {readiness && readiness.warnings.length > 0 && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-[#92400e] space-y-0.5 text-[11px]">
                {readiness.warnings.map((w) => <p key={w}>{w}</p>)}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="block font-semibold text-[#0f2238]">
                Opening odometer (km)
                <input
                  type="number"
                  required
                  value={openingOdometer}
                  onChange={(e) => setOpeningOdometer(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#cbd5e1] px-3 py-2 font-mono-num text-[#0f2238]"
                />
              </label>
              <label className="block font-semibold text-[#0f2238]">
                Fuel level (%)
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={fuelLevelPct}
                  onChange={(e) => setFuelLevelPct(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#cbd5e1] px-3 py-2 font-mono-num text-[#0f2238]"
                />
              </label>
            </div>

            <label className="block font-semibold text-[#0f2238]">
              Assigned driver name
              <input
                value={driverName}
                onChange={(e) => setDriverName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#cbd5e1] px-3 py-2 text-[#0f2238]"
              />
            </label>

            <div className="space-y-1.5 rounded-xl border border-[#e2e8f0] bg-[#f8fafc] p-3">
              <p className="font-semibold text-[#0f2238]">Pre-departure handover checklist</p>
              {[
                ['Vehicle registration & documents confirmed', regConfirmed, setRegConfirmed],
                ['Exterior condition inspected & OK', exteriorOk, setExteriorOk],
                ['Interior condition clean & OK', interiorOk, setInteriorOk],
                ['Tyres, brakes, lights & indicators OK', tyresBrakesLightsOk, setTyresBrakesLightsOk],
                ['Spare tyre, jack, fire extinguisher & triangle present', spareAndSafetyOk, setSpareAndSafetyOk],
              ].map(([label, checked, setter]) => (
                <label key={String(label)} className="flex items-center gap-2 text-[#334155]">
                  <input
                    type="checkbox"
                    checked={Boolean(checked)}
                    onChange={(e) => (setter as (v: boolean) => void)(e.target.checked)}
                  />
                  <span>{String(label)}</span>
                </label>
              ))}
            </div>

            <label className="block font-semibold text-[#0f2238]">
              Existing damage / remarks (optional)
              <textarea
                rows={2}
                value={damageNotes}
                onChange={(e) => setDamageNotes(e.target.value)}
                placeholder="Note scratches, dents, or missing accessories"
                className="mt-1 w-full rounded-lg border border-[#cbd5e1] px-3 py-2 text-[#0f2238]"
              />
            </label>

            <label className="flex items-start gap-2 rounded-lg border border-[#cbd5e1] bg-white p-2.5 text-[#0f2238]">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={driverAcknowledged}
                onChange={(e) => setDriverAcknowledged(e.target.checked)}
              />
              <span>
                Driver &amp; Transport Officer confirm key custody, odometer reading, and Vehicle Usage Policy compliance.
              </span>
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg bg-slate-100 px-4 py-2 font-semibold text-[#0f2238] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || !readiness?.ready}
                className="rounded-lg bg-[#f57c1f] px-4 py-2 font-semibold text-white hover:bg-[#de6c15] disabled:bg-slate-300 cursor-pointer"
              >
                {submitting ? 'Dispatching…' : 'Issue Trip ID & Dispatch'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};

interface ReturnModalProps {
  trip: Trip;
  mode: 'admin' | 'driver';
  fallbackOdometer?: number;
  onClose: () => void;
  onSuccess: (closed: boolean, flag?: string) => void;
  onToast: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

export const ReturnTripModal: React.FC<ReturnModalProps> = ({
  trip,
  mode,
  fallbackOdometer = 0,
  onClose,
  onSuccess,
  onToast,
}) => {
  const opening = typeof trip.openingOdometer === 'number' ? trip.openingOdometer : fallbackOdometer;
  const [closingOdometer, setClosingOdometer] = useState(
    String(Math.round(opening + (trip.totalKm || 0))),
  );
  const [fuelLevelPct, setFuelLevelPct] = useState('50');
  const [condition, setCondition] = useState<'Good' | 'Minor Issue' | 'Needs Maintenance' | 'Damaged'>('Good');
  const [issueNotes, setIssueNotes] = useState('');
  const [extraExpenses, setExtraExpenses] = useState('0');
  const [verifyClose, setVerifyClose] = useState(mode === 'admin');
  const [submitting, setSubmitting] = useState(false);

  const odoDiff = Math.max(0, Number(closingOdometer) - opening);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!Number.isFinite(Number(closingOdometer)) || Number(closingOdometer) < opening) {
      return onToast(`Closing odometer must be at least ${opening} km.`, 'error');
    }
    setSubmitting(true);
    try {
      const endpoint = mode === 'admin' ? `/api/admin/trips/${trip.id}/return` : `/api/driver/trips/${trip.id}/return`;
      const res = await api<{ ok: boolean; closed: boolean; flag?: string }>(endpoint, {
        method: 'POST',
        body: {
          closingOdometer: Number(closingOdometer),
          fuelLevelPct: Number(fuelLevelPct),
          condition,
          issueNotes,
          extraExpenses: Number(extraExpenses) || 0,
          driverConfirmed: true,
          verifyClose,
        },
      });
      onSuccess(res.closed, res.flag);
    } catch (err: any) {
      onToast(err.message || 'Could not submit return record.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[1300] flex items-center justify-center bg-[#0f2238]/60 p-3 sm:p-4 backdrop-blur-xs">
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-4 sm:p-5 shadow-xl">
        <div className="flex items-start justify-between gap-3 border-b border-[#eef2f6] pb-3">
          <div>
            <h3 className="flex items-center gap-2 font-display text-base font-bold text-[#0f2238]">
              <CheckCircle2 className="h-5 w-5 text-[#168a4a]" />
              Vehicle Return &amp; Trip Closure (Module 12)
            </h3>
            <p className="text-xs text-[#526072]">
              {trip.tripCode || `Trip #${trip.id}`} · Opening odometer: {opening.toLocaleString()} km
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close return modal"
            className="rounded-lg p-1.5 text-[#526072] hover:bg-slate-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <label className="block font-semibold text-[#0f2238]">
              Closing odometer (km)
              <input
                type="number"
                required
                value={closingOdometer}
                onChange={(e) => setClosingOdometer(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#cbd5e1] px-3 py-2 font-mono-num text-[#0f2238]"
              />
            </label>
            <label className="block font-semibold text-[#0f2238]">
              Return fuel level (%)
              <input
                type="number"
                min={0}
                max={100}
                value={fuelLevelPct}
                onChange={(e) => setFuelLevelPct(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#cbd5e1] px-3 py-2 font-mono-num text-[#0f2238]"
              />
            </label>
          </div>

          <div className="rounded-lg bg-[#f8fafc] border border-[#e2e8f0] px-3 py-2 text-[11px] text-[#334155] flex flex-wrap justify-between gap-2 font-mono-num">
            <span>Odometer trip km: <strong className="text-[#0f2238]">{odoDiff.toFixed(1)} km</strong></span>
            <span>Planned route km: <strong className="text-[#0f2238]">{trip.totalKm.toFixed(1)} km</strong></span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <label className="block font-semibold text-[#0f2238]">
              Vehicle condition
              <select
                value={condition}
                onChange={(e) => setCondition(e.target.value as any)}
                className="mt-1 w-full rounded-lg border border-[#cbd5e1] px-3 py-2 text-[#0f2238]"
              >
                <option value="Good">Good — Ready for pool</option>
                <option value="Minor Issue">Minor Issue</option>
                <option value="Needs Maintenance">Needs Maintenance (Auto-hold)</option>
                <option value="Damaged">Damaged (Auto-hold)</option>
              </select>
            </label>
            <label className="block font-semibold text-[#0f2238]">
              Extra expenses (₦)
              <input
                type="number"
                min={0}
                value={extraExpenses}
                onChange={(e) => setExtraExpenses(e.target.value)}
                placeholder="Tolls, parking, etc."
                className="mt-1 w-full rounded-lg border border-[#cbd5e1] px-3 py-2 font-mono-num text-[#0f2238]"
              />
            </label>
          </div>

          <label className="block font-semibold text-[#0f2238]">
            Return notes / defects observed
            <textarea
              rows={2}
              value={issueNotes}
              onChange={(e) => setIssueNotes(e.target.value)}
              placeholder="Record any mechanical issue, warning light, or damage"
              className="mt-1 w-full rounded-lg border border-[#cbd5e1] px-3 py-2 text-[#0f2238]"
            />
          </label>

          {mode === 'admin' && (
            <label className="flex items-center gap-2 text-[#334155]">
              <input type="checkbox" checked={verifyClose} onChange={(e) => setVerifyClose(e.target.checked)} />
              Transport Officer verifies reconciliation and formally closes trip
            </label>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg bg-slate-100 px-4 py-2 font-semibold text-[#0f2238] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-[#168a4a] px-4 py-2 font-semibold text-white hover:bg-[#12723d] disabled:opacity-60 cursor-pointer"
            >
              {submitting ? 'Submitting…' : 'Confirm Return & Reconcile'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
