import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Clock,
  MapPin,
  Plus,
  Search,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import { api, formatDateTime, toLocalDateTimeInput } from '../lib/api.ts';
import { defaultBookDraft } from '../lib/draft.ts';
import type {
  AlternativeVehicle,
  AvailabilityResult,
  BookDraft,
  ConflictInfo,
  DurationPreset,
  GeoPoint,
  StopDraft,
  Vehicle,
} from '../types.ts';

const STATUS_LABELS = { moving: 'Moving', booked: 'Booked', free: 'Free' };

const DURATION_PRESETS: { key: DurationPreset; label: string; hours: number | null }[] = [
  { key: '2h', label: '2 hours', hours: 2 },
  { key: '6h', label: '6 hours', hours: 6 },
  { key: '1d', label: 'Whole day', hours: 24 },
  { key: '3d', label: '3 days', hours: 72 },
  { key: '7d', label: 'Whole week', hours: 168 },
  { key: 'custom', label: 'Custom', hours: null },
];

export function computeBookingHours(draft: BookDraft): number {
  const preset = DURATION_PRESETS.find((p) => p.key === draft.durationPreset);
  let hours = preset?.hours ?? 0;
  if (draft.durationPreset === 'custom') {
    const val = Number(draft.customDurationValue);
    if (Number.isFinite(val) && val > 0) {
      hours = draft.customDurationUnit === 'days' ? val * 24 : val;
    }
  }
  if (draft.when && draft.expectedEndOverride) {
    const startMs = Date.parse(draft.when);
    const endMs = Date.parse(draft.expectedEndOverride);
    if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs) {
      return Number(((endMs - startMs) / 3600e3).toFixed(2));
    }
  }
  return hours;
}

interface Props {
  role: 'admin' | 'user';
  vehicles: Vehicle[];
  draft: BookDraft;
  onDraftChange: (next: BookDraft) => void;
  onStartPicking: (key: string, label: string) => void;
  onToast: (msg: string, tone?: 'info' | 'success' | 'error') => void;
  onBooked: () => void;
}

