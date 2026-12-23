import type {
  AppState,
  DriverRecord,
  TripRecord,
  VehicleDocumentRecord,
  VehicleRecord,
} from './types.ts';
import { haversineKm } from './geo.ts';
import { tripWindowMs } from './reports.ts';

export const POLICY_ITEMS = [
  { area: 'Authorisation', rule: 'No vehicle movement without an approved Trip ID, except documented emergencies.' },
  { area: 'Business purpose', rule: 'Vehicles must be used strictly for approved company activities.' },
  { area: 'Driver eligibility', rule: 'Only approved, qualified and authorised drivers with valid licences may drive.' },
  { area: 'Route', rule: 'Drivers must follow approved routes unless authorised to deviate.' },
  { area: 'Personal use', rule: 'Personal use is prohibited unless expressly permitted by company policy.' },
  { area: 'Passengers', rule: 'Only approved passengers listed on the booking manifest are allowed.' },
  { area: 'Fuel', rule: 'Fuel purchases must be supported by verifiable station and odometer records.' },
  { area: 'Mileage', rule: 'Opening and closing odometer readings are compulsory for every trip.' },
  { area: 'Safety', rule: 'Seatbelts and applicable FRSC road safety rules must be observed at all times.' },
  { area: 'Mobile phones', rule: 'Drivers must not operate handheld phones while driving.' },
  { area: 'Vehicle condition', rule: 'Any mechanical fault, warning light or damage must be reported immediately.' },
  { area: 'Overnight parking', rule: 'Requires prior approval and compliance with security guidelines.' },
  { area: 'Vehicle handover', rule: 'Keys and vehicle custody must be formally recorded during dispatch and return.' },
  { area: 'Accidents', rule: 'All accidents and incidents must be reported immediately via the incident module.' },
  { area: 'Trip closure', rule: 'Every trip must be formally closed with actual mileage and return information.' },
];

export function daysUntil(dateStr: string | undefined | null): number | null {
  if (!dateStr) return null;
  const ms = Date.parse(dateStr);
  if (!Number.isFinite(ms)) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.ceil((ms - today.getTime()) / 86400e3);
}

export function getDocumentCompliance(doc: VehicleDocumentRecord) {
  const days = daysUntil(doc.expiryDate);
  if (days === null) return { status: 'valid' as const, daysLeft: null, reminder: null };
  if (days < 0) return { status: 'expired' as const, daysLeft: days, reminder: `Expired ${Math.abs(days)}d ago` };
  if (days <= 7) return { status: 'expiring_7' as const, daysLeft: days, reminder: `Expires in ${days}d (7d alert)` };
  if (days <= 14) return { status: 'expiring_14' as const, daysLeft: days, reminder: `Expires in ${days}d (14d alert)` };
  if (days <= 30) return { status: 'expiring_30' as const, daysLeft: days, reminder: `Expires in ${days}d (30d alert)` };
  if (days <= 60) return { status: 'expiring_60' as const, daysLeft: days, reminder: `Expires in ${days}d (60d alert)` };
  return { status: 'valid' as const, daysLeft: days, reminder: null };
}

