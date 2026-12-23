import React from 'react';
import { AlertTriangle, ExternalLink, MapPin, Phone, Users } from 'lucide-react';
import { formatAgo, formatMins } from '../lib/api.ts';
import type { Vehicle, VehicleStatus } from '../types.ts';
import { StopList } from './StopList.tsx';

const STATUS_STYLE: Record<VehicleStatus, { label: string; textClass: string; dotClass: string }> = {
  moving: { label: 'Moving', textClass: 'text-[#15803d]', dotClass: 'bg-[#168a4a]' },
  booked: { label: 'Booked', textClass: 'text-[#b45309]', dotClass: 'bg-[#d98200]' },
  free: { label: 'Free', textClass: 'text-[#1d4ed8]', dotClass: 'bg-[#2563c9]' },
};

interface Props {
  vehicle: Vehicle;
  isAdmin: boolean;
  onShowOnMap: (id: number) => void;
  onCheckOff: (tripId: number, step: number) => void;
}

export const VehicleCard: React.FC<Props> = ({ vehicle, isAdmin, onShowOnMap, onCheckOff }) => {
  const st = STATUS_STYLE[vehicle.status];
  const t = vehicle.trip;
  const mapsUrl = vehicle.location
    ? `https://www.google.com/maps?q=${vehicle.location.lat},${vehicle.location.lng}`
    : null;

  return (
    <article className="rounded-xl border border-[#e2e8f0] bg-white p-4 transition hover:border-[#cbd5e1]">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-2">
            <h3 className="font-mono-num text-sm font-semibold text-[#0f2238]">{vehicle.plate}</h3>
            {vehicle.name && <span className="text-sm font-medium text-[#334155] truncate">{vehicle.name}</span>}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#526072]">
            {isAdmin ? (
              <>
                <span>Driver: {vehicle.driverName || 'not set'}</span>
                {vehicle.driverPhone && (
                  <>
                    <span aria-hidden="true">·</span>
                    <a
                      href={`tel:${vehicle.driverPhone}`}
                      className="inline-flex items-center gap-1 font-mono-num text-[#0f2238] hover:underline"
                    >
                      <Phone className="h-3 w-3" />
                      {vehicle.driverPhone}
                    </a>
                  </>
                )}
              </>
            ) : (
              <span className="inline-flex items-center gap-1">
                <Users className="h-3 w-3" />
                {vehicle.seats} passenger seats
              </span>
            )}
          </div>
          {(vehicle.fleetId || vehicle.category || vehicle.region || typeof vehicle.currentOdometer === 'number') && (
            <div className="mt-1 flex flex-wrap items-center gap-x-1.5 text-[11px] text-[#64748b] font-mono-num">
              {vehicle.fleetId && <span>{vehicle.fleetId}</span>}
              {vehicle.category && <span>· {vehicle.category}</span>}
              {vehicle.region && <span>· {vehicle.region}</span>}
              {typeof vehicle.currentOdometer === 'number' && <span>· {vehicle.currentOdometer.toLocaleString()} km</span>}
              {vehicle.availability && vehicle.availability !== 'Available' && vehicle.availability !== 'On Trip' && (
                <span className="font-sans font-semibold text-[#b91c1c]">· {vehicle.availability}</span>
              )}
            </div>
          )}
        </div>
        <span className={`inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap shrink-0 ${st.textClass}`}>
          <span className={`h-2 w-2 rounded-full ${st.dotClass}`} aria-hidden="true" />
          {st.label}
        </span>
      </div>

      {vehicle.location ? (
        <div className="mt-3 rounded-lg bg-[#f8fafc] px-3 py-2 text-xs text-[#334155]">
          <div className="flex items-start gap-1.5 font-medium text-[#0f2238]">
            <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#f57c1f]" />
            <span>{vehicle.place || 'Finding street and area…'}</span>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-1.5 text-[11px] text-[#526072]">
            <span>{vehicle.hasSignal ? 'Updated' : 'No signal · last seen'} {formatAgo(vehicle.location.at)}</span>
            {vehicle.status === 'moving' && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono-num">{Math.round(vehicle.location.speed)} km/h</span>
              </>
            )}
            {mapsUrl && (
              <>
                <span aria-hidden="true">·</span>
                <a
                  href={mapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-0.5 font-semibold text-[#0f2238] hover:underline"
                >
                  Exact spot
                  <ExternalLink className="h-2.5 w-2.5" />
                </a>
              </>
            )}
          </div>
        </div>
      ) : (
        isAdmin && <p className="mt-2.5 text-xs text-[#64748b]">No location received yet.</p>
      )}

      {t && (
        <div className="mt-3 border-t border-[#eef2f6] pt-3">
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-[#f57c1f] transition-all duration-300"
              style={{ width: `${t.percent || 0}%` }}
            />
          </div>
          <div className="mt-2">
            <StopList trip={t} canCheckOff onCheckOff={onCheckOff} />
          </div>
          <div className="mt-2 space-y-0.5 text-xs text-[#334155]">
            <p className="font-semibold text-[#0f2238] font-mono-num">
              {(t.nextKm ?? 0).toFixed(1)} km to {(t.done || 0) > 0 ? 'next destination' : 'pickup'}
            </p>
            <p className="font-mono-num text-[#526072]">
              {(t.remainingKm ?? 0).toFixed(1)} km left in total · about {formatMins(t.etaMin ?? 0)}
              {t.estimated ? ' (rough estimate)' : ''}
            </p>
            <p className="text-[#526072]">
              People: {t.passengers.length ? t.passengers.join(', ') : 'none listed'}
              {t.cargo ? ` · Cargo: ${t.cargo}` : ''}
            </p>
          </div>
        </div>
      )}

      {(vehicle.alerts.length > 0 || (isAdmin && vehicle.readiness && !vehicle.readiness.ready)) && (
        <div className="mt-2.5 space-y-1.5">
          {vehicle.alerts.map((alert) => (
            <div
              key={alert}
              className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-[#991b1b]"
            >
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{alert}</span>
            </div>
          ))}
          {isAdmin && vehicle.readiness?.blockers?.map((b) => (
            <div
              key={b}
              className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-[#991b1b]"
            >
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{b}</span>
            </div>
          ))}
        </div>
      )}
      {isAdmin && vehicle.readiness && vehicle.readiness.ready && vehicle.readiness.warnings.length > 0 && (
        <div className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-[#92400e]">
          {vehicle.readiness.warnings[0]}
        </div>
      )}

      {vehicle.location && (
        <div className="mt-3">
          <button
            type="button"
            onClick={() => onShowOnMap(vehicle.id)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f2238] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#173252] min-h-[34px] cursor-pointer"
          >
            Show on map
          </button>
        </div>
      )}
    </article>
  );
};
