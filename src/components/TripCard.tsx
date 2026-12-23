import React from 'react';
import { AlertTriangle, CheckCircle2, ClipboardCheck, Clock, Route, ShieldCheck, Star } from 'lucide-react';
import { formatDateTime } from '../lib/api.ts';
import type { Trip, TripStatus, Vehicle } from '../types.ts';
import { StopList } from './StopList.tsx';

const STATUS_META: Record<TripStatus, { label: string; cls: string }> = {
  requested: { label: 'Awaiting approval', cls: 'text-[#6d28d9]' },
  booked: { label: 'Booked', cls: 'text-[#b45309]' },
  in_progress: { label: 'In progress', cls: 'text-[#15803d]' },
  completed: { label: 'Completed', cls: 'text-[#1d4ed8]' },
  cancelled: { label: 'Cancelled', cls: 'text-[#64748b]' },
  rejected: { label: 'Rejected', cls: 'text-[#b91c1c]' },
};

interface Props {
  trip: Trip;
  vehicle?: Vehicle;
  manage: boolean;
  onAction: (tripId: number, action: 'approve' | 'reject' | 'start' | 'cancel') => void;
  onCheckOff: (tripId: number, step: number) => void;
  onShowPath: (tripId: number) => void;
  onDispatch?: (trip: Trip) => void;
  onReturn?: (trip: Trip) => void;
  onRate?: (trip: Trip) => void;
}