export function checkVehicleDispatchReadiness(state: AppState, vehicle: VehicleRecord) {
  const blockers: string[] = [];
  const warnings: string[] = [];

  if (vehicle.availability === 'Under Maintenance' || vehicle.availability === 'Grounded' || vehicle.availability === 'Retired') {
    blockers.push(`Vehicle status is "${vehicle.availability}" and cannot be dispatched.`);
  }

  // Module 4: Mandatory document checks
  const docs = state.documents.filter((d) => d.vehicleId === vehicle.id);
  for (const doc of docs) {
    const c = getDocumentCompliance(doc);
    if (doc.mandatory && c.status === 'expired') {
      blockers.push(`Mandatory document expired: ${doc.docType} (${doc.docNumber}).`);
    } else if (c.reminder) {
      warnings.push(`${doc.docType}: ${c.reminder}`);
    }
  }

  // Module 11: Critical defect maintenance hold
  const openHolds = state.maintenance.filter((m) => m.vehicleId === vehicle.id && m.criticalDefect && !m.cleared);
  for (const hold of openHolds) {
    blockers.push(`Maintenance hold active: ${hold.serviceType} (${hold.notes || 'Critical safety defect not cleared'}).`);
  }

  // Module 2: Driver qualification & licence expiry check
  const driver =
    state.drivers.find((d) => d.assignedVehicleId === vehicle.id) ||
    state.drivers.find((d) => d.name.toLowerCase() === (vehicle.driverName || '').toLowerCase());
  if (driver) {
    const dDays = daysUntil(driver.licenceExpiry);
    if (dDays !== null && dDays < 0) {
      blockers.push(`Assigned driver ${driver.name}'s licence expired ${Math.abs(dDays)} days ago.`);
    } else if (dDays !== null && dDays <= 30) {
      warnings.push(`Driver ${driver.name}'s licence expires in ${dDays} days.`);
    }
    if (!driver.certified) {
      blockers.push(`Assigned driver ${driver.name} is not certified for dispatch.`);
    }
    if (driver.availability === 'On Leave' || driver.availability === 'Off Duty') {
      blockers.push(`Assigned driver ${driver.name} is currently ${driver.availability}.`);
    }
    if (vehicle.category && driver.permittedCategories?.length && !driver.permittedCategories.includes(vehicle.category)) {
      blockers.push(`Driver ${driver.name} (licence ${driver.licenceCategory}) is not qualified for ${vehicle.category}.`);
    }
  }

  return {
    ready: blockers.length === 0,
    blockers,
    warnings,
    driver: driver || null,
  };
}

export function computeTripGpsKm(trip: TripRecord): number {
  if (!trip.path || trip.path.length < 2) return 0;
  let total = 0;
  for (let i = 1; i < trip.path.length; i++) {
    total += haversineKm(
      { lat: trip.path[i - 1][0], lng: trip.path[i - 1][1] },
      { lat: trip.path[i][0], lng: trip.path[i][1] },
    );
  }
  return Number(total.toFixed(2));
}

export function computeFuelEfficiency(state: AppState) {
  const logs = [...state.fuelLogs].sort((a, b) => a.odometer - b.odometer);
  const byVehicle = new Map<number, typeof logs>();
  for (const l of logs) {
    const arr = byVehicle.get(l.vehicleId) || [];
    arr.push(l);
    byVehicle.set(l.vehicleId, arr);
  }

  const enriched: Array<
    typeof logs[number] & {
      distanceSincePrev: number | null;
      kmPerLitre: number | null;
      costPerKm: number | null;
      anomaly: string | null;
    }
  > = [];

  for (const [vid, arr] of byVehicle) {
    const v = state.vehicles.find((x) => x.id === vid);
    const peerAvg = v?.avgKmPerLitre || 9.5;
    for (let i = 0; i < arr.length; i++) {
      const cur = arr[i];
      const prev = i > 0 ? arr[i - 1] : null;
      const dist = prev && cur.odometer > prev.odometer ? cur.odometer - prev.odometer : null;
      const kmPerLitre = dist && cur.litres > 0 ? Number((dist / cur.litres).toFixed(2)) : null;
      const costPerKm = dist && dist > 0 ? Number((cur.totalAmount / dist).toFixed(1)) : null;
      let anomaly: string | null = null;
      if (kmPerLitre !== null && kmPerLitre < peerAvg * 0.78) {
        anomaly = `High consumption: ${kmPerLitre} km/L vs ${peerAvg} km/L peer average`;
      } else if (v?.tankLitres && cur.litres > v.tankLitres * 1.05) {
        anomaly = `Volume (${cur.litres} L) exceeds vehicle tank capacity (${v.tankLitres} L)`;
      }
      enriched.push({ ...cur, distanceSincePrev: dist, kmPerLitre, costPerKm, anomaly });
    }
  }

  return enriched.sort((a, b) => b.date.localeCompare(a.date));
}

export interface IntelligenceAlert {
  id: string;
  severity: 'critical' | 'warning' | 'info' | 'opportunity';
  category: 'Compliance' | 'Maintenance' | 'Fuel' | 'Safety' | 'Consolidation' | 'Utilisation' | 'Cost' | 'Mileage';
  title: string;
  detail: string;
  vehicleId?: number;
}

