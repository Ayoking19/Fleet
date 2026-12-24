import fs from 'fs';
import path from 'path';
import type { Pool as PgPool } from 'pg';
import type { AppState, ApprovalRuleRecord } from './types.ts';

const file = path.resolve(process.cwd(), 'data.json');

export const DEFAULT_APPROVAL_RULES: ApprovalRuleRecord[] = [
  { id: 'departmental', category: 'departmental', label: 'Routine departmental movement', levels: ['Department Head'], slaHours: 4 },
  { id: 'interdepartmental', category: 'interdepartmental', label: 'Interdepartmental movement', levels: ['Department Head', 'Transport Officer'], slaHours: 6 },
  { id: 'interstate', category: 'interstate', label: 'Regional or inter-state trip', levels: ['Department Head', 'Regional Head', 'Fleet Manager'], slaHours: 12 },
  { id: 'executive', category: 'executive', label: 'Executive movement', levels: ['Executive Office'], slaHours: 2 },
  { id: 'extended', category: 'extended', label: 'Overnight or extended journey', levels: ['Department Head', 'Fleet Manager', 'Security'], slaHours: 12 },
  { id: 'emergency', category: 'emergency', label: 'Emergency network restoration', levels: ['Emergency Approver'], slaHours: 1 },
  { id: 'external_hire', category: 'external_hire', label: 'External hire / extra expenditure', levels: ['Budget Owner', 'Procurement / Finance'], slaHours: 24 },
];

export const state: AppState = {
  vehicles: [],
  trips: [],
  users: [],
  admins: [],
  drivers: [],
  routes: [],
  documents: [],
  approvalRules: [...DEFAULT_APPROVAL_RULES],
  fuelLogs: [],
  maintenance: [],
  incidents: [],
  vendors: [],
  hires: [],
  auditLogs: [],
  nextId: 1,
};

let pool: PgPool | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let writing: Promise<void> = Promise.resolve();

