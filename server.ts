import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import crypto from 'crypto';
import path from 'path';
import fs from 'fs';
import { state, load, save, flush, logAudit, DEFAULT_APPROVAL_RULES } from './server/store.ts';
import { haversineKm, route, search, suggest, lookup } from './server/geo.ts';
import {
  buildReportData,
  reportToCsv,
  buildManagementReport,
  managementReportToCsv,
  tripWindowMs,
  formatDurationLabel,
  type ManagementReportType,
} from './server/reports.ts';
import {
  POLICY_ITEMS,
  daysUntil,
  getDocumentCompliance,
  checkVehicleDispatchReadiness,
  computeTripGpsKm,
  computeFuelEfficiency,
  buildEnterpriseDashboard,
} from './server/intelligence.ts';
import type {
  AdminRecord,
  ApprovedRouteRecord,
  DriverRecord,
  DurationPreset,
  FuelLogRecord,
  GeoPoint,
  HireRequestRecord,
  IncidentRecord,
  MaintenanceRecord,
  TripRecord,
  UserRecord,
  VehicleAvailability,
  VehicleCategory,
  VehicleDocType,
  VehicleDocumentRecord,
  VehicleOwnership,
  VehicleRecord,
  VendorRecord,
} from './server/types.ts';

const COMPANY = process.env.COMPANY_NAME || 'FleetTrack Logistics';
const SPEED_LIMIT = Number(process.env.SPEED_LIMIT || 100);
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'admin123';
const SECRET = process.env.SECRET || crypto.randomBytes(32).toString('hex');
const COOKIE_NAME = 'ft_session';

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '200kb' }));

// ---------- helpers ----------
interface AppError extends Error {
  status?: number;
  extra?: Record<string, unknown>;
}
const fail = (status: number, message: string, extra?: Record<string, unknown>): AppError =>
  Object.assign(new Error(message), { status, extra });

const wrap =
  (fn: (req: AuthedRequest, res: Response, next: NextFunction) => Promise<any> | any) =>
  (req: Request, res: Response, next: NextFunction) =>
    Promise.resolve(fn(req as AuthedRequest, res, next)).catch(next);

const text = (v: unknown, max = 120) => String(v ?? '').trim().slice(0, max);
const newId = () => state.nextId++;
const sha = (s: string) => crypto.createHmac('sha256', SECRET).update(String(s)).digest();
const same = (a: unknown, b: unknown) => crypto.timingSafeEqual(sha(String(a ?? '')), sha(String(b ?? '')));
const findVehicle = (id: unknown) => state.vehicles.find((v) => v.id === Number(id));
const findTrip = (id: unknown) => state.trips.find((t) => t.id === Number(id));
const findUser = (id: unknown) => state.users.find((u) => u.id === Number(id));
const findAdmin = (id: unknown) => state.admins.find((a) => a.id === Number(id));
const getPrimaryAdmin = () => state.admins.find((a) => a.isPrimary || a.username === 'admin');
const isPrimaryAdminRecord = (a: AdminRecord | undefined) => Boolean(a && (a.isPrimary || a.username === 'admin'));

function isUsernameTaken(username: string, exclude?: { role: 'user' | 'admin'; id: number }): boolean {
  const lower = username.trim().toLowerCase();
  if (!lower) return false;
  if (lower === 'admin' && !(exclude?.role === 'admin' && exclude.id === 0)) return true;
  if (state.users.some((u) => !(exclude?.role === 'user' && u.id === exclude.id) && u.username.toLowerCase() === lower)) {
    return true;
  }
  if (state.admins.some((a) => !(exclude?.role === 'admin' && a.id === exclude.id) && a.username.toLowerCase() === lower)) {
    return true;
  }
  return false;
}

function isStaffIdTaken(staffId: string, exclude?: { role: 'user' | 'admin'; id: number }): boolean {
  const upper = staffId.trim().toUpperCase();
  if (!upper) return false;
  if (
    state.users.some(
      (u) => !(exclude?.role === 'user' && u.id === exclude.id) && (u.staffId || '').trim().toUpperCase() === upper,
    )
  ) {
    return true;
  }
  if (
    state.admins.some(
      (a) => !(exclude?.role === 'admin' && a.id === exclude.id) && (a.staffId || '').trim().toUpperCase() === upper,
    )
  ) {
    return true;
  }
  return false;
}

function publicUser(u: UserRecord, myId: number | null) {
  return {
    id: u.id,
    name: u.name,
    username: u.username,
    type: 'user' as const,
    staffId: u.staffId || '',
    department: u.department || '',
    region: u.region || '',
    phone: u.phone || '',
    email: u.email || '',
    jobTitle: u.jobTitle || '',
    active: u.active !== false,
    createdAt: u.createdAt || null,
    lastLoginAt: u.lastLoginAt || null,
    userCategory: u.userCategory || 'Other Employees',
    enterpriseRole: u.enterpriseRole || 'Employee / Requester',
    sponsoredContractor: Boolean(u.sponsoredContractor),
    policyAcceptedAt: u.policyAcceptedAt || null,
    self: myId !== null && u.id === myId,
  };
}

function publicAdmin(a: AdminRecord, myId: number | null) {
  return {
    id: a.id,
    name: a.name,
    username: a.username,
    isPrimary: isPrimaryAdminRecord(a),
    staffId: a.staffId || '',
    department: a.department || '',
    region: a.region || '',
    phone: a.phone || '',
    email: a.email || '',
    jobTitle: a.jobTitle || '',
    active: a.active !== false,
    createdAt: a.createdAt || null,
    lastLoginAt: a.lastLoginAt || null,
    policyAcceptedAt: a.policyAcceptedAt || null,
    promotedFromOfficial: Boolean(a.promotedFromOfficial),
    self: myId !== null && a.id === myId,
  };
}

function findDriverForVehicle(v: VehicleRecord) {
  return state.drivers.find(
    (x) =>
      x.assignedVehicleId === v.id ||
      (Boolean(v.driverName) && x.name.toLowerCase() === (v.driverName || '').toLowerCase()),
  );
}

const stopsOf = (t: TripRecord) => (t.stops && t.stops.length ? t.stops : [t.destination]);
const pointsOf = (t: TripRecord) => [t.origin, ...stopsOf(t)];
const activeTrip = (vid: number) => state.trips.find((t) => t.vehicleId === vid && t.status === 'in_progress');
const isOpen = (t: TripRecord) => ['requested', 'booked', 'in_progress'].includes(t.status);

function point(p: any, label: string): GeoPoint {
  const lat = Number(p?.lat);
  const lng = Number(p?.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    throw fail(400, `Choose a valid ${label} from the search results or the map.`);
  }
  return { name: text(p.name, 220) || `${lat.toFixed(4)}, ${lng.toFixed(4)}`, lat, lng };
}

function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

function isHttps(req: Request): boolean {
  return req.secure || String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https';
}

function setSessionCookie(req: Request, res: Response, token: string) {
  const maxAge = 7 * 86400;
  if (isHttps(req)) {
    res.setHeader(
      'Set-Cookie',
      `${COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; Secure; SameSite=None; Partitioned; Path=/; Max-Age=${maxAge}`,
    );
  } else {
    res.setHeader(
      'Set-Cookie',
      `${COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}`,
    );
  }
}

function clearSessionCookie(req: Request, res: Response) {
  if (isHttps(req)) {
    res.setHeader(
      'Set-Cookie',
      `${COOKIE_NAME}=; HttpOnly; Secure; SameSite=None; Partitioned; Path=/; Max-Age=0`,
    );
  } else {
    res.setHeader('Set-Cookie', `${COOKIE_NAME}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`);
  }
}

function extractToken(req: Request): string {
  const bearer = String(req.headers.authorization || '');
  if (bearer.startsWith('Bearer ')) {
    const t = bearer.slice(7).trim();
    if (t && t !== 'null' && t !== 'undefined') return t;
  }
  const cookies = parseCookies(req.headers.cookie);
  return cookies[COOKIE_NAME] || '';
}

// ---------- auth ----------
type Role = 'admin' | 'user' | 'driver';
interface AuthedRequest extends Request {
  role: Role;
  user?: UserRecord;
  admin?: AdminRecord;
  vehicle?: VehicleRecord;
}

const actorName = (req: AuthedRequest) =>
  req.admin?.name || req.user?.name || req.vehicle?.driverName || req.vehicle?.plate || 'Administrator';

function makeToken(role: Role, id: number): string {
  const body = `${role}.${id}.${Date.now() + 7 * 864e5}`;
  return `${body}.${sha(body).toString('hex')}`;
}

function verifyToken(token: string): { role: Role; id: number } | null {
  const parts = token.split('.');
  if (parts.length !== 4) return null;
  const [role, idStr, expStr, sig] = parts;
  if (!['admin', 'user', 'driver'].includes(role)) return null;
  if (!same(sig, sha(`${role}.${idStr}.${expStr}`).toString('hex'))) return null;
  if (Date.now() > Number(expStr)) return null;
  return { role: role as Role, id: Number(idStr) };
}

function auth(...roles: Role[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    const verified = verifyToken(extractToken(req));
    if (!verified || !roles.includes(verified.role)) {
      return res.status(401).json({ error: 'Please log in again.' });
    }
    const r = req as AuthedRequest;
    r.role = verified.role;
    if (verified.role === 'driver') {
      r.vehicle = findVehicle(verified.id);
      if (!r.vehicle) return res.status(401).json({ error: 'This vehicle account was removed.' });
    } else if (verified.role === 'admin') {
      const a = verified.id === 0 ? getPrimaryAdmin() : findAdmin(verified.id);
      if (!a) return res.status(401).json({ error: 'This administrator account was removed.' });
      if (!isPrimaryAdminRecord(a) && a.active === false) {
        return res.status(401).json({ error: 'This administrator account has been deactivated.' });
      }
      r.admin = a;
    } else {
      const u = findUser(verified.id);
      if (!u) return res.status(401).json({ error: 'This account was removed.' });
      if (u.active === false) {
        return res.status(401).json({ error: 'This official account has been deactivated.' });
      }
      r.user = u;
    }
    next();
  };
}

const hashPassword = (password: string, salt: string) =>
  crypto.scryptSync(password, salt, 32).toString('hex');

const tries = new Map<string, { count: number; until: number }>();
function guard(req: Request) {
  const ip = req.ip || 'unknown';
  const t = tries.get(ip);
  if (t && t.count >= 10 && Date.now() < t.until) {
    throw fail(429, 'Too many wrong attempts. Wait 15 minutes.');
  }
}
function wrong(req: Request) {
  const ip = req.ip || 'unknown';
  let t = tries.get(ip);
  if (!t || Date.now() > t.until) t = { count: 0, until: Date.now() + 15 * 60e3 };
  t.count++;
  tries.set(ip, t);
}

// ---------- duration & overlap checking ----------
function parseBookingWindow(whenInput: unknown, durationHoursInput: unknown, presetInput: unknown) {
  const whenStr = text(whenInput, 40);
  if (!whenStr) {
    throw fail(400, 'Choose a starting date and time for this booking.');
  }
  const startMs = Date.parse(whenStr);
  if (!Number.isFinite(startMs)) {
    throw fail(400, 'Choose a valid starting date and time.');
  }
  const durationHours = Number(durationHoursInput);
  if (!Number.isFinite(durationHours) || durationHours < 0.5 || durationHours > 720) {
    throw fail(400, 'Specify how long the booking will last (between 30 minutes and 30 days).');
  }
  const allowedPresets: DurationPreset[] = ['2h', '6h', '1d', '3d', '7d', 'custom'];
  const preset = allowedPresets.includes(presetInput as DurationPreset)
    ? (presetInput as DurationPreset)
    : 'custom';
  const endMs = startMs + durationHours * 3600e3;
  return {
    when: whenStr,
    startMs,
    endMs,
    durationHours: Number(durationHours.toFixed(2)),
    durationPreset: preset,
    expectedEndAt: new Date(endMs).toISOString(),
  };
}

function findOverlap(
  vehicleId: number,
  startMs: number,
  endMs: number,
  options?: { excludeTripId?: number; statuses?: TripRecord['status'][] },
): TripRecord | null {
  const statuses = options?.statuses || ['requested', 'booked', 'in_progress'];
  for (const t of state.trips) {
    if (t.vehicleId !== vehicleId) continue;
    if (options?.excludeTripId && t.id === options.excludeTripId) continue;
    if (!statuses.includes(t.status)) continue;
    const win = tripWindowMs(t);
    if (startMs < win.endMs && win.startMs < endMs) return t;
  }
  return null;
}

function formatConflict(t: TripRecord) {
  const win = tripWindowMs(t);
  return {
    tripId: t.id,
    status: t.status,
    startAt: new Date(win.startMs).toISOString(),
    endAt: new Date(win.endMs).toISOString(),
    durationLabel: formatDurationLabel(win.durationHours, t.durationPreset),
    requestedBy: t.requestedBy || 'Administrator',
  };
}

function getAlternatives(
  startMs: number,
  endMs: number,
  people: number,
  pickup?: { lat: number; lng: number } | null,
  excludeVehicleId?: number,
) {
  return state.vehicles
    .filter((v) => v.id !== excludeVehicleId && v.seats >= people)
    .filter((v) => !findOverlap(v.id, startMs, endMs))
    .map((v) => ({
      id: v.id,
      plate: v.plate,
      name: v.name,
      seats: v.seats,
      driverName: v.driverName,
      km: pickup && v.location ? haversineKm(v.location, pickup) : null,
    }))
    .sort((a, b) => (a.km ?? 1e9) - (b.km ?? 1e9))
    .slice(0, 5);
}

// ---------- public auth & config ----------
app.get('/api/config', (_req, res) => {
  res.json({ company: COMPANY, speedLimit: SPEED_LIMIT });
});

app.get('/api/auth/me', (req, res) => {
  const verified = verifyToken(extractToken(req));
  if (!verified) return res.status(401).json({ error: 'Not logged in.' });
  if (verified.role === 'driver') {
    const v = findVehicle(verified.id);
    if (!v) return res.status(401).json({ error: 'Removed' });
    const d = findDriverForVehicle(v);
    return res.json({
      role: 'driver',
      name: v.driverName || v.plate,
      plate: v.plate,
      staffId: d?.staffId || '',
      vehicleId: v.id,
      policyAcceptedAt: d?.policyAcceptedAt || null,
    });
  }
  if (verified.role === 'admin') {
    const a = verified.id === 0 ? getPrimaryAdmin() : findAdmin(verified.id);
    if (!a || (!isPrimaryAdminRecord(a) && a.active === false)) {
      return res.status(401).json({ error: 'Removed' });
    }
    return res.json({
      role: 'admin',
      name: a.name,
      username: a.username,
      staffId: a.staffId || '',
      isPrimary: isPrimaryAdminRecord(a),
      userId: a.id,
      policyAcceptedAt: a.policyAcceptedAt || state.adminPolicyAcceptedAt || null,
    });
  }
  const u = findUser(verified.id);
  if (!u || u.active === false) return res.status(401).json({ error: 'Removed' });
  return res.json({
    role: 'user',
    name: u.name,
    username: u.username,
    staffId: u.staffId || '',
    isPrimary: false,
    userId: u.id,
    policyAcceptedAt: u.policyAcceptedAt || null,
  });
});

