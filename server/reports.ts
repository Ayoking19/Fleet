import type { AppState, TripRecord, VehicleRecord } from './types.ts';
import { computeFuelEfficiency, daysUntil, getDocumentCompliance, computeTripGpsKm } from './intelligence.ts';

export const DURATION_PRESET_LABELS: Record<string, string> = {
  '2h': '2 hours',
  '6h': '6 hours',
  '1d': 'Whole day (24h)',
  '3d': '3 days',
  '7d': 'Whole week (7d)',
  custom: 'Custom',
};

export function tripDurationHours(t: TripRecord): number {
  if (typeof t.durationHours === 'number' && Number.isFinite(t.durationHours) && t.durationHours > 0) {
    return t.durationHours;
  }
  switch (t.durationPreset) {
    case '2h': return 2;
    case '6h': return 6;
    case '1d': return 24;
    case '3d': return 72;
    case '7d': return 168;
    default: return 4;
  }
}

export function tripWindowMs(t: TripRecord): { startMs: number; endMs: number; durationHours: number } {
  const durationHours = tripDurationHours(t);
  let startMs = t.when ? Date.parse(t.when) : NaN;
  if (!Number.isFinite(startMs)) startMs = t.startedAt || t.createdAt;
  let endMs = t.expectedEndAt ? Date.parse(t.expectedEndAt) : NaN;
  if (!Number.isFinite(endMs) || endMs <= startMs) {
    endMs = startMs + durationHours * 3600e3;
  }
  return { startMs, endMs, durationHours };
}

export function formatDurationLabel(hours: number, preset?: string): string {
  if (preset && preset !== 'custom' && DURATION_PRESET_LABELS[preset]) {
    return DURATION_PRESET_LABELS[preset];
  }
  if (hours < 24) return `${Number(hours.toFixed(1))} hr${hours === 1 ? '' : 's'}`;
  const days = hours / 24;
  if (Number.isInteger(days)) return `${days} day${days === 1 ? '' : 's'}`;
  return `${days.toFixed(1)} days (${Math.round(hours)} hrs)`;
}

export interface ReportFilter {
  scope: 'company' | 'official' | 'vehicle';
  targetId: number | null;
  from?: string;
  to?: string;
}

