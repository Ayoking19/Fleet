import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileCheck2,
  FileText,
  Fuel,
  History,
  LogOut,
  Navigation,
  Play,
  Radio,
  Square,
  Truck,
  UserCircle2,
} from 'lucide-react';
import { api, formatDateTime, isNetworkError } from '../lib/api.ts';
import { readSharingPref, writeSharingPref } from '../lib/draft.ts';
import type { DriverData, IncidentRecord, Trip } from '../types.ts';
import { ReturnTripModal } from './enterprise/DispatchReturnModals.tsx';
import { PolicyPanel } from './enterprise/PolicyAndAudit.tsx';
import { ProfilePanel } from './ProfilePanel.tsx';
import { PWAInstallButton } from './PWAInstallButton.tsx';
import { ReportsPanel } from './ReportsPanel.tsx';
import { StopList } from './StopList.tsx';

const INCIDENT_TYPES: IncidentRecord['type'][] = [
  'Vehicle Breakdown',
  'Road Accident',
  'Vehicle Damage',
  'Traffic Violation',
  'Security Threat',
  'Passenger Safety',
  'Theft / Attempted Theft',
];

interface Props {
  company: string;
  onLogout: () => void;
  onToast: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

export const DriverView: React.FC<Props> = ({ company, onLogout, onToast }) => {
  const [data, setData] = useState<DriverData | null>(null);
  const [activeTab, setActiveTab] = useState<'trips' | 'fuel' | 'history' | 'incident' | 'policy' | 'report' | 'profile'>('trips');
  const [returnTrip, setReturnTrip] = useState<Trip | null>(null);
  const [fuelLitres, setFuelLitres] = useState('');
  const [fuelPrice, setFuelPrice] = useState('950');
  const [fuelStation, setFuelStation] = useState('');
  const [fuelOdo, setFuelOdo] = useState('');
  const [fuelRef, setFuelRef] = useState('');
  const [fuelNotes, setFuelNotes] = useState('');
  const [fuelSending, setFuelSending] = useState(false);
  const [incType, setIncType] = useState<IncidentRecord['type']>('Vehicle Breakdown');
  const [incSeverity, setIncSeverity] = useState<IncidentRecord['severity']>('medium');
  const [incLocation, setIncLocation] = useState('');
  const [incOccurredAt, setIncOccurredAt] = useState('');
  const [incEvidence, setIncEvidence] = useState('');
  const [incDesc, setIncDesc] = useState('');
  const [incSending, setIncSending] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [gpsStatus, setGpsStatus] = useState('Location sharing is off.');
  const watchRef = useRef<number | null>(null);
  const latestRef = useRef<{ lat: number; lng: number; speed: number | null } | null>(null);
  const sendTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const wakeLockRef = useRef<any>(null);
  const pollInFlightRef = useRef(false);
  const pollFailCountRef = useRef(0);

  const loadMe = async (isBackground = false) => {
    if (isBackground && (document.hidden || pollInFlightRef.current)) return;
    pollInFlightRef.current = true;
    try {
      const me = await api<DriverData>('/api/driver/me');
      pollFailCountRef.current = 0;
      setData(me);
    } catch (err: any) {
      if (err.status === 401) {
        onLogout();
        return;
      }
      if (isBackground) {
        if (document.hidden) return;
        pollFailCountRef.current += 1;
        if (pollFailCountRef.current === 3) {
          onToast(
            isNetworkError(err)
              ? 'Unable to refresh trips. Please check your network connection.'
              : err.message || 'Could not refresh trips.',
            'error',
          );
        }
      } else {
        onToast(
          isNetworkError(err)
            ? 'Please check your network connection and try again.'
            : err.message || 'Could not refresh trips.',
          'error',
        );
      }
    } finally {
      pollInFlightRef.current = false;
    }
  };

  useEffect(() => {
    loadMe(false);
    const poll = setInterval(() => {
      if (!document.hidden) loadMe(true);
    }, 5000);
    const onVisibility = () => {
      if (!document.hidden) {
        pollFailCountRef.current = 0;
        loadMe(true);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    if (readSharingPref()) startSharing();
    return () => {
      clearInterval(poll);
      document.removeEventListener('visibilitychange', onVisibility);
      stopSharing(false);
    };
  }, []);

  const sendLocation = async () => {
    if (!latestRef.current) return;
    try {
      await api('/api/driver/location', { method: 'POST', body: latestRef.current });
      setGpsStatus(`Location sent at ${new Date().toLocaleTimeString()}`);
    } catch (err: any) {
      setGpsStatus(
        isNetworkError(err)
          ? 'Waiting for network connection…'
          : `Could not send location: ${err.message}`,
      );
    }
  };

  const keepAwake = async () => {
    try {
      wakeLockRef.current = await (navigator as any).wakeLock?.request('screen');
    } catch {
      // wake lock unavailable
    }
  };

  const startSharing = () => {
    if (!navigator.geolocation) {
      onToast('This device does not support location sharing.', 'error');
      return;
    }
    if (watchRef.current !== null) return;
    let first = true;
    watchRef.current = navigator.geolocation.watchPosition(
      (p) => {
        const { latitude, longitude, speed } = p.coords;
        latestRef.current = {
          lat: latitude,
          lng: longitude,
          speed: speed === null ? null : speed * 3.6,
        };
        if (first) {
          first = false;
          sendLocation();
        }
      },
      (err) => {
        setGpsStatus(`Location error: ${err.message}`);
        if (err.code === 1) stopSharing(true);
      },
      { enableHighAccuracy: true, maximumAge: 5000 },
    );
    sendTimerRef.current = setInterval(sendLocation, 10000);
    keepAwake();
    writeSharingPref(true);
    setSharing(true);
    setGpsStatus('Finding your GPS location…');
  };

  const stopSharing = (clearPref: boolean) => {
    if (watchRef.current !== null) {
      navigator.geolocation.clearWatch(watchRef.current);
      watchRef.current = null;
    }
    if (sendTimerRef.current) {
      clearInterval(sendTimerRef.current);
      sendTimerRef.current = null;
    }
    wakeLockRef.current?.release?.().catch?.(() => {});
    wakeLockRef.current = null;
    latestRef.current = null;
    if (clearPref) writeSharingPref(false);
    setSharing(false);
    setGpsStatus('Location sharing is off.');
  };

  useEffect(() => {
    const onVis = () => {
      if (watchRef.current !== null && document.visibilityState === 'visible') keepAwake();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  const handleStartTrip = async (tripId: number) => {
    try {
      await api(`/api/driver/trips/${tripId}/start`, { method: 'POST' });
      onToast('Trip started. Follow directions to the pickup point.', 'success');
      loadMe();
    } catch (err: any) {
      onToast(err.message || 'Could not start trip.', 'error');
    }
  };

  const handleLogout = () => {
    stopSharing(true);
    onLogout();
  };

  const handleSubmitIncident = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!incDesc.trim()) return onToast('Please describe what happened.', 'error');
    setIncSending(true);
    try {
      const activeTrip = data?.trips.find((t) => t.status === 'in_progress') || null;
      await api('/api/enterprise/incidents', {
        method: 'POST',
        body: {
          tripId: activeTrip?.id || null,
          type: incType,
          severity: incSeverity,
          location: incLocation.trim() || undefined,
          occurredAt: incOccurredAt || undefined,
          evidenceNotes: incEvidence.trim() || undefined,
          description: incDesc.trim(),
        },
      });
      setIncLocation('');
      setIncOccurredAt('');
      setIncEvidence('');
      setIncDesc('');
      onToast('Incident reported to Fleet Operations.', 'success');
    } catch (err: any) {
      onToast(err.message || 'Could not submit incident report.', 'error');
    } finally {
      setIncSending(false);
    }
  };

  const handleSubmitFuel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fuelLitres || !fuelPrice) return onToast('Enter litres and price per litre.', 'error');
    setFuelSending(true);
    try {
      await api('/api/driver/fuel', {
        method: 'POST',
        body: {
          litres: Number(fuelLitres),
          unitPrice: Number(fuelPrice),
          station: fuelStation.trim(),
          odometer: Number(fuelOdo) || undefined,
          cardRef: fuelRef.trim(),
          notes: fuelNotes.trim(),
        },
      });
      setFuelLitres('');
      setFuelStation('');
      setFuelOdo('');
      setFuelRef('');
      setFuelNotes('');
      onToast('Fuel fill-up logged to Fleet Operations.', 'success');
      loadMe();
    } catch (err: any) {
      onToast(err.message || 'Could not log fuel purchase.', 'error');
    } finally {
      setFuelSending(false);
    }
  };

  const renderTripCard = (t: Trip) => {
    const points = [t.origin, ...(t.stops?.length ? t.stops : [t.destination])];
    const done = Math.min(t.done || 0, points.length - 1);
    const next = points[done];
    const fromParam = done > 0 ? `&origin=${points[done - 1].lat},${points[done - 1].lng}` : '';
    const heading =
      done === 0
        ? "Go to the official's pickup point"
        : done === 1
          ? "To the official's first destination"
          : 'To the next location of the official';
    const mapsUrl = `https://www.google.com/maps/dir/?api=1${fromParam}&destination=${next.lat},${next.lng}`;

    return (
      <article key={t.id} className="rounded-2xl border border-[#e2e8f0] bg-white p-4 space-y-3 shadow-xs">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-[11px] font-semibold text-[#f57c1f]">
              {t.status === 'in_progress' ? 'Active trip' : 'Assigned booking'}
            </p>
            <h3 className="mt-0.5 text-base font-bold text-[#0f2238]">{heading}</h3>
          </div>
          <span className="font-mono-num text-xs font-semibold text-[#526072]">
            {t.durationLabel}
          </span>
        </div>

        <div className="rounded-xl bg-[#f8fafc] p-3 text-sm font-semibold text-[#0f2238]">
          {next.name}
        </div>

        <p className="text-xs text-[#526072]">
          People: {t.passengers.length ? t.passengers.join(', ') : 'none listed'} · Return by{' '}
          {formatDateTime(t.expectedEndAt)}
        </p>

        <a
          href={mapsUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0f2238] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#173252] min-h-[48px]"
        >
          <Navigation className="h-4 w-4 text-[#f57c1f]" />
          Open directions
        </a>

        <StopList trip={t} canCheckOff={false} />

        {t.status === 'booked' && (
          <button
            type="button"
            onClick={() => handleStartTrip(t.id)}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#f57c1f] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#de6c15] min-h-[48px] cursor-pointer"
          >
            <Play className="h-4 w-4" />
            Start trip
          </button>
        )}

        {t.status === 'in_progress' && (
          <button
            type="button"
            onClick={() => setReturnTrip(t)}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#15803d] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#166534] min-h-[48px] cursor-pointer"
          >
            <CheckCircle2 className="h-4 w-4" />
            Return &amp; Close Trip
          </button>
        )}
      </article>
    );
  };

  return (
    <div className="min-h-screen bg-[#f4f6f9] flex flex-col pb-20 sm:pb-8">
      <header className="no-print sticky top-0 z-30 flex h-14 items-center justify-between gap-2 sm:gap-3 bg-[#0f2238] px-3 sm:px-4 text-white border-b border-white/10">
        <div className="flex items-center gap-2 min-w-0">
          <Truck className="h-5 w-5 text-[#f57c1f] shrink-0" />
          <span className="text-sm font-bold truncate" style={{ fontFamily: 'var(--font-display)' }}>
            {company}
          </span>
        </div>
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <PWAInstallButton variant="header" />
          <button
            type="button"
            onClick={() => setActiveTab('profile')}
            title="My Profile"
            aria-label="My Profile"
            className={`inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] sm:text-xs font-semibold text-white transition min-h-[34px] whitespace-nowrap cursor-pointer ${
              activeTab === 'profile' ? 'bg-[#f57c1f]' : 'bg-white/10 hover:bg-white/20'
            }`}
          >
            <UserCircle2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Profile</span>
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-2 sm:px-2.5 py-1.5 text-[11px] sm:text-xs font-semibold text-white hover:bg-white/20 min-h-[34px] whitespace-nowrap cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Log out</span>
          </button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-4xl flex-1 p-3 sm:p-4 space-y-3 sm:space-y-4">
        {/* GPS sharing panel */}
        <section className="no-print rounded-2xl border border-[#e2e8f0] bg-white p-3.5 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs text-[#526072]">Driver workspace</p>
              <h2 className="mt-0.5 font-mono-num text-lg font-bold text-[#0f2238]">
                {data ? `${data.plate} ${data.name}` : 'Loading vehicle…'}
              </h2>
              {data?.driverName && (
                <p className="text-xs text-[#526072]">Driver: {data.driverName}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => (sharing ? stopSharing(true) : startSharing())}
              className={`inline-flex items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold text-white transition min-h-[48px] cursor-pointer ${
                sharing ? 'bg-[#b91c1c] hover:bg-[#991b1b]' : 'bg-[#f57c1f] hover:bg-[#de6c15]'
              }`}
            >
              {sharing ? <Square className="h-4 w-4" /> : <Radio className="h-4 w-4" />}
              <span>{sharing ? 'Stop sharing' : 'Start sharing location'}</span>
            </button>
          </div>
          <p className="mt-3 text-xs font-medium text-[#334155]">{gpsStatus}</p>
          <p className="mt-1 text-[11px] text-[#526072]">
            Keep this page open with your screen on while driving so the office sees live movement.
          </p>
        </section>

        {/* Policy acknowledgement reminder banner */}
        {data && !data.policyAcceptedAt && activeTab !== 'policy' && (
          <div className="no-print flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
            <span className="inline-flex items-center gap-2 font-medium">
              <FileCheck2 className="h-4 w-4 text-[#b45309] shrink-0" />
              Please review and digitally acknowledge the 15-rule Vehicle Usage Policy.
            </span>
            <button
              type="button"
              onClick={() => setActiveTab('policy')}
              className="rounded-lg bg-[#0f2238] px-3 py-1.5 text-[11px] font-semibold text-white cursor-pointer"
            >
              Review Policy
            </button>
          </div>
        )}

        {/* Desktop tab selector */}
        <div className="no-print hidden sm:flex items-center gap-1 overflow-x-auto rounded-xl bg-slate-200/70 p-1">
          {(
            [
              ['trips', 'Trips', Navigation],
              ['fuel', 'Log Fuel', Fuel],
              ['history', `History (${data?.history.length || 0})`, History],
              ['incident', 'Incident', AlertTriangle],
              ['policy', 'Policy', FileCheck2],
              ['report', 'Report', FileText],
            ] as const
          ).map(([key, label, Icon]) => (
            <button
              key={key}
              type="button"
              onClick={() => setActiveTab(key)}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-2.5 text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                activeTab === key ? 'bg-[#0f2238] text-white' : 'text-[#526072] hover:text-[#0f2238]'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              {label}
            </button>
          ))}
        </div>

        {/* Content */}
        {activeTab === 'fuel' && (
          <section className="no-print rounded-2xl border border-[#e2e8f0] bg-white p-3.5 sm:p-5 space-y-3">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-bold text-[#0f2238]">
                <Fuel className="h-4 w-4 text-[#f57c1f]" />
                Log Fuel Fill-Up
              </h3>
              <p className="mt-0.5 text-xs text-[#526072]">
                Submit real fuel receipts and odometer readings directly from the station.
              </p>
            </div>
            <form onSubmit={handleSubmitFuel} className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <label className="space-y-1 font-medium text-[#0f2238]">
                Litres purchased
                <input type="number" step="0.1" value={fuelLitres} onChange={(e) => setFuelLitres(e.target.value)} placeholder="e.g. 38" className="w-full rounded-lg border border-[#cbd5e1] bg-white px-3 py-2 text-xs text-[#0f2238]" required />
              </label>
              <label className="space-y-1 font-medium text-[#0f2238]">
                Price per litre (₦)
                <input type="number" value={fuelPrice} onChange={(e) => setFuelPrice(e.target.value)} placeholder="950" className="w-full rounded-lg border border-[#cbd5e1] bg-white px-3 py-2 text-xs text-[#0f2238]" required />
              </label>
              <label className="space-y-1 font-medium text-[#0f2238]">
                Fuel station
                <input value={fuelStation} onChange={(e) => setFuelStation(e.target.value)} placeholder="e.g. TotalEnergies Ikeja" className="w-full rounded-lg border border-[#cbd5e1] bg-white px-3 py-2 text-xs text-[#0f2238]" />
              </label>
              <label className="space-y-1 font-medium text-[#0f2238]">
                Odometer reading (km)
                <input type="number" value={fuelOdo} onChange={(e) => setFuelOdo(e.target.value)} placeholder={String(data?.currentOdometer || '')} className="w-full rounded-lg border border-[#cbd5e1] bg-white px-3 py-2 text-xs text-[#0f2238]" />
              </label>
              <label className="space-y-1 font-medium text-[#0f2238]">
                Fuel card / receipt ref
                <input value={fuelRef} onChange={(e) => setFuelRef(e.target.value)} placeholder="e.g. FC-00125" className="w-full rounded-lg border border-[#cbd5e1] bg-white px-3 py-2 text-xs text-[#0f2238]" />
              </label>
              <label className="space-y-1 font-medium text-[#0f2238]">
                Notes (optional)
                <input value={fuelNotes} onChange={(e) => setFuelNotes(e.target.value)} placeholder="e.g. Full tank before highway trip" className="w-full rounded-lg border border-[#cbd5e1] bg-white px-3 py-2 text-xs text-[#0f2238]" />
              </label>
              <button
                type="submit"
                disabled={fuelSending}
                className="sm:col-span-2 w-full rounded-xl bg-[#f57c1f] px-4 py-3 text-xs font-semibold text-white transition hover:bg-[#de6c15] disabled:opacity-60 min-h-[44px] cursor-pointer"
              >
                {fuelSending ? 'Submitting…' : 'Save Fuel Purchase'}
              </button>
            </form>
          </section>
        )}

        {activeTab === 'trips' && (
          <section className="no-print space-y-3">
            {data?.trips.length ? (
              data.trips.map(renderTripCard)
            ) : (
              <div className="rounded-2xl border border-dashed border-[#cbd5e1] bg-white p-8 text-center">
                <p className="text-sm font-semibold text-[#0f2238]">No active trip assigned</p>
                <p className="mt-1 text-xs text-[#526072]">
                  Your next approved booking will appear here automatically.
                </p>
              </div>
            )}
          </section>
        )}

        {activeTab === 'history' && (
          <section className="no-print space-y-3">
            {data?.history.length ? (
              data.history.map((t) => (
                <article key={t.id} className="rounded-2xl border border-[#e2e8f0] bg-white p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono-num text-[#526072]">
                      {formatDateTime(t.completedAt || t.createdAt)} · {t.totalKm.toFixed(1)} km
                    </span>
                    <span className={`font-semibold capitalize ${t.status === 'completed' ? 'text-[#1d4ed8]' : 'text-[#64748b]'}`}>
                      {t.status}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#526072]">Duration: {t.durationLabel}</p>
                  <StopList trip={t} />
                  <p className="text-xs text-[#526072]">
                    People: {t.passengers.length ? t.passengers.join(', ') : 'none listed'}
                  </p>
                </article>
              ))
            ) : (
              <p className="rounded-2xl border border-dashed border-[#cbd5e1] bg-white p-8 text-center text-xs text-[#526072]">
                No past trips recorded yet.
              </p>
            )}
          </section>
        )}

        {activeTab === 'incident' && (
          <section className="no-print rounded-2xl border border-[#e2e8f0] bg-white p-3.5 sm:p-5 space-y-3">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-bold text-[#0f2238]">
                <AlertTriangle className="h-4 w-4 text-[#b91c1c]" />
                Report Incident or Breakdown
              </h3>
              <p className="mt-0.5 text-xs text-[#526072]">
                Log breakdowns, accidents, damage, or safety concerns directly to dispatch.
              </p>
            </div>
            <form onSubmit={handleSubmitIncident} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1 font-medium text-[#0f2238]">
                  Incident type
                  <select
                    value={incType}
                    onChange={(e) => setIncType(e.target.value as IncidentRecord['type'])}
                    className="w-full rounded-lg border border-[#cbd5e1] bg-white px-3 py-2 text-xs text-[#0f2238]"
                  >
                    {INCIDENT_TYPES.map((tp) => (
                      <option key={tp} value={tp}>{tp}</option>
                    ))}
                  </select>
                </label>
                <label className="block space-y-1 font-medium text-[#0f2238]">
                  Severity
                  <select
                    value={incSeverity}
                    onChange={(e) => setIncSeverity(e.target.value as IncidentRecord['severity'])}
                    className="w-full rounded-lg border border-[#cbd5e1] bg-white px-3 py-2 text-xs text-[#0f2238]"
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="critical">Critical</option>
                  </select>
                </label>
              </div>
              <label className="block space-y-1 font-medium text-[#0f2238]">
                Location / landmark
                <input
                  value={incLocation}
                  onChange={(e) => setIncLocation(e.target.value)}
                  placeholder="e.g. Third Mainland Bridge, Lagos"
                  className="w-full rounded-lg border border-[#cbd5e1] bg-white px-3 py-2 text-xs text-[#0f2238]"
                />
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1 font-medium text-[#0f2238]">
                  Date &amp; time occurred
                  <input
                    type="datetime-local"
                    value={incOccurredAt}
                    onChange={(e) => setIncOccurredAt(e.target.value)}
                    className="w-full rounded-lg border border-[#cbd5e1] bg-white px-3 py-2 text-xs text-[#0f2238]"
                  />
                </label>
                <label className="block space-y-1 font-medium text-[#0f2238]">
                  Evidence / police / photo ref
                  <input
                    value={incEvidence}
                    onChange={(e) => setIncEvidence(e.target.value)}
                    placeholder="Optional reference number"
                    className="w-full rounded-lg border border-[#cbd5e1] bg-white px-3 py-2 text-xs text-[#0f2238]"
                  />
                </label>
              </div>
              <label className="block space-y-1 font-medium text-[#0f2238]">
                What happened?
                <textarea
                  rows={3}
                  value={incDesc}
                  onChange={(e) => setIncDesc(e.target.value)}
                  placeholder="Describe the issue, any injuries, and immediate assistance needed"
                  className="w-full rounded-lg border border-[#cbd5e1] bg-white px-3 py-2 text-xs text-[#0f2238]"
                  required
                />
              </label>
              <button
                type="submit"
                disabled={incSending}
                className="w-full rounded-xl bg-[#b91c1c] px-4 py-3 text-xs font-semibold text-white transition hover:bg-[#991b1b] disabled:opacity-60 min-h-[44px] cursor-pointer"
              >
                {incSending ? 'Submitting…' : 'Submit Incident Report'}
              </button>
            </form>
          </section>
        )}

        {activeTab === 'policy' && (
          <section className="no-print rounded-2xl border border-[#e2e8f0] bg-white p-3.5 sm:p-5">
            <PolicyPanel
              onToast={onToast}
              onAccepted={(ts) => setData((prev) => (prev ? { ...prev, policyAcceptedAt: ts } : prev))}
            />
          </section>
        )}

        {activeTab === 'report' && (
          <ReportsPanel
            role="driver"
            defaultTitle="My Driver Trip Report"
            onToast={onToast}
          />
        )}

        {activeTab === 'profile' && (
          <section className="no-print">
            <ProfilePanel onToast={onToast} />
          </section>
        )}
      </main>

      {/* Mobile thumb-zone bottom tab bar */}
      <nav
        aria-label="Driver navigation"
        className="no-print fixed bottom-0 inset-x-0 z-30 grid grid-cols-6 border-t border-[#e2e8f0] bg-white/95 backdrop-blur-md sm:hidden"
      >
        {(
          [
            ['trips', 'Trips', Navigation],
            ['fuel', 'Fuel', Fuel],
            ['history', 'History', History],
            ['incident', 'Incident', AlertTriangle],
            ['policy', 'Policy', FileCheck2],
            ['report', 'Report', FileText],
          ] as const
        ).map(([key, label, Icon]) => {
          const active = activeTab === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setActiveTab(key)}
              className={`flex min-w-0 flex-col items-center justify-center px-0.5 py-2 min-h-[52px] text-[9px] font-semibold transition cursor-pointer ${
                active ? 'text-[#f57c1f]' : 'text-[#526072]'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="mt-0.5 max-w-full truncate">{label}</span>
            </button>
          );
        })}
      </nav>

      {returnTrip && (
        <ReturnTripModal
          trip={returnTrip}
          mode="driver"
          fallbackOdometer={data?.currentOdometer || 0}
          onClose={() => setReturnTrip(null)}
          onSuccess={(closed, flag) => {
            setReturnTrip(null);
            onToast(
              closed
                ? `Trip closed${flag ? ` (${flag})` : ''}.`
                : 'Return logged and sent to Fleet Operations for verification.',
              'success',
            );
            loadMe();
          }}
          onToast={onToast}
        />
      )}
    </div>
  );
};
