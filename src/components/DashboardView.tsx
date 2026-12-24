import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  FileText,
  LogOut,
  Map as MapIcon,
  Maximize2,
  Menu,
  Plus,
  Search,
  Star,
  Truck,
  UserCircle2,
  X,
} from 'lucide-react';
import { api, isNetworkError } from '../lib/api.ts';
import {
  defaultBookDraft,
  readDraft,
  readPins,
  writeDraft,
  writePins,
  type StoredDraft,
} from '../lib/draft.ts';
import type {
  AdminAccount,
  BookDraft,
  DashboardTab,
  FleetData,
  GeoPoint,
  OfficialUser,
  SessionInfo,
  Trip,
  VehicleAvailability,
} from '../types.ts';
import { BookingTab } from './BookingTab.tsx';
import { DispatchModal, ReturnTripModal } from './enterprise/DispatchReturnModals.tsx';
import {
  CompliancePanel,
  DriversPanel,
  RoutesPanel,
} from './enterprise/DriversRoutesCompliance.tsx';
import { ExecutiveDashboard } from './enterprise/ExecutiveDashboard.tsx';
import {
  FuelPanel,
  IncidentsPanel,
  MaintenancePanel,
  MileagePanel,
  VendorsPanel,
} from './enterprise/OperationsModules.tsx';
import { AuditPanel, PolicyPanel } from './enterprise/PolicyAndAudit.tsx';
import { FleetMap, type PinTarget } from './FleetMap.tsx';
import { AddTab, ManageTab } from './ManageAndAddTabs.tsx';
import { ProfilePanel } from './ProfilePanel.tsx';
import { PWAInstallButton } from './PWAInstallButton.tsx';
import { ReportsPanel } from './ReportsPanel.tsx';
import { TripCard } from './TripCard.tsx';
import { VehicleCard } from './VehicleCard.tsx';

const TAB_LABELS: Record<DashboardTab, string> = {
  fleet: 'Vehicles',
  book: 'Book',
  requests: 'Requests',
  active: 'Active',
  dispatch: 'Dispatch',
  trips: 'Trips',
  executive: 'Executive',
  drivers: 'Drivers',
  routes: 'Routes',
  mileage: 'Mileage',
  fuel: 'Fuel',
  maintenance: 'Maintenance',
  compliance: 'Compliance',
  incidents: 'Incidents',
  vendors: 'Vendors',
  reports: 'Reports',
  policy: 'Policy',
  audit: 'Audit Log',
  profile: 'Profile',
  manage: 'Manage',
  add: 'Add',
};

const OVERLAY_TABS: DashboardTab[] = [
  'executive',
  'dispatch',
  'drivers',
  'routes',
  'mileage',
  'fuel',
  'maintenance',
  'compliance',
  'incidents',
  'vendors',
  'policy',
  'audit',
  'profile',
];

const MENU_GROUPS: { title: string; tabs: DashboardTab[] }[] = [
  {
    title: 'Core Dispatch',
    tabs: ['fleet', 'book', 'requests', 'active', 'dispatch', 'trips'],
  },
  {
    title: 'Operations & Control',
    tabs: ['drivers', 'routes', 'mileage', 'fuel', 'maintenance', 'compliance', 'incidents', 'vendors'],
  },
  {
    title: 'Intelligence & Admin',
    tabs: ['executive', 'reports', 'policy', 'audit', 'profile', 'manage', 'add'],
  },
];

interface Props {
  company: string;
  session: SessionInfo;
  onLogout: () => void;
  onToast: (msg: string, tone?: 'info' | 'success' | 'error') => void;
  onAsk: (question: string, confirmLabel?: string, destructive?: boolean) => Promise<boolean>;
}