export function buildReportData(
  state: AppState,
  company: string,
  filter: ReportFilter,
) {
  const fromMs = filter.from ? Date.parse(`${filter.from}T00:00:00`) : null;
  const toMs = filter.to ? Date.parse(`${filter.to}T23:59:59.999`) : null;

  let scopeLabel = 'Overall Company Fleet';
  let filtered: TripRecord[] = state.trips;

  if (filter.scope === 'official' && filter.targetId !== null) {
    const u = state.users.find((x) => x.id === filter.targetId);
    scopeLabel = u ? `Official: ${u.name} (${u.username})` : `Official #${filter.targetId}`;
    filtered = filtered.filter((t) => t.userId === filter.targetId);
  } else if (filter.scope === 'vehicle' && filter.targetId !== null) {
    const v = state.vehicles.find((x) => x.id === filter.targetId);
    scopeLabel = v
      ? `Driver / Vehicle: ${v.driverName || 'Unassigned'} — ${v.plate}${v.name ? ` (${v.name})` : ''}`
      : `Vehicle #${filter.targetId}`;
    filtered = filtered.filter((t) => t.vehicleId === filter.targetId);
  }

  if (fromMs !== null && Number.isFinite(fromMs)) {
    filtered = filtered.filter((t) => tripWindowMs(t).startMs >= fromMs);
  }
  if (toMs !== null && Number.isFinite(toMs)) {
    filtered = filtered.filter((t) => tripWindowMs(t).startMs <= toMs);
  }

  filtered = [...filtered].sort((a, b) => (b.when ? Date.parse(b.when) : b.createdAt) - (a.when ? Date.parse(a.when) : a.createdAt));

  const vehicleMap = new Map<number, VehicleRecord>();
  for (const v of state.vehicles) vehicleMap.set(v.id, v);

  let completedTrips = 0;
  let cancelledTrips = 0;
  let rejectedTrips = 0;
  let activeTrips = 0;
  let requestedTrips = 0;
  let totalKm = 0;
  let totalBookedHours = 0;
  let totalPassengers = 0;
  let totalStopsCompleted = 0;

  const byDay = new Map<string, { label: string; sortKey: string; trips: number; km: number; hours: number }>();
  const byEntity = new Map<string, { name: string; trips: number; km: number; hours: number; completed: number }>();
  const byDuration = new Map<string, number>();

  const enrichedTrips = filtered.map((t) => {
    const v = vehicleMap.get(t.vehicleId);
    const stops = t.stops && t.stops.length ? t.stops : [t.destination];
    const win = tripWindowMs(t);
    const durationLabel = formatDurationLabel(win.durationHours, t.durationPreset);

    if (t.status === 'completed') completedTrips++;
    else if (t.status === 'cancelled') cancelledTrips++;
    else if (t.status === 'rejected') rejectedTrips++;
    else if (t.status === 'requested') requestedTrips++;
    else activeTrips++;

    const km = Number(t.totalKm || 0);
    totalKm += km;
    totalBookedHours += win.durationHours;
    totalPassengers += t.passengers?.length || 0;
    totalStopsCompleted += t.done || 0;

    // Daily bucket
    const d = new Date(win.startMs);
    const sortKey = Number.isFinite(d.getTime())
      ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
      : 'Unknown';
    const label = Number.isFinite(d.getTime())
      ? d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })
      : 'Unknown';
    const dayEntry = byDay.get(sortKey) || { label, sortKey, trips: 0, km: 0, hours: 0 };
    dayEntry.trips += 1;
    dayEntry.km = Number((dayEntry.km + km).toFixed(1));
    dayEntry.hours = Number((dayEntry.hours + win.durationHours).toFixed(1));
    byDay.set(sortKey, dayEntry);

    const entityKey =
      filter.scope === 'vehicle'
        ? (stops[stops.length - 1]?.name || 'Route').split(',')[0].slice(0, 26)
        : v
          ? `${v.plate}${v.driverName ? ` (${v.driverName})` : ''}`
          : 'Removed vehicle';
    const ent = byEntity.get(entityKey) || { name: entityKey, trips: 0, km: 0, hours: 0, completed: 0 };
    ent.trips += 1;
    ent.km = Number((ent.km + km).toFixed(1));
    ent.hours = Number((ent.hours + win.durationHours).toFixed(1));
    if (t.status === 'completed') ent.completed += 1;
    byEntity.set(entityKey, ent);

    const dBucket =
      win.durationHours <= 2 ? 'Up to 2h'
        : win.durationHours <= 6 ? '3h – 6h'
          : win.durationHours <= 24 ? 'Whole day (≤24h)'
            : win.durationHours <= 72 ? '2 – 3 days'
              : '4+ days / week';
    byDuration.set(dBucket, (byDuration.get(dBucket) || 0) + 1);

    const gpsKm = typeof t.gpsDistanceKm === 'number' ? t.gpsDistanceKm : computeTripGpsKm(t);

    return {
      id: t.id,
      tripCode: t.tripCode || `#${t.id}`,
      status: t.status,
      vehiclePlate: v?.plate || 'Removed vehicle',
      vehicleName: v?.name || '',
      driverName: v?.driverName || 'Not set',
      requestedBy: t.requestedBy || 'Administrator',
      department: t.department || '',
      costCentre: t.costCentre || '',
      purpose: t.purpose || '',
      origin: t.origin?.name || '',
      stops: stops.map((s) => s.name),
      stopCount: stops.length,
      done: t.done || 0,
      passengers: t.passengers || [],
      cargo: t.cargo || '',
      startAt: new Date(win.startMs).toISOString(),
      expectedEndAt: new Date(win.endMs).toISOString(),
      durationHours: Number(win.durationHours.toFixed(1)),
      durationLabel,
      totalKm: Number(km.toFixed(2)),
      openingOdometer: t.openingOdometer ?? null,
      closingOdometer: t.closingOdometer ?? null,
      gpsDistanceKm: gpsKm,
      reconciliationFlag: t.reconciliationFlag || '',
      startedAt: t.startedAt ? new Date(t.startedAt).toISOString() : null,
      completedAt: t.completedAt ? new Date(t.completedAt).toISOString() : null,
      createdAt: new Date(t.createdAt).toISOString(),
    };
  });

  const totalTrips = enrichedTrips.length;
  const decided = completedTrips + cancelledTrips + rejectedTrips;
  const completionRate = decided > 0 ? Math.round((completedTrips / decided) * 100) : 0;

  return {
    meta: {
      company,
      scope: filter.scope,
      scopeLabel,
      dateRangeLabel:
        filter.from || filter.to
          ? `${filter.from || 'Start'} to ${filter.to || 'Present'}`
          : 'All recorded dates',
      generatedAt: new Date().toISOString(),
    },
    kpis: {
      totalTrips,
      completedTrips,
      cancelledTrips,
      rejectedTrips,
      activeTrips,
      requestedTrips,
      totalKm: Number(totalKm.toFixed(1)),
      avgKm: totalTrips > 0 ? Number((totalKm / totalTrips).toFixed(1)) : 0,
      totalBookedHours: Number(totalBookedHours.toFixed(1)),
      completionRate,
      totalPassengers,
      totalStopsCompleted,
    },
    series: [...byDay.values()].sort((a, b) => a.sortKey.localeCompare(b.sortKey)),
    statusBreakdown: [
      { name: 'Completed', value: completedTrips, color: '#168a4a' },
      { name: 'In Progress / Booked', value: activeTrips, color: '#d98200' },
      { name: 'Awaiting Approval', value: requestedTrips, color: '#6d28d9' },
      { name: 'Cancelled', value: cancelledTrips, color: '#64748b' },
      { name: 'Rejected', value: rejectedTrips, color: '#b91c1c' },
    ].filter((x) => x.value > 0),
    entityBreakdown: [...byEntity.values()].sort((a, b) => b.km - a.km).slice(0, 8),
    durationBreakdown: [...byDuration.entries()].map(([name, value]) => ({ name, value })),
    trips: enrichedTrips,
  };
}