function daysFromNow(offset: number): string {
  const d = new Date(Date.now() + offset * 86400e3);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Ensures all 15 enterprise module arrays exist and populates realistic starter
 * records for existing pre-loaded vehicles (AKD179ER etc.) without ever overwriting
 * user-saved records.
 */
function ensureEnterpriseDefaults() {
  state.vehicles = Array.isArray(state.vehicles) ? state.vehicles : [];
  state.trips = Array.isArray(state.trips) ? state.trips : [];
  state.users = Array.isArray(state.users) ? state.users : [];
  state.admins = Array.isArray(state.admins) ? state.admins : [];
  state.drivers = Array.isArray(state.drivers) ? state.drivers : [];
  state.routes = Array.isArray(state.routes) ? state.routes : [];
  state.documents = Array.isArray(state.documents) ? state.documents : [];
  state.approvalRules =
    Array.isArray(state.approvalRules) && state.approvalRules.length
      ? state.approvalRules
      : [...DEFAULT_APPROVAL_RULES];
  state.fuelLogs = Array.isArray(state.fuelLogs) ? state.fuelLogs : [];
  state.maintenance = Array.isArray(state.maintenance) ? state.maintenance : [];
  state.incidents = Array.isArray(state.incidents) ? state.incidents : [];
  state.vendors = Array.isArray(state.vendors) ? state.vendors : [];
  state.hires = Array.isArray(state.hires) ? state.hires : [];
  state.auditLogs = Array.isArray(state.auditLogs) ? state.auditLogs : [];

  const next = () => state.nextId++;

  // Enrich pre-loaded vehicles with enterprise metadata if missing
  for (const v of state.vehicles) {
    if (!v.fleetId) v.fleetId = `FLT-${String(v.id).padStart(3, '0')}`;
    if (!v.category) {
      v.category = /hiace|bus/i.test(v.name)
        ? 'Bus'
        : /truck/i.test(v.name)
          ? 'Truck'
          : /hilux|pickup/i.test(v.name)
            ? 'Pickup'
            : /suv|prado|land/i.test(v.name)
              ? 'SUV'
              : 'Sedan';
    }
    if (!v.ownership) v.ownership = v.demo ? 'leased' : 'owned';
    if (!v.region) v.region = 'Lagos Region';
    if (!v.branch) v.branch = v.plate === 'AKD179ER' ? 'Ikeja HQ' : v.plate === 'DEMO-002' ? 'Apapa Depot' : 'Ikeja Pool';
    if (!v.department) v.department = v.category === 'Truck' ? 'Field Operations' : 'Administration';
    if (!v.availability) v.availability = 'Available';
    if (!v.fuelType) v.fuelType = v.category === 'Truck' ? 'Diesel' : 'Petrol';
    if (typeof v.currentOdometer !== 'number') v.currentOdometer = v.plate === 'AKD179ER' ? 45365 : 28400 + v.id * 1100;
    if (typeof v.avgKmPerLitre !== 'number') {
      v.avgKmPerLitre = v.category === 'Truck' ? 6.5 : v.category === 'Bus' ? 8.2 : 11.5;
    }
    if (typeof v.acquisitionCost !== 'number') {
      v.acquisitionCost = v.category === 'Truck' ? 28000000 : v.category === 'Bus' ? 22000000 : 12500000;
    }
    if (typeof v.residualValue !== 'number') v.residualValue = Math.round(v.acquisitionCost * 0.55);
    if (typeof v.tankLitres !== 'number') v.tankLitres = v.category === 'Truck' ? 120 : v.category === 'Bus' ? 75 : 55;
  }

  // Migrate any legacy admin accounts stored in state.users into state.admins
  const legacyAdmins = state.users.filter((u) => u.type === 'admin');
  if (legacyAdmins.length > 0) {
    for (const la of legacyAdmins) {
      if (!state.admins.some((a) => a.username === la.username)) {
        state.admins.push({
          id: la.id,
          name: la.name,
          username: la.username,
          salt: la.salt,
          hash: la.hash,
          isPrimary: false,
          staffId: la.staffId || `ADM-${String(la.id).padStart(3, '0')}`,
          department: la.department || 'Transport Administration',
          region: la.region || 'Lagos Region',
          phone: la.phone || '',
          email: la.email || '',
          jobTitle: la.jobTitle || 'Administrator',
          active: la.active !== false,
          createdAt: la.createdAt || Date.now(),
          lastLoginAt: la.lastLoginAt,
          policyAcceptedAt: la.policyAcceptedAt,
        });
      }
    }
    state.users = state.users.filter((u) => u.type !== 'admin');
  }

  // Ensure built-in primary admin profile exists (password stays controlled by ADMIN_PASSWORD)
  const existingPrimary = state.admins.find((a) => a.isPrimary || a.username === 'admin');
  if (!existingPrimary) {
    state.admins.unshift({
      id: 0,
      name: 'Administrator',
      username: 'admin',
      salt: '',
      hash: '',
      isPrimary: true,
      staffId: 'ADM-0001',
      department: 'Fleet Administration',
      region: 'Lagos Region',
      phone: '',
      email: '',
      jobTitle: 'System Administrator',
      active: true,
      createdAt: Date.now(),
      policyAcceptedAt: state.adminPolicyAcceptedAt,
    });
  } else {
    existingPrimary.isPrimary = true;
    existingPrimary.id = 0;
    existingPrimary.username = 'admin';
    existingPrimary.active = true;
    if (!existingPrimary.staffId) existingPrimary.staffId = 'ADM-0001';
    if (!existingPrimary.department) existingPrimary.department = 'Fleet Administration';
    if (!existingPrimary.region) existingPrimary.region = 'Lagos Region';
    if (!existingPrimary.jobTitle) existingPrimary.jobTitle = 'System Administrator';
    if (existingPrimary.policyAcceptedAt && !state.adminPolicyAcceptedAt) {
      state.adminPolicyAcceptedAt = existingPrimary.policyAcceptedAt;
    } else if (state.adminPolicyAcceptedAt && !existingPrimary.policyAcceptedAt) {
      existingPrimary.policyAcceptedAt = state.adminPolicyAcceptedAt;
    }
  }

  // Enrich official accounts with eligibility & profile metadata if missing
  for (const u of state.users) {
    u.type = 'user';
    if (!u.staffId) u.staffId = `STF-${String(u.id).padStart(4, '0')}`;
    if (!u.department) u.department = 'Operations';
    if (!u.region) u.region = 'Lagos Region';
    if (!u.userCategory) u.userCategory = 'Departmental Head';
    if (!u.enterpriseRole) u.enterpriseRole = 'Employee / Requester';
    if (typeof u.active !== 'boolean') u.active = true;
  }

  // Ensure all non-primary admins have defaults
  for (const a of state.admins) {
    if (!a.staffId) a.staffId = `ADM-${String(a.id).padStart(4, '0')}`;
    if (!a.department) a.department = 'Fleet Administration';
    if (!a.region) a.region = 'Lagos Region';
    if (!a.jobTitle) a.jobTitle = 'Administrator';
    if (typeof a.active !== 'boolean') a.active = true;
    if (!a.createdAt) a.createdAt = Date.now();
    a.phone = a.phone || '';
    a.email = a.email || '';
  }

  // Seed starter drivers matching pre-loaded vehicles
  if (state.drivers.length === 0 && state.vehicles.length > 0) {
    for (const v of state.vehicles) {
      state.drivers.push({
        id: next(),
        name: v.driverName || `Driver ${v.plate}`,
        staffId: `DRV-${String(v.id).padStart(3, '0')}`,
        phone: v.driverPhone || '',
        employment: v.demo ? 'contract' : 'permanent',
        licenceNumber: `LAG-${100230 + v.id * 77}AA`,
        licenceCategory: v.category === 'Truck' ? 'E' : v.category === 'Bus' ? 'D' : 'B',
        licenceExpiry: daysFromNow(v.id === 1 ? 26 : 210),
        yearsExperience: v.id === 1 ? 8 : 5,
        permittedCategories: v.category === 'Truck' ? ['Truck', 'Van', 'Pickup'] : v.category === 'Bus' ? ['Bus', 'SUV', 'Sedan'] : ['Sedan', 'SUV'],
        certified: true,
        defensiveTrainingDate: daysFromNow(-120),
        accidentCount: 0,
        violationCount: v.id === 1 ? 0 : 1,
        availability: 'Available',
        punctualityScore: v.id === 1 ? 94 : 88,
        fuelEfficiencyScore: v.id === 1 ? 91 : 84,
        conductScore: v.id === 1 ? 96 : 90,
        assignedVehicleId: v.id,
      });
    }
  }

  // Seed starter approved routes / travel zones (Module 3)
  if (state.routes.length === 0) {
    state.routes.push(
      {
        id: next(),
        name: 'Ikeja HQ ↔ Iju / Ifako-Ijaiye Corridor',
        zoneType: 'office',
        state: 'Lagos',
        region: 'Lagos Region',
        originName: 'Ikeja, Lagos',
        destinationName: 'Iju / Ojokoro, Ifako-Ijaiye, Lagos',
        plannedKm: 9.2,
        estMinutes: 35,
        restricted: false,
        checkInRequired: false,
        permittedFunctions: ['Administration', 'Field Operations', 'Sales & Distribution'],
        notes: 'Approved primary urban commuter and dispatch corridor.',
      },
      {
        id: next(),
        name: 'Ikeja HQ ↔ Victoria Island / Lekki Phase 1',
        zoneType: 'customer',
        state: 'Lagos',
        region: 'Lagos Region',
        originName: 'Ikeja, Lagos',
        destinationName: 'Lekki Phase 1 / Victoria Island, Lagos',
        plannedKm: 32.6,
        estMinutes: 75,
        restricted: false,
        checkInRequired: false,
        permittedFunctions: ['Board & Executive', 'Sales & Distribution', 'Technical Teams'],
        notes: 'Use Third Mainland Bridge outside maintenance windows.',
      },
      {
        id: next(),
        name: 'Apapa Logistics Hub ↔ Ikeja Core Switch',
        zoneType: 'network',
        state: 'Lagos',
        region: 'Lagos Region',
        originName: 'Apapa Port Corridor, Lagos',
        destinationName: 'Ikeja, Lagos',
        plannedKm: 21.9,
        estMinutes: 65,
        restricted: false,
        checkInRequired: true,
        permittedFunctions: ['Field Operations', 'Technical Teams'],
        notes: 'Mandatory radio/app check-in for heavy equipment transport.',
      },
      {
        id: next(),
        name: 'Lagos ↔ Ibadan Regional Inter-State Route',
        zoneType: 'interstate',
        state: 'Oyo',
        region: 'South-West Region',
        originName: 'Ikeja HQ, Lagos',
        destinationName: 'Ring Road Hub, Ibadan',
        plannedKm: 132.0,
        estMinutes: 165,
        restricted: false,
        checkInRequired: true,
        permittedFunctions: ['Regional & Zonal Head', 'Field Operations', 'Technical Teams'],
        notes: 'Inter-state trip requires Regional Head + Fleet Manager approval.',
      },
    );
  }

  // Seed starter vehicle compliance documents (Module 4)
  if (state.documents.length === 0 && state.vehicles.length > 0) {
    const primary = state.vehicles[0];
    state.documents.push(
      {
        id: next(),
        vehicleId: primary.id,
        docType: 'Registration Certificate',
        docNumber: `REG-${primary.plate}`,
        issuer: 'LASG MVAA',
        issueDate: daysFromNow(-300),
        expiryDate: daysFromNow(365),
        mandatory: true,
        fileName: `${primary.plate}-registration.pdf`,
        notes: 'Verified physical copy in vehicle glovebox.',
      },
      {
        id: next(),
        vehicleId: primary.id,
        docType: 'Roadworthiness Certificate',
        docNumber: `RW-${primary.plate}-26`,
        issuer: 'VIS Lagos',
        issueDate: daysFromNow(-340),
        expiryDate: daysFromNow(25),
        mandatory: true,
        fileName: `${primary.plate}-roadworthiness.pdf`,
        notes: 'Renewal reminder active (under 30 days).',
      },
      {
        id: next(),
        vehicleId: primary.id,
        docType: 'Insurance Policy',
        docNumber: `INS-FT-${primary.id}088`,
        issuer: 'Leadway Assurance',
        issueDate: daysFromNow(-180),
        expiryDate: daysFromNow(185),
        mandatory: true,
        fileName: `${primary.plate}-insurance.pdf`,
        notes: 'Comprehensive fleet policy.',
      },
    );
  }

  // Seed starter fuel & maintenance records for primary vehicle so charts/KPIs show real baseline
  if (state.fuelLogs.length === 0 && state.vehicles.length > 0) {
    const primary = state.vehicles[0];
    state.fuelLogs.push(
      {
        id: next(),
        vehicleId: primary.id,
        driverName: primary.driverName || 'Driver',
        tripId: null,
        date: daysFromNow(-10),
        litres: 38,
        unitPrice: 950,
        totalAmount: 36100,
        station: 'TotalEnergies Ikeja',
        odometer: 44960,
        cardRef: 'FC-00101',
        notes: 'Routine tank fill',
      },
      {
        id: next(),
        vehicleId: primary.id,
        driverName: primary.driverName || 'Driver',
        tripId: null,
        date: daysFromNow(-2),
        litres: 36,
        unitPrice: 950,
        totalAmount: 34200,
        station: 'NNPC Agege',
        odometer: 45365,
        cardRef: 'FC-00118',
        notes: 'Refuel after Victoria Island run',
      },
    );
  }

  if (state.maintenance.length === 0 && state.vehicles.length > 0) {
    const primary = state.vehicles[0];
    state.maintenance.push({
      id: next(),
      vehicleId: primary.id,
      serviceType: 'Routine Service',
      serviceDate: daysFromNow(-45),
      currentOdometer: 44100,
      nextServiceOdometer: 49000,
      nextServiceDate: daysFromNow(45),
      engineStatus: 'Good',
      tyreStatus: 'Good',
      batteryStatus: 'Good',
      brakeStatus: 'Good',
      criticalDefect: false,
      cleared: true,
      cost: 85000,
      workshop: 'Elizade Auto Service, Ikeja',
      notes: 'Oil, filters, and brake pad check completed.',
    });
  }

  // Seed starter approved vendor (Module 14)
  if (state.vendors.length === 0) {
    state.vendors.push({
      id: next(),
      name: 'LagMove Corporate Rentals',
      contactName: 'Kemi Adeyemi',
      phone: '08030001122',
      categories: ['Sedan', 'SUV', 'Bus'],
      dailyRate: 65000,
      contractExpiry: daysFromNow(240),
      compliant: true,
      slaScore: 92,
      notes: 'Preferred overflow vendor for Lagos & South-West peak demand.',
    });
  }

  // Initial audit entry if empty
  if (state.auditLogs.length === 0) {
    state.auditLogs.push({
      id: next(),
      at: Date.now(),
      actor: 'System',
      role: 'system',
      action: 'INITIALIZED',
      module: 'Platform',
      detail: 'Loaded FleetSmart AI enterprise modules alongside existing vehicle and trip records.',
    });
  }
}

export function logAudit(actor: string, role: string, module: string, action: string, detail: string): void {
  state.auditLogs.unshift({
    id: state.nextId++,
    at: Date.now(),
    actor,
    role,
    module,
    action,
    detail,
  });
  if (state.auditLogs.length > 500) {
    state.auditLogs.length = 500;
  }
  save();
}

export async function load(): Promise<void> {
  if (process.env.DATABASE_URL) {
    const pg = await import('pg');
    const Pool = pg.Pool || (pg as any).default?.Pool;
    const url = new URL(process.env.DATABASE_URL);
    url.searchParams.delete('sslmode');
    const local = ['localhost', '127.0.0.1'].includes(url.hostname);
    const ca = process.env.DATABASE_CA;
    pool = new Pool({
      connectionString: url.toString(),
      ssl: local ? false : ca ? { ca: ca.replace(/\\n/g, '\n') } : true,
    });
    await pool!.query('CREATE TABLE IF NOT EXISTS app_state (id int PRIMARY KEY, data jsonb NOT NULL)');
    const { rows } = await pool!.query('SELECT data FROM app_state WHERE id = 1');
    if (rows[0]?.data) {
      Object.assign(state, rows[0].data);
      ensureEnterpriseDefaults();
      return;
    }
    if (fs.existsSync(file)) {
      Object.assign(state, JSON.parse(fs.readFileSync(file, 'utf8')));
      ensureEnterpriseDefaults();
      await flush();
      return;
    }
  } else if (fs.existsSync(file)) {
    Object.assign(state, JSON.parse(fs.readFileSync(file, 'utf8')));
  }
  ensureEnterpriseDefaults();
  save();
}

export function flush(): Promise<void> {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  const cleanState: AppState = {
    vehicles: state.vehicles,
    trips: state.trips.map(({ cache: _c, ...rest }) => rest),
    users: state.users,
    admins: state.admins,
    drivers: state.drivers,
    routes: state.routes,
    documents: state.documents,
    approvalRules: state.approvalRules,
    fuelLogs: state.fuelLogs,
    maintenance: state.maintenance,
    incidents: state.incidents,
    vendors: state.vendors,
    hires: state.hires,
    auditLogs: state.auditLogs,
    adminPolicyAcceptedAt: state.adminPolicyAcceptedAt,
    nextId: state.nextId,
  };
  const json = JSON.stringify(cleanState);
  writing = writing
    .then(async () => {
      if (pool) {
        await pool.query(
          'INSERT INTO app_state (id, data) VALUES (1, $1) ON CONFLICT (id) DO UPDATE SET data = $1',
          [json],
        );
      } else {
        fs.writeFileSync(file + '.tmp', json);
        fs.renameSync(file + '.tmp', file);
      }
    })
    .catch((e) => console.error('Save failed:', e.message));
  return writing;
}

export function save(): void {
  if (!timer) timer = setTimeout(flush, 1500);
}