export const DashboardView: React.FC<Props> = ({
  company,
  session,
  onLogout,
  onToast,
  onAsk,
}) => {
  const initialDraft = useMemo(() => readDraft(), []);
  const role: 'admin' | 'user' = session.role === 'admin' ? 'admin' : 'user';
  const isAdmin = role === 'admin';
  const allowedTabs: DashboardTab[] = useMemo(
    () =>
      isAdmin
        ? [
            'fleet',
            'book',
            'requests',
            'active',
            'dispatch',
            'trips',
            'executive',
            'drivers',
            'routes',
            'mileage',
            'fuel',
            'maintenance',
            'compliance',
            'incidents',
            'vendors',
            'reports',
            'policy',
            'audit',
            'profile',
            'manage',
            'add',
          ]
        : ['fleet', 'book', 'trips', 'policy', 'profile'],
    [isAdmin],
  );

  const [fleet, setFleet] = useState<FleetData>({
    role,
    name: session.name,
    pendingCount: 0,
    vehicles: [],
    trips: [],
    users: [],
    admins: [],
  });
  const [loading, setLoading] = useState(true);

  const [activeTab, setActiveTab] = useState<DashboardTab>(() => {
    const t = initialDraft.tab;
    return t && allowedTabs.includes(t) ? t : 'fleet';
  });
  const [pins, setPins] = useState<DashboardTab[]>(() => readPins(role));
  const [menuOpen, setMenuOpen] = useState(false);
  const [plusOpen, setPlusOpen] = useState(false);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [dispatchTrip, setDispatchTrip] = useState<Trip | null>(null);
  const [returnTrip, setReturnTrip] = useState<Trip | null>(null);
  const [ratingTrip, setRatingTrip] = useState<Trip | null>(null);
  const [rateStars, setRateStars] = useState(5);
  const [ratePunctuality, setRatePunctuality] = useState(5);
  const [rateConduct, setRateConduct] = useState(5);
  const [rateComment, setRateComment] = useState('');
  const [rateSaving, setRateSaving] = useState(false);

  const [subManage, setSubManage] = useState<'officials' | 'admins' | 'vehicles'>(
    initialDraft.subManage || 'officials',
  );
  const [subAdd, setSubAdd] = useState<'official' | 'admin' | 'vehicle'>(
    initialDraft.subAdd || 'official',
  );
  const [filter, setFilter] = useState(initialDraft.filter || '');
  const [bookDraft, setBookDraft] = useState<BookDraft>(() => {
    if (initialDraft.book && initialDraft.book.origin && Array.isArray(initialDraft.book.stops)) {
      return { ...defaultBookDraft(), ...initialDraft.book };
    }
    return defaultBookDraft();
  });
  const [addOfficialDraft, setAddOfficialDraft] = useState<NonNullable<StoredDraft['addOfficial']>>(
    initialDraft.addOfficial || { name: '', username: '' },
  );
  const [addVehicleDraft, setAddVehicleDraft] = useState<NonNullable<StoredDraft['addVehicle']>>(
    initialDraft.addVehicle || { plate: '', name: '', seats: '4', driverName: '', driverPhone: '' },
  );
  const [mapView, setMapView] = useState<[number, number, number] | undefined>(initialDraft.mapView);

  const [selectedVehicleId, setSelectedVehicleId] = useState<number | null>(null);
  const [focusTrigger, setFocusTrigger] = useState(0);
  const [historyPath, setHistoryPath] = useState<[number, number][] | null>(null);
  const [historyTrigger, setHistoryTrigger] = useState(0);
  const [picking, setPicking] = useState<{ key: string; label: string } | null>(null);
  const [showMobileMap, setShowMobileMap] = useState(false);

  const menuRef = useRef<HTMLDivElement>(null);
  const pollInFlightRef = useRef(false);
  const pollFailCountRef = useRef(0);

  // Persist draft across accidental refreshes (never passwords or PINs)
  useEffect(() => {
    writeDraft({
      tab: activeTab,
      subManage,
      subAdd,
      filter,
      loginRole: role,
      loginUsername: session.username || '',
      mapView,
      book: bookDraft,
      addOfficial: addOfficialDraft,
      addVehicle: addVehicleDraft,
    });
  }, [activeTab, subManage, subAdd, filter, mapView, bookDraft, addOfficialDraft, addVehicleDraft]);

  useEffect(() => {
    writePins(role, pins);
  }, [role, pins]);

  const refresh = async (isBackground = false) => {
    if (isBackground && (document.hidden || pollInFlightRef.current)) return;
    pollInFlightRef.current = true;
    try {
      const data = await api<FleetData>('/api/admin/fleet');
      pollFailCountRef.current = 0;
      setFleet(data);
    } catch (err: any) {
      if (err.status === 401) {
        onLogout();
        return;
      }
      if (isBackground) {
        // Ignore transient hiccups when hidden or waking up from sleep/minimize.
        if (document.hidden) return;
        pollFailCountRef.current += 1;
        if (pollFailCountRef.current === 3) {
          onToast(
            isNetworkError(err)
              ? 'Unable to refresh live data. Please check your network connection.'
              : err.message || 'Could not refresh fleet.',
            'error',
          );
        }
      } else {
        onToast(
          isNetworkError(err)
            ? 'Please check your network connection and try again.'
            : err.message || 'Could not refresh fleet.',
          'error',
        );
      }
    } finally {
      pollInFlightRef.current = false;
      setLoading(false);
    }
  };

  useEffect(() => {
    refresh(false);
    const timer = setInterval(() => {
      if (!document.hidden) refresh(true);
    }, 5000);
    const onVisibility = () => {
      if (!document.hidden) {
        // Reset failure count on wakeup so a brief reconnect doesn't trigger a false alarm.
        pollFailCountRef.current = 0;
        refresh(true);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  // Close menu when tapping outside
  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('click', onDocClick);
    return () => document.removeEventListener('click', onDocClick);
  }, []);

  const openTab = (tab: DashboardTab) => {
    if (!allowedTabs.includes(tab)) return;
    setActiveTab(tab);
    setMenuOpen(false);
    setPlusOpen(false);
  };

  const handleUnpin = (tab: DashboardTab) => {
    setPins((prev) => prev.filter((t) => t !== tab));
    setPlusOpen(false);
  };

  const handlePlusClick = () => {
    if (pins.length >= 4) {
      onToast('The bar is full. Remove a tab with its X before adding another.', 'error');
      return;
    }
    const available = allowedTabs.filter((t) => !pins.includes(t));
    if (!available.length) {
      onToast('All your tabs are already on the bar.', 'info');
      return;
    }
    setPlusOpen((prev) => !prev);
  };

  const handlePinTab = (tab: DashboardTab) => {
    if (pins.length >= 4) {
      onToast('The bar is full. Remove a tab with its X before adding another.', 'error');
      return;
    }
    setPins((prev) => [...prev, tab]);
    openTab(tab);
  };

  const pinAtSpot = async (key: string, lat: number, lng: number) => {
    const spot: GeoPoint = { name: `Pinned spot ${lat.toFixed(5)}, ${lng.toFixed(5)}`, lat, lng };
    const applySpot = (place: GeoPoint) => {
      setBookDraft((prev) => {
        if (key === 'origin') {
          return { ...prev, origin: { ...prev.origin, query: place.name, place } };
        }
        return {
          ...prev,
          stops: prev.stops.map((s) => (s.id === key ? { ...s, query: place.name, place } : s)),
        };
      });
    };
    applySpot(spot);
    try {
      const res = await api<{ name: string | null }>(`/api/admin/reverse?lat=${lat}&lng=${lng}`);
      if (res.name) {
        applySpot({ name: res.name, lat, lng });
      }
    } catch {
      // keep coordinates label
    }
  };

  const bookingPins: PinTarget[] = useMemo(() => {
    const list: PinTarget[] = [];
    if (bookDraft.origin.place) {
      list.push({
        key: 'origin',
        label: 'Start',
        color: '#0f2238',
        place: bookDraft.origin.place,
      });
    }
    bookDraft.stops.forEach((s, i) => {
      if (s.place) {
        list.push({
          key: s.id,
          label: `Destination ${i + 1}`,
          color: '#f57c1f',
          place: s.place,
        });
      }
    });
    return list;
  }, [bookDraft.origin.place, bookDraft.stops]);

  const handleShowVehicle = (id: number) => {
    setSelectedVehicleId(id);
    setHistoryPath(null);
    setShowMobileMap(true);
    setFocusTrigger((n) => n + 1);
  };

  const handleTripAction = async (tripId: number, action: 'approve' | 'reject' | 'start' | 'cancel') => {
    if (action === 'cancel' || action === 'reject') {
      const confirmed = await onAsk(
        `${action === 'cancel' ? 'Cancel' : 'Reject'} this trip?`,
        action === 'cancel' ? 'Cancel trip' : 'Reject',
        true,
      );
      if (!confirmed) return;
    }
    try {
      await api(`/api/admin/trips/${tripId}/${action}`, { method: 'POST' });
      onToast(`Trip ${action === 'approve' ? 'approved' : action === 'reject' ? 'rejected' : action === 'start' ? 'started' : 'cancelled'}.`, 'success');
      refresh();
    } catch (err: any) {
      onToast(err.message || 'Action failed.', 'error');
    }
  };

  const handleCheckOff = async (tripId: number, step: number) => {
    const confirmed = await onAsk('Mark this location as done?', 'Mark done');
    if (!confirmed) return;
    try {
      await api(`/api/admin/trips/${tripId}/checkoff`, {
        method: 'POST',
        body: { step },
      });
      onToast('Location checked off. Driver view updated.', 'success');
      refresh();
    } catch (err: any) {
      onToast(err.message || 'Could not check off stop.', 'error');
    }
  };

  const handleShowPath = async (tripId: number) => {
    try {
      const points = await api<[number, number][]>(`/api/admin/trips/${tripId}/path`);
      if (!points.length) {
        onToast('No movement recorded for this trip.', 'info');
        return;
      }
      setHistoryPath(points);
      setShowMobileMap(true);
      setHistoryTrigger((n) => n + 1);
    } catch (err: any) {
      onToast(err.message || 'Could not load travelled path.', 'error');
    }
  };

  const handleRemoveUser = async (id: number) => {
    const ok = await onAsk('Remove this official account?', 'Remove', true);
    if (!ok) return;
    try {
      await api(`/api/admin/users/${id}`, { method: 'DELETE' });
      onToast('Account removed.', 'success');
      refresh();
    } catch (err: any) {
      onToast(err.message || 'Could not remove account.', 'error');
    }
  };

  const handleRemoveVehicle = async (id: number) => {
    const ok = await onAsk('Remove this vehicle?', 'Remove', true);
    if (!ok) return;
    try {
      await api(`/api/admin/vehicles/${id}`, { method: 'DELETE' });
      onToast('Vehicle removed.', 'success');
      refresh();
    } catch (err: any) {
      onToast(err.message || 'Could not remove vehicle.', 'error');
    }
  };

  const handleUpdateVehicleStatus = async (id: number, availability: VehicleAvailability) => {
    try {
      await api(`/api/admin/vehicles/${id}`, { method: 'PUT', body: { availability } });
      onToast(`Vehicle status updated to ${availability}.`, 'success');
      refresh();
    } catch (err: any) {
      onToast(err.message || 'Could not update vehicle status.', 'error');
    }
  };

  const handleEditUser = async (id: number, payload: Record<string, unknown>) => {
    try {
      await api(`/api/admin/users/${id}`, { method: 'PUT', body: payload });
      onToast('Official profile updated.', 'success');
      refresh();
      return true;
    } catch (err: any) {
      onToast(err.message || 'Could not update official.', 'error');
      return false;
    }
  };

  const handlePromoteUser = async (u: OfficialUser) => {
    const ok = await onAsk(
      `Promote ${u.name} (${u.username}) from Official to Administrator? They will move to the Admins table and keep their password.`,
      'Promote to Admin',
    );
    if (!ok) return;
    try {
      await api(`/api/admin/users/${u.id}/promote`, { method: 'POST' });
      onToast(`${u.name} is now an Administrator.`, 'success');
      refresh();
    } catch (err: any) {
      onToast(err.message || 'Could not promote official.', 'error');
    }
  };

  const handleEditAdmin = async (id: number, payload: Record<string, unknown>) => {
    try {
      await api(`/api/admin/admins/${id}`, { method: 'PUT', body: payload });
      onToast('Administrator profile updated.', 'success');
      refresh();
      return true;
    } catch (err: any) {
      onToast(err.message || 'Could not update administrator.', 'error');
      return false;
    }
  };

  const handleRemoveAdmin = async (a: AdminAccount) => {
    const ok = await onAsk(`Remove administrator account ${a.name} (${a.username})?`, 'Remove', true);
    if (!ok) return;
    try {
      await api(`/api/admin/admins/${a.id}`, { method: 'DELETE' });
      onToast('Administrator account removed.', 'success');
      refresh();
    } catch (err: any) {
      onToast(err.message || 'Could not remove administrator.', 'error');
    }
  };

  const handleDemoteAdmin = async (a: AdminAccount) => {
    const ok = await onAsk(
      `Demote ${a.name} (${a.username}) back to an Official? They will move back to the Officials table.`,
      'Demote to Official',
    );
    if (!ok) return;
    try {
      await api(`/api/admin/admins/${a.id}/demote`, { method: 'POST' });
      onToast(`${a.name} moved back to Officials.`, 'success');
      refresh();
    } catch (err: any) {
      onToast(err.message || 'Could not demote administrator.', 'error');
    }
  };

  const handleAddAdmin = async (payload: Record<string, unknown>) => {
    try {
      await api('/api/admin/admins', { method: 'POST', body: payload });
      onToast('Administrator account created.', 'success');
      refresh();
      return true;
    } catch (err: any) {
      onToast(err.message || 'Could not create administrator.', 'error');
      return false;
    }
  };

  const handleEditVehicle = async (id: number, payload: Record<string, unknown>) => {
    try {
      await api(`/api/admin/vehicles/${id}`, { method: 'PUT', body: payload });
      onToast('Vehicle record updated.', 'success');
      refresh();
      return true;
    } catch (err: any) {
      onToast(err.message || 'Could not update vehicle.', 'error');
      return false;
    }
  };

  const openRateModal = (trip: Trip) => {
    setRatingTrip(trip);
    setRateStars(trip.driverRating?.stars || 5);
    setRatePunctuality(trip.driverRating?.punctuality || 5);
    setRateConduct(trip.driverRating?.conduct || 5);
    setRateComment(trip.driverRating?.comment || '');
  };

  const handleSubmitRating = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ratingTrip) return;
    setRateSaving(true);
    try {
      await api(`/api/admin/trips/${ratingTrip.id}/rate`, {
        method: 'POST',
        body: {
          stars: rateStars,
          punctuality: ratePunctuality,
          conduct: rateConduct,
          comment: rateComment.trim(),
        },
      });
      onToast('Driver rating saved and reflected in performance scores.', 'success');
      setRatingTrip(null);
      refresh();
    } catch (err: any) {
      onToast(err.message || 'Could not submit rating.', 'error');
    } finally {
      setRateSaving(false);
    }
  };

  const handleAddOfficial = async (payload: Record<string, unknown>) => {
    try {
      await api('/api/admin/users', { method: 'POST', body: payload });
      onToast('Official account created.', 'success');
      refresh();
      return true;
    } catch (err: any) {
      onToast(err.message || 'Could not create account.', 'error');
      return false;
    }
  };

  const handleAddVehicle = async (payload: Record<string, unknown>) => {
    try {
      await api('/api/admin/vehicles', { method: 'POST', body: payload });
      onToast('Vehicle added. Give the driver the plate number and PIN.', 'success');
      refresh();
      return true;
    } catch (err: any) {
      onToast(err.message || 'Could not add vehicle.', 'error');
      return false;
    }
  };

  const handleStartDemo = async () => {
    try {
      await api('/api/admin/demo', { method: 'POST' });
      onToast('Demo started with simulated moving vehicles.', 'success');
      refresh();
    } catch (err: any) {
      onToast(err.message || 'Could not start demo.', 'error');
    }
  };

  const handleRemoveDemo = async () => {
    try {
      await api('/api/admin/demo', { method: 'DELETE' });
      onToast('Demo data removed.', 'info');
      refresh();
    } catch (err: any) {
      onToast(err.message || 'Could not remove demo data.', 'error');
    }
  };

  const filteredVehicles = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return fleet.vehicles;
    return fleet.vehicles.filter((v) =>
      [v.plate, v.name, v.driverName, v.place, ...(v.trip?.passengers || [])]
        .join(' ')
        .toLowerCase()
        .includes(q),
    );
  }, [fleet.vehicles, filter]);

  const vehicleMap = useMemo(() => {
    const m = new Map<number, typeof fleet.vehicles[number]>();
    fleet.vehicles.forEach((v) => m.set(v.id, v));
    return m;
  }, [fleet.vehicles]);

  const pendingCount = fleet.pendingCount || fleet.trips.filter((t) => t.status === 'requested').length;
  const requestsUnpinned = isAdmin && pendingCount > 0 && !pins.includes('requests');
  const movingCount = fleet.vehicles.filter((v) => v.status === 'moving').length;
  const bookedCount = fleet.vehicles.filter((v) => v.status === 'booked').length;
  const freeCount = fleet.vehicles.filter((v) => v.status === 'free').length;

  const requestTrips = fleet.trips.filter((t) => t.status === 'requested');
  const activeRoadTrips = fleet.trips.filter((t) => t.status === 'in_progress');
  const approvedWaitingTrips = fleet.trips.filter((t) => t.status === 'booked');
  const historyTrips = isAdmin
    ? fleet.trips.filter((t) => ['completed', 'cancelled', 'rejected'].includes(t.status))
    : fleet.trips.filter((t) => t.mine);

  const unpinnedTabs = allowedTabs.filter((t) => !pins.includes(t));

  const formatTabText = (t: DashboardTab) =>
    t === 'requests' && pendingCount > 0 ? `${TAB_LABELS[t]} (${pendingCount})` : TAB_LABELS[t];

  return (
    <div className="flex min-h-screen flex-col lg:h-screen lg:overflow-hidden bg-[#f4f6f9]">
      {/* Top Bar */}
      <header className="no-print sticky top-0 z-40 flex h-14 items-center justify-between gap-2 sm:gap-4 bg-[#0f2238] px-3 sm:px-4 text-white border-b-2 border-[#f57c1f]">
        <div className="flex items-center gap-2 sm:gap-2.5 min-w-0" ref={menuRef}>
          <button
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            aria-label="All tabs"
            className="relative inline-flex shrink-0 items-center justify-center rounded-lg p-2 text-white hover:bg-white/10 min-h-[38px] min-w-[38px] cursor-pointer"
          >
            <Menu className="h-5 w-5" />
            {requestsUnpinned && (
              <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#f57c1f] px-1 font-mono-num text-[10px] font-bold text-white">
                {pendingCount}
              </span>
            )}
          </button>

          <div className="flex items-center gap-2 min-w-0">
            <Truck className="h-5 w-5 text-[#f57c1f] shrink-0" />
            <span className="truncate text-sm sm:text-base font-bold tracking-tight" style={{ fontFamily: 'var(--font-display)' }}>
              {company}
            </span>
          </div>

          {/* Grouped hamburger slide-down menu */}
          {menuOpen && (
            <div className="fixed top-14 left-3 z-[1500] max-h-[80vh] w-[min(16rem,calc(100vw-1.5rem))] overflow-y-auto rounded-xl border border-[#e2e8f0] bg-white p-2 shadow-2xl">
              {MENU_GROUPS.map((group) => {
                const visibleTabs = group.tabs.filter((t) => allowedTabs.includes(t));
                if (!visibleTabs.length) return null;
                return (
                  <div key={group.title} className="mb-2 last:mb-0">
                    <p className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[#64748b]">
                      {group.title}
                    </p>
                    <div className="space-y-0.5">
                      {visibleTabs.map((t) => {
                        const active = activeTab === t;
                        return (
                          <button
                            key={t}
                            type="button"
                            onClick={() => openTab(t)}
                            className={`flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-left text-xs font-semibold transition cursor-pointer ${
                              active ? 'bg-[#0f2238] text-white' : 'text-[#0f2238] hover:bg-slate-100'
                            }`}
                          >
                            <span>{TAB_LABELS[t]}</span>
                            {t === 'requests' && pendingCount > 0 && (
                              <span
                                className={`rounded-md px-1.5 py-0.5 font-mono-num text-[11px] font-bold ${
                                  active ? 'bg-[#f57c1f] text-white' : 'bg-[#f57c1f]/15 text-[#c2410c]'
                                }`}
                              >
                                {pendingCount}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          <PWAInstallButton variant="header" />
          <button
            type="button"
            onClick={() => openTab('profile')}
            title="My Profile"
            className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-2 sm:px-2.5 py-1.5 text-[11px] sm:text-xs font-semibold text-white transition hover:bg-white/20 min-h-[34px] whitespace-nowrap cursor-pointer"
          >
            <UserCircle2 className="h-3.5 w-3.5 text-[#f57c1f]" />
            <span className="hidden sm:inline max-w-[140px] truncate">{fleet.name}</span>
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-2 sm:px-2.5 py-1.5 text-[11px] sm:text-xs font-semibold text-white transition hover:bg-white/20 min-h-[34px] whitespace-nowrap cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Log out</span>
          </button>
        </div>
      </header>

      {/* Main split workspace */}
      <main className={`flex flex-1 flex-col lg:flex-row lg:overflow-hidden ${reportModalOpen ? 'no-print' : ''}`}>
        {/* Map viewport — always shown on desktop, toggleable on mobile to avoid wasted top space */}
        <div className={`${showMobileMap ? 'block' : 'hidden'} lg:flex lg:flex-1 lg:min-w-0`}>
          <FleetMap
            vehicles={fleet.vehicles}
            selectedVehicleId={selectedVehicleId}
            focusTrigger={focusTrigger}
            historyPath={historyPath}
            historyTrigger={historyTrigger}
            initialView={mapView}
            pickingLabel={picking?.label || null}
            bookingPins={bookingPins}
            onMapViewChange={setMapView}
            onSelectVehicle={handleShowVehicle}
            onMapPick={(lat, lng) => {
              if (!picking) return;
              pinAtSpot(picking.key, lat, lng);
              setPicking(null);
              onToast('Pin placed. Drag it on the map to adjust the exact spot.', 'info');
            }}
            onPinDrag={pinAtSpot}
            onCancelPicking={() => setPicking(null)}
          />
        </div>

        {/* Dispatch sidebar */}
        <aside className="ft-scroll w-full border-t border-[#e2e8f0] bg-[#f4f6f9] p-3 sm:p-3.5 lg:h-full lg:w-[430px] lg:overflow-y-auto lg:border-t-0 lg:border-l">
          {/* Mobile live map toggle */}
          <div className="no-print mb-2.5 lg:hidden">
            <button
              type="button"
              onClick={() => setShowMobileMap((prev) => !prev)}
              className={`flex w-full items-center justify-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold transition cursor-pointer ${
                showMobileMap
                  ? 'border-[#0f2238] bg-[#0f2238] text-white'
                  : 'border-[#e2e8f0] bg-white text-[#0f2238] hover:bg-slate-50'
              }`}
            >
              <MapIcon className="h-3.5 w-3.5 text-[#f57c1f]" />
              <span>{showMobileMap ? 'Hide live map' : 'Show live map'}</span>
            </button>
          </div>

          {/* Fleet KPI summary strip */}
          <div className="no-print grid grid-cols-4 gap-1.5 sm:gap-2 mb-3">
            {[
              ['Total', fleet.vehicles.length, 'text-[#0f2238]'],
              ['Moving', movingCount, 'text-[#15803d]'],
              ['Booked', bookedCount, 'text-[#b45309]'],
              ['Free', freeCount, 'text-[#1d4ed8]'],
            ].map(([label, count, cls]) => (
              <div key={label as string} className="rounded-lg border border-[#e2e8f0] bg-white px-1.5 sm:px-2 py-2 text-center">
                <p className={`font-mono-num text-base sm:text-lg font-bold leading-none ${cls}`}>{count}</p>
                <p className="mt-1 text-[10px] sm:text-[11px] text-[#526072] truncate">{label}</p>
              </div>
            ))}
          </div>

          {/* Customizable pinned tab bar (up to 4 tabs with corner X & +) */}
          <div className="no-print flex items-center gap-1.5 mb-2.5 pt-1">
            {pins.map((t) => {
              const active = activeTab === t;
              return (
                <div key={t} className="relative flex-1 min-w-0">
                  <button
                    type="button"
                    onClick={() => openTab(t)}
                    className={`w-full truncate rounded-lg px-1.5 sm:px-2 py-2 text-[11px] sm:text-xs font-semibold transition min-h-[38px] whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-[#0f2238] text-white'
                        : 'bg-[#e8ecf2] text-[#0f2238] hover:bg-slate-200'
                    }`}
                  >
                    {formatTabText(t)}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleUnpin(t)}
                    aria-label={`Remove ${TAB_LABELS[t]} from bar`}
                    className="absolute -top-1.5 -right-1 flex h-4 w-4 items-center justify-center rounded-full border border-[#cbd5e1] bg-white text-slate-500 shadow-xs hover:bg-red-50 hover:text-[#b91c1c] cursor-pointer"
                  >
                    <X className="h-2.5 w-2.5" />
                  </button>
                </div>
              );
            })}
            <button
              type="button"
              onClick={handlePlusClick}
              aria-label="Add a tab to bar"
              className="ml-auto inline-flex items-center justify-center rounded-lg bg-[#e8ecf2] p-2 text-[#0f2238] transition hover:bg-slate-200 min-h-[38px] min-w-[38px] cursor-pointer shrink-0"
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>

          {plusOpen && unpinnedTabs.length > 0 && (
            <div className="no-print mb-3 flex flex-wrap gap-1.5 rounded-xl border border-[#e2e8f0] bg-white p-2.5">
              {unpinnedTabs.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => handlePinTab(t)}
                  className="rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-[#0f2238] hover:bg-[#f57c1f] hover:text-white transition cursor-pointer"
                >
                  + {formatTabText(t)}
                </button>
              ))}
            </div>
          )}

          <div className="no-print mb-3 flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[#0f2238]">{formatTabText(activeTab)}</h2>
            {activeTab === 'reports' && (
              <button
                type="button"
                onClick={() => setReportModalOpen(true)}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-200/80 px-2.5 py-1.5 text-[11px] font-semibold text-[#0f2238] hover:bg-slate-200 cursor-pointer"
              >
                <Maximize2 className="h-3 w-3" />
                Full view
              </button>
            )}
          </div>

          {/* Active tab content */}
          {activeTab === 'fleet' && (
            <div className="space-y-3">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                  placeholder="Search plate, model, driver, area, or passenger"
                  className="w-full rounded-lg border border-[#cbd5e1] bg-white py-2.5 pr-3 pl-9 text-xs text-[#0f2238] outline-none focus:border-[#0f2238] focus:ring-2 focus:ring-[#0f2238]/10 min-h-[40px]"
                />
              </div>

              {loading ? (
                <div className="space-y-2.5 animate-pulse">
                  {[1, 2].map((n) => (
                    <div key={n} className="h-28 rounded-xl bg-white border border-[#e2e8f0]" />
                  ))}
                </div>
              ) : filteredVehicles.length === 0 ? (
                <p className="rounded-xl border border-dashed border-[#cbd5e1] bg-white p-6 text-center text-xs text-[#526072]">
                  No vehicles match your search.
                </p>
              ) : (
                filteredVehicles.map((v) => (
                  <VehicleCard
                    key={v.id}
                    vehicle={v}
                    isAdmin={isAdmin}
                    onShowOnMap={handleShowVehicle}
                    onCheckOff={handleCheckOff}
                  />
                ))
              )}
            </div>
          )}

          {activeTab === 'book' && (
            <BookingTab
              role={role}
              vehicles={fleet.vehicles}
              draft={bookDraft}
              onDraftChange={setBookDraft}
              onStartPicking={(key, label) => {
                setPicking({ key, label });
                setShowMobileMap(true);
                onToast('Now tap the map to place the pin. Drag it afterwards if needed.', 'info');
              }}
              onToast={onToast}
              onBooked={refresh}
            />
          )}

          {activeTab === 'requests' && isAdmin && (
            <div className="space-y-3">
              {requestTrips.length === 0 ? (
                <p className="rounded-xl border border-dashed border-[#cbd5e1] bg-white p-6 text-center text-xs text-[#526072]">
                  No booking requests waiting for approval.
                </p>
              ) : (
                requestTrips.map((t) => (
                  <TripCard
                    key={t.id}
                    trip={t}
                    vehicle={vehicleMap.get(t.vehicleId)}
                    manage
                    onAction={handleTripAction}
                    onCheckOff={handleCheckOff}
                    onShowPath={handleShowPath}
                  />
                ))
              )}
            </div>
          )}

          {activeTab === 'active' && isAdmin && (
            <div className="space-y-4">
              <div className="space-y-2.5">
                <h3 className="text-xs font-bold text-[#0f2238]">
                  On the road ({activeRoadTrips.length})
                </h3>
                {activeRoadTrips.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-[#cbd5e1] bg-white p-4 text-center text-xs text-[#526072]">
                    Nothing currently on the road.
                  </p>
                ) : (
                  activeRoadTrips.map((t) => (
                    <TripCard
                      key={t.id}
                      trip={t}
                      vehicle={vehicleMap.get(t.vehicleId)}
                      manage
                      onAction={handleTripAction}
                      onCheckOff={handleCheckOff}
                      onShowPath={handleShowPath}
                      onReturn={(trip) => setReturnTrip(trip)}
                    />
                  ))
                )}
              </div>

              <div className="space-y-2.5">
                <h3 className="text-xs font-bold text-[#0f2238]">
                  Approved, not started ({approvedWaitingTrips.length})
                </h3>
                {approvedWaitingTrips.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-[#cbd5e1] bg-white p-4 text-center text-xs text-[#526072]">
                    No approved upcoming bookings.
                  </p>
                ) : (
                  approvedWaitingTrips.map((t) => (
                    <TripCard
                      key={t.id}
                      trip={t}
                      vehicle={vehicleMap.get(t.vehicleId)}
                      manage
                      onAction={handleTripAction}
                      onCheckOff={handleCheckOff}
                      onShowPath={handleShowPath}
                      onDispatch={(trip) => setDispatchTrip(trip)}
                    />
                  ))
                )}
              </div>
            </div>
          )}

          {activeTab === 'trips' && (
            <div className="space-y-3">
              {!isAdmin && (
                <button
                  type="button"
                  onClick={() => setReportModalOpen(true)}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0f2238] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#173252] min-h-[42px] cursor-pointer"
                >
                  <FileText className="h-4 w-4 text-[#f57c1f]" />
                  My Trip Report (PDF with charts & CSV)
                </button>
              )}

              {historyTrips.length === 0 ? (
                <p className="rounded-xl border border-dashed border-[#cbd5e1] bg-white p-6 text-center text-xs text-[#526072]">
                  {isAdmin ? 'No past trips yet.' : 'No bookings yet.'}
                </p>
              ) : (
                historyTrips.map((t) => (
                  <TripCard
                    key={t.id}
                    trip={t}
                    vehicle={vehicleMap.get(t.vehicleId)}
                    manage={isAdmin}
                    onAction={handleTripAction}
                    onCheckOff={handleCheckOff}
                    onShowPath={handleShowPath}
                    onDispatch={isAdmin ? (trip) => setDispatchTrip(trip) : undefined}
                    onReturn={isAdmin ? (trip) => setReturnTrip(trip) : undefined}
                    onRate={openRateModal}
                  />
                ))
              )}
            </div>
          )}

          {activeTab === 'reports' && isAdmin && !reportModalOpen && (
            <ReportsPanel
              role="admin"
              users={fleet.users}
              vehicles={fleet.vehicles}
              compact
              onToast={onToast}
            />
          )}

          {activeTab === 'manage' && isAdmin && (
            <ManageTab
              subTab={subManage}
              onSubTabChange={setSubManage}
              users={fleet.users}
              admins={fleet.admins || []}
              vehicles={fleet.vehicles}
              onRemoveUser={handleRemoveUser}
              onPromoteUser={handlePromoteUser}
              onEditUser={handleEditUser}
              onEditAdmin={handleEditAdmin}
              onRemoveAdmin={handleRemoveAdmin}
              onDemoteAdmin={handleDemoteAdmin}
              onRemoveVehicle={handleRemoveVehicle}
              onUpdateVehicleStatus={handleUpdateVehicleStatus}
              onEditVehicle={handleEditVehicle}
              onStartDemo={handleStartDemo}
              onRemoveDemo={handleRemoveDemo}
            />
          )}

          {activeTab === 'add' && isAdmin && (
            <AddTab
              subTab={subAdd}
              onSubTabChange={setSubAdd}
              officialDraft={addOfficialDraft}
              vehicleDraft={addVehicleDraft}
              onOfficialDraftChange={setAddOfficialDraft}
              onVehicleDraftChange={setAddVehicleDraft}
              onAddOfficial={handleAddOfficial}
              onAddAdmin={handleAddAdmin}
              onAddVehicle={handleAddVehicle}
              onToast={onToast}
            />
          )}
        </aside>
      </main>

      {/* Spacious Full-Width Enterprise Workspace Overlay */}
      {OVERLAY_TABS.includes(activeTab) && (
        <div className="no-print fixed inset-0 z-[1800] overflow-y-auto bg-[#0f2238]/60 p-2 sm:p-6">
          <div className="mx-auto max-w-6xl rounded-2xl border border-[#e2e8f0] bg-[#f8fafc] p-3.5 sm:p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between gap-3 border-b border-[#e2e8f0] pb-3">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#f57c1f]">
                  {company} · Operations Console
                </p>
                <h2 className="text-lg font-bold text-[#0f2238] truncate">{TAB_LABELS[activeTab]}</h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  setActiveTab('fleet');
                  refresh();
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0f2238] px-3 py-2 text-xs font-semibold text-white hover:bg-[#173252] cursor-pointer whitespace-nowrap"
              >
                <X className="h-3.5 w-3.5" />
                Back to Map
              </button>
            </div>

            {activeTab === 'executive' && isAdmin && (
              <ExecutiveDashboard onNavigate={(tab) => openTab(tab)} />
            )}

            {activeTab === 'dispatch' && isAdmin && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="space-y-2.5">
                  <h3 className="text-sm font-bold text-[#0f2238]">
                    Ready for Pre-Dispatch ({approvedWaitingTrips.length})
                  </h3>
                  {approvedWaitingTrips.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-[#cbd5e1] bg-white p-6 text-center text-xs text-[#526072]">
                      No approved bookings awaiting dispatch.
                    </p>
                  ) : (
                    approvedWaitingTrips.map((t) => (
                      <TripCard
                        key={t.id}
                        trip={t}
                        vehicle={vehicleMap.get(t.vehicleId)}
                        manage
                        onAction={handleTripAction}
                        onCheckOff={handleCheckOff}
                        onShowPath={handleShowPath}
                        onDispatch={(trip) => setDispatchTrip(trip)}
                      />
                    ))
                  )}
                </div>
                <div className="space-y-2.5">
                  <h3 className="text-sm font-bold text-[#0f2238]">
                    Active Trips Awaiting Return ({activeRoadTrips.length})
                  </h3>
                  {activeRoadTrips.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-[#cbd5e1] bg-white p-6 text-center text-xs text-[#526072]">
                      No trips currently on the road.
                    </p>
                  ) : (
                    activeRoadTrips.map((t) => (
                      <TripCard
                        key={t.id}
                        trip={t}
                        vehicle={vehicleMap.get(t.vehicleId)}
                        manage
                        onAction={handleTripAction}
                        onCheckOff={handleCheckOff}
                        onShowPath={handleShowPath}
                        onReturn={(trip) => setReturnTrip(trip)}
                      />
                    ))
                  )}
                </div>
              </div>
            )}

            {activeTab === 'drivers' && isAdmin && (
              <DriversPanel vehicles={fleet.vehicles} onToast={onToast} />
            )}
            {activeTab === 'routes' && isAdmin && <RoutesPanel onToast={onToast} />}
            {activeTab === 'compliance' && isAdmin && (
              <CompliancePanel vehicles={fleet.vehicles} onToast={onToast} />
            )}
            {activeTab === 'mileage' && isAdmin && <MileagePanel onToast={onToast} />}
            {activeTab === 'fuel' && isAdmin && (
              <FuelPanel vehicles={fleet.vehicles} onToast={onToast} />
            )}
            {activeTab === 'maintenance' && isAdmin && (
              <MaintenancePanel vehicles={fleet.vehicles} onToast={onToast} />
            )}
            {activeTab === 'incidents' && isAdmin && (
              <IncidentsPanel vehicles={fleet.vehicles} onToast={onToast} />
            )}
            {activeTab === 'vendors' && isAdmin && <VendorsPanel onToast={onToast} />}
            {activeTab === 'policy' && <PolicyPanel onToast={onToast} />}
            {activeTab === 'audit' && isAdmin && <AuditPanel onToast={onToast} />}
            {activeTab === 'profile' && (
              <ProfilePanel
                onToast={onToast}
                onProfileUpdated={(nextName) => {
                  setFleet((prev) => ({ ...prev, name: nextName }));
                  refresh();
                }}
              />
            )}
          </div>
        </div>
      )}

      {/* Full-width Report Studio Modal (ideal for PDF print & chart inspection) */}
      {reportModalOpen && (
        <div className="fixed inset-0 z-[2000] overflow-y-auto bg-[#0f2238]/60 p-2 sm:p-6 print:static print:bg-white print:p-0">
          <div className="mx-auto max-w-5xl">
            <ReportsPanel
              role={role}
              users={fleet.users}
              vehicles={fleet.vehicles}
              defaultTitle={isAdmin ? 'Company & Individual Trip Reports' : 'My Official Trip Report'}
              onClose={() => setReportModalOpen(false)}
              onToast={onToast}
            />
          </div>
        </div>
      )}

      {dispatchTrip && (
        <DispatchModal
          trip={dispatchTrip}
          onClose={() => setDispatchTrip(null)}
          onSuccess={(tripCode) => {
            setDispatchTrip(null);
            onToast(`Dispatched with Trip ID ${tripCode}.`, 'success');
            refresh();
          }}
          onToast={onToast}
        />
      )}

      {returnTrip && (
        <ReturnTripModal
          trip={returnTrip}
          mode="admin"
          fallbackOdometer={vehicleMap.get(returnTrip.vehicleId)?.currentOdometer || 0}
          onClose={() => setReturnTrip(null)}
          onSuccess={(closed, flag) => {
            setReturnTrip(null);
            onToast(
              closed
                ? `Trip returned & closed${flag ? ` (${flag})` : ''}.`
                : 'Return recorded.',
              'success',
            );
            refresh();
          }}
          onToast={onToast}
        />
      )}

      {ratingTrip && (
        <div className="fixed inset-0 z-[2100] flex items-center justify-center bg-[#0f2238]/60 p-3 sm:p-4">
          <form
            onSubmit={handleSubmitRating}
            className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl border border-[#e2e8f0] bg-white p-4 sm:p-5 space-y-4 text-xs shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#e2e8f0] pb-2.5">
              <div>
                <h3 className="text-sm font-bold text-[#0f2238]">Rate Driver</h3>
                <p className="text-[11px] text-[#526072]">
                  {vehicleMap.get(ratingTrip.vehicleId)?.driverName || 'Driver'} · {vehicleMap.get(ratingTrip.vehicleId)?.plate || `Trip #${ratingTrip.id}`}
                </p>
              </div>
              <button type="button" onClick={() => setRatingTrip(null)} className="cursor-pointer p-1 text-slate-500">
                <X className="h-4 w-4" />
              </button>
            </div>

            {([
              ['Overall rating', rateStars, setRateStars],
              ['Punctuality', ratePunctuality, setRatePunctuality],
              ['Conduct & safety', rateConduct, setRateConduct],
            ] as const).map(([label, val, setter]) => (
              <div key={label} className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[#0f2238]">{label}</span>
                <div className="flex items-center gap-1">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setter(n)}
                      aria-label={`${label} ${n} stars`}
                      className="p-0.5 cursor-pointer"
                    >
                      <Star
                        className={`h-5 w-5 transition ${
                          n <= val ? 'fill-[#f57c1f] text-[#f57c1f]' : 'text-slate-300'
                        }`}
                      />
                    </button>
                  ))}
                </div>
              </div>
            ))}

            <label className="block space-y-1 font-medium text-[#0f2238]">
              Comment (optional)
              <textarea
                rows={2}
                value={rateComment}
                onChange={(e) => setRateComment(e.target.value)}
                placeholder="Share feedback on timeliness, driving, and professionalism"
                className="w-full rounded-lg border border-[#cbd5e1] bg-white px-3 py-2 text-xs text-[#0f2238]"
              />
            </label>

            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setRatingTrip(null)} className="rounded-lg bg-slate-100 px-3 py-2 font-semibold text-[#0f2238] cursor-pointer">
                Cancel
              </button>
              <button
                type="submit"
                disabled={rateSaving}
                className="rounded-lg bg-[#f57c1f] px-4 py-2 font-semibold text-white disabled:opacity-60 cursor-pointer"
              >
                {rateSaving ? 'Saving…' : 'Submit Rating'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