export const TripCard: React.FC<Props> = ({
  trip,
  vehicle,
  manage,
  onAction,
  onCheckOff,
  onShowPath,
  onDispatch,
  onReturn,
  onRate,
}) => {
  const meta = STATUS_META[trip.status] || { label: trip.status, cls: 'text-slate-600' };

  return (
    <article className="rounded-xl border border-[#e2e8f0] bg-white p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-2">
            <h4 className="font-mono-num text-sm font-semibold text-[#0f2238]">
              {vehicle ? vehicle.plate : 'Removed vehicle'}
            </h4>
            {vehicle?.name ? (
              <span className="text-xs font-normal text-[#526072]">{vehicle.name}</span>
            ) : null}
            {trip.tripCode && (
              <span className="font-mono-num text-[11px] font-semibold text-[#f57c1f]">{trip.tripCode}</span>
            )}
          </div>
          <p className="mt-0.5 text-[11px] text-[#526072]">
            {formatDateTime(trip.when || trip.createdAt)}
            {manage ? ` · by ${trip.requestedBy || 'Administrator'}` : ''}
            {trip.department ? ` · ${trip.department}` : ''}
            {trip.tripScope === 'inter-state' ? ' · Inter-state' : ''}
          </p>
        </div>
        <span className={`text-xs font-semibold whitespace-nowrap shrink-0 ${meta.cls}`}>
          {meta.label}
        </span>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg bg-[#f8fafc] px-2.5 py-1.5 text-[11px] text-[#334155]">
        <Clock className="h-3 w-3 text-[#f57c1f] shrink-0" />
        <span className="font-semibold text-[#0f2238]">{trip.durationLabel}</span>
        <span aria-hidden="true">·</span>
        <span>Max return: {formatDateTime(trip.expectedEndAt)}</span>
      </div>

      {(trip.purpose || trip.costCentre || trip.emergencyPriority === 'network_emergency' || (trip.estimatedCost && trip.estimatedCost > 0)) && (
        <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#334155]">
          {trip.emergencyPriority === 'network_emergency' && (
            <span className="font-semibold text-[#b91c1c]">EMERGENCY PRIORITY</span>
          )}
          {trip.purpose && <span>Purpose: {trip.purpose}</span>}
          {trip.costCentre && <span className="font-mono-num text-[#64748b]">· CC: {trip.costCentre}</span>}
          {trip.estimatedCost && trip.estimatedCost > 0 ? (
            <span className="font-mono-num text-[#64748b]">· Est: ₦{trip.estimatedCost.toLocaleString()}</span>
          ) : null}
        </div>
      )}

      <div className="mt-2">
        <StopList trip={trip} canCheckOff onCheckOff={onCheckOff} />
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-x-2 text-xs text-[#526072]">
        <span className="font-mono-num font-medium text-[#0f2238]">{trip.totalKm.toFixed(1)} km</span>
        {typeof trip.openingOdometer === 'number' && (
          <>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num text-[11px]">
              Odo: {trip.openingOdometer.toLocaleString()}
              {typeof trip.closingOdometer === 'number' ? ` → ${trip.closingOdometer.toLocaleString()}` : '+'} km
            </span>
          </>
        )}
        <span aria-hidden="true">·</span>
        <span>People: {trip.passengers.length ? trip.passengers.join(', ') : 'none listed'}</span>
        {trip.cargo && (
          <>
            <span aria-hidden="true">·</span>
            <span>Cargo: {trip.cargo}</span>
          </>
        )}
      </div>

      {trip.approvals && trip.approvals.length > 0 && (trip.status === 'requested' || trip.decisionReason) && (
        <div className="mt-2 rounded-lg border border-[#e2e8f0] bg-[#f8fafc] px-2.5 py-1.5 text-[11px] text-[#334155]">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <ShieldCheck className="h-3 w-3 text-[#0f2238]" />
            <span className="font-semibold text-[#0f2238]">Approval chain:</span>
            {trip.approvals.map((st, idx) => (
              <span
                key={`${st.level}-${idx}`}
                className={
                  st.status === 'approved'
                    ? 'text-[#15803d] font-medium'
                    : st.status === 'rejected'
                      ? 'text-[#b91c1c] font-medium'
                      : 'text-[#64748b]'
                }
              >
                {st.level} ({st.status}){idx < trip.approvals!.length - 1 ? ' →' : ''}
              </span>
            ))}
          </div>
          {trip.decisionReason && (
            <p className="mt-0.5 text-[#526072]">Note: {trip.decisionReason}</p>
          )}
        </div>
      )}

      {trip.reconciliationFlag && (
        <div className="mt-2 flex items-start gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-[#92400e]">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{trip.reconciliationFlag}</span>
        </div>
      )}

      <div className="mt-3 flex flex-wrap gap-1.5">
        {manage && trip.status === 'requested' && (
          <>
            <button
              type="button"
              onClick={() => onAction(trip.id, 'approve')}
              className="rounded-lg bg-[#168a4a] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#12723d] min-h-[34px] cursor-pointer"
            >
              Approve
            </button>
            <button
              type="button"
              onClick={() => onAction(trip.id, 'reject')}
              className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-[#b91c1c] transition hover:bg-red-50 min-h-[34px] cursor-pointer"
            >
              Reject
            </button>
          </>
        )}
        {manage && trip.status === 'booked' && (
          <>
            {onDispatch ? (
              <button
                type="button"
                onClick={() => onDispatch(trip)}
                className="inline-flex items-center gap-1 rounded-lg bg-[#f57c1f] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#de6c15] min-h-[34px] cursor-pointer"
              >
                <ClipboardCheck className="h-3.5 w-3.5" />
                Dispatch
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onAction(trip.id, 'start')}
                className="rounded-lg bg-[#f57c1f] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#de6c15] min-h-[34px] cursor-pointer"
              >
                Start
              </button>
            )}
            <button
              type="button"
              onClick={() => onAction(trip.id, 'cancel')}
              className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-[#0f2238] transition hover:bg-slate-200 min-h-[34px] cursor-pointer"
            >
              Cancel
            </button>
          </>
        )}
        {manage && trip.status === 'in_progress' && (
          <>
            {onReturn && (
              <button
                type="button"
                onClick={() => onReturn(trip)}
                className="inline-flex items-center gap-1 rounded-lg bg-[#168a4a] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#12723d] min-h-[34px] cursor-pointer"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Return &amp; Close
              </button>
            )}
            <button
              type="button"
              onClick={() => onAction(trip.id, 'cancel')}
              className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-[#0f2238] transition hover:bg-slate-200 min-h-[34px] cursor-pointer"
            >
              Cancel
            </button>
          </>
        )}
        {!manage && (trip.status === 'requested' || trip.status === 'booked') && (
          <button
            type="button"
            onClick={() => onAction(trip.id, 'cancel')}
            className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-[#0f2238] transition hover:bg-slate-200 min-h-[34px] cursor-pointer"
          >
            Cancel
          </button>
        )}
        {trip.reconciliationFlag ? null : trip.driverRating ? (
          <div className="w-full rounded-lg border border-amber-200 bg-amber-50/70 px-2.5 py-1.5 text-[11px] text-[#0f2238] flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="inline-flex items-center gap-1 font-semibold text-[#b45309]">
              <Star className="h-3 w-3 fill-[#f57c1f] text-[#f57c1f]" />
              {trip.driverRating.stars}/5
            </span>
            <span className="text-[#526072]">
              Punctuality {trip.driverRating.punctuality}/5 · Conduct {trip.driverRating.conduct}/5 · by {trip.driverRating.ratedBy}
            </span>
            {trip.driverRating.comment && (
              <span className="w-full text-[#334155]">"{trip.driverRating.comment}"</span>
            )}
          </div>
        ) : null}
        {onRate && trip.status === 'completed' && (
          <button
            type="button"
            onClick={() => onRate(trip)}
            className="inline-flex items-center gap-1 rounded-lg bg-[#f57c1f] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#de6c15] min-h-[34px] cursor-pointer"
          >
            <Star className="h-3.5 w-3.5" />
            {trip.driverRating ? 'Update Rating' : 'Rate Driver'}
          </button>
        )}
        <button
          type="button"
          onClick={() => onShowPath(trip.id)}
          className="inline-flex items-center gap-1 rounded-lg bg-[#0f2238] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#173252] min-h-[34px] cursor-pointer"
        >
          <Route className="h-3 w-3" />
          Path travelled
        </button>
      </div>
    </article>
  );
};

