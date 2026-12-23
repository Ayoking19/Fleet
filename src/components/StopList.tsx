import React from 'react';
import { Check, MapPin } from 'lucide-react';
import type { Trip } from '../types.ts';

interface Props {
  trip: Trip;
  canCheckOff?: boolean;
  onCheckOff?: (tripId: number, step: number) => void;
}

export const StopList: React.FC<Props> = ({ trip, canCheckOff = false, onCheckOff }) => {
  const points = [trip.origin, ...(trip.stops && trip.stops.length ? trip.stops : [trip.destination])];
  const active = trip.status === 'booked' || trip.status === 'in_progress';

  return (
    <div className="divide-y divide-[#eef2f6]">
      {points.map((p, i) => {
        const label = i === 0 ? 'Pickup' : `Destination ${i}`;
        const finished = i < (trip.done || 0);
        const isNext = active && i === (trip.done || 0);
        return (
          <div
            key={`${trip.id}-${i}`}
            className={`py-2 text-xs leading-snug ${
              finished ? 'text-slate-400 line-through' : isNext ? 'text-[#0f2238] font-semibold' : 'text-[#334155]'
            }`}
          >
            <div className="flex items-start gap-2">
              {finished ? (
                <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#168a4a]" />
              ) : (
                <MapPin className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${isNext ? 'text-[#f57c1f]' : 'text-slate-400'}`} />
              )}
              <div className="min-w-0 flex-1">
                <span>
                  {label}: {p.name}
                </span>
                {canCheckOff && isNext && onCheckOff && (
                  <div className="mt-1.5">
                    <button
                      type="button"
                      onClick={() => onCheckOff(trip.id, i)}
                      className="inline-flex items-center gap-1.5 rounded-md bg-[#f57c1f] px-2.5 py-1 text-xs font-semibold text-white transition hover:bg-[#de6c15] min-h-[30px] cursor-pointer"
                    >
                      <Check className="h-3 w-3" />
                      <span>{i === 0 ? 'Picked up' : 'Done here'}</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
};