app.post('/api/login', wrap((req, res) => {
  guard(req);
  const identifier = text(req.body.username, 60);
  const idLower = identifier.toLowerCase();
  const idUpper = identifier.toUpperCase();
  const password = String(req.body.password ?? '').slice(0, 100);
  const chosenRole: Role = req.body.role === 'admin' ? 'admin' : 'user';

  if (chosenRole === 'admin') {
    // Primary admin (username === "admin") strictly authenticates with ADMIN_PASSWORD only.
    if (idLower === 'admin') {
      if (!same(password, ADMIN_PASSWORD)) {
        wrong(req);
        throw fail(401, 'Wrong username, Staff ID, or password.');
      }
      const primary = getPrimaryAdmin();
      if (primary) {
        primary.lastLoginAt = Date.now();
        save();
      }
      const token = makeToken('admin', 0);
      setSessionCookie(req, res, token);
      logAudit(primary?.name || 'Administrator', 'admin', 'Auth', 'LOGIN', `${primary?.name || 'Administrator'} (admin) signed in.`);
      return res.json({
        token,
        role: 'admin',
        name: primary?.name || 'Administrator',
        username: 'admin',
        staffId: primary?.staffId || 'ADM-0001',
        isPrimary: true,
      });
    }

    // Newly created or promoted administrators authenticate by username OR Staff ID + password.
    const a = state.admins.find(
      (x) =>
        !isPrimaryAdminRecord(x) &&
        (x.username.toLowerCase() === idLower || (Boolean(x.staffId) && x.staffId.toUpperCase() === idUpper)),
    );
    if (!a || !a.hash || !same(hashPassword(password, a.salt), a.hash)) {
      wrong(req);
      throw fail(401, 'Wrong username, Staff ID, or password.');
    }
    if (a.active === false) {
      throw fail(403, 'This administrator account has been deactivated. Contact the primary administrator.');
    }
    a.lastLoginAt = Date.now();
    save();
    const token = makeToken('admin', a.id);
    setSessionCookie(req, res, token);
    logAudit(a.name, 'admin', 'Auth', 'LOGIN', `${a.name} (${a.username}) signed in as Administrator.`);
    return res.json({
      token,
      role: 'admin',
      name: a.name,
      username: a.username,
      staffId: a.staffId || '',
      isPrimary: false,
    });
  }

  // Officials authenticate by username OR Staff ID + password.
  const u = state.users.find(
    (x) => x.username.toLowerCase() === idLower || (Boolean(x.staffId) && (x.staffId || '').toUpperCase() === idUpper),
  );
  if (!u || !same(hashPassword(password, u.salt), u.hash)) {
    wrong(req);
    throw fail(401, 'Wrong username, Staff ID, or password.');
  }
  if (u.active === false) {
    throw fail(403, 'This official account has been deactivated. Contact an administrator.');
  }
  u.lastLoginAt = Date.now();
  save();
  const token = makeToken('user', u.id);
  setSessionCookie(req, res, token);
  logAudit(u.name, 'user', 'Auth', 'LOGIN', `${u.name} (${u.username}) signed in.`);
  res.json({
    token,
    role: 'user',
    name: u.name,
    username: u.username,
    staffId: u.staffId || '',
    isPrimary: false,
  });
}));

app.post('/api/driver/login', wrap((req, res) => {
  guard(req);
  const plate = text(req.body.plate).replace(/\W/g, '').toUpperCase();
  const v = state.vehicles.find((x) => x.plate.replace(/\W/g, '').toUpperCase() === plate);
  if (!v || !same(req.body.pin, v.pin)) {
    wrong(req);
    throw fail(401, 'Wrong plate number or PIN.');
  }
  const d = findDriverForVehicle(v);
  if (d) {
    d.lastLoginAt = Date.now();
    save();
  }
  const token = makeToken('driver', v.id);
  setSessionCookie(req, res, token);
  res.json({ token, role: 'driver', plate: v.plate, name: v.driverName || v.plate, vehicleId: v.id });
}));