export function buildEnterpriseDashboard(state: AppState) {
  const totalVehicles = state.vehicles.length;
  const activeTripVehicleIds = new Set(
    state.trips.filter((t) => t.status === 'in_progress').map((t) => t.vehicleId),
  );
  const maintenanceVehicles = state.vehicles.filter(
    (v) =>
      v.availability === 'Under Maintenance' ||
      v.availability === 'Grounded' ||
      state.maintenance.some((m) => m.vehicleId === v.id && m.criticalDefect && !m.cleared),
  );
  const maintenanceIds = new Set(maintenanceVehicles.map((v) => v.id));
  const retiredCount = state.vehicles.filter((v) => v.availability === 'Retired').length;
  const availableVehicles = state.vehicles.filter(
    (v) => !activeTripVehicleIds.has(v.id) && !maintenanceIds.has(v.id) && v.availability !== 'Retired',
  ).length;
  const onTripVehicles = activeTripVehicleIds.size;

  const qualifiedDriversAvailable = state.drivers.filter((d) => {
    const days = daysUntil(d.licenceExpiry);
    return d.availability === 'Available' && d.certified && (days === null || days >= 0);
  }).length;

  const pendingApprovals = state.trips.filter((t) => t.status === 'requested').length;
  const totalKm = Number(state.trips.reduce((s, t) => s + Number(t.totalKm || 0), 0).toFixed(1));
  const fuelSpend = state.fuelLogs.reduce((s, f) => s + Number(f.totalAmount || 0), 0);
  const maintenanceSpend = state.maintenance.reduce((s, m) => s + Number(m.cost || 0), 0);
  const hireSpend = state.hires
    .filter((h) => h.status !== 'rejected')
    .reduce((s, h) => s + Number(h.totalCost || 0), 0);
  const totalOperatingCost = fuelSpend + maintenanceSpend + hireSpend;
  const costPerKm = totalKm > 0 ? Number((totalOperatingCost / totalKm).toFixed(2)) : 0;

  // Utilisation: percentage of vehicles with at least 1 active/completed/booked trip
  const usedVehicleIds = new Set(
    state.trips.filter((t) => ['completed', 'in_progress', 'booked'].includes(t.status)).map((t) => t.vehicleId),
  );
  const activeFleet = Math.max(1, totalVehicles - retiredCount);
  const fleetUtilisation = Math.round((usedVehicleIds.size / activeFleet) * 100);

  // Average booking turnaround (created -> started/completed) in minutes
  const turnaroundSamples = state.trips
    .filter((t) => t.startedAt && t.startedAt >= t.createdAt)
    .map((t) => (t.startedAt! - t.createdAt) / 60e3);
  const avgTurnaroundMin = turnaroundSamples.length
    ? Math.round(turnaroundSamples.reduce((a, b) => a + b, 0) / turnaroundSamples.length)
    : 0;

  // Compliance counts
  let validDocs = 0;
  let expiringDocs = 0;
  let expiredDocs = 0;
  const alerts: IntelligenceAlert[] = [];

  for (const doc of state.documents) {
    const v = state.vehicles.find((x) => x.id === doc.vehicleId);
    const c = getDocumentCompliance(doc);
    if (c.status === 'expired') {
      expiredDocs++;
      alerts.push({
        id: `doc-exp-${doc.id}`,
        severity: 'critical',
        category: 'Compliance',
        title: `${v?.plate || 'Vehicle'} dispatch restricted`,
        detail: `${doc.docType} (${doc.docNumber}) expired ${Math.abs(c.daysLeft || 0)} day(s) ago. Dispatch is blocked until renewed.`,
        vehicleId: doc.vehicleId,
      });
    } else if (c.reminder) {
      expiringDocs++;
      alerts.push({
        id: `doc-warn-${doc.id}`,
        severity: 'warning',
        category: 'Compliance',
        title: `${v?.plate || 'Vehicle'} document expiring soon`,
        detail: `${doc.docType} (${doc.docNumber}) — ${c.reminder}.`,
        vehicleId: doc.vehicleId,
      });
    } else {
      validDocs++;
    }
  }

  // Driver licence & safety alerts
  for (const d of state.drivers) {
    const days = daysUntil(d.licenceExpiry);
    if (days !== null && days < 0) {
      alerts.push({
        id: `drv-exp-${d.id}`,
        severity: 'critical',
        category: 'Safety',
        title: `Driver licence expired: ${d.name}`,
        detail: `Licence ${d.licenceNumber} expired ${Math.abs(days)} day(s) ago. Assignment is blocked.`,
      });
    } else if (days !== null && days <= 30) {
      alerts.push({
        id: `drv-warn-${d.id}`,
        severity: 'warning',
        category: 'Safety',
        title: `Driver licence renewal due: ${d.name}`,
        detail: `Licence ${d.licenceNumber} expires in ${days} day(s). Schedule renewal.`,
      });
    }
    if (d.accidentCount >= 2 || d.violationCount >= 3 || d.conductScore < 70) {
      alerts.push({
        id: `drv-ref-${d.id}`,
        severity: 'warning',
        category: 'Safety',
        title: `Refresher training recommended: ${d.name}`,
        detail: `Recorded ${d.accidentCount} accident(s), ${d.violationCount} violation(s), conduct score ${d.conductScore}/100.`,
      });
    }
  }

  // Fuel anomaly alerts
  const enrichedFuel = computeFuelEfficiency(state);
  for (const f of enrichedFuel) {
    if (f.anomaly) {
      const v = state.vehicles.find((x) => x.id === f.vehicleId);
      alerts.push({
        id: `fuel-${f.id}`,
        severity: 'warning',
        category: 'Fuel',
        title: `Fuel consumption exception: ${v?.plate || 'Vehicle'}`,
        detail: `${f.anomaly} (${f.station}, ${f.date}).`,
        vehicleId: f.vehicleId,
      });
    }
  }

  // Predictive maintenance alerts
  for (const v of state.vehicles) {
    const records = state.maintenance.filter((m) => m.vehicleId === v.id);
    const activeHold = records.find((m) => m.criticalDefect && !m.cleared);
    if (activeHold) {
      alerts.push({
        id: `mnt-hold-${activeHold.id}`,
        severity: 'critical',
        category: 'Maintenance',
        title: `Maintenance hold: ${v.plate}`,
        detail: `Critical defect (${activeHold.serviceType}) prevents release until cleared.`,
        vehicleId: v.id,
      });
    }
    const latest = records.sort((a, b) => b.serviceDate.localeCompare(a.serviceDate))[0];
    if (latest && v.currentOdometer && latest.nextServiceOdometer) {
      const kmLeft = latest.nextServiceOdometer - v.currentOdometer;
      if (kmLeft <= 1000) {
        alerts.push({
          id: `mnt-due-${v.id}`,
          severity: kmLeft <= 0 ? 'critical' : 'warning',
          category: 'Maintenance',
          title: `Service ${kmLeft <= 0 ? 'overdue' : 'due soon'}: ${v.plate}`,
          detail: `Odometer ${v.currentOdometer.toLocaleString()} km vs next service ${latest.nextServiceOdometer.toLocaleString()} km.`,
          vehicleId: v.id,
        });
      }
    }
    const totalRepairCost = records.reduce((s, r) => s + r.cost, 0);
    if (v.acquisitionCost && totalRepairCost > v.acquisitionCost * 0.25) {
      alerts.push({
        id: `mnt-rep-${v.id}`,
        severity: 'info',
        category: 'Cost',
        title: `Review replace vs repair: ${v.plate}`,
        detail: `Cumulative maintenance spend (₦${totalRepairCost.toLocaleString()}) exceeds 25% of acquisition cost.`,
        vehicleId: v.id,
      });
    }
  }

  // Underutilised fleet alert
  const underutilised = state.vehicles.filter((v) => !usedVehicleIds.has(v.id) && v.availability !== 'Retired');
  if (underutilised.length > 0) {
    alerts.push({
      id: 'util-low',
      severity: 'opportunity',
      category: 'Utilisation',
      title: `${underutilised.length} underutilised vehicle(s)`,
      detail: `${underutilised.map((v) => v.plate).join(', ')} have zero recorded trips. Consider pool redistribution.`,
    });
  }

  // Trip consolidation opportunities (two open trips to similar destination within 3 hours)
  const openTrips = state.trips.filter((t) => ['requested', 'booked'].includes(t.status));
  for (let i = 0; i < openTrips.length; i++) {
    for (let j = i + 1; j < openTrips.length; j++) {
      const a = openTrips[i];
      const b = openTrips[j];
      const wa = tripWindowMs(a);
      const wb = tripWindowMs(b);
      if (Math.abs(wa.startMs - wb.startMs) <= 3 * 3600e3) {
        const destDist = haversineKm(a.destination, b.destination);
        if (destDist <= 5) {
          alerts.push({
            id: `consol-${a.id}-${b.id}`,
            severity: 'opportunity',
            category: 'Consolidation',
            title: `Trip consolidation opportunity (#${a.id} & #${b.id})`,
            detail: `Both trips head within ${destDist.toFixed(1)} km of each other inside a 3-hour window.`,
          });
        }
      }
    }
  }

  // Mileage reconciliation exceptions
  for (const t of state.trips) {
    if (t.reconciliationFlag) {
      alerts.push({
        id: `mile-exc-${t.id}`,
        severity: 'warning',
        category: 'Mileage',
        title: `Mileage discrepancy on Trip #${t.id}`,
        detail: t.reconciliationFlag,
        vehicleId: t.vehicleId,
      });
    }
  }

  // Open critical/high incidents
  const openIncidents = state.incidents.filter((i) => i.status !== 'resolved');
  for (const inc of openIncidents) {
    if (inc.severity === 'high' || inc.severity === 'critical') {
      alerts.push({
        id: `inc-${inc.id}`,
        severity: 'critical',
        category: 'Safety',
        title: `Open ${inc.severity} incident: ${inc.type}`,
        detail: `${inc.location} — ${inc.description}`,
        vehicleId: inc.vehicleId,
      });
    }
  }

  // Duplicate vendor invoice check
  const invoiceCounts = new Map<string, number>();
  for (const h of state.hires) {
    if (h.invoiceRef) {
      const key = h.invoiceRef.trim().toUpperCase();
      invoiceCounts.set(key, (invoiceCounts.get(key) || 0) + 1);
    }
  }
  for (const [inv, count] of invoiceCounts) {
    if (count > 1) {
      alerts.push({
        id: `dup-inv-${inv}`,
        severity: 'critical',
        category: 'Cost',
        title: `Duplicate vendor invoice detected: ${inv}`,
        detail: `Invoice reference appears ${count} times in external hire records. Hold payment for audit.`,
      });
    }
  }

  // Sort alerts by priority
  const order = { critical: 0, warning: 1, opportunity: 2, info: 3 };
  alerts.sort((a, b) => order[a.severity] - order[b.severity]);

  return {
    kpis: {
      totalVehicles,
      availableVehicles,
      onTripVehicles,
      maintenanceVehicles: maintenanceVehicles.length,
      fleetUtilisation,
      qualifiedDriversAvailable,
      totalDrivers: state.drivers.length,
      pendingApprovals,
      totalTrips: state.trips.length,
      totalKm,
      fuelSpend,
      maintenanceSpend,
      hireSpend,
      totalOperatingCost,
      costPerKm,
      avgTurnaroundMin,
      validDocs,
      expiringDocs,
      expiredDocs,
      openIncidents: openIncidents.length,
      exceptionsCount: alerts.filter((a) => a.severity === 'critical' || a.severity === 'warning').length,
    },
    alerts,
    fuelAnalysis: enrichedFuel,
    regionalBreakdown: (() => {
      const map = new Map<string, { region: string; vehicles: number; trips: number; available: number }>();
      for (const v of state.vehicles) {
        const reg = v.region || 'Lagos Region';
        const cur = map.get(reg) || { region: reg, vehicles: 0, trips: 0, available: 0 };
        cur.vehicles += 1;
        if (!activeTripVehicleIds.has(v.id) && !maintenanceIds.has(v.id) && v.availability !== 'Retired') cur.available += 1;
        map.set(reg, cur);
      }
      for (const t of state.trips) {
        const v = state.vehicles.find((x) => x.id === t.vehicleId);
        const reg = v?.region || 'Lagos Region';
        const cur = map.get(reg) || { region: reg, vehicles: 0, trips: 0, available: 0 };
        cur.trips += 1;
        map.set(reg, cur);
      }
      return [...map.values()];
    })(),
  };
}