function csvCell(val: unknown): string {
  let str = String(val ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

export function reportToCsv(report: ReturnType<typeof buildReportData>): string {
  const lines: string[] = [];
  lines.push([report.meta.company, 'Trip Report'].map(csvCell).join(','));
  lines.push(['Scope', report.meta.scopeLabel].map(csvCell).join(','));
  lines.push(['Date Range', report.meta.dateRangeLabel].map(csvCell).join(','));
  lines.push(['Generated At', new Date(report.meta.generatedAt).toLocaleString()].map(csvCell).join(','));
  lines.push('');
  lines.push(['Summary KPI', 'Value'].map(csvCell).join(','));
  lines.push(['Total Trips', report.kpis.totalTrips].map(csvCell).join(','));
  lines.push(['Completed Trips', report.kpis.completedTrips].map(csvCell).join(','));
  lines.push(['Active / Booked Trips', report.kpis.activeTrips].map(csvCell).join(','));
  lines.push(['Awaiting Approval', report.kpis.requestedTrips].map(csvCell).join(','));
  lines.push(['Cancelled Trips', report.kpis.cancelledTrips].map(csvCell).join(','));
  lines.push(['Rejected Trips', report.kpis.rejectedTrips].map(csvCell).join(','));
  lines.push(['Total Distance (km)', report.kpis.totalKm].map(csvCell).join(','));
  lines.push(['Average Distance (km)', report.kpis.avgKm].map(csvCell).join(','));
  lines.push(['Total Booked Hours', report.kpis.totalBookedHours].map(csvCell).join(','));
  lines.push(['Completion Rate (%)', `${report.kpis.completionRate}%`].map(csvCell).join(','));
  lines.push(['Passengers Served', report.kpis.totalPassengers].map(csvCell).join(','));
  lines.push('');

  const headers = [
    'Trip ID',
    'Trip Code',
    'Status',
    'Vehicle Plate',
    'Vehicle Model',
    'Driver',
    'Requested By',
    'Department',
    'Cost Centre',
    'Purpose',
    'Start / Pickup Time',
    'Expected End Time',
    'Duration Label',
    'Duration (hrs)',
    'Pickup Location',
    'Destinations (In Order)',
    'Stops Checked Off',
    'Planned Distance (km)',
    'Opening Odometer',
    'Closing Odometer',
    'GPS Distance (km)',
    'Reconciliation Flag',
    'Passengers',
    'Cargo',
    'Completed At',
  ];
  lines.push(headers.map(csvCell).join(','));

  for (const t of report.trips) {
    lines.push(
      [
        t.id,
        t.tripCode,
        t.status.replace('_', ' '),
        t.vehiclePlate,
        t.vehicleName,
        t.driverName,
        t.requestedBy,
        t.department,
        t.costCentre,
        t.purpose,
        new Date(t.startAt).toLocaleString(),
        new Date(t.expectedEndAt).toLocaleString(),
        t.durationLabel,
        t.durationHours,
        t.origin,
        t.stops.join(' -> '),
        `${Math.min(t.done, t.stopCount + 1)} / ${t.stopCount + 1}`,
        t.totalKm.toFixed(2),
        t.openingOdometer ?? '',
        t.closingOdometer ?? '',
        t.gpsDistanceKm.toFixed(2),
        t.reconciliationFlag,
        t.passengers.join('; '),
        t.cargo,
        t.completedAt ? new Date(t.completedAt).toLocaleString() : '',
      ]
        .map(csvCell)
        .join(','),
    );
  }

  return '\uFEFF' + lines.join('\r\n');
}

// ---------- 5 Critical Management Reports (Spec §10) ----------
export type ManagementReportType =
  | 'utilisation'
  | 'cost'
  | 'driver_performance'
  | 'compliance'
  | 'trip_efficiency';

export interface ManagementReport {
  type: ManagementReportType;
  title: string;
  subtitle: string;
  company: string;
  generatedAt: string;
  kpis: { label: string; value: string }[];
  chartTitle: string;
  chartUnit: string;
  chartData: { name: string; value: number; secondary?: number }[];
  columns: string[];
  rows: (string | number)[][];
}

export function buildManagementReport(
  state: AppState,
  company: string,
  type: ManagementReportType,
): ManagementReport {
  const generatedAt = new Date().toISOString();

  if (type === 'utilisation') {
    const activeVehicles = state.vehicles.filter((v) => v.availability !== 'Retired');
    const totalTrips = state.trips.length;
    const totalHours = state.trips.reduce((s, t) => s + tripWindowMs(t).durationHours, 0);
    const totalKm = state.trips.reduce((s, t) => s + Number(t.totalKm || 0), 0);

    const rows = state.vehicles.map((v) => {
      const vt = state.trips.filter((t) => t.vehicleId === v.id);
      const km = vt.reduce((s, t) => s + Number(t.totalKm || 0), 0);
      const hrs = vt.reduce((s, t) => s + tripWindowMs(t).durationHours, 0);
      const activeOrDone = vt.filter((t) => ['completed', 'in_progress', 'booked'].includes(t.status)).length;
      const utilPct = Math.min(100, Math.round((hrs / Math.max(1, 240)) * 100));
      return [
        v.fleetId || `FLT-${v.id}`,
        v.plate,
        `${v.name || v.category || 'Vehicle'} (${v.region || 'Lagos'})`,
        v.availability || 'Available',
        vt.length,
        activeOrDone,
        Number(km.toFixed(1)),
        Number(hrs.toFixed(1)),
        `${utilPct}%`,
      ];
    });

    const usedCount = state.vehicles.filter((v) =>
      state.trips.some((t) => t.vehicleId === v.id && ['completed', 'in_progress', 'booked'].includes(t.status)),
    ).length;

    return {
      type,
      title: 'Fleet Utilisation Report',
      subtitle: 'Vehicle allocation, mileage, booked hours, and idle pool identification.',
      company,
      generatedAt,
      kpis: [
        { label: 'Active Fleet', value: String(activeVehicles.length) },
        { label: 'Fleet Utilised', value: `${Math.round((usedCount / Math.max(1, activeVehicles.length)) * 100)}%` },
        { label: 'Total Trips', value: String(totalTrips) },
        { label: 'Total Distance', value: `${totalKm.toFixed(1)} km` },
        { label: 'Booked Hours', value: `${totalHours.toFixed(1)} h` },
      ],
      chartTitle: 'Distance Covered per Vehicle (km)',
      chartUnit: 'km',
      chartData: state.vehicles.map((v) => ({
        name: v.plate,
        value: Number(state.trips.filter((t) => t.vehicleId === v.id).reduce((s, t) => s + Number(t.totalKm || 0), 0).toFixed(1)),
        secondary: state.trips.filter((t) => t.vehicleId === v.id).length,
      })),
      columns: ['Fleet ID', 'Plate', 'Vehicle / Region', 'Status', 'Total Trips', 'Active/Done', 'Distance (km)', 'Hours', 'Utilisation (vs 240h)'],
      rows,
    };
  }

  if (type === 'cost') {
    const fuelTotal = state.fuelLogs.reduce((s, f) => s + Number(f.totalAmount || 0), 0);
    const mntTotal = state.maintenance.reduce((s, m) => s + Number(m.cost || 0), 0);
    const hireTotal = state.hires.filter((h) => h.status !== 'rejected').reduce((s, h) => s + Number(h.totalCost || 0), 0);
    const grandTotal = fuelTotal + mntTotal + hireTotal;
    const totalKm = state.trips.reduce((s, t) => s + Number(t.totalKm || 0), 0);
    const fuelEnriched = computeFuelEfficiency(state);

    const rows = state.vehicles.map((v) => {
      const f = state.fuelLogs.filter((x) => x.vehicleId === v.id).reduce((s, x) => s + x.totalAmount, 0);
      const m = state.maintenance.filter((x) => x.vehicleId === v.id).reduce((s, x) => s + x.cost, 0);
      const km = state.trips.filter((t) => t.vehicleId === v.id).reduce((s, t) => s + Number(t.totalKm || 0), 0);
      const tot = f + m;
      const cpk = km > 0 ? Number((tot / km).toFixed(1)) : 0;
      const avgEff = fuelEnriched.filter((x) => x.vehicleId === v.id && x.kmPerLitre !== null);
      const eff = avgEff.length
        ? (avgEff.reduce((s, x) => s + (x.kmPerLitre || 0), 0) / avgEff.length).toFixed(1)
        : String(v.avgKmPerLitre || '—');
      return [
        v.plate,
        v.department || 'Administration',
        `₦${f.toLocaleString()}`,
        `₦${m.toLocaleString()}`,
        `₦${tot.toLocaleString()}`,
        Number(km.toFixed(1)),
        km > 0 ? `₦${cpk.toLocaleString()}` : '—',
        `${eff} km/L`,
      ];
    });

    return {
      type,
      title: 'Transport Cost Report',
      subtitle: 'Operating cost across fuel, preventive maintenance, external vehicle hire, and cost per kilometre.',
      company,
      generatedAt,
      kpis: [
        { label: 'Total Operating Cost', value: `₦${grandTotal.toLocaleString()}` },
        { label: 'Fuel Spend', value: `₦${fuelTotal.toLocaleString()}` },
        { label: 'Maintenance Spend', value: `₦${mntTotal.toLocaleString()}` },
        { label: 'External Hire', value: `₦${hireTotal.toLocaleString()}` },
        { label: 'Cost per km', value: totalKm > 0 ? `₦${(grandTotal / totalKm).toFixed(1)}` : '—' },
      ],
      chartTitle: 'Operating Cost by Vehicle (₦)',
      chartUnit: '₦',
      chartData: state.vehicles.map((v) => ({
        name: v.plate,
        value:
          state.fuelLogs.filter((x) => x.vehicleId === v.id).reduce((s, x) => s + x.totalAmount, 0) +
          state.maintenance.filter((x) => x.vehicleId === v.id).reduce((s, x) => s + x.cost, 0),
      })),
      columns: ['Plate', 'Department', 'Fuel Spend', 'Maintenance', 'Total Cost', 'Trip km', 'Cost / km', 'Avg Efficiency'],
      rows,
    };
  }

  if (type === 'driver_performance') {
    const rows = state.drivers.map((d) => {
      const days = daysUntil(d.licenceExpiry);
      const licStatus = days === null ? 'Unknown' : days < 0 ? `Expired (${Math.abs(days)}d)` : days <= 30 ? `Due in ${days}d` : 'Valid';
      const overall = Math.round((d.punctualityScore + d.fuelEfficiencyScore + d.conductScore) / 3);
      return [
        d.staffId,
        d.name,
        d.licenceCategory,
        licStatus,
        d.availability,
        `${d.punctualityScore}%`,
        `${d.fuelEfficiencyScore}%`,
        `${d.conductScore}%`,
        `${d.accidentCount} / ${d.violationCount}`,
        `${overall}/100`,
      ];
    });

    const avgConduct = state.drivers.length
      ? Math.round(state.drivers.reduce((s, d) => s + d.conductScore, 0) / state.drivers.length)
      : 0;
    const avgPunct = state.drivers.length
      ? Math.round(state.drivers.reduce((s, d) => s + d.punctualityScore, 0) / state.drivers.length)
      : 0;
    const totalAcc = state.drivers.reduce((s, d) => s + d.accidentCount, 0);
    const licAlerts = state.drivers.filter((d) => {
      const x = daysUntil(d.licenceExpiry);
      return x !== null && x <= 30;
    }).length;

    return {
      type,
      title: 'Driver Performance Report',
      subtitle: 'Availability, punctuality, fuel efficiency, conduct ratings, safety history, and licence validity.',
      company,
      generatedAt,
      kpis: [
        { label: 'Total Drivers', value: String(state.drivers.length) },
        { label: 'Avg Punctuality', value: `${avgPunct}%` },
        { label: 'Avg Conduct', value: `${avgConduct}%` },
        { label: 'Recorded Accidents', value: String(totalAcc) },
        { label: 'Licence Alerts (≤30d)', value: String(licAlerts) },
      ],
      chartTitle: 'Composite Driver Score (0–100)',
      chartUnit: 'pts',
      chartData: state.drivers.map((d) => ({
        name: d.name.split(' ')[0] || d.staffId,
        value: Math.round((d.punctualityScore + d.fuelEfficiencyScore + d.conductScore) / 3),
      })),
      columns: ['Staff ID', 'Driver', 'Licence Cat', 'Licence Status', 'Availability', 'Punctuality', 'Fuel Eff.', 'Conduct', 'Acc / Viol', 'Overall'],
      rows,
    };
  }

  if (type === 'compliance') {
    let valid = 0;
    let expiring = 0;
    let expired = 0;

    const rows = state.documents.map((doc) => {
      const v = state.vehicles.find((x) => x.id === doc.vehicleId);
      const c = getDocumentCompliance(doc);
      if (c.status === 'expired') expired++;
      else if (c.reminder) expiring++;
      else valid++;
      return [
        v?.plate || `#${doc.vehicleId}`,
        doc.docType,
        doc.docNumber,
        doc.issuer,
        doc.expiryDate,
        doc.mandatory ? 'Yes' : 'No',
        c.status === 'expired' ? `EXPIRED (${Math.abs(c.daysLeft || 0)}d)` : c.reminder || 'Valid',
      ];
    });

    const openHolds = state.maintenance.filter((m) => m.criticalDefect && !m.cleared).length;

    return {
      type,
      title: 'Vehicle Compliance Report',
      subtitle: 'Statutory document validity, 60/30/14/7-day renewal countdowns, and active maintenance holds.',
      company,
      generatedAt,
      kpis: [
        { label: 'Total Documents', value: String(state.documents.length) },
        { label: 'Valid', value: String(valid) },
        { label: 'Expiring (≤60d)', value: String(expiring) },
        { label: 'Expired (Blocked)', value: String(expired) },
        { label: 'Active Defect Holds', value: String(openHolds) },
      ],
      chartTitle: 'Compliance Document Status',
      chartUnit: 'docs',
      chartData: [
        { name: 'Valid', value: valid },
        { name: 'Expiring Soon', value: expiring },
        { name: 'Expired', value: expired },
        { name: 'Defect Holds', value: openHolds },
      ],
      columns: ['Vehicle', 'Document Type', 'Doc Number', 'Issuer', 'Expiry Date', 'Mandatory', 'Compliance Status'],
      rows,
    };
  }

  // trip_efficiency
  let flagged = 0;
  let totalPlanned = 0;
  let totalActualOdo = 0;
  let totalGps = 0;

  const rows = state.trips.slice(-100).reverse().map((t) => {
    const v = state.vehicles.find((x) => x.id === t.vehicleId);
    const planned = Number(t.totalKm || 0);
    const odoDiff =
      typeof t.openingOdometer === 'number' && typeof t.closingOdometer === 'number'
        ? Number((t.closingOdometer - t.openingOdometer).toFixed(1))
        : null;
    const gps = typeof t.gpsDistanceKm === 'number' ? t.gpsDistanceKm : computeTripGpsKm(t);
    totalPlanned += planned;
    if (odoDiff !== null && odoDiff > 0) totalActualOdo += odoDiff;
    totalGps += gps;
    if (t.reconciliationFlag) flagged++;
    return [
      t.tripCode || `#${t.id}`,
      v?.plate || 'Removed',
      t.status.replace('_', ' '),
      t.department || '—',
      planned.toFixed(1),
      odoDiff !== null ? odoDiff.toFixed(1) : '—',
      gps.toFixed(1),
      t.reconciliationFlag || 'OK',
    ];
  });

  const turnaroundSamples = state.trips
    .filter((t) => t.startedAt && t.startedAt >= t.createdAt)
    .map((t) => (t.startedAt! - t.createdAt) / 60e3);
  const avgTurn = turnaroundSamples.length
    ? Math.round(turnaroundSamples.reduce((a, b) => a + b, 0) / turnaroundSamples.length)
    : 0;

  return {
    type: 'trip_efficiency',
    title: 'Trip Efficiency & Reconciliation Report',
    subtitle: 'Planned route vs odometer vs GPS distance tracking, approval turnaround, and mileage exceptions.',
    company,
    generatedAt,
    kpis: [
      { label: 'Trips Analysed', value: String(state.trips.length) },
      { label: 'Planned Distance', value: `${totalPlanned.toFixed(1)} km` },
      { label: 'Odometer Logged', value: `${totalActualOdo.toFixed(1)} km` },
      { label: 'GPS Tracked', value: `${totalGps.toFixed(1)} km` },
      { label: 'Exceptions / Turnaround', value: `${flagged} flags · ${avgTurn}m` },
    ],
    chartTitle: 'Distance Comparison (km)',
    chartUnit: 'km',
    chartData: [
      { name: 'Planned Route', value: Number(totalPlanned.toFixed(1)) },
      { name: 'Odometer Logged', value: Number(totalActualOdo.toFixed(1)) },
      { name: 'GPS Tracked', value: Number(totalGps.toFixed(1)) },
    ],
    columns: ['Trip Code', 'Vehicle', 'Status', 'Department', 'Planned km', 'Odometer km', 'GPS km', 'Reconciliation'],
    rows,
  };
}

export function managementReportToCsv(report: ManagementReport): string {
  const lines: string[] = [];
  lines.push([report.company, report.title].map(csvCell).join(','));
  lines.push([report.subtitle].map(csvCell).join(','));
  lines.push(['Generated At', new Date(report.generatedAt).toLocaleString()].map(csvCell).join(','));
  lines.push('');
  lines.push(['KPI', 'Value'].map(csvCell).join(','));
  for (const k of report.kpis) {
    lines.push([k.label, k.value].map(csvCell).join(','));
  }
  lines.push('');
  lines.push(report.columns.map(csvCell).join(','));
  for (const row of report.rows) {
    lines.push(row.map(csvCell).join(','));
  }
  return '\uFEFF' + lines.join('\r\n');
}

