import type { BookDraft, DashboardTab } from '../types.ts';

const DRAFT_KEY = 'ft_draft_v2';

export interface StoredDraft {
  tab?: DashboardTab;
  subManage?: 'officials' | 'admins' | 'vehicles';
  subAdd?: 'official' | 'admin' | 'vehicle';
  filter?: string;
  loginRole?: 'user' | 'driver' | 'admin';
  loginUsername?: string;
  mapView?: [number, number, number];
  book?: BookDraft;
  addVehicle?: {
    plate: string;
    name: string;
    seats: string;
    driverName: string;
    driverPhone: string;
  };
  addOfficial?: {
    name: string;
    username: string;
  };
}

export function defaultBookDraft(): BookDraft {
  return {
    origin: { id: 'origin', query: '', detail: '', place: null },
    stops: [{ id: 'stop1', query: '', detail: '', place: null }],
    passengersText: '',
    cargo: '',
    when: '',
    durationPreset: '2h',
    customDurationValue: '4',
    customDurationUnit: 'hours',
    expectedEndOverride: '',
    vehicleId: '',
    staffId: '',
    department: '',
    purpose: '',
    justification: '',
    vehicleCategory: '',
    tripScope: 'intra-state',
    costCentre: '',
    specialRequirements: '',
    emergencyPriority: 'normal',
    shareable: false,
  };
}

export function readDraft(): StoredDraft {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as StoredDraft;
  } catch {
    return {};
  }
}

export function writeDraft(next: StoredDraft): void {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
}

export function clearDraft(): void {
  try {
    localStorage.removeItem(DRAFT_KEY);
  } catch {
    // ignore
  }
}

export function readPins(role: 'admin' | 'user'): DashboardTab[] {
  const key = `ft_pins_${role}`;
  const allowed: DashboardTab[] =
    role === 'admin'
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
      : ['fleet', 'book', 'trips', 'policy', 'profile'];
  const fallback: DashboardTab[] =
    role === 'admin' ? ['fleet', 'book', 'requests', 'executive'] : ['fleet', 'book', 'trips', 'policy'];
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || 'null');
    if (Array.isArray(parsed)) {
      const valid = parsed.filter((t): t is DashboardTab => allowed.includes(t)).slice(0, 4);
      if (valid.length > 0) return valid;
    }
  } catch {
    // ignore
  }
  return fallback;
}

export function writePins(role: 'admin' | 'user', list: DashboardTab[]): void {
  try {
    localStorage.setItem(`ft_pins_${role}`, JSON.stringify(list.slice(0, 4)));
  } catch {
    // ignore
  }
}

export function readSharingPref(): boolean {
  try {
    return localStorage.getItem('ft_driver_sharing') === '1';
  } catch {
    return false;
  }
}

export function writeSharingPref(active: boolean): void {
  try {
    if (active) localStorage.setItem('ft_driver_sharing', '1');
    else localStorage.removeItem('ft_driver_sharing');
  } catch {
    // ignore
  }
}