app.post('/api/logout', (req, res) => {
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

// ---------- role-aware profile endpoints ----------
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

app.get('/api/profile', auth('admin', 'user', 'driver'), wrap((req, res) => {
  if (req.role === 'admin' && req.admin) {
    const a = req.admin;
    return res.json({
      role: 'admin',
      canEdit: true,
      canEditFull: true,
      isPrimary: isPrimaryAdminRecord(a),
      id: a.id,
      name: a.name,
      username: a.username,
      staffId: a.staffId || '',
      department: a.department || '',
      region: a.region || '',
      phone: a.phone || '',
      email: a.email || '',
      jobTitle: a.jobTitle || '',
      active: a.active !== false,
      createdAt: a.createdAt || null,
      lastLoginAt: a.lastLoginAt || null,
      policyAcceptedAt: a.policyAcceptedAt || state.adminPolicyAcceptedAt || null,
    });
  }
  if (req.role === 'user' && req.user) {
    const u = req.user;
    return res.json({
      role: 'user',
      canEdit: true,
      canEditFull: false,
      isPrimary: false,
      id: u.id,
      name: u.name,
      username: u.username,
      staffId: u.staffId || '',
      department: u.department || '',
      region: u.region || '',
      phone: u.phone || '',
      email: u.email || '',
      jobTitle: u.jobTitle || '',
      active: u.active !== false,
      createdAt: u.createdAt || null,
      lastLoginAt: u.lastLoginAt || null,
      policyAcceptedAt: u.policyAcceptedAt || null,
      userCategory: u.userCategory || 'Other Employees',
      enterpriseRole: u.enterpriseRole || 'Employee / Requester',
      sponsoredContractor: Boolean(u.sponsoredContractor),
    });
  }
  const v = req.vehicle!;
  const d = findDriverForVehicle(v);
  return res.json({
    role: 'driver',
    canEdit: true,
    canEditFull: false,
    id: d?.id ?? v.id,
    name: d?.name || v.driverName || v.plate,
    staffId: d?.staffId || '',
    phone: d?.phone || v.driverPhone || '',
    email: d?.email || '',
    department: v.department || '',
    region: v.region || '',
    plate: v.plate,
    vehicleName: v.name,
    seats: v.seats,
    employment: d?.employment || '',
    licenceNumber: d?.licenceNumber || '',
    licenceCategory: d?.licenceCategory || '',
    licenceExpiry: d?.licenceExpiry || '',
    yearsExperience: d?.yearsExperience ?? 0,
    certified: d?.certified ?? false,
    defensiveTrainingDate: d?.defensiveTrainingDate || '',
    availability: d?.availability || '',
    punctualityScore: d?.punctualityScore ?? null,
    fuelEfficiencyScore: d?.fuelEfficiencyScore ?? null,
    conductScore: d?.conductScore ?? null,
    accidentCount: d?.accidentCount ?? 0,
    violationCount: d?.violationCount ?? 0,
    address: d?.address || '',
    emergencyContact: d?.emergencyContact || '',
    notes: d?.notes || '',
    lastLoginAt: d?.lastLoginAt || null,
    policyAcceptedAt: d?.policyAcceptedAt || null,
  });
}));

app.put('/api/profile', auth('admin', 'user', 'driver'), wrap((req, res) => {
  const validateEmail = (raw: unknown): string => {
    const clean = text(raw, 100);
    if (clean && !EMAIL_RE.test(clean)) throw fail(400, 'Enter a valid email address.');
    return clean;
  };

  if (req.role === 'admin' && req.admin) {
    const a = req.admin;
    if (req.body.name !== undefined) {
      const nextName = text(req.body.name, 60);
      if (!nextName) throw fail(400, 'Enter a valid full name.');
      a.name = nextName;
    }
    if (req.body.staffId !== undefined) {
      const nextStaffId = text(req.body.staffId, 30);
      if (nextStaffId && isStaffIdTaken(nextStaffId, { role: 'admin', id: a.id })) {
        throw fail(409, 'That Staff ID is already assigned to another account.');
      }
      a.staffId = nextStaffId;
    }
    if (req.body.department !== undefined) a.department = text(req.body.department, 60);
    if (req.body.region !== undefined) a.region = text(req.body.region, 60);
    if (req.body.phone !== undefined) a.phone = text(req.body.phone, 30);
    if (req.body.email !== undefined) a.email = validateEmail(req.body.email);
    if (req.body.jobTitle !== undefined) a.jobTitle = text(req.body.jobTitle, 60);
    let changedPassword = false;
    if (req.body.newPassword !== undefined && String(req.body.newPassword) !== '') {
      if (isPrimaryAdminRecord(a)) {
        throw fail(400, 'The primary admin password is controlled by ADMIN_PASSWORD on the server.');
      }
      const currentPw = String(req.body.currentPassword || '');
      if (!currentPw || !a.hash || !same(hashPassword(currentPw, a.salt), a.hash)) {
        throw fail(403, 'Enter your current password correctly to set a new one.');
      }
      const pw = String(req.body.newPassword);
      if (pw.length < 8 || pw.length > 100) {
        throw fail(400, 'New password must be 8 to 100 characters.');
      }
      a.salt = crypto.randomBytes(16).toString('hex');
      a.hash = hashPassword(pw, a.salt);
      changedPassword = true;
    }
    logAudit(
      a.name,
      'admin',
      'Profile',
      'UPDATE',
      `${a.name} (${a.username}) updated their administrator profile${changedPassword ? ' and password' : ''}.`,
    );
    save();
    return res.json({ ok: true, name: a.name, staffId: a.staffId, changedPassword });
  }

  if (req.role === 'user' && req.user) {
    const u = req.user;
    const changed: string[] = [];
    if (req.body.phone !== undefined) {
      u.phone = text(req.body.phone, 30);
      changed.push('phone');
    }
    if (req.body.email !== undefined) {
      u.email = validateEmail(req.body.email);
      changed.push('email');
    }
    let changedPassword = false;
    if (req.body.newPassword !== undefined && String(req.body.newPassword) !== '') {
      const currentPw = String(req.body.currentPassword || '');
      if (!currentPw || !u.hash || !same(hashPassword(currentPw, u.salt), u.hash)) {
        throw fail(403, 'Enter your current password correctly to set a new one.');
      }
      const pw = String(req.body.newPassword);
      if (pw.length < 8 || pw.length > 100) {
        throw fail(400, 'New password must be 8 to 100 characters.');
      }
      u.salt = crypto.randomBytes(16).toString('hex');
      u.hash = hashPassword(pw, u.salt);
      changedPassword = true;
      changed.push('password');
    }
    logAudit(
      u.name,
      'user',
      'Profile',
      'SELF_UPDATE',
      `${u.name} (${u.username}) updated their ${changed.join(', ') || 'contact details'}.`,
    );
    save();
    return res.json({ ok: true, name: u.name, staffId: u.staffId || '', changedPassword });
  }

  if (req.role === 'driver' && req.vehicle) {
    const v = req.vehicle;
    let d = findDriverForVehicle(v);
    const changed: string[] = [];

    const wantsContactRecord = req.body.email !== undefined || req.body.emergencyContact !== undefined;
    if (!d && wantsContactRecord) {
      d = {
        id: state.nextId++,
        name: v.driverName || v.plate,
        staffId: `DRV-${String(v.id).padStart(3, '0')}`,
        phone: v.driverPhone || '',
        email: '',
        emergencyContact: '',
        employment: v.demo ? 'contract' : 'permanent',
        licenceNumber: '',
        licenceCategory: v.category === 'Truck' ? 'E' : v.category === 'Bus' ? 'D' : 'B',
        licenceExpiry: '',
        yearsExperience: 0,
        permittedCategories: [v.category || 'Sedan'],
        certified: false,
        defensiveTrainingDate: '',
        accidentCount: 0,
        violationCount: 0,
        availability: 'Available',
        punctualityScore: 90,
        fuelEfficiencyScore: 90,
        conductScore: 90,
        assignedVehicleId: v.id,
      };
      state.drivers.push(d);
    }

    if (req.body.phone !== undefined) {
      const nextPhone = text(req.body.phone, 30);
      v.driverPhone = nextPhone;
      if (d) d.phone = nextPhone;
      changed.push('phone');
    }
    if (req.body.email !== undefined && d) {
      d.email = validateEmail(req.body.email);
      changed.push('email');
    }
    if (req.body.emergencyContact !== undefined && d) {
      d.emergencyContact = text(req.body.emergencyContact, 100);
      changed.push('emergency contact');
    }
    let changedPin = false;
    if (req.body.newPin !== undefined && String(req.body.newPin).trim() !== '') {
      const currentPin = text(req.body.currentPin, 12);
      if (!currentPin || !same(currentPin, v.pin)) {
        throw fail(403, 'Enter your current PIN correctly to set a new one.');
      }
      const nextPin = text(req.body.newPin, 12);
      if (!/^\d{4,12}$/.test(nextPin)) {
        throw fail(400, 'New Driver PIN must be 4 to 12 digits.');
      }
      v.pin = nextPin;
      changedPin = true;
      changed.push('PIN');
    }

    const label = d?.name || v.driverName || v.plate;
    logAudit(
      label,
      'driver',
      'Profile',
      'SELF_UPDATE',
      `${label} (${v.plate}) updated their ${changed.join(', ') || 'contact details'}.`,
    );
    save();
    return res.json({ ok: true, name: label, staffId: d?.staffId || '', changedPin });
  }

  throw fail(403, 'Unable to update this profile.');
}));

// ---------- trip progress & vehicle presentation ----------
function publicTrip(t: TripRecord) {
  const { cache: _c, path: _p, ...rest } = t;
  const win = tripWindowMs(t);
  return {
    ...rest,
    stops: stopsOf(t),
    done: t.done || 0,
    durationHours: Number(win.durationHours.toFixed(2)),
    durationPreset: t.durationPreset || 'custom',
    durationLabel: formatDurationLabel(win.durationHours, t.durationPreset),
    expectedEndAt: new Date(win.endMs).toISOString(),
    startAtIso: new Date(win.startMs).toISOString(),
  };
}

async function progress(trip: TripRecord, vehicle: VehicleRecord) {
  const points = pointsOf(trip);
  const done = Math.min(trip.done || 0, points.length - 1);
  const at = vehicle.location || trip.origin;
  let c = trip.cache;
  if (
    !c ||
    c.done !== done ||
    (haversineKm(c.from, at) > 0.3 && Date.now() - c.time > 20e3) ||
    (c.estimated && Date.now() - c.time > 60e3)
  ) {
    const r = await route(at, ...points.slice(done));
    c = { done, from: { lat: at.lat, lng: at.lng }, time: Date.now(), ...r };
    trip.cache = c;
  }
  const { km, min, nextKm, line, estimated } = c;
  let etaMin = min;
  const speed = vehicle.location?.speed || 0;
  if (speed > 10) etaMin = (min + (km / speed) * 60) / 2;
  const percent =
    (trip.done || 0) && trip.totalKm
      ? Math.round(Math.min(100, Math.max(0, (1 - km / trip.totalKm) * 100)))
      : 0;
  return { remainingKm: km, nextKm, etaMin, percent, line, estimated };
}

async function describe(v: VehicleRecord) {
  const loc = v.location;
  const trip = activeTrip(v.id);
  const hasSignal = loc ? Date.now() - loc.at < 180e3 : false;
  const booked = Boolean(trip) || state.trips.some((t) => t.vehicleId === v.id && t.status === 'booked');
  const status = hasSignal && loc && loc.speed > 5 ? 'moving' : booked ? 'booked' : 'free';
  const alerts: string[] = [];
  if (status === 'moving' && loc && loc.speed > SPEED_LIMIT) {
    alerts.push(`Speeding: ${Math.round(loc.speed)} km/h`);
  }
  if (trip && !hasSignal) alerts.push('No location signal during a trip');
  if (trip && hasSignal && status !== 'moving' && v.stoppedSince && Date.now() - v.stoppedSince > 15 * 60e3) {
    alerts.push(`Stopped for ${Math.round((Date.now() - v.stoppedSince) / 60e3)} minutes`);
  }
  let tripInfo: any = null;
  if (trip) {
    const p = await progress(trip, v);
    if (loc && p.nextKm < 0.2) alerts.push('At the next location (not checked off yet)');
    tripInfo = { ...publicTrip(trip), ...p };
  }
  const { pin: _pin, location, stoppedSince: _s, ...safe } = v;
  const place = loc ? lookup(loc.lat, loc.lng).name : null;
  if (place) v.lastPlace = place;
  const readiness = checkVehicleDispatchReadiness(state, v);
  return {
    ...safe,
    location: loc || null,
    place: place || v.lastPlace || null,
    status,
    hasSignal,
    alerts,
    trip: tripInfo,
    readiness: {
      ready: readiness.ready,
      blockers: readiness.blockers,
      warnings: readiness.warnings,
      driverName: readiness.driver?.name || v.driverName || '',
    },
  };
}

function setLocation(v: VehicleRecord, p: { lat: number; lng: number; speed: number | null }) {
  const now = Date.now();
  const prev = v.location;
  let speed = Number(p.speed);
  if (p.speed === null || !Number.isFinite(speed) || speed < 0) {
    const hours = prev ? (now - prev.at) / 3600e3 : 0;
    const km = prev ? haversineKm(prev, p) : 0;
    speed = hours > 0 && hours < 0.05 && km > 0.02 ? km / hours : 0;
  }
  v.location = { lat: p.lat, lng: p.lng, speed: Math.min(speed, 250), at: now };
  v.stoppedSince = speed > 5 ? null : v.stoppedSince || now;
  const trip = activeTrip(v.id);
  if (trip) {
    const last = trip.path[trip.path.length - 1];
    if (!last || haversineKm({ lat: last[0], lng: last[1] }, p) > 0.03) {
      trip.path.push([p.lat, p.lng, now]);
    }
    if (trip.path.length > 2000) trip.path.shift();
  }
  save();
}

function startTrip(trip: TripRecord) {
  if (trip.status !== 'booked') throw fail(409, 'This trip cannot be started.');
  if (activeTrip(trip.vehicleId)) throw fail(409, 'This vehicle is already on a trip.');
  trip.status = 'in_progress';
  trip.startedAt = Date.now();
  trip.done = 0;
  trip.path = [];
  delete trip.cache;
  save();
}

function endTrip(trip: TripRecord, status: 'completed' | 'cancelled' | 'rejected') {
  const ok = status === 'completed' ? trip.status === 'in_progress' : isOpen(trip);
  if (!ok) throw fail(409, 'This trip is already closed or has not started.');
  trip.status = status;
  trip.completedAt = Date.now();
  delete trip.cache;
  save();
}

// ---------- admin / official router ----------
const admin = express.Router();
admin.use(auth('admin', 'user'));
const adminOnly = (req: Request, res: Response, next: NextFunction) =>
  (req as AuthedRequest).role === 'admin'
    ? next()
    : res.status(403).json({ error: 'Only the transport office can do that.' });

admin.get('/fleet', wrap(async (req, res) => {
  const all = await Promise.all(state.vehicles.map(describe));
  const myId = req.role === 'admin' ? (req.admin?.id ?? 0) : (req.user?.id ?? null);
  const show = (t: TripRecord) => ({
    ...publicTrip(t),
    mine: req.role === 'admin' && myId === 0 ? (t.userId == null || t.userId === 0) : (t.userId ?? null) === myId,
  });
  const name = actorName(req);
  const pendingCount = state.trips.filter((t) => t.status === 'requested').length;

  if (req.role === 'admin') {
    return res.json({
      role: 'admin',
      name,
      pendingCount,
      vehicles: all,
      trips: state.trips.slice(-250).reverse().map(show),
      users: state.users.map((u) => publicUser(u, null)),
      admins: state.admins.map((a) => publicAdmin(a, myId)),
    });
  }

  const vehicles = all.map((v) => {
    if (v.trip && v.trip.userId === myId) return v;
    const { id, plate, name: vehicleName, seats, status, category, region, availability, readiness } = v;
    return {
      id,
      plate,
      name: vehicleName,
      seats,
      status,
      category,
      region,
      availability,
      readiness,
      alerts: [],
      location: null,
      place: null,
      hasSignal: false,
      trip: null,
      driverName: '',
      driverPhone: '',
    };
  });

  res.json({
    role: 'user',
    name,
    pendingCount: 0,
    vehicles,
    trips: state.trips.filter((t) => t.userId === myId).slice(-150).reverse().map(show),
    users: [],
    admins: [],
  });
}));

admin.post('/users', adminOnly, wrap((req, res) => {
  const name = text(req.body.name, 60);
  const username = text(req.body.username, 40).toLowerCase();
  const password = String(req.body.password ?? '');
  if (!name || !/^[a-z0-9._-]{3,}$/.test(username)) {
    throw fail(400, 'Enter a name, and a username of 3+ letters or numbers.');
  }
  if (password.length < 8 || password.length > 100) {
    throw fail(400, 'Password must be 8 to 100 characters.');
  }
  if (isUsernameTaken(username)) {
    throw fail(409, 'That username is already taken.');
  }
  const staffId = text(req.body.staffId, 30) || `STF-${String(state.nextId).padStart(4, '0')}`;
  if (isStaffIdTaken(staffId)) {
    throw fail(409, 'That Staff ID is already assigned to another account.');
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const u: UserRecord = {
    id: newId(),
    type: 'user',
    name,
    username,
    salt,
    hash: hashPassword(password, salt),
    staffId,
    department: text(req.body.department, 60) || 'Operations',
    region: text(req.body.region, 60) || 'Lagos Region',
    phone: text(req.body.phone, 30),
    email: text(req.body.email, 100),
    jobTitle: text(req.body.jobTitle, 60),
    active: true,
    createdAt: Date.now(),
    userCategory: (text(req.body.userCategory, 40) as UserRecord['userCategory']) || 'Other Employees',
    enterpriseRole: (text(req.body.enterpriseRole, 40) as UserRecord['enterpriseRole']) || 'Employee / Requester',
    sponsoredContractor: Boolean(req.body.sponsoredContractor),
  };
  state.users.push(u);
  logAudit(actorName(req), req.role, 'Users', 'CREATE', `Added official ${u.name} (${u.username}, ${u.staffId}) — ${u.userCategory}.`);
  save();
  res.json({ ok: true, id: u.id });
}));

admin.put('/users/:id', adminOnly, wrap((req, res) => {
  const u = findUser(req.params.id);
  if (!u) throw fail(404, 'User not found.');
  if (req.body.name !== undefined) u.name = text(req.body.name, 60) || u.name;
  if (req.body.staffId !== undefined) {
    const nextStaffId = text(req.body.staffId, 30);
    if (nextStaffId && isStaffIdTaken(nextStaffId, { role: 'user', id: u.id })) {
      throw fail(409, 'That Staff ID is already assigned to another account.');
    }
    u.staffId = nextStaffId;
  }
  if (req.body.department !== undefined) u.department = text(req.body.department, 60);
  if (req.body.region !== undefined) u.region = text(req.body.region, 60);
  if (req.body.phone !== undefined) u.phone = text(req.body.phone, 30);
  if (req.body.email !== undefined) u.email = text(req.body.email, 100);
  if (req.body.jobTitle !== undefined) u.jobTitle = text(req.body.jobTitle, 60);
  if (req.body.active !== undefined) u.active = Boolean(req.body.active);
  if (req.body.userCategory !== undefined) u.userCategory = text(req.body.userCategory, 40) as UserRecord['userCategory'];
  if (req.body.enterpriseRole !== undefined) u.enterpriseRole = text(req.body.enterpriseRole, 40) as UserRecord['enterpriseRole'];
  if (req.body.sponsoredContractor !== undefined) u.sponsoredContractor = Boolean(req.body.sponsoredContractor);
  const nextPw = String(req.body.newPassword ?? req.body.password ?? '');
  if (nextPw) {
    if (nextPw.length < 8 || nextPw.length > 100) {
      throw fail(400, 'New password must be 8 to 100 characters.');
    }
    u.salt = crypto.randomBytes(16).toString('hex');
    u.hash = hashPassword(nextPw, u.salt);
  }
  logAudit(actorName(req), req.role, 'Users', 'UPDATE', `Updated official ${u.name} (${u.username}) profile/eligibility.`);
  save();
  res.json({ ok: true });
}));

admin.delete('/users/:id', adminOnly, wrap((req, res) => {
  const u = findUser(req.params.id);
  if (!u) throw fail(404, 'User not found.');
  state.users.splice(state.users.indexOf(u), 1);
  logAudit(actorName(req), req.role, 'Users', 'DELETE', `Removed official ${u.name} (${u.username}).`);
  save();
  res.json({ ok: true });
}));

admin.post('/users/:id/promote', adminOnly, wrap((req, res) => {
  const u = findUser(req.params.id);
  if (!u) throw fail(404, 'Official not found.');
  if (u.username.toLowerCase() === 'admin') {
    throw fail(409, 'The reserved username "admin" cannot be used for a promoted account.');
  }
  if (state.admins.some((a) => a.username.toLowerCase() === u.username.toLowerCase())) {
    throw fail(409, 'An administrator with that username already exists.');
  }
  state.users.splice(state.users.indexOf(u), 1);
  const promoted: AdminRecord = {
    id: u.id,
    name: u.name,
    username: u.username,
    salt: u.salt,
    hash: u.hash,
    isPrimary: false,
    staffId: u.staffId || `ADM-${String(u.id).padStart(4, '0')}`,
    department: u.department || 'Transport & Fleet',
    region: u.region || 'Lagos Region',
    phone: u.phone || '',
    email: u.email || '',
    jobTitle: u.jobTitle || 'Fleet Administrator',
    active: u.active !== false,
    createdAt: u.createdAt || Date.now(),
    lastLoginAt: u.lastLoginAt,
    policyAcceptedAt: u.policyAcceptedAt,
    promotedFromOfficial: true,
  };
  state.admins.push(promoted);
  logAudit(
    actorName(req),
    req.role,
    'Administrators',
    'PROMOTE',
    `Promoted official ${promoted.name} (${promoted.username}, ${promoted.staffId}) to Administrator.`,
  );
  save();
  res.json({ ok: true, id: promoted.id });
}));

// ---------- administrator management ----------
admin.get('/admins', adminOnly, wrap((req, res) => {
  const myId = req.admin?.id ?? 0;
  res.json(state.admins.map((a) => publicAdmin(a, myId)));
}));

admin.post('/admins', adminOnly, wrap((req, res) => {
  const name = text(req.body.name, 60);
  const username = text(req.body.username, 40).toLowerCase();
  const password = String(req.body.password ?? '');
  if (!name || !/^[a-z0-9._-]{3,}$/.test(username)) {
    throw fail(400, 'Enter a name, and a username of 3+ letters or numbers.');
  }
  if (username === 'admin') {
    throw fail(409, 'The username "admin" is reserved for the primary administrator.');
  }
  if (isUsernameTaken(username)) {
    throw fail(409, 'That username is already taken.');
  }
  if (password.length < 8 || password.length > 100) {
    throw fail(400, 'Password must be 8 to 100 characters.');
  }
  const staffId = text(req.body.staffId, 30) || `ADM-${String(state.nextId).padStart(4, '0')}`;
  if (isStaffIdTaken(staffId)) {
    throw fail(409, 'That Staff ID is already assigned to another account.');
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const a: AdminRecord = {
    id: newId(),
    name,
    username,
    salt,
    hash: hashPassword(password, salt),
    isPrimary: false,
    staffId,
    department: text(req.body.department, 60) || 'Transport & Fleet',
    region: text(req.body.region, 60) || 'Head Office',
    phone: text(req.body.phone, 30),
    email: text(req.body.email, 100),
    jobTitle: text(req.body.jobTitle, 60) || 'Fleet Administrator',
    active: true,
    createdAt: Date.now(),
  };
  state.admins.push(a);
  logAudit(actorName(req), req.role, 'Administrators', 'CREATE', `Added administrator ${a.name} (${a.username}, ${a.staffId}).`);
  save();
  res.json({ ok: true, id: a.id });
}));

admin.put('/admins/:id', adminOnly, wrap((req, res) => {
  const a = findAdmin(req.params.id);
  if (!a) throw fail(404, 'Administrator not found.');
  const isPrimary = isPrimaryAdminRecord(a);
  if (req.body.name !== undefined) a.name = text(req.body.name, 60) || a.name;
  if (req.body.staffId !== undefined) {
    const nextStaffId = text(req.body.staffId, 30);
    if (nextStaffId && isStaffIdTaken(nextStaffId, { role: 'admin', id: a.id })) {
      throw fail(409, 'That Staff ID is already assigned to another account.');
    }
    a.staffId = nextStaffId;
  }
  if (req.body.department !== undefined) a.department = text(req.body.department, 60);
  if (req.body.region !== undefined) a.region = text(req.body.region, 60);
  if (req.body.phone !== undefined) a.phone = text(req.body.phone, 30);
  if (req.body.email !== undefined) a.email = text(req.body.email, 100);
  if (req.body.jobTitle !== undefined) a.jobTitle = text(req.body.jobTitle, 60);
  if (req.body.active !== undefined) {
    if (isPrimary && !req.body.active) {
      throw fail(409, 'The primary administrator cannot be deactivated.');
    }
    if (a.id === req.admin?.id && !req.body.active) {
      throw fail(409, 'You cannot deactivate your own account.');
    }
    a.active = Boolean(req.body.active);
  }
  const nextPw = String(req.body.newPassword ?? req.body.password ?? '');
  if (nextPw) {
    if (isPrimary) {
      throw fail(400, 'The primary admin password is controlled by ADMIN_PASSWORD on the server.');
    }
    if (nextPw.length < 8 || nextPw.length > 100) {
      throw fail(400, 'New password must be 8 to 100 characters.');
    }
    a.salt = crypto.randomBytes(16).toString('hex');
    a.hash = hashPassword(nextPw, a.salt);
  }
  logAudit(actorName(req), req.role, 'Administrators', 'UPDATE', `Updated administrator ${a.name} (${a.username}).`);
  save();
  res.json({ ok: true });
}));

admin.delete('/admins/:id', adminOnly, wrap((req, res) => {
  const a = findAdmin(req.params.id);
  if (!a) throw fail(404, 'Administrator not found.');
  if (isPrimaryAdminRecord(a)) {
    throw fail(409, 'The primary administrator account cannot be removed.');
  }
  if (a.id === req.admin?.id) {
    throw fail(409, 'You cannot remove your own administrator account.');
  }
  state.admins.splice(state.admins.indexOf(a), 1);
  logAudit(actorName(req), req.role, 'Administrators', 'DELETE', `Removed administrator ${a.name} (${a.username}).`);
  save();
  res.json({ ok: true });
}));

admin.post('/admins/:id/demote', adminOnly, wrap((req, res) => {
  const a = findAdmin(req.params.id);
  if (!a) throw fail(404, 'Administrator not found.');
  if (isPrimaryAdminRecord(a)) {
    throw fail(409, 'The primary administrator cannot be demoted to an official.');
  }
  if (a.id === req.admin?.id) {
    throw fail(409, 'You cannot demote your own administrator account.');
  }
  state.admins.splice(state.admins.indexOf(a), 1);
  const demoted: UserRecord = {
    id: a.id,
    type: 'user',
    name: a.name,
    username: a.username,
    salt: a.salt,
    hash: a.hash,
    staffId: a.staffId || `STF-${String(a.id).padStart(4, '0')}`,
    department: a.department || 'Operations',
    region: a.region || 'Lagos Region',
    phone: a.phone || '',
    email: a.email || '',
    jobTitle: a.jobTitle || '',
    active: a.active !== false,
    createdAt: a.createdAt || Date.now(),
    lastLoginAt: a.lastLoginAt,
    policyAcceptedAt: a.policyAcceptedAt,
    userCategory: 'Other Employees',
    enterpriseRole: 'Employee / Requester',
    sponsoredContractor: false,
  };
  state.users.push(demoted);
  logAudit(
    actorName(req),
    req.role,
    'Administrators',
    'DEMOTE',
    `Demoted administrator ${demoted.name} (${demoted.username}, ${demoted.staffId}) back to Official.`,
  );
  save();
  res.json({ ok: true, id: demoted.id });
}));

admin.get('/suggest-places', wrap(async (req, res) => {
  const q = text(req.query.q, 150);
  res.json(q.length < 3 ? [] : await suggest(q).catch(() => []));
}));

admin.get('/reverse', wrap(async (req, res) => {
  const p = point(req.query, 'spot');
  res.json({ name: await lookup(p.lat, p.lng).done });
}));

admin.get('/search', wrap(async (req, res) => {
  const q = text(req.query.q, 150);
  if (q.length < 3) throw fail(400, 'Type at least 3 letters.');
  res.json(await search(q));
}));

admin.post('/vehicles', adminOnly, wrap((req, res) => {
  const plate = text(req.body.plate, 20).toUpperCase();
  const pin = text(req.body.pin, 12);
  const seats = Number(req.body.seats);
  if (!plate || !/^\d{4,12}$/.test(pin)) {
    throw fail(400, 'Enter a plate number and a PIN of at least 4 digits.');
  }
  if (!Number.isInteger(seats) || seats < 0 || seats > 100) {
    throw fail(400, 'Passenger seats must be 0 to 100.');
  }
  const key = (s: string) => s.replace(/\W/g, '').toUpperCase();
  if (state.vehicles.some((v) => key(v.plate) === key(plate))) {
    throw fail(409, 'That plate number already exists.');
  }
  const v: VehicleRecord = {
    id: newId(),
    plate,
    pin,
    seats,
    name: text(req.body.name, 60),
    driverName: text(req.body.driverName, 60),
    driverPhone: text(req.body.driverPhone, 30),
    location: null,
    fleetId: text(req.body.fleetId, 30) || `FLT-${String(state.nextId).padStart(3, '0')}`,
    make: text(req.body.make, 40),
    model: text(req.body.model, 40),
    year: Number(req.body.year) || new Date().getFullYear(),
    category: (text(req.body.category, 20) as VehicleCategory) || 'Sedan',
    ownership: (text(req.body.ownership, 20) as VehicleOwnership) || 'owned',
    branch: text(req.body.branch, 60) || 'Ikeja HQ',
    region: text(req.body.region, 60) || 'Lagos Region',
    department: text(req.body.department, 60) || 'Administration',
    availability: (text(req.body.availability, 30) as VehicleAvailability) || 'Available',
    acquisitionCost: Math.max(0, Number(req.body.acquisitionCost) || 0),
    leaseCost: Math.max(0, Number(req.body.leaseCost) || 0),
    residualValue: Math.max(0, Number(req.body.residualValue) || 0),
    currentOdometer: Math.max(0, Number(req.body.currentOdometer) || 0),
    fuelType: (text(req.body.fuelType, 20) as VehicleRecord['fuelType']) || 'Petrol',
    tankLitres: Math.max(10, Number(req.body.tankLitres) || 55),
    avgKmPerLitre: Math.max(1, Number(req.body.avgKmPerLitre) || 10),
  };
  state.vehicles.push(v);
  logAudit(actorName(req), req.role, 'Vehicles', 'CREATE', `Registered ${v.plate} (${v.fleetId}, ${v.category}).`);
  save();
  res.json({ id: v.id });
}));

admin.put('/vehicles/:id', adminOnly, wrap((req, res) => {
  const v = findVehicle(req.params.id);
  if (!v) throw fail(404, 'Vehicle not found.');
  if (req.body.name !== undefined) v.name = text(req.body.name, 60);
  if (req.body.driverName !== undefined) v.driverName = text(req.body.driverName, 60);
  if (req.body.driverPhone !== undefined) v.driverPhone = text(req.body.driverPhone, 30);
  if (req.body.seats !== undefined) {
    const seats = Number(req.body.seats);
    if (Number.isInteger(seats) && seats >= 0 && seats <= 100) v.seats = seats;
  }
  if (req.body.pin !== undefined && /^\d{4,12}$/.test(text(req.body.pin, 12))) v.pin = text(req.body.pin, 12);
  if (req.body.fleetId !== undefined) v.fleetId = text(req.body.fleetId, 30);
  if (req.body.make !== undefined) v.make = text(req.body.make, 40);
  if (req.body.model !== undefined) v.model = text(req.body.model, 40);
  if (req.body.year !== undefined) v.year = Number(req.body.year) || v.year;
  if (req.body.category !== undefined) v.category = text(req.body.category, 20) as VehicleCategory;
  if (req.body.ownership !== undefined) v.ownership = text(req.body.ownership, 20) as VehicleOwnership;
  if (req.body.branch !== undefined) v.branch = text(req.body.branch, 60);
  if (req.body.region !== undefined) v.region = text(req.body.region, 60);
  if (req.body.department !== undefined) v.department = text(req.body.department, 60);
  if (req.body.availability !== undefined) v.availability = text(req.body.availability, 30) as VehicleAvailability;
  if (req.body.acquisitionCost !== undefined) v.acquisitionCost = Math.max(0, Number(req.body.acquisitionCost) || 0);
  if (req.body.leaseCost !== undefined) v.leaseCost = Math.max(0, Number(req.body.leaseCost) || 0);
  if (req.body.residualValue !== undefined) v.residualValue = Math.max(0, Number(req.body.residualValue) || 0);
  if (req.body.currentOdometer !== undefined) v.currentOdometer = Math.max(0, Number(req.body.currentOdometer) || 0);
  if (req.body.fuelType !== undefined) v.fuelType = text(req.body.fuelType, 20) as VehicleRecord['fuelType'];
  if (req.body.tankLitres !== undefined) v.tankLitres = Math.max(10, Number(req.body.tankLitres) || 55);
  if (req.body.avgKmPerLitre !== undefined) v.avgKmPerLitre = Math.max(1, Number(req.body.avgKmPerLitre) || 10);
  logAudit(actorName(req), req.role, 'Vehicles', 'UPDATE', `Updated ${v.plate} (status: ${v.availability}, odometer: ${v.currentOdometer} km).`);
  save();
  res.json({ ok: true });
}));

admin.delete('/vehicles/:id', adminOnly, wrap((req, res) => {
  const v = findVehicle(req.params.id);
  if (!v) throw fail(404, 'Vehicle not found.');
  if (state.trips.some((t) => t.vehicleId === v.id && isOpen(t))) {
    throw fail(409, "Cancel or complete this vehicle's trips first.");
  }
  state.vehicles.splice(state.vehicles.indexOf(v), 1);
  logAudit(actorName(req), req.role, 'Vehicles', 'DELETE', `Removed ${v.plate}.`);
  save();
  res.json({ ok: true });
}));

// Check availability & overlaps for a chosen start time, duration, and passenger count
admin.get('/availability', wrap((req, res) => {
  const whenStr = text(req.query.when, 40);
  const durationHours = Number(req.query.durationHours || 0);
  const people = Math.max(0, Number(req.query.people || 0));
  const vehicleId = req.query.vehicleId ? Number(req.query.vehicleId) : null;
  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  const pickup = Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;

  if (!whenStr || !Number.isFinite(durationHours) || durationHours < 0.5) {
    return res.json({ ready: false, conflicts: [], alternatives: [] });
  }
  const startMs = Date.parse(whenStr);
  if (!Number.isFinite(startMs)) return res.json({ ready: false, conflicts: [], alternatives: [] });
  const endMs = startMs + durationHours * 3600e3;

  const busyMap: Record<number, ReturnType<typeof formatConflict>> = {};
  for (const v of state.vehicles) {
    const clash = findOverlap(v.id, startMs, endMs);
    if (clash) busyMap[v.id] = formatConflict(clash);
  }
  const selectedConflict = vehicleId && busyMap[vehicleId] ? busyMap[vehicleId] : null;
  const alternatives = getAlternatives(startMs, endMs, people, pickup, vehicleId || undefined);
  if (req.role !== 'admin') {
    alternatives.forEach((a) => { (a as any).km = null; });
  }
  res.json({
    ready: true,
    busyMap,
    selectedConflict,
    alternatives,
  });
}));

// Smart suggestion: enough seats, NO time overlap for the requested window, closest to pickup
admin.get('/suggest', wrap((req, res) => {
  const pickup = point(req.query, 'pickup point');
  const people = Math.max(0, Number(req.query.people || 0));
  const whenStr = text(req.query.when, 40);
  const durationHours = Number(req.query.durationHours || 0);

  let startMs = whenStr ? Date.parse(whenStr) : NaN;
  let endMs = NaN;
  if (Number.isFinite(startMs) && Number.isFinite(durationHours) && durationHours >= 0.5) {
    endMs = startMs + durationHours * 3600e3;
  }

  const list = state.vehicles
    .filter((v) => v.seats >= people)
    .filter((v) => {
      if (Number.isFinite(startMs) && Number.isFinite(endMs)) {
        return !findOverlap(v.id, startMs, endMs);
      }
      return !activeTrip(v.id);
    })
    .map((v) => ({
      id: v.id,
      plate: v.plate,
      name: v.name,
      seats: v.seats,
      km: req.role === 'admin' && v.location ? haversineKm(v.location, pickup) : null,
    }))
    .sort((a, b) => (a.km ?? 1e9) - (b.km ?? 1e9));

  res.json(list.slice(0, 4));
}));

admin.post('/trips', wrap(async (req, res) => {
  const v = findVehicle(req.body.vehicleId);
  if (!v) throw fail(400, 'Choose a vehicle.');
  const origin = point(req.body.origin, 'starting point');
  const list = Array.isArray(req.body.stops) ? req.body.stops : [req.body.destination];
  if (!list.length || list.length > 10) throw fail(400, 'Choose between 1 and 10 destinations.');
  const stops = list.map((p: any, i: number) => point(p, `destination ${i + 1}`));
  const destination = stops[stops.length - 1];
  const passengers = (Array.isArray(req.body.passengers) ? req.body.passengers : [])
    .map((p: unknown) => text(p, 60))
    .filter(Boolean);
  if (passengers.length > v.seats) {
    throw fail(400, `This vehicle has only ${v.seats} passenger seats.`);
  }

  // Required booking window & longest expected time
  const win = parseBookingWindow(req.body.when, req.body.durationHours, req.body.durationPreset);

  // Strict double-booking check (block overlap and return free alternatives)
  const overlap = findOverlap(v.id, win.startMs, win.endMs);
  if (overlap) {
    const alternatives = getAlternatives(win.startMs, win.endMs, passengers.length, origin, v.id);
    if (req.role !== 'admin') {
      alternatives.forEach((a) => { (a as any).km = null; });
    }
    const conflict = formatConflict(overlap);
    throw fail(
      409,
      `${v.plate} is already booked or requested from ${new Date(conflict.startAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })} to ${new Date(conflict.endAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}. Choose another free vehicle or change the time.`,
      { conflict, alternatives },
    );
  }

  const r = await route(origin, ...stops);
  const emergencyPriority = req.body.emergencyPriority === 'network_emergency' ? 'network_emergency' : 'normal';
  const tripScope = req.body.tripScope === 'inter-state' ? 'inter-state' : 'intra-state';
  const userCat = req.user?.userCategory || '';

  // Auto-determine approval category (Module 7 DoA)
  let approvalCategory = 'departmental';
  if (emergencyPriority === 'network_emergency') approvalCategory = 'emergency';
  else if (userCat === 'Board & Executive') approvalCategory = 'executive';
  else if (tripScope === 'inter-state') approvalCategory = 'interstate';
  else if (win.durationHours >= 24) approvalCategory = 'extended';
  else if (req.body.department && req.user?.department && req.body.department !== req.user.department) approvalCategory = 'interdepartmental';

  const rule = state.approvalRules.find((x) => x.category === approvalCategory) || DEFAULT_APPROVAL_RULES[0];
  const avgEff = v.avgKmPerLitre || 10;
  const estFuelCost = Math.round((r.km / avgEff) * 950);
  const estimatedCost = Math.max(0, Number(req.body.estimatedCost) || estFuelCost);

  const trip: TripRecord = {
    id: newId(),
    vehicleId: v.id,
    origin,
    destination,
    stops,
    done: 0,
    passengers,
    cargo: text(req.body.cargo, 200),
    when: win.when,
    durationPreset: win.durationPreset,
    durationHours: win.durationHours,
    expectedEndAt: win.expectedEndAt,
    userId: req.role === 'admin' ? (req.admin?.id ?? null) : (req.user?.id ?? null),
    requestedBy: actorName(req),
    totalKm: r.km,
    status: req.role === 'admin' ? 'booked' : 'requested',
    createdAt: Date.now(),
    path: [],
    // Enterprise Modules 5 & 7
    staffId: text(req.body.staffId, 30) || req.admin?.staffId || req.user?.staffId || '',
    department: text(req.body.department, 60) || req.admin?.department || req.user?.department || v.department || 'Operations',
    purpose: text(req.body.purpose, 120),
    justification: text(req.body.justification, 300),
    vehicleCategory: (text(req.body.vehicleCategory, 20) as VehicleCategory | '') || v.category || '',
    tripScope,
    costCentre: text(req.body.costCentre, 40),
    specialRequirements: text(req.body.specialRequirements, 200),
    emergencyPriority,
    estimatedCost,
    shareable: Boolean(req.body.shareable),
    approvalCategory,
    approvals: rule.levels.map((lvl) => ({
      level: lvl,
      status: req.role === 'admin' ? 'approved' : 'pending',
      ...(req.role === 'admin' ? { by: actorName(req), at: Date.now(), reason: 'Booked directly by transport office' } : {}),
    })),
    approvedRouteId: req.body.approvedRouteId ? Number(req.body.approvedRouteId) : undefined,
  };
  state.trips.push(trip);
  logAudit(
    actorName(req),
    req.role,
    'Bookings',
    'CREATE',
    `Created Trip #${trip.id} (${v.plate}, ${trip.tripScope}, ${r.km.toFixed(1)} km, ${trip.approvalCategory}).`,
  );
  save();
  res.json({ id: trip.id, approvalCategory, estimatedCost });
}));

// Module 8: Pre-dispatch compliance & readiness check
admin.get('/trips/:id/readiness', adminOnly, wrap((req, res) => {
  const trip = findTrip(req.params.id);
  if (!trip) throw fail(404, 'Trip not found.');
  const v = findVehicle(trip.vehicleId);
  if (!v) throw fail(404, 'Vehicle not found.');
  const readiness = checkVehicleDispatchReadiness(state, v);
  res.json({
    ...readiness,
    currentOdometer: v.currentOdometer || 0,
    plate: v.plate,
    vehicleName: v.name,
  });
}));

// Module 8: Digital Dispatch & Vehicle Handover
admin.post('/trips/:id/dispatch', adminOnly, wrap((req, res) => {
  const trip = findTrip(req.params.id);
  if (!trip) throw fail(404, 'Trip not found.');
  if (trip.status !== 'booked') throw fail(409, 'Only approved/booked trips can be dispatched.');
  const v = findVehicle(trip.vehicleId);
  if (!v) throw fail(404, 'Vehicle not found.');

  const readiness = checkVehicleDispatchReadiness(state, v);
  if (!readiness.ready) {
    throw fail(409, 'Dispatch blocked due to compliance or maintenance hold.', { blockers: readiness.blockers });
  }

  const openingOdometer = Number(req.body.openingOdometer);
  if (!Number.isFinite(openingOdometer) || openingOdometer < 0) {
    throw fail(400, 'Enter a valid opening odometer reading.');
  }
  const tripCode = trip.tripCode || `FT-${new Date().getFullYear()}-${String(trip.id).padStart(4, '0')}`;
  trip.tripCode = tripCode;
  trip.openingOdometer = openingOdometer;
  trip.dispatchChecklist = {
    tripCode,
    dispatchedAt: Date.now(),
    dispatchedBy: actorName(req),
    openingOdometer,
    fuelLevelPct: Math.min(100, Math.max(0, Number(req.body.fuelLevelPct ?? 50))),
    regConfirmed: Boolean(req.body.regConfirmed),
    exteriorOk: Boolean(req.body.exteriorOk),
    interiorOk: Boolean(req.body.interiorOk),
    tyresBrakesLightsOk: Boolean(req.body.tyresBrakesLightsOk),
    spareAndSafetyOk: Boolean(req.body.spareAndSafetyOk),
    damageNotes: text(req.body.damageNotes, 300),
    driverAcknowledged: Boolean(req.body.driverAcknowledged),
    driverName: text(req.body.driverName, 80) || v.driverName || 'Assigned Driver',
  };
  v.currentOdometer = Math.max(v.currentOdometer || 0, openingOdometer);
  v.availability = 'On Trip';
  startTrip(trip);
  logAudit(actorName(req), req.role, 'Dispatch', 'DISPATCH', `Dispatched ${tripCode} (${v.plate}) at ${openingOdometer} km.`);
  res.json({ ok: true, tripCode });
}));

// Module 12: Vehicle Return & Trip Closure (Admin verification)
admin.post('/trips/:id/return', adminOnly, wrap((req, res) => {
  const trip = findTrip(req.params.id);
  if (!trip) throw fail(404, 'Trip not found.');
  if (trip.status !== 'in_progress') throw fail(409, 'Only active trips can be returned and closed.');
  const v = findVehicle(trip.vehicleId);
  if (!v) throw fail(404, 'Vehicle not found.');

  const closingOdometer = Number(req.body.closingOdometer);
  if (!Number.isFinite(closingOdometer) || closingOdometer < 0) {
    throw fail(400, 'Enter a valid closing odometer reading.');
  }
  const opening = typeof trip.openingOdometer === 'number' ? trip.openingOdometer : (v.currentOdometer || 0);
  if (closingOdometer < opening) {
    throw fail(400, `Closing odometer (${closingOdometer}) cannot be lower than opening (${opening}).`);
  }

  const odoKm = Number((closingOdometer - opening).toFixed(2));
  const gpsKm = computeTripGpsKm(trip);
  const plannedKm = Number(trip.totalKm || 0);
  const refKm = gpsKm > 1 ? gpsKm : plannedKm;
  const diffKm = Math.abs(odoKm - refKm);
  const discrepancy = refKm > 0 && diffKm > 10 && diffKm / refKm > 0.2;
  const verifyClose = Boolean(req.body.verifyClose);

  trip.closingOdometer = closingOdometer;
  trip.gpsDistanceKm = gpsKm;
  trip.reconciliationFlag = discrepancy
    ? `Odometer (${odoKm} km) differs from ${gpsKm > 1 ? 'GPS' : 'planned'} (${refKm.toFixed(1)} km) by ${diffKm.toFixed(1)} km`
    : '';

  trip.returnRecord = {
    returnedAt: Date.now(),
    closingOdometer,
    fuelLevelPct: Math.min(100, Math.max(0, Number(req.body.fuelLevelPct ?? 50))),
    condition: (text(req.body.condition, 30) as any) || 'Good',
    issueNotes: text(req.body.issueNotes, 300),
    extraExpenses: Math.max(0, Number(req.body.extraExpenses) || 0),
    driverConfirmed: Boolean(req.body.driverConfirmed),
    verifiedBy: verifyClose ? actorName(req) : undefined,
    verifiedAt: verifyClose ? Date.now() : undefined,
    discrepancyFlag: discrepancy,
    discrepancyReason: trip.reconciliationFlag,
  };

  v.currentOdometer = Math.max(v.currentOdometer || 0, closingOdometer);
  if (trip.returnRecord.condition === 'Needs Maintenance' || trip.returnRecord.condition === 'Damaged') {
    v.availability = 'Under Maintenance';
  }

  if (verifyClose || !discrepancy) {
    if (v.availability === 'On Trip') v.availability = 'Available';
    endTrip(trip, 'completed');
    logAudit(actorName(req), req.role, 'Return', 'CLOSE', `Closed ${trip.tripCode || `#${trip.id}`} (${v.plate}, ${odoKm} km logged).`);
    res.json({ ok: true, closed: true, discrepancy, flag: trip.reconciliationFlag });
  } else {
    logAudit(actorName(req), req.role, 'Return', 'FLAG', `Flagged ${trip.tripCode || `#${trip.id}`} for mileage review: ${trip.reconciliationFlag}.`);
    save();
    res.json({ ok: true, closed: false, discrepancy, flag: trip.reconciliationFlag });
  }
}));

admin.post('/trips/:id/rate', wrap((req, res) => {
  const trip = findTrip(req.params.id);
  if (!trip || (req.role === 'user' && trip.userId !== req.user?.id)) {
    throw fail(404, 'Trip not found.');
  }
  if (trip.status !== 'completed') {
    throw fail(400, 'You can rate a driver after the trip is completed.');
  }
  const clampStar = (val: unknown, fallback = 5) => {
    const n = Math.round(Number(val));
    return Number.isFinite(n) ? Math.min(5, Math.max(1, n)) : fallback;
  };
  const stars = clampStar(req.body.stars, 5);
  const punctuality = clampStar(req.body.punctuality, stars);
  const conduct = clampStar(req.body.conduct, stars);
  const comment = text(req.body.comment, 300);
  const actor = actorName(req);
  const wasRated = Boolean(trip.driverRating);

  trip.driverRating = {
    stars,
    punctuality,
    conduct,
    comment,
    ratedBy: actor,
    ratedAt: Date.now(),
  };

  // Blend the rating into the linked driver's real punctuality & conduct scores (0-100)
  const v = findVehicle(trip.vehicleId);
  const driver = state.drivers.find(
    (d) =>
      d.assignedVehicleId === trip.vehicleId ||
      (v?.driverName && d.name.toLowerCase() === v.driverName.toLowerCase()),
  );
  if (driver && !wasRated) {
    driver.punctualityScore = Math.round(driver.punctualityScore * 0.7 + punctuality * 20 * 0.3);
    driver.conductScore = Math.round(driver.conductScore * 0.7 + conduct * 20 * 0.3);
  } else if (driver && wasRated) {
    // Re-rating: gently adjust toward latest stars
    driver.punctualityScore = Math.round(driver.punctualityScore * 0.8 + punctuality * 20 * 0.2);
    driver.conductScore = Math.round(driver.conductScore * 0.8 + conduct * 20 * 0.2);
  }

  logAudit(
    actor,
    req.role,
    'Drivers',
    'RATE',
    `Rated ${driver?.name || v?.driverName || `Vehicle #${trip.vehicleId}`} ${stars}/5 (P:${punctuality}, C:${conduct}) on ${trip.tripCode || `#${trip.id}`}${comment ? `: ${comment}` : ''}.`,
  );
  save();
  res.json({ ok: true, driverRating: trip.driverRating });
}));

admin.post('/trips/:id/:action', wrap(async (req, res) => {
  const trip = findTrip(req.params.id);
  const action = req.params.action;
  if (!trip || (req.role === 'user' && trip.userId !== req.user?.id)) {
    throw fail(404, 'Trip not found.');
  }
  const userMay = action === 'checkoff' || (action === 'cancel' && trip.status !== 'in_progress');
  if (req.role === 'user' && !userMay) {
    throw fail(403, 'Only the transport office can do that.');
  }

  if (action === 'approve' || action === 'reject') {
    if (trip.status !== 'requested') throw fail(409, 'This request was already handled.');
    // Prevent self-approval by non-primary admins (e.g. promoted officials)
    const myApproverId = req.admin?.id ?? req.user?.id ?? null;
    if (myApproverId !== null && myApproverId !== 0 && trip.userId === myApproverId) {
      throw fail(403, 'You cannot approve or reject your own trip request.');
    }
    const reason = text(req.body.reason, 250);
    if (action === 'approve') {
      const win = tripWindowMs(trip);
      const conflict = findOverlap(trip.vehicleId, win.startMs, win.endMs, {
        excludeTripId: trip.id,
        statuses: ['booked', 'in_progress'],
      });
      if (conflict) {
        const c = formatConflict(conflict);
        throw fail(
          409,
          `Cannot approve: vehicle is already booked from ${new Date(c.startAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })} to ${new Date(c.endAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}.`,
          { conflict: c },
        );
      }
    }
    trip.decisionReason = reason;
    if (Array.isArray(trip.approvals)) {
      trip.approvals = trip.approvals.map((step) =>
        step.status === 'pending'
          ? { ...step, status: action === 'approve' ? 'approved' : 'rejected', by: actorName(req), reason, at: Date.now() }
          : step,
      );
    }
    trip.status = action === 'approve' ? 'booked' : 'rejected';
    if (action === 'reject') trip.completedAt = Date.now();
    logAudit(
      actorName(req),
      req.role,
      'Approvals',
      action.toUpperCase(),
      `${action === 'approve' ? 'Approved' : 'Rejected'} Trip #${trip.id}${reason ? ` — ${reason}` : ''}.`,
    );
    save();
  } else if (action === 'start') {
    const v = findVehicle(trip.vehicleId);
    if (v) v.availability = 'On Trip';
    startTrip(trip);
    logAudit(actorName(req), req.role, 'Dispatch', 'START', `Started Trip #${trip.id}.`);
  } else if (action === 'checkoff') {
    if (trip.status === 'booked') startTrip(trip);
    if (trip.status !== 'in_progress') throw fail(409, 'This trip is not active.');
    if (Number(req.body.step) !== (trip.done || 0)) {
      throw fail(409, 'That location was already checked off.');
    }
    trip.done = (trip.done || 0) + 1;
    delete trip.cache;
    if (trip.done >= pointsOf(trip).length) {
      const v = findVehicle(trip.vehicleId);
      if (v && v.availability === 'On Trip') v.availability = 'Available';
      endTrip(trip, 'completed');
    }
    save();
  } else if (action === 'cancel') {
    const v = findVehicle(trip.vehicleId);
    if (v && v.availability === 'On Trip' && activeTrip(v.id)?.id === trip.id) v.availability = 'Available';
    endTrip(trip, 'cancelled');
    logAudit(actorName(req), req.role, 'Trips', 'CANCEL', `Cancelled Trip #${trip.id}.`);
  } else {
    throw fail(404, 'Unknown action.');
  }
  res.json({ ok: true });
}));

admin.get('/trips/:id/path', wrap((req, res) => {
  const trip = findTrip(req.params.id);
  if (!trip || (req.role === 'user' && trip.userId !== req.user?.id)) {
    throw fail(404, 'Trip not found.');
  }
  res.json(trip.path.map(([lat, lng]) => [lat, lng]));
}));

// ---------- demo mode ----------
const demos = new Map<number, { line: [number, number][]; i: number }>();
const PLACES = {
  ikeja: { name: 'Ikeja, Lagos', lat: 6.6018, lng: 3.3515 },
  lekki: { name: 'Lekki Phase 1, Lagos', lat: 6.4478, lng: 3.4723 },
  yaba: { name: 'Yaba, Lagos', lat: 6.5095, lng: 3.3711 },
  apapa: { name: 'Apapa, Lagos', lat: 6.4489, lng: 3.3594 },
};

function removeDemo() {
  const ids = new Set(state.vehicles.filter((v) => v.demo).map((v) => v.id));
  state.vehicles = state.vehicles.filter((v) => !v.demo);
  state.trips = state.trips.filter((t) => !ids.has(t.vehicleId));
  demos.clear();
  save();
}

admin.post('/demo', adminOnly, wrap(async (_req, res) => {
  removeDemo();
  const make = (plate: string, name: string, driverName: string, seats: number) => {
    const v: VehicleRecord = {
      id: newId(),
      plate,
      name,
      driverName,
      driverPhone: '',
      seats,
      pin: String(crypto.randomInt(100000, 999999)),
      demo: true,
      location: null,
    };
    state.vehicles.push(v);
    return v;
  };
  const runs: [VehicleRecord, GeoPoint, GeoPoint, string[]][] = [
    [make('DEMO-001', 'Toyota Hiace', 'Demo Driver A', 14), PLACES.ikeja, PLACES.lekki, ['Passenger One', 'Passenger Two']],
    [make('DEMO-002', 'Delivery Truck', 'Demo Driver B', 2), PLACES.apapa, PLACES.ikeja, ['Loader One']],
  ];
  const nowIso = new Date().toISOString().slice(0, 16);
  for (const [v, origin, destination, passengers] of runs) {
    const r = await route(origin, destination);
    const line: [number, number][] = [];
    r.line.forEach((p, i) => {
      if (!i) {
        line.push(p);
        return;
      }
      const a = r.line[i - 1];
      const steps = Math.max(1, Math.ceil(haversineKm({ lat: a[0], lng: a[1] }, { lat: p[0], lng: p[1] }) / 0.1));
      for (let s = 1; s <= steps; s++) {
        line.push([a[0] + ((p[0] - a[0]) * s) / steps, a[1] + ((p[1] - a[1]) * s) / steps]);
      }
    });
    const trip: TripRecord = {
      id: newId(),
      vehicleId: v.id,
      origin,
      destination,
      stops: [destination],
      done: 1,
      passengers,
      cargo: '',
      when: nowIso,
      durationPreset: '6h',
      durationHours: 6,
      expectedEndAt: new Date(Date.now() + 6 * 3600e3).toISOString(),
      requestedBy: 'Administrator',
      totalKm: r.km,
      status: 'booked',
      createdAt: Date.now(),
      path: [],
    };
    state.trips.push(trip);
    startTrip(trip);
    trip.done = 1;
    setLocation(v, { lat: origin.lat, lng: origin.lng, speed: 40 });
    demos.set(v.id, { line, i: 0 });
  }
  const parked = make('DEMO-003', 'Company Car', 'Demo Driver C', 4);
  setLocation(parked, { ...PLACES.yaba, speed: 0 });
  demos.set(parked.id, { line: [[PLACES.yaba.lat, PLACES.yaba.lng]], i: 0 });
  res.json({ ok: true });
}));

admin.delete('/demo', adminOnly, (_req, res) => {
  removeDemo();
  res.json({ ok: true });
});

setInterval(() => {
  for (const [id, d] of demos) {
    const v = findVehicle(id);
    if (!v) {
      demos.delete(id);
      continue;
    }
    const moving = d.i < d.line.length - 1 && Boolean(activeTrip(id));
    if (moving) d.i++;
    const [lat, lng] = d.line[d.i];
    setLocation(v, { lat, lng, speed: moving ? 35 + Math.random() * 20 : 0 });
  }
}, 4000).unref();

// ---------- driver router ----------
const driver = express.Router();
driver.use(auth('driver'));

driver.get('/me', wrap((req, res) => {
  const v = req.vehicle!;
  const mine = state.trips.filter((t) => t.vehicleId === v.id);
  const trips = mine.filter((t) => ['booked', 'in_progress'].includes(t.status));
  trips.sort((a, b) => Number(b.status === 'in_progress') - Number(a.status === 'in_progress'));
  const history = mine
    .filter((t) => ['completed', 'cancelled'].includes(t.status))
    .sort((a, b) => (b.completedAt || b.createdAt) - (a.completedAt || a.createdAt))
    .slice(0, 80);
  const d = state.drivers.find((x) => x.assignedVehicleId === v.id || x.name.toLowerCase() === (v.driverName || '').toLowerCase());
  res.json({
    id: v.id,
    plate: v.plate,
    name: v.name,
    driverName: v.driverName,
    seats: v.seats,
    currentOdometer: v.currentOdometer || 0,
    policyAcceptedAt: d?.policyAcceptedAt || null,
    trips: trips.map(publicTrip),
    history: history.map(publicTrip),
  });
}));

driver.post('/location', wrap((req, res) => {
  const p = point(req.body, 'location');
  setLocation(req.vehicle!, { lat: p.lat, lng: p.lng, speed: req.body.speed ?? null });
  res.json({ ok: true });
}));

// Driver submits vehicle return (Module 12)
driver.post('/trips/:id/return', wrap((req, res) => {
  const trip = findTrip(req.params.id);
  const v = req.vehicle!;
  if (!trip || trip.vehicleId !== v.id) throw fail(404, 'Trip not found.');
  if (trip.status !== 'in_progress') throw fail(409, 'Only active trips can be returned.');

  const closingOdometer = Number(req.body.closingOdometer);
  if (!Number.isFinite(closingOdometer) || closingOdometer < 0) {
    throw fail(400, 'Enter a valid closing odometer reading.');
  }
  const opening = typeof trip.openingOdometer === 'number' ? trip.openingOdometer : (v.currentOdometer || 0);
  if (closingOdometer < opening) {
    throw fail(400, `Closing odometer (${closingOdometer}) cannot be lower than opening (${opening}).`);
  }

  const odoKm = Number((closingOdometer - opening).toFixed(2));
  const gpsKm = computeTripGpsKm(trip);
  const refKm = gpsKm > 1 ? gpsKm : Number(trip.totalKm || 0);
  const diffKm = Math.abs(odoKm - refKm);
  const discrepancy = refKm > 0 && diffKm > 10 && diffKm / refKm > 0.2;

  trip.closingOdometer = closingOdometer;
  trip.gpsDistanceKm = gpsKm;
  trip.reconciliationFlag = discrepancy
    ? `Driver return: odometer (${odoKm} km) vs ${gpsKm > 1 ? 'GPS' : 'planned'} (${refKm.toFixed(1)} km)`
    : '';
  trip.returnRecord = {
    returnedAt: Date.now(),
    closingOdometer,
    fuelLevelPct: Math.min(100, Math.max(0, Number(req.body.fuelLevelPct ?? 50))),
    condition: (text(req.body.condition, 30) as any) || 'Good',
    issueNotes: text(req.body.issueNotes, 300),
    extraExpenses: Math.max(0, Number(req.body.extraExpenses) || 0),
    driverConfirmed: true,
    discrepancyFlag: discrepancy,
    discrepancyReason: trip.reconciliationFlag,
  };
  v.currentOdometer = Math.max(v.currentOdometer || 0, closingOdometer);
  if (trip.returnRecord.condition === 'Needs Maintenance' || trip.returnRecord.condition === 'Damaged') {
    v.availability = 'Under Maintenance';
  }
  if (!discrepancy) {
    if (v.availability === 'On Trip') v.availability = 'Available';
    endTrip(trip, 'completed');
  } else {
    save();
  }
  logAudit(v.driverName || v.plate, 'driver', 'Return', 'SUBMIT', `Returned ${v.plate} for Trip #${trip.id} at ${closingOdometer} km${discrepancy ? ' (flagged for office verification)' : ''}.`);
  res.json({ ok: true, closed: !discrepancy, discrepancy, flag: trip.reconciliationFlag });
}));

driver.post('/fuel', wrap((req, res) => {
  const v = req.vehicle!;
  const litres = Number(req.body.litres);
  const unitPrice = Number(req.body.unitPrice);
  const odometer = Number(req.body.odometer);
  if (!Number.isFinite(litres) || litres <= 0 || !Number.isFinite(unitPrice) || unitPrice <= 0) {
    throw fail(400, 'Enter valid fuel litres and price per litre.');
  }
  const active = activeTrip(v.id);
  const f: FuelLogRecord = {
    id: newId(),
    vehicleId: v.id,
    driverName: v.driverName || v.plate,
    tripId: active?.id ?? null,
    date: text(req.body.date, 20) || new Date().toISOString().slice(0, 10),
    litres: Number(litres.toFixed(2)),
    unitPrice: Number(unitPrice.toFixed(2)),
    totalAmount: Math.round(litres * unitPrice),
    station: text(req.body.station, 80),
    odometer: Number.isFinite(odometer) && odometer > 0 ? odometer : (v.currentOdometer || 0),
    cardRef: text(req.body.cardRef, 40),
    notes: text(req.body.notes, 200),
  };
  if (f.odometer > (v.currentOdometer || 0)) v.currentOdometer = f.odometer;
  state.fuelLogs.push(f);
  logAudit(v.driverName || v.plate, 'driver', 'Fuel', 'CREATE', `Driver logged ${f.litres} L (₦${f.totalAmount.toLocaleString()}) for ${v.plate} at ${f.station || 'station'}.`);
  save();
  res.json({ ok: true, id: f.id });
}));

driver.post('/trips/:id/:action', wrap((req, res) => {
  const trip = findTrip(req.params.id);
  if (!trip || trip.vehicleId !== req.vehicle!.id) throw fail(404, 'Trip not found.');
  if (req.params.action === 'start') {
    req.vehicle!.availability = 'On Trip';
    startTrip(trip);
    logAudit(req.vehicle!.driverName || req.vehicle!.plate, 'driver', 'Dispatch', 'START', `Driver started Trip #${trip.id}.`);
  } else throw fail(404, 'Unknown action.');
  res.json({ ok: true });
}));

// ---------- enterprise router (All 15 Modules, Policy, Audit, 5 Critical Reports) ----------
const enterprise = express.Router();

// Vehicle Usage Policy (accessible to admin, official, and driver)
enterprise.get('/policy', auth('admin', 'user', 'driver'), wrap((req, res) => {
  let acceptedAt: number | null = null;
  if (req.role === 'admin') acceptedAt = req.admin?.policyAcceptedAt || state.adminPolicyAcceptedAt || null;
  else if (req.role === 'user') acceptedAt = req.user?.policyAcceptedAt || null;
  else if (req.role === 'driver') {
    const d = findDriverForVehicle(req.vehicle!);
    acceptedAt = d?.policyAcceptedAt || null;
  }
  res.json({ items: POLICY_ITEMS, acceptedAt, company: COMPANY });
}));

enterprise.post('/policy/accept', auth('admin', 'user', 'driver'), wrap((req, res) => {
  const now = Date.now();
  const actor = actorName(req);
  if (req.role === 'admin' && req.admin) {
    req.admin.policyAcceptedAt = now;
    if (isPrimaryAdminRecord(req.admin)) state.adminPolicyAcceptedAt = now;
  } else if (req.role === 'user' && req.user) {
    req.user.policyAcceptedAt = now;
  } else if (req.role === 'driver' && req.vehicle) {
    const d = findDriverForVehicle(req.vehicle);
    if (d) d.policyAcceptedAt = now;
  }
  logAudit(actor, req.role, 'Policy', 'ACCEPT', `${actor} digitally acknowledged the Vehicle Usage Policy.`);
  save();
  res.json({ ok: true, acceptedAt: now });
}));

// Incident reporting (driver can submit directly from mobile; admin sees & updates all)
enterprise.post('/incidents', auth('admin', 'user', 'driver'), wrap((req, res) => {
  const vehicleId = req.role === 'driver' ? req.vehicle!.id : Number(req.body.vehicleId);
  const v = findVehicle(vehicleId);
  if (!v) throw fail(400, 'Choose a valid vehicle.');
  const inc: IncidentRecord = {
    id: newId(),
    vehicleId: v.id,
    tripId: req.body.tripId ? Number(req.body.tripId) : null,
    driverName: text(req.body.driverName, 60) || v.driverName || (req.role === 'driver' ? req.vehicle!.plate : ''),
    type: (text(req.body.type, 40) as IncidentRecord['type']) || 'Vehicle Breakdown',
    severity: (text(req.body.severity, 20) as IncidentRecord['severity']) || 'medium',
    location: text(req.body.location, 160),
    occurredAt: text(req.body.occurredAt, 40) || new Date().toISOString().slice(0, 16),
    description: text(req.body.description, 500),
    evidenceNotes: text(req.body.evidenceNotes, 300),
    status: 'open',
    resolutionNotes: '',
    reportedBy: actorName(req),
    reportedAt: Date.now(),
  };
  if (!inc.description) throw fail(400, 'Describe what happened.');
  state.incidents.unshift(inc);
  if (inc.type === 'Road Accident') {
    const d = state.drivers.find((x) => x.assignedVehicleId === v.id || x.name.toLowerCase() === inc.driverName.toLowerCase());
    if (d) d.accidentCount += 1;
  } else if (inc.type === 'Traffic Violation') {
    const d = state.drivers.find((x) => x.assignedVehicleId === v.id || x.name.toLowerCase() === inc.driverName.toLowerCase());
    if (d) d.violationCount += 1;
  }
  logAudit(inc.reportedBy, req.role, 'Incidents', 'CREATE', `Reported ${inc.severity} ${inc.type} on ${v.plate}.`);
  save();
  res.json({ ok: true, id: inc.id });
}));

// Everything below requires admin
enterprise.use(auth('admin'));

// Module 15: Executive Dashboard
enterprise.get('/dashboard', wrap((_req, res) => {
  res.json(buildEnterpriseDashboard(state));
}));

// 5 Critical Management Reports (Spec §10)
const VALID_MGMT_REPORTS: ManagementReportType[] = [
  'utilisation',
  'cost',
  'driver_performance',
  'compliance',
  'trip_efficiency',
];

enterprise.get('/reports/:type', wrap((req, res) => {
  const type = req.params.type as ManagementReportType;
  if (!VALID_MGMT_REPORTS.includes(type)) throw fail(404, 'Unknown management report.');
  res.json(buildManagementReport(state, COMPANY, type));
}));

enterprise.get('/reports/:type/csv', wrap((req, res) => {
  const type = req.params.type as ManagementReportType;
  if (!VALID_MGMT_REPORTS.includes(type)) throw fail(404, 'Unknown management report.');
  const report = buildManagementReport(state, COMPANY, type);
  const csv = managementReportToCsv(report);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="fleettrack-${type}-report.csv"`);
  res.send(csv);
}));

// Module 2: Drivers
enterprise.get('/drivers', wrap((_req, res) => {
  res.json(
    state.drivers.map((d) => ({
      ...d,
      licenceDaysLeft: daysUntil(d.licenceExpiry),
    })),
  );
}));

enterprise.post('/drivers', wrap((req, res) => {
  const name = text(req.body.name, 80);
  if (!name) throw fail(400, 'Enter the driver name.');
  const d: DriverRecord = {
    id: newId(),
    name,
    staffId: text(req.body.staffId, 30) || `DRV-${String(state.nextId).padStart(3, '0')}`,
    phone: text(req.body.phone, 30),
    employment: (text(req.body.employment, 20) as DriverRecord['employment']) || 'permanent',
    licenceNumber: text(req.body.licenceNumber, 40),
    licenceCategory: (text(req.body.licenceCategory, 5) as DriverRecord['licenceCategory']) || 'B',
    licenceExpiry: text(req.body.licenceExpiry, 20),
    yearsExperience: Math.max(0, Number(req.body.yearsExperience) || 0),
    permittedCategories: Array.isArray(req.body.permittedCategories) && req.body.permittedCategories.length
      ? req.body.permittedCategories
      : ['Sedan'],
    certified: req.body.certified !== false,
    defensiveTrainingDate: text(req.body.defensiveTrainingDate, 20),
    accidentCount: Math.max(0, Number(req.body.accidentCount) || 0),
    violationCount: Math.max(0, Number(req.body.violationCount) || 0),
    availability: (text(req.body.availability, 20) as DriverRecord['availability']) || 'Available',
    punctualityScore: Math.min(100, Math.max(0, Number(req.body.punctualityScore ?? 90))),
    fuelEfficiencyScore: Math.min(100, Math.max(0, Number(req.body.fuelEfficiencyScore ?? 88))),
    conductScore: Math.min(100, Math.max(0, Number(req.body.conductScore ?? 92))),
    assignedVehicleId: req.body.assignedVehicleId ? Number(req.body.assignedVehicleId) : null,
    email: text(req.body.email, 100),
    address: text(req.body.address, 200),
    emergencyContact: text(req.body.emergencyContact, 120),
    notes: text(req.body.notes, 300),
  };
  state.drivers.push(d);
  logAudit(actorName(req), 'admin', 'Drivers', 'CREATE', `Added driver ${d.name} (${d.staffId}).`);
  save();
  res.json({ ok: true, id: d.id });
}));

enterprise.put('/drivers/:id', wrap((req, res) => {
  const d = state.drivers.find((x) => x.id === Number(req.params.id));
  if (!d) throw fail(404, 'Driver not found.');
  if (req.body.name !== undefined) d.name = text(req.body.name, 80) || d.name;
  if (req.body.staffId !== undefined) d.staffId = text(req.body.staffId, 30) || d.staffId;
  if (req.body.phone !== undefined) d.phone = text(req.body.phone, 30);
  if (req.body.email !== undefined) d.email = text(req.body.email, 100);
  if (req.body.address !== undefined) d.address = text(req.body.address, 200);
  if (req.body.emergencyContact !== undefined) d.emergencyContact = text(req.body.emergencyContact, 120);
  if (req.body.notes !== undefined) d.notes = text(req.body.notes, 300);
  if (req.body.employment !== undefined) d.employment = text(req.body.employment, 20) as DriverRecord['employment'];
  if (req.body.licenceNumber !== undefined) d.licenceNumber = text(req.body.licenceNumber, 40);
  if (req.body.licenceCategory !== undefined) d.licenceCategory = text(req.body.licenceCategory, 5) as DriverRecord['licenceCategory'];
  if (req.body.licenceExpiry !== undefined) d.licenceExpiry = text(req.body.licenceExpiry, 20);
  if (req.body.yearsExperience !== undefined) d.yearsExperience = Math.max(0, Number(req.body.yearsExperience) || 0);
  if (Array.isArray(req.body.permittedCategories)) d.permittedCategories = req.body.permittedCategories;
  if (req.body.certified !== undefined) d.certified = Boolean(req.body.certified);
  if (req.body.defensiveTrainingDate !== undefined) d.defensiveTrainingDate = text(req.body.defensiveTrainingDate, 20);
  if (req.body.availability !== undefined) d.availability = text(req.body.availability, 20) as DriverRecord['availability'];
  if (req.body.punctualityScore !== undefined) d.punctualityScore = Math.min(100, Math.max(0, Number(req.body.punctualityScore)));
  if (req.body.fuelEfficiencyScore !== undefined) d.fuelEfficiencyScore = Math.min(100, Math.max(0, Number(req.body.fuelEfficiencyScore)));
  if (req.body.conductScore !== undefined) d.conductScore = Math.min(100, Math.max(0, Number(req.body.conductScore)));
  if (req.body.accidentCount !== undefined) d.accidentCount = Math.max(0, Number(req.body.accidentCount));
  if (req.body.violationCount !== undefined) d.violationCount = Math.max(0, Number(req.body.violationCount));
  if (req.body.assignedVehicleId !== undefined) d.assignedVehicleId = req.body.assignedVehicleId ? Number(req.body.assignedVehicleId) : null;
  logAudit(actorName(req), 'admin', 'Drivers', 'UPDATE', `Updated driver ${d.name} (${d.availability}, licence ${d.licenceExpiry}).`);
  save();
  res.json({ ok: true });
}));

enterprise.delete('/drivers/:id', wrap((req, res) => {
  const idx = state.drivers.findIndex((x) => x.id === Number(req.params.id));
  if (idx === -1) throw fail(404, 'Driver not found.');
  const [removed] = state.drivers.splice(idx, 1);
  logAudit(actorName(req), 'admin', 'Drivers', 'DELETE', `Removed driver ${removed.name}.`);
  save();
  res.json({ ok: true });
}));

// Module 3: Approved Routes & Travel Zones
enterprise.get('/routes', wrap((_req, res) => res.json(state.routes)));

enterprise.post('/routes', wrap((req, res) => {
  const name = text(req.body.name, 100);
  if (!name) throw fail(400, 'Enter a route or zone name.');
  const r: ApprovedRouteRecord = {
    id: newId(),
    name,
    zoneType: (text(req.body.zoneType, 20) as ApprovedRouteRecord['zoneType']) || 'office',
    state: text(req.body.state, 40) || 'Lagos',
    region: text(req.body.region, 60) || 'Lagos Region',
    originName: text(req.body.originName, 120),
    destinationName: text(req.body.destinationName, 120),
    plannedKm: Math.max(0, Number(req.body.plannedKm) || 0),
    estMinutes: Math.max(0, Number(req.body.estMinutes) || 0),
    restricted: Boolean(req.body.restricted),
    checkInRequired: Boolean(req.body.checkInRequired),
    permittedFunctions: Array.isArray(req.body.permittedFunctions) ? req.body.permittedFunctions : ['Field Operations'],
    notes: text(req.body.notes, 300),
  };
  state.routes.push(r);
  logAudit(actorName(req), 'admin', 'Routes', 'CREATE', `Added approved route: ${r.name}.`);
  save();
  res.json({ ok: true, id: r.id });
}));

enterprise.put('/routes/:id', wrap((req, res) => {
  const r = state.routes.find((x) => x.id === Number(req.params.id));
  if (!r) throw fail(404, 'Route not found.');
  if (req.body.name !== undefined) r.name = text(req.body.name, 100) || r.name;
  if (req.body.zoneType !== undefined) r.zoneType = text(req.body.zoneType, 20) as ApprovedRouteRecord['zoneType'];
  if (req.body.state !== undefined) r.state = text(req.body.state, 40);
  if (req.body.region !== undefined) r.region = text(req.body.region, 60);
  if (req.body.originName !== undefined) r.originName = text(req.body.originName, 120);
  if (req.body.destinationName !== undefined) r.destinationName = text(req.body.destinationName, 120);
  if (req.body.plannedKm !== undefined) r.plannedKm = Math.max(0, Number(req.body.plannedKm) || 0);
  if (req.body.estMinutes !== undefined) r.estMinutes = Math.max(0, Number(req.body.estMinutes) || 0);
  if (req.body.restricted !== undefined) r.restricted = Boolean(req.body.restricted);
  if (req.body.checkInRequired !== undefined) r.checkInRequired = Boolean(req.body.checkInRequired);
  if (Array.isArray(req.body.permittedFunctions)) r.permittedFunctions = req.body.permittedFunctions;
  if (req.body.notes !== undefined) r.notes = text(req.body.notes, 300);
  logAudit(actorName(req), 'admin', 'Routes', 'UPDATE', `Updated approved route ${r.name}.`);
  save();
  res.json({ ok: true });
}));

enterprise.delete('/routes/:id', wrap((req, res) => {
  const idx = state.routes.findIndex((x) => x.id === Number(req.params.id));
  if (idx === -1) throw fail(404, 'Route not found.');
  const [removed] = state.routes.splice(idx, 1);
  logAudit(actorName(req), 'admin', 'Routes', 'DELETE', `Removed route: ${removed.name}.`);
  save();
  res.json({ ok: true });
}));

// Module 4: Vehicle Documentation & Compliance
enterprise.get('/documents', wrap((_req, res) => {
  res.json(
    state.documents.map((doc) => ({
      ...doc,
      ...getDocumentCompliance(doc),
      vehiclePlate: findVehicle(doc.vehicleId)?.plate || `#${doc.vehicleId}`,
    })),
  );
}));

enterprise.post('/documents', wrap((req, res) => {
  const v = findVehicle(req.body.vehicleId);
  if (!v) throw fail(400, 'Choose a valid vehicle.');
  const doc: VehicleDocumentRecord = {
    id: newId(),
    vehicleId: v.id,
    docType: (text(req.body.docType, 40) as VehicleDocType) || 'Registration Certificate',
    docNumber: text(req.body.docNumber, 60),
    issuer: text(req.body.issuer, 80),
    issueDate: text(req.body.issueDate, 20),
    expiryDate: text(req.body.expiryDate, 20),
    mandatory: req.body.mandatory !== false,
    fileName: text(req.body.fileName, 120),
    notes: text(req.body.notes, 250),
  };
  if (!doc.expiryDate) throw fail(400, 'Enter an expiry date.');
  state.documents.push(doc);
  logAudit(actorName(req), 'admin', 'Compliance', 'CREATE', `Added ${doc.docType} (${doc.docNumber}) for ${v.plate}, expires ${doc.expiryDate}.`);
  save();
  res.json({ ok: true, id: doc.id });
}));

enterprise.put('/documents/:id', wrap((req, res) => {
  const doc = state.documents.find((x) => x.id === Number(req.params.id));
  if (!doc) throw fail(404, 'Document not found.');
  if (req.body.expiryDate !== undefined) doc.expiryDate = text(req.body.expiryDate, 20);
  if (req.body.docNumber !== undefined) doc.docNumber = text(req.body.docNumber, 60);
  if (req.body.issuer !== undefined) doc.issuer = text(req.body.issuer, 80);
  if (req.body.mandatory !== undefined) doc.mandatory = Boolean(req.body.mandatory);
  if (req.body.notes !== undefined) doc.notes = text(req.body.notes, 250);
  logAudit(actorName(req), 'admin', 'Compliance', 'UPDATE', `Updated ${doc.docType} (${doc.docNumber}), expiry ${doc.expiryDate}.`);
  save();
  res.json({ ok: true });
}));

enterprise.delete('/documents/:id', wrap((req, res) => {
  const idx = state.documents.findIndex((x) => x.id === Number(req.params.id));
  if (idx === -1) throw fail(404, 'Document not found.');
  state.documents.splice(idx, 1);
  logAudit(actorName(req), 'admin', 'Compliance', 'DELETE', `Removed compliance document #${req.params.id}.`);
  save();
  res.json({ ok: true });
}));

// Module 7: Configurable Approval Rules (DoA)
enterprise.get('/approval-rules', wrap((_req, res) => res.json(state.approvalRules)));

enterprise.put('/approval-rules', wrap((req, res) => {
  if (!Array.isArray(req.body.rules)) throw fail(400, 'Invalid rules array.');
  state.approvalRules = req.body.rules.map((r: any) => ({
    id: text(r.id, 40),
    category: text(r.category, 40),
    label: text(r.label, 80),
    levels: Array.isArray(r.levels) ? r.levels.map((l: unknown) => text(l, 50)).filter(Boolean) : ['Department Head'],
    slaHours: Math.max(1, Number(r.slaHours) || 4),
  }));
  logAudit(actorName(req), 'admin', 'Approvals', 'CONFIG', 'Updated Delegation of Authority (DoA) approval matrix.');
  save();
  res.json({ ok: true });
}));

// Module 9: Mileage Tracking & Reconciliation
enterprise.get('/mileage', wrap((_req, res) => {
  const rows = state.trips.slice(-200).reverse().map((t) => {
    const v = findVehicle(t.vehicleId);
    const plannedKm = Number(t.totalKm || 0);
    const odometerKm =
      typeof t.openingOdometer === 'number' && typeof t.closingOdometer === 'number'
        ? Number((t.closingOdometer - t.openingOdometer).toFixed(2))
        : null;
    const gpsKm = typeof t.gpsDistanceKm === 'number' ? t.gpsDistanceKm : computeTripGpsKm(t);
    const varianceKm = odometerKm !== null ? Number((odometerKm - plannedKm).toFixed(2)) : null;
    return {
      id: t.id,
      tripCode: t.tripCode || `#${t.id}`,
      vehiclePlate: v?.plate || 'Removed',
      driverName: v?.driverName || '',
      status: t.status,
      department: t.department || '',
      openingOdometer: t.openingOdometer ?? null,
      closingOdometer: t.closingOdometer ?? null,
      plannedKm,
      odometerKm,
      gpsKm,
      varianceKm,
      reconciliationFlag: t.reconciliationFlag || '',
      when: t.when,
    };
  });
  res.json({
    summary: {
      totalPlannedKm: Number(rows.reduce((s, r) => s + r.plannedKm, 0).toFixed(1)),
      totalOdometerKm: Number(rows.reduce((s, r) => s + (r.odometerKm || 0), 0).toFixed(1)),
      totalGpsKm: Number(rows.reduce((s, r) => s + r.gpsKm, 0).toFixed(1)),
      flaggedCount: rows.filter((r) => Boolean(r.reconciliationFlag)).length,
    },
    rows,
  });
}));

// Module 10: Fuel Management
enterprise.get('/fuel', wrap((_req, res) => {
  const enriched = computeFuelEfficiency(state).map((f) => ({
    ...f,
    vehiclePlate: findVehicle(f.vehicleId)?.plate || `#${f.vehicleId}`,
  }));
  res.json(enriched);
}));

enterprise.post('/fuel', wrap((req, res) => {
  const v = findVehicle(req.body.vehicleId);
  if (!v) throw fail(400, 'Choose a valid vehicle.');
  const litres = Number(req.body.litres);
  const unitPrice = Number(req.body.unitPrice);
  const odometer = Number(req.body.odometer);
  if (!Number.isFinite(litres) || litres <= 0 || !Number.isFinite(unitPrice) || unitPrice <= 0) {
    throw fail(400, 'Enter valid fuel litres and unit price.');
  }
  const f: FuelLogRecord = {
    id: newId(),
    vehicleId: v.id,
    driverName: text(req.body.driverName, 60) || v.driverName || '',
    tripId: req.body.tripId ? Number(req.body.tripId) : null,
    date: text(req.body.date, 20) || new Date().toISOString().slice(0, 10),
    litres: Number(litres.toFixed(2)),
    unitPrice: Number(unitPrice.toFixed(2)),
    totalAmount: Math.round(litres * unitPrice),
    station: text(req.body.station, 80),
    odometer: Number.isFinite(odometer) ? odometer : (v.currentOdometer || 0),
    cardRef: text(req.body.cardRef, 40),
    notes: text(req.body.notes, 200),
  };
  if (f.odometer > (v.currentOdometer || 0)) v.currentOdometer = f.odometer;
  state.fuelLogs.push(f);
  logAudit(actorName(req), 'admin', 'Fuel', 'CREATE', `Logged ${f.litres} L (₦${f.totalAmount.toLocaleString()}) for ${v.plate} at ${f.station}.`);
  save();
  res.json({ ok: true, id: f.id });
}));

enterprise.delete('/fuel/:id', wrap((req, res) => {
  const idx = state.fuelLogs.findIndex((x) => x.id === Number(req.params.id));
  if (idx === -1) throw fail(404, 'Fuel record not found.');
  state.fuelLogs.splice(idx, 1);
  logAudit(actorName(req), 'admin', 'Fuel', 'DELETE', `Deleted fuel log #${req.params.id}.`);
  save();
  res.json({ ok: true });
}));

// Module 11: Preventive Maintenance & Hold
enterprise.get('/maintenance', wrap((_req, res) => {
  res.json(
    [...state.maintenance]
      .sort((a, b) => b.serviceDate.localeCompare(a.serviceDate))
      .map((m) => ({
        ...m,
        vehiclePlate: findVehicle(m.vehicleId)?.plate || `#${m.vehicleId}`,
        currentVehicleOdo: findVehicle(m.vehicleId)?.currentOdometer || 0,
      })),
  );
}));

enterprise.post('/maintenance', wrap((req, res) => {
  const v = findVehicle(req.body.vehicleId);
  if (!v) throw fail(400, 'Choose a valid vehicle.');
  const criticalDefect =
    Boolean(req.body.criticalDefect) ||
    req.body.engineStatus === 'Critical' ||
    req.body.tyreStatus === 'Critical' ||
    req.body.batteryStatus === 'Critical' ||
    req.body.brakeStatus === 'Critical';

  const m: MaintenanceRecord = {
    id: newId(),
    vehicleId: v.id,
    serviceType: (text(req.body.serviceType, 40) as MaintenanceRecord['serviceType']) || 'Routine Service',
    serviceDate: text(req.body.serviceDate, 20) || new Date().toISOString().slice(0, 10),
    currentOdometer: Number(req.body.currentOdometer) || v.currentOdometer || 0,
    nextServiceOdometer: Number(req.body.nextServiceOdometer) || ((v.currentOdometer || 0) + 5000),
    nextServiceDate: text(req.body.nextServiceDate, 20),
    engineStatus: (text(req.body.engineStatus, 20) as MaintenanceRecord['engineStatus']) || 'Good',
    tyreStatus: (text(req.body.tyreStatus, 20) as MaintenanceRecord['tyreStatus']) || 'Good',
    batteryStatus: (text(req.body.batteryStatus, 20) as MaintenanceRecord['batteryStatus']) || 'Good',
    brakeStatus: (text(req.body.brakeStatus, 20) as MaintenanceRecord['brakeStatus']) || 'Good',
    criticalDefect,
    cleared: !criticalDefect,
    cost: Math.max(0, Number(req.body.cost) || 0),
    workshop: text(req.body.workshop, 100),
    notes: text(req.body.notes, 300),
  };
  if (criticalDefect) {
    v.availability = 'Under Maintenance';
  }
  state.maintenance.push(m);
  logAudit(actorName(req), 'admin', 'Maintenance', 'CREATE', `${m.serviceType} logged for ${v.plate} (₦${m.cost.toLocaleString()}${criticalDefect ? ', HOLD ACTIVE' : ''}).`);
  save();
  res.json({ ok: true, id: m.id, holdActive: criticalDefect });
}));

enterprise.post('/maintenance/:id/clear', wrap((req, res) => {
  const m = state.maintenance.find((x) => x.id === Number(req.params.id));
  if (!m) throw fail(404, 'Maintenance record not found.');
  m.cleared = true;
  const v = findVehicle(m.vehicleId);
  if (v && !state.maintenance.some((x) => x.vehicleId === v.id && x.criticalDefect && !x.cleared)) {
    if (v.availability === 'Under Maintenance') v.availability = 'Available';
  }
  logAudit(actorName(req), 'admin', 'Maintenance', 'CLEAR_HOLD', `Cleared safety/maintenance hold for ${v?.plate || `#${m.vehicleId}`}.`);
  save();
  res.json({ ok: true });
}));

enterprise.delete('/maintenance/:id', wrap((req, res) => {
  const idx = state.maintenance.findIndex((x) => x.id === Number(req.params.id));
  if (idx === -1) throw fail(404, 'Maintenance record not found.');
  state.maintenance.splice(idx, 1);
  save();
  res.json({ ok: true });
}));

// Module 13: Incidents (list & update)
enterprise.get('/incidents', wrap((_req, res) => {
  res.json(
    state.incidents.map((i) => ({
      ...i,
      vehiclePlate: findVehicle(i.vehicleId)?.plate || `#${i.vehicleId}`,
    })),
  );
}));

enterprise.put('/incidents/:id', wrap((req, res) => {
  const inc = state.incidents.find((x) => x.id === Number(req.params.id));
  if (!inc) throw fail(404, 'Incident not found.');
  if (req.body.status !== undefined) inc.status = text(req.body.status, 20) as IncidentRecord['status'];
  if (req.body.resolutionNotes !== undefined) inc.resolutionNotes = text(req.body.resolutionNotes, 400);
  logAudit(actorName(req), 'admin', 'Incidents', 'UPDATE', `Incident #${inc.id} marked ${inc.status}.`);
  save();
  res.json({ ok: true });
}));

// Module 14: Vendors & External Hire
enterprise.get('/vendors', wrap((_req, res) => res.json(state.vendors)));

enterprise.post('/vendors', wrap((req, res) => {
  const name = text(req.body.name, 80);
  if (!name) throw fail(400, 'Enter vendor name.');
  const vendor: VendorRecord = {
    id: newId(),
    name,
    contactName: text(req.body.contactName, 60),
    phone: text(req.body.phone, 30),
    categories: Array.isArray(req.body.categories) && req.body.categories.length ? req.body.categories : ['Sedan'],
    dailyRate: Math.max(0, Number(req.body.dailyRate) || 0),
    contractExpiry: text(req.body.contractExpiry, 20),
    compliant: req.body.compliant !== false,
    slaScore: Math.min(100, Math.max(0, Number(req.body.slaScore ?? 85))),
    notes: text(req.body.notes, 250),
  };
  state.vendors.push(vendor);
  logAudit(actorName(req), 'admin', 'Vendors', 'CREATE', `Added approved vendor ${vendor.name}.`);
  save();
  res.json({ ok: true, id: vendor.id });
}));

enterprise.put('/vendors/:id', wrap((req, res) => {
  const vendor = state.vendors.find((x) => x.id === Number(req.params.id));
  if (!vendor) throw fail(404, 'Vendor not found.');
  if (req.body.name !== undefined) vendor.name = text(req.body.name, 80) || vendor.name;
  if (req.body.contactName !== undefined) vendor.contactName = text(req.body.contactName, 60);
  if (req.body.phone !== undefined) vendor.phone = text(req.body.phone, 30);
  if (Array.isArray(req.body.categories)) vendor.categories = req.body.categories;
  if (req.body.dailyRate !== undefined) vendor.dailyRate = Math.max(0, Number(req.body.dailyRate) || 0);
  if (req.body.contractExpiry !== undefined) vendor.contractExpiry = text(req.body.contractExpiry, 20);
  if (req.body.compliant !== undefined) vendor.compliant = Boolean(req.body.compliant);
  if (req.body.slaScore !== undefined) vendor.slaScore = Math.min(100, Math.max(0, Number(req.body.slaScore) || 0));
  if (req.body.notes !== undefined) vendor.notes = text(req.body.notes, 250);
  logAudit(actorName(req), 'admin', 'Vendors', 'UPDATE', `Updated vendor ${vendor.name} (SLA ${vendor.slaScore}%, compliant: ${vendor.compliant}).`);
  save();
  res.json({ ok: true });
}));

enterprise.delete('/vendors/:id', wrap((req, res) => {
  const idx = state.vendors.findIndex((x) => x.id === Number(req.params.id));
  if (idx === -1) throw fail(404, 'Vendor not found.');
  state.vendors.splice(idx, 1);
  save();
  res.json({ ok: true });
}));

enterprise.get('/hires', wrap((_req, res) => {
  const counts = new Map<string, number>();
  for (const h of state.hires) {
    if (h.invoiceRef) {
      const k = h.invoiceRef.trim().toUpperCase();
      counts.set(k, (counts.get(k) || 0) + 1);
    }
  }
  res.json(
    state.hires.map((h) => ({
      ...h,
      vendorName: state.vendors.find((v) => v.id === h.vendorId)?.name || 'Unknown Vendor',
      duplicateInvoice: Boolean(h.invoiceRef && (counts.get(h.invoiceRef.trim().toUpperCase()) || 0) > 1),
    })),
  );
}));

enterprise.post('/hires', wrap((req, res) => {
  const vendor = state.vendors.find((v) => v.id === Number(req.body.vendorId));
  if (!vendor) throw fail(400, 'Choose an approved vendor.');
  const days = Math.max(1, Number(req.body.days) || 1);
  const agreedRate = Math.max(0, Number(req.body.agreedRate) || vendor.dailyRate);
  const h: HireRequestRecord = {
    id: newId(),
    vendorId: vendor.id,
    department: text(req.body.department, 60) || 'Operations',
    vehicleCategory: (text(req.body.vehicleCategory, 20) as VehicleCategory) || 'Sedan',
    days,
    startDate: text(req.body.startDate, 20) || new Date().toISOString().slice(0, 10),
    agreedRate,
    totalCost: Math.round(days * agreedRate),
    invoiceRef: text(req.body.invoiceRef, 40),
    purpose: text(req.body.purpose, 200),
    status: 'requested',
    requestedBy: actorName(req),
    createdAt: Date.now(),
  };
  state.hires.unshift(h);
  logAudit(actorName(req), 'admin', 'Vendors', 'HIRE_CREATE', `External hire request with ${vendor.name} (${h.days}d, ₦${h.totalCost.toLocaleString()}).`);
  save();
  res.json({ ok: true, id: h.id });
}));

enterprise.put('/hires/:id', wrap((req, res) => {
  const h = state.hires.find((x) => x.id === Number(req.params.id));
  if (!h) throw fail(404, 'Hire request not found.');
  if (req.body.status !== undefined) h.status = text(req.body.status, 20) as HireRequestRecord['status'];
  if (req.body.invoiceRef !== undefined) h.invoiceRef = text(req.body.invoiceRef, 40);
  logAudit(actorName(req), 'admin', 'Vendors', 'HIRE_UPDATE', `External hire #${h.id} status: ${h.status}.`);
  save();
  res.json({ ok: true });
}));

// Immutable Audit Trail viewer
enterprise.get('/audit', wrap((_req, res) => {
  res.json(state.auditLogs);
}));

// ---------- comprehensive scoped reports (Admin, Official, Driver) ----------
function resolveReportFilter(req: AuthedRequest) {
  const from = text(req.query.from, 20) || undefined;
  const to = text(req.query.to, 20) || undefined;

  if (req.role === 'driver') {
    return { scope: 'vehicle' as const, targetId: req.vehicle!.id, from, to };
  }
  if (req.role === 'user') {
    return { scope: 'official' as const, targetId: req.user!.id, from, to };
  }
  const rawScope = text(req.query.scope, 20);
  if (rawScope === 'official') {
    const id = Number(req.query.targetId);
    if (!Number.isFinite(id)) throw fail(400, 'Choose an official for this report.');
    return { scope: 'official' as const, targetId: id, from, to };
  }
  if (rawScope === 'vehicle') {
    const id = Number(req.query.targetId);
    if (!Number.isFinite(id)) throw fail(400, 'Choose a driver or vehicle for this report.');
    return { scope: 'vehicle' as const, targetId: id, from, to };
  }
  return { scope: 'company' as const, targetId: null, from, to };
}

app.get('/api/reports', auth('admin', 'user', 'driver'), wrap((req, res) => {
  const filter = resolveReportFilter(req);
  const report = buildReportData(state, COMPANY, filter);
  res.json(report);
}));

app.get('/api/reports/csv', auth('admin', 'user', 'driver'), wrap((req, res) => {
  const filter = resolveReportFilter(req);
  const report = buildReportData(state, COMPANY, filter);
  const csv = reportToCsv(report);
  const safeName = report.meta.scopeLabel.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="fleettrack-report-${safeName || 'summary'}.csv"`);
  res.send(csv);
}));

app.use('/api/admin', admin);
app.use('/api/driver', driver);
app.use('/api/enterprise', enterprise);

app.use((err: AppError, _req: Request, res: Response, _next: NextFunction) => {
  const status = err.status || 500;
  if (status === 500) console.error(err);
  res.status(status).json({
    error: status === 500 ? 'Something went wrong. Try again.' : err.message,
    ...(err.extra || {}),
  });
});

async function startServer() {
  await load();
  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(process.cwd(), 'dist');

  if (!isProd || !fs.existsSync(distDir)) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    // Vite 8 still injects a WebSocket connect call inside /@vite/client even when
    // ws: false and hmr: false in middlewareMode. Serve a lightweight shim that keeps
    // style injection and module helpers working without opening a failing WebSocket.
    app.get('/@vite/client', (_req, res) => {
      res.type('application/javascript; charset=utf-8').send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  const noop = () => {};
  return {
    data: {},
    accept: noop,
    acceptExports: noop,
    dispose: noop,
    prune: noop,
    decline: noop,
    invalidate: noop,
    on: noop,
    off: noop,
    send: noop,
  };
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== '.' && url[0] !== '/') return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (search ? '&' + search.slice(1) : '') + (hash || '');
}
export class ErrorOverlay extends HTMLElement {}
`);
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) return res.status(404).json({ error: 'Not found.' });
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`FleetTrack Logistics running on http://localhost:${port}`);
    if (ADMIN_PASSWORD === 'admin123') {
      console.log('Test administrator login: admin / admin123. Set ADMIN_PASSWORD before going live.');
    }
  });
}

startServer().catch((e) => {
  console.error('Could not start server:', e.message);
  process.exit(1);
});

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => {
    flush().then(() => process.exit(0));
  });
}