export const BookingTab: React.FC<Props> = ({
  role,
  vehicles,
  draft,
  onDraftChange,
  onStartPicking,
  onToast,
  onBooked,
}) => {
  const [resultsMap, setResultsMap] = useState<Record<string, GeoPoint[]>>({});
  const [noResultsMap, setNoResultsMap] = useState<Record<string, boolean>>({});
  const [searchingMap, setSearchingMap] = useState<Record<string, boolean>>({});
  const [whenOpen, setWhenOpen] = useState(false);
  const [whenDate, setWhenDate] = useState('');
  const [whenTime, setWhenTime] = useState('');
  const [suggestions, setSuggestions] = useState<AlternativeVehicle[] | null>(null);
  const [availability, setAvailability] = useState<AvailabilityResult | null>(null);
  const [serverConflict, setServerConflict] = useState<{
    message: string;
    conflict: ConflictInfo;
    alternatives: AlternativeVehicle[];
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const timersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const reqSeqRef = useRef<Record<string, number>>({});

  const passengerList = useMemo(
    () => draft.passengersText.split('\n').map((s) => s.trim()).filter(Boolean),
    [draft.passengersText],
  );

  const durationHours = useMemo(() => computeBookingHours(draft), [draft]);

  const expectedEndIso = useMemo(() => {
    if (!draft.when || !durationHours || durationHours <= 0) return '';
    const startMs = Date.parse(draft.when);
    if (!Number.isFinite(startMs)) return '';
    return toLocalDateTimeInput(startMs + durationHours * 3600e3);
  }, [draft.when, durationHours]);

  // Live availability & overlap checking whenever window, passengers, or vehicle change
  useEffect(() => {
    if (!draft.when || !durationHours || durationHours < 0.5) {
      setAvailability(null);
      return;
    }
    const params = new URLSearchParams({
      when: draft.when,
      durationHours: String(durationHours),
      people: String(passengerList.length),
    });
    if (draft.vehicleId) params.set('vehicleId', draft.vehicleId);
    if (draft.origin.place) {
      params.set('lat', String(draft.origin.place.lat));
      params.set('lng', String(draft.origin.place.lng));
    }
    let cancelled = false;
    api<AvailabilityResult>(`/api/admin/availability?${params.toString()}`)
      .then((res) => {
        if (!cancelled) setAvailability(res);
      })
      .catch(() => {
        if (!cancelled) setAvailability(null);
      });
    return () => {
      cancelled = true;
    };
  }, [draft.when, durationHours, passengerList.length, draft.vehicleId, draft.origin.place?.lat, draft.origin.place?.lng]);

  const updateStop = (id: string, patch: Partial<StopDraft>) => {
    if (id === 'origin') {
      onDraftChange({ ...draft, origin: { ...draft.origin, ...patch } });
    } else {
      onDraftChange({
        ...draft,
        stops: draft.stops.map((s) => (s.id === id ? { ...s, ...patch } : s)),
      });
    }
  };

  const handleQueryChange = (id: string, query: string) => {
    updateStop(id, { query, place: null });
    setResultsMap((prev) => ({ ...prev, [id]: [] }));
    setNoResultsMap((prev) => ({ ...prev, [id]: false }));
    clearTimeout(timersRef.current[id]);
    const seq = (reqSeqRef.current[id] || 0) + 1;
    reqSeqRef.current[id] = seq;
    const clean = query.trim();
    if (clean.length < 3) return;
    timersRef.current[id] = setTimeout(async () => {
      try {
        const res = await api<GeoPoint[]>(`/api/admin/suggest-places?q=${encodeURIComponent(clean)}`);
        if (reqSeqRef.current[id] !== seq) return;
        setResultsMap((prev) => ({ ...prev, [id]: res }));
      } catch {
        // silent autocomplete fallback
      }
    }, 320);
  };

  const handleFind = async (id: string, query: string) => {
    clearTimeout(timersRef.current[id]);
    const seq = (reqSeqRef.current[id] || 0) + 1;
    reqSeqRef.current[id] = seq;
    const clean = query.trim();
    if (clean.length < 3) {
      onToast('Type at least 3 letters to search.', 'error');
      return;
    }
    setSearchingMap((prev) => ({ ...prev, [id]: true }));
    setNoResultsMap((prev) => ({ ...prev, [id]: false }));
    try {
      const res = await api<GeoPoint[]>(`/api/admin/search?q=${encodeURIComponent(clean)}`);
      if (reqSeqRef.current[id] !== seq) return;
      setResultsMap((prev) => ({ ...prev, [id]: res }));
      setNoResultsMap((prev) => ({ ...prev, [id]: res.length === 0 }));
      if (!res.length) {
        onToast('Nothing found. Try a nearby landmark or drop a pin on the map.', 'info');
      }
    } catch (err: any) {
      if (reqSeqRef.current[id] !== seq) return;
      onToast(err.message || 'Search failed.', 'error');
    } finally {
      if (reqSeqRef.current[id] === seq) {
        setSearchingMap((prev) => ({ ...prev, [id]: false }));
      }
    }
  };

  const handleChoosePlace = (id: string, place: GeoPoint) => {
    updateStop(id, { place, query: place.name });
    setResultsMap((prev) => ({ ...prev, [id]: [] }));
    setNoResultsMap((prev) => ({ ...prev, [id]: false }));
  };

  const handleAddStop = () => {
    if (draft.stops.length >= 10) {
      onToast('A booking can have up to 10 destinations.', 'error');
      return;
    }
    const id = `stop-${Date.now()}`;
    onDraftChange({
      ...draft,
      stops: [...draft.stops, { id, query: '', detail: '', place: null }],
    });
  };

  const handleRemoveStop = (id: string) => {
    if (draft.stops.length <= 1) return;
    clearTimeout(timersRef.current[id]);
    onDraftChange({
      ...draft,
      stops: draft.stops.filter((s) => s.id !== id),
    });
  };

  const openPicker = () => {
    const base = draft.when || toLocalDateTimeInput(Date.now() + 15 * 60e3);
    const [d = '', t = ''] = base.split('T');
    setWhenDate(d);
    setWhenTime(t.slice(0, 5));
    setWhenOpen(true);
  };

  const confirmPicker = () => {
    if (!whenDate || !whenTime) {
      onToast('Choose both a date and a time.', 'error');
      return;
    }
    setServerConflict(null);
    onDraftChange({
      ...draft,
      when: `${whenDate}T${whenTime}`,
      expectedEndOverride: '',
    });
    setWhenOpen(false);
  };

  const clearPicker = () => {
    setServerConflict(null);
    onDraftChange({ ...draft, when: '', expectedEndOverride: '' });
    setWhenOpen(false);
  };

  const handlePreset = (key: DurationPreset) => {
    setServerConflict(null);
    onDraftChange({ ...draft, durationPreset: key, expectedEndOverride: '' });
  };

  const handleSuggest = async () => {
    if (!draft.origin.place) {
      onToast('Choose the starting point first.', 'error');
      return;
    }
    const params = new URLSearchParams({
      lat: String(draft.origin.place.lat),
      lng: String(draft.origin.place.lng),
      people: String(passengerList.length),
    });
    if (draft.when && durationHours >= 0.5) {
      params.set('when', draft.when);
      params.set('durationHours', String(durationHours));
    }
    try {
      const list = await api<AlternativeVehicle[]>(`/api/admin/suggest?${params.toString()}`);
      setSuggestions(list);
      if (!list.length) {
        onToast('No free vehicle with enough seats is available for that time window.', 'info');
      }
    } catch (err: any) {
      onToast(err.message || 'Could not load suggestions.', 'error');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerConflict(null);

    if (!draft.origin.place) {
      onToast('Choose the starting point from search results or drop a pin.', 'error');
      return;
    }
    if (draft.stops.some((s) => !s.place)) {
      onToast('Choose every destination from search results or drop a pin.', 'error');
      return;
    }
    if (!draft.when) {
      onToast('Choose a starting date and time for this booking.', 'error');
      return;
    }
    if (!Number.isFinite(durationHours) || durationHours < 0.5 || durationHours > 720) {
      onToast('Specify a valid duration (between 30 minutes and 30 days).', 'error');
      return;
    }
    if (!draft.vehicleId) {
      onToast('Choose a vehicle to book.', 'error');
      return;
    }

    // Client-side overlap block when known
    if (availability?.selectedConflict) {
      const c = availability.selectedConflict;
      const v = vehicles.find((x) => String(x.id) === draft.vehicleId);
      setServerConflict({
        message: `${v?.plate || 'This vehicle'} is already booked or requested during this window.`,
        conflict: c,
        alternatives: availability.alternatives,
      });
      onToast('Vehicle is unavailable during this time. Pick a suggested free vehicle below.', 'error');
      return;
    }

    const withDetail = (s: StopDraft): GeoPoint => ({
      ...s.place!,
      name: [s.detail.trim(), s.place!.name].filter(Boolean).join(', '),
    });

    setSubmitting(true);
    try {
      await api('/api/admin/trips', {
        method: 'POST',
        body: {
          vehicleId: draft.vehicleId,
          origin: withDetail(draft.origin),
          stops: draft.stops.map(withDetail),
          passengers: passengerList,
          cargo: draft.cargo.trim(),
          when: draft.when,
          durationPreset: draft.durationPreset,
          durationHours,
          staffId: draft.staffId || '',
          department: draft.department || '',
          purpose: draft.purpose || '',
          justification: draft.justification || '',
          vehicleCategory: draft.vehicleCategory || '',
          tripScope: draft.tripScope || 'intra-state',
          costCentre: draft.costCentre || '',
          specialRequirements: draft.specialRequirements || '',
          emergencyPriority: draft.emergencyPriority || 'normal',
          shareable: Boolean(draft.shareable),
        },
      });
      onDraftChange(defaultBookDraft());
      setResultsMap({});
      setSuggestions(null);
      setAvailability(null);
      setServerConflict(null);
      onToast(
        role === 'admin'
          ? 'Vehicle booked! See the Active tab.'
          : 'Request sent. The transport office will approve it.',
        'success',
      );
      onBooked();
    } catch (err: any) {
      if (err.status === 409 && err.data?.conflict) {
        setServerConflict({
          message: err.message,
          conflict: err.data.conflict,
          alternatives: err.data.alternatives || [],
        });
      }
      onToast(err.message || 'Booking failed.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const renderPlaceField = (stop: StopDraft, label: string, placeholder: string, canRemove: boolean) => {
    const results = resultsMap[stop.id] || [];
    const searching = searchingMap[stop.id] || false;

    return (
      <div key={stop.id} className="space-y-1.5 border-b border-[#eef2f6] pb-3 last:border-b-0 last:pb-0">
        <div className="flex items-center justify-between gap-2">
          <label className="text-xs font-semibold text-[#0f2238]">{label}</label>
          {canRemove && (
            <button
              type="button"
              onClick={() => handleRemoveStop(stop.id)}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-[#b91c1c] hover:underline cursor-pointer"
            >
              <X className="h-3 w-3" />
              Remove
            </button>
          )}
        </div>

        <div className="flex gap-1.5">
          <input
            value={stop.query}
            onChange={(e) => handleQueryChange(stop.id, e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleFind(stop.id, stop.query);
              }
            }}
            placeholder={placeholder}
            className="flex-1 min-w-0 rounded-lg border border-[#cbd5e1] bg-white px-3 py-2 text-xs text-[#0f2238] outline-none focus:border-[#0f2238] focus:ring-2 focus:ring-[#0f2238]/10 min-h-[40px]"
          />
          <button
            type="button"
            disabled={searching}
            onClick={() => handleFind(stop.id, stop.query)}
            className="inline-flex items-center gap-1 rounded-lg bg-[#0f2238] px-3 py-2 text-xs font-semibold text-white hover:bg-[#173252] disabled:opacity-60 min-h-[40px] whitespace-nowrap cursor-pointer"
          >
            <Search className="h-3.5 w-3.5" />
            <span>{searching ? '…' : 'Find'}</span>
          </button>
        </div>

        {stop.place && (
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#15803d]">
            <Check className="h-3.5 w-3.5 shrink-0" />
            <span>Selected. Drag the pin on the map to fine-tune the exact spot.</span>
          </div>
        )}

        {results.length > 0 && (
          <div className="max-h-44 overflow-y-auto rounded-lg border border-[#e2e8f0] bg-[#f8fafc] divide-y divide-[#e2e8f0]">
            {results.map((r, i) => (
              <button
                key={`${r.lat}-${r.lng}-${i}`}
                type="button"
                onClick={() => handleChoosePlace(stop.id, r)}
                className="block w-full px-3 py-2 text-left text-xs text-[#0f2238] hover:bg-white transition cursor-pointer"
              >
                {r.name}
              </button>
            ))}
          </div>
        )}

        {!stop.place && !searching && results.length === 0 && noResultsMap[stop.id] && (
          <p className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 text-[11px] text-[#92400e]">
            No matching places found. Try a nearby landmark or click <strong>Drop pin on map</strong> below.
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onStartPicking(stop.id, label)}
            className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1.5 text-[11px] font-semibold text-[#0f2238] hover:bg-slate-200 min-h-[32px] cursor-pointer"
          >
            <MapPin className="h-3 w-3 text-[#f57c1f]" />
            Drop pin on map
          </button>
          <input
            value={stop.detail}
            onChange={(e) => updateStop(stop.id, { detail: e.target.value })}
            placeholder="House number, gate, floor (optional)"
            className="flex-1 min-w-0 w-full sm:w-auto sm:min-w-[160px] rounded-lg border border-[#cbd5e1] bg-white px-2.5 py-1.5 text-xs text-[#0f2238] outline-none focus:border-[#0f2238] min-h-[32px]"
          />
        </div>
      </div>
    );
  };

  const activeConflict = serverConflict
    ? serverConflict
    : availability?.selectedConflict
      ? {
          message: 'This vehicle is already booked or requested during your selected window.',
          conflict: availability.selectedConflict,
          alternatives: availability.alternatives,
        }
      : null;

  return (
    <form onSubmit={handleSubmit} className="space-y-4 rounded-xl border border-[#e2e8f0] bg-white p-4" noValidate>
      <div>
        <h3 className="text-sm font-bold text-[#0f2238]">New booking</h3>
        <p className="mt-0.5 text-xs text-[#526072]">
          Add pickup, destinations, start time, and longest expected duration.
        </p>
      </div>

      {/* Places section */}
      <div className="space-y-3">
        {renderPlaceField(draft.origin, 'Starting point', 'Street, estate or landmark', false)}
        {draft.stops.map((s, idx) =>
          renderPlaceField(s, `Destination ${idx + 1}`, idx === 0 ? 'Destination street or landmark' : 'Next destination', draft.stops.length > 1),
        )}
        <button
          type="button"
          onClick={handleAddStop}
          className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-[#cbd5e1] bg-[#f8fafc] py-2 text-xs font-semibold text-[#0f2238] transition hover:bg-slate-100 min-h-[38px] cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          Add another destination ({draft.stops.length}/10)
        </button>
      </div>

      {/* Passengers & cargo */}
      <div className="space-y-2 border-t border-[#eef2f6] pt-3">
        <label className="block text-xs font-semibold text-[#0f2238]">
          People in the vehicle ({passengerList.length})
        </label>
        <textarea
          rows={3}
          value={draft.passengersText}
          onChange={(e) => onDraftChange({ ...draft, passengersText: e.target.value })}
          placeholder="One name per line"
          className="w-full rounded-lg border border-[#cbd5e1] bg-white px-3 py-2 text-xs text-[#0f2238] outline-none focus:border-[#0f2238] focus:ring-2 focus:ring-[#0f2238]/10"
        />
        <input
          value={draft.cargo}
          onChange={(e) => onDraftChange({ ...draft, cargo: e.target.value })}
          placeholder="Goods / cargo description (optional)"
          className="w-full rounded-lg border border-[#cbd5e1] bg-white px-3 py-2 text-xs text-[#0f2238] outline-none focus:border-[#0f2238] min-h-[40px]"
        />
      </div>

      {/* Start Date & Time + Custom Picker */}
      <div className="space-y-2 border-t border-[#eef2f6] pt-3">
        <label className="block text-xs font-semibold text-[#0f2238]">
          Pickup date & time (required)
        </label>
        <button
          type="button"
          onClick={openPicker}
          className="flex w-full items-center justify-between rounded-lg border border-[#cbd5e1] bg-[#f8fafc] px-3 py-2.5 text-left text-xs font-semibold text-[#0f2238] transition hover:bg-slate-100 min-h-[42px] cursor-pointer"
        >
          <span className="inline-flex items-center gap-2">
            <Clock className="h-4 w-4 text-[#f57c1f]" />
            {draft.when ? formatDateTime(draft.when) : 'Choose date and time'}
          </span>
          <span className="text-[11px] font-medium text-[#526072]">Edit</span>
        </button>

        {whenOpen && (
          <div className="relative space-y-2.5 rounded-xl border border-[#cbd5e1] bg-[#f8fafc] p-3">
            <button
              type="button"
              onClick={() => setWhenOpen(false)}
              aria-label="Close date and time picker"
              className="absolute top-2.5 right-2.5 rounded-lg p-1 text-slate-500 hover:bg-white hover:text-[#0f2238] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
            <p className="text-xs font-semibold text-[#0f2238]">Set pickup time</p>
            <div className="grid grid-cols-2 gap-2">
              <label className="block text-[11px] font-medium text-[#526072]">
                Date
                <input
                  type="date"
                  value={whenDate}
                  onChange={(e) => setWhenDate(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#cbd5e1] bg-white px-2.5 py-2 text-xs text-[#0f2238]"
                />
              </label>
              <label className="block text-[11px] font-medium text-[#526072]">
                Time
                <input
                  type="time"
                  value={whenTime}
                  onChange={(e) => setWhenTime(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-[#cbd5e1] bg-white px-2.5 py-2 text-xs text-[#0f2238]"
                />
              </label>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={confirmPicker}
                className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg bg-[#f57c1f] py-2 text-xs font-semibold text-white hover:bg-[#de6c15] min-h-[36px] cursor-pointer"
              >
                <Check className="h-3.5 w-3.5" />
                Confirm
              </button>
              <button
                type="button"
                onClick={clearPicker}
                className="rounded-lg bg-white border border-[#cbd5e1] px-3 py-2 text-xs font-semibold text-[#0f2238] hover:bg-slate-100 min-h-[36px] cursor-pointer"
              >
                Clear
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Required Duration & Longest Expected Time */}
      <div className="space-y-2.5 border-t border-[#eef2f6] pt-3">
        <div>
          <label className="block text-xs font-semibold text-[#0f2238]">
            How long are you booking this driver? (required)
          </label>
          <p className="mt-0.5 text-[11px] text-[#526072]">
            Select the preset or enter the longest expected time this trip could last.
          </p>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          {DURATION_PRESETS.map((p) => {
            const active = draft.durationPreset === p.key;
            return (
              <button
                key={p.key}
                type="button"
                onClick={() => handlePreset(p.key)}
                className={`rounded-lg px-1.5 sm:px-2 py-2 text-[11px] sm:text-xs font-semibold transition min-h-[36px] whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#0f2238] text-white'
                    : 'bg-slate-100 text-[#334155] hover:bg-slate-200'
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>

        {draft.durationPreset === 'custom' && (
          <div className="flex gap-2">
            <input
              type="number"
              min={0.5}
              max={draft.customDurationUnit === 'days' ? 30 : 720}
              step={draft.customDurationUnit === 'days' ? 1 : 0.5}
              value={draft.customDurationValue}
              onChange={(e) => {
                setServerConflict(null);
                onDraftChange({ ...draft, customDurationValue: e.target.value, expectedEndOverride: '' });
              }}
              placeholder="Length"
              className="w-28 rounded-lg border border-[#cbd5e1] bg-white px-3 py-2 text-xs font-mono-num text-[#0f2238]"
            />
            <select
              value={draft.customDurationUnit}
              onChange={(e) => {
                setServerConflict(null);
                onDraftChange({
                  ...draft,
                  customDurationUnit: e.target.value === 'days' ? 'days' : 'hours',
                  expectedEndOverride: '',
                });
              }}
              className="flex-1 rounded-lg border border-[#cbd5e1] bg-white px-3 py-2 text-xs text-[#0f2238]"
            >
              <option value="hours">Hours</option>
              <option value="days">Days</option>
            </select>
          </div>
        )}

        {draft.when && (
          <div className="rounded-lg bg-[#f8fafc] border border-[#e2e8f0] p-2.5 space-y-1.5">
            <label className="block text-[11px] font-semibold text-[#0f2238]">
              Longest expected return time
            </label>
            <input
              type="datetime-local"
              value={draft.expectedEndOverride || expectedEndIso}
              min={draft.when}
              onChange={(e) => {
                setServerConflict(null);
                onDraftChange({ ...draft, expectedEndOverride: e.target.value });
              }}
              className="w-full rounded-lg border border-[#cbd5e1] bg-white px-2.5 py-1.5 text-xs font-mono-num text-[#0f2238]"
            />
            <p className="text-[11px] text-[#526072]">
              Reserves vehicle for <strong className="font-mono-num text-[#0f2238]">{durationHours || 0} hours</strong> to prevent double-booking.
            </p>
          </div>
        )}
      </div>

      {/* Vehicle selection & suggestions */}
      <div className="space-y-2.5 border-t border-[#eef2f6] pt-3">
        <button
          type="button"
          onClick={handleSuggest}
          className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#0f2238] py-2.5 text-xs font-semibold text-white transition hover:bg-[#173252] min-h-[40px] cursor-pointer"
        >
          <Sparkles className="h-3.5 w-3.5 text-[#f57c1f]" />
          Suggest best free vehicle
        </button>

        {suggestions && (
          <div className="space-y-1.5">
            {suggestions.length === 0 ? (
              <p className="text-xs text-[#526072]">No free vehicle fits this seat count and time window.</p>
            ) : (
              suggestions.map((v, i) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => {
                    setServerConflict(null);
                    onDraftChange({ ...draft, vehicleId: String(v.id) });
                  }}
                  className="flex w-full items-center justify-between gap-2 rounded-lg border border-[#e2e8f0] bg-[#f8fafc] px-3 py-2 text-left text-xs text-[#0f2238] hover:border-[#f57c1f] hover:bg-orange-50/40 transition cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    {i === 0 && <Star className="h-3.5 w-3.5 text-[#f57c1f] fill-[#f57c1f]" />}
                    <span className="font-mono-num font-semibold">{v.plate}</span>
                    <span>{v.name}</span>
                  </span>
                  <span className="text-[11px] text-[#526072] font-mono-num whitespace-nowrap">
                    {v.km === null ? `${v.seats} seats` : `${v.km.toFixed(1)} km away`}
                  </span>
                </button>
              ))
            )}
          </div>
        )}

        <label className="block text-xs font-semibold text-[#0f2238]">Vehicle</label>
        <select
          value={draft.vehicleId}
          onChange={(e) => {
            setServerConflict(null);
            onDraftChange({ ...draft, vehicleId: e.target.value });
          }}
          className="w-full rounded-lg border border-[#cbd5e1] bg-white px-3 py-2.5 text-xs text-[#0f2238] outline-none focus:border-[#0f2238] min-h-[42px]"
        >
          <option value="">Choose a vehicle</option>
          {vehicles.map((v) => {
            const clash = availability?.busyMap?.[v.id];
            return (
              <option key={v.id} value={v.id}>
                {v.plate} {v.name} ({v.seats} seats, {clash ? 'TIME CONFLICT' : STATUS_LABELS[v.status]})
              </option>
            );
          })}
        </select>

        {/* Double-booking conflict block banner + free alternatives */}
        {activeConflict && (
          <div className="space-y-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-[#991b1b]">
            <div className="flex items-start gap-2 font-semibold">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{activeConflict.message}</span>
            </div>
            <p className="text-[11px] text-[#7f1d1d]">
              Existing window: {formatDateTime(activeConflict.conflict.startAt)} →{' '}
              {formatDateTime(activeConflict.conflict.endAt)} ({activeConflict.conflict.durationLabel})
            </p>
            {activeConflict.alternatives.length > 0 ? (
              <div className="pt-1 space-y-1.5">
                <p className="text-[11px] font-semibold text-[#0f2238]">
                  Free alternatives for this exact window:
                </p>
                {activeConflict.alternatives.map((alt) => (
                  <button
                    key={alt.id}
                    type="button"
                    onClick={() => {
                      setServerConflict(null);
                      onDraftChange({ ...draft, vehicleId: String(alt.id) });
                    }}
                    className="flex w-full items-center justify-between gap-2 rounded-lg border border-red-200 bg-white px-2.5 py-2 text-left text-xs font-medium text-[#0f2238] hover:border-[#168a4a] transition cursor-pointer"
                  >
                    <span>
                      <span className="font-mono-num font-semibold">{alt.plate}</span> {alt.name}
                    </span>
                    <span className="font-mono-num text-[11px] text-[#15803d] whitespace-nowrap">
                      {alt.seats} seats{alt.km !== null ? ` · ${alt.km.toFixed(1)} km` : ''}
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-[11px] font-medium text-[#7f1d1d]">
                No other vehicle is free with enough seats during this window. Try a different time.
              </p>
            )}
          </div>
        )}
      </div>

      {/* Enterprise Request & Approval Metadata (Modules 5 & 7) */}
      <details className="rounded-xl border border-[#e2e8f0] bg-[#f8fafc] px-3 py-2">
        <summary className="cursor-pointer text-xs font-semibold text-[#0f2238] select-none">
          Business details &amp; approval routing (optional)
        </summary>
        <div className="mt-2.5 space-y-2 text-xs">
          <div className="grid grid-cols-2 gap-2">
            <input
              value={draft.department || ''}
              onChange={(e) => onDraftChange({ ...draft, department: e.target.value })}
              placeholder="Department"
              className="rounded-lg border border-[#cbd5e1] bg-white px-2.5 py-2 text-xs text-[#0f2238]"
            />
            <input
              value={draft.staffId || ''}
              onChange={(e) => onDraftChange({ ...draft, staffId: e.target.value })}
              placeholder="Staff ID"
              className="rounded-lg border border-[#cbd5e1] bg-white px-2.5 py-2 text-xs text-[#0f2238]"
            />
          </div>
          <input
            value={draft.purpose || ''}
            onChange={(e) => onDraftChange({ ...draft, purpose: e.target.value })}
            placeholder="Purpose of trip (e.g. Site visit, Client meeting)"
            className="w-full rounded-lg border border-[#cbd5e1] bg-white px-2.5 py-2 text-xs text-[#0f2238]"
          />
          <textarea
            rows={2}
            value={draft.justification || ''}
            onChange={(e) => onDraftChange({ ...draft, justification: e.target.value })}
            placeholder="Business justification"
            className="w-full rounded-lg border border-[#cbd5e1] bg-white px-2.5 py-2 text-xs text-[#0f2238]"
          />
          <div className="grid grid-cols-2 gap-2">
            <select
              value={draft.tripScope || 'intra-state'}
              onChange={(e) => onDraftChange({ ...draft, tripScope: e.target.value === 'inter-state' ? 'inter-state' : 'intra-state' })}
              className="rounded-lg border border-[#cbd5e1] bg-white px-2.5 py-2 text-xs text-[#0f2238]"
            >
              <option value="intra-state">Intra-state trip</option>
              <option value="inter-state">Inter-state trip (Multi-approval)</option>
            </select>
            <input
              value={draft.costCentre || ''}
              onChange={(e) => onDraftChange({ ...draft, costCentre: e.target.value })}
              placeholder="Cost centre"
              className="rounded-lg border border-[#cbd5e1] bg-white px-2.5 py-2 text-xs text-[#0f2238]"
            />
          </div>
          <select
            value={draft.emergencyPriority || 'normal'}
            onChange={(e) => onDraftChange({ ...draft, emergencyPriority: e.target.value === 'network_emergency' ? 'network_emergency' : 'normal' })}
            className="w-full rounded-lg border border-[#cbd5e1] bg-white px-2.5 py-2 text-xs text-[#0f2238]"
          >
            <option value="normal">Normal priority</option>
            <option value="network_emergency">Emergency network restoration</option>
          </select>
          <input
            value={draft.specialRequirements || ''}
            onChange={(e) => onDraftChange({ ...draft, specialRequirements: e.target.value })}
            placeholder="Special requirements (escort, heavy gear, etc.)"
            className="w-full rounded-lg border border-[#cbd5e1] bg-white px-2.5 py-2 text-xs text-[#0f2238]"
          />
          <label className="flex items-center gap-2 text-[11px] text-[#334155]">
            <input
              type="checkbox"
              checked={Boolean(draft.shareable)}
              onChange={(e) => onDraftChange({ ...draft, shareable: e.target.checked })}
            />
            Allow ride sharing / trip consolidation with nearby staff trips
          </label>
        </div>
      </details>

      {(() => {
        const sel = vehicles.find((v) => String(v.id) === draft.vehicleId);
        if (!sel?.readiness || sel.readiness.ready) return null;
        return (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-[#92400e] space-y-1">
            <p className="font-semibold">Pre-dispatch hold notice for {sel.plate}</p>
            <ul className="list-disc pl-4 space-y-0.5 text-[11px]">
              {sel.readiness.blockers.map((b) => <li key={b}>{b}</li>)}
            </ul>
          </div>
        );
      })()}

      <button
        type="submit"
        disabled={submitting || Boolean(availability?.selectedConflict)}
        className="w-full rounded-lg bg-[#f57c1f] py-3 text-sm font-semibold text-white transition hover:bg-[#de6c15] disabled:bg-slate-300 disabled:text-slate-600 min-h-[46px] cursor-pointer"
      >
        {submitting
          ? 'Booking…'
          : availability?.selectedConflict
            ? 'Time conflict — choose a free vehicle'
            : role === 'admin'
              ? 'Book vehicle'
              : 'Send booking request'}
      </button>
    </form>
  );
};
