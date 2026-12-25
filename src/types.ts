export type Role = 'admin' | 'user' | 'driver';
export type VehicleStatus = 'moving' | 'booked' | 'free';
export type TripStatus = 'requested' | 'booked' | 'in_progress' | 'completed' | 'cancelled' | 'rejected';
export type DurationPreset = '2h' | '6h' | '1d' | '3d' | '7d' | 'custom';
export type VehicleCategory = 'Sedan' | 'SUV' | 'Bus' | 'Van' | 'Truck' | 'Pickup';
export type VehicleOwnership = 'owned' | 'leased' | 'hired';
export type VehicleAvailability =
  | 'Available'
  | 'Assigned'
  | 'On Trip'
  | 'Under Maintenance'
  | 'Grounded'
  | 'Retired';

export interface GeoPoint {
  name: string;
  lat: number;
  lng: number;
}

export interface VehicleLocation {
  lat: number;
  lng: number;
  speed: number;
  at: number;
}

export interface ApprovalStep {
  level: string;
  status: 'pending' | 'approved' | 'rejected';
  by?: string;
  reason?: string;
  at?: number;
}

export interface DispatchChecklist {
  tripCode: string;
  dispatchedAt: number;
  dispatchedBy: string;
  openingOdometer: number;
  fuelLevelPct: number;
  regConfirmed: boolean;
  exteriorOk: boolean;
  interiorOk: boolean;
  tyresBrakesLightsOk: boolean;
  spareAndSafetyOk: boolean;
  damageNotes: string;
  driverAcknowledged: boolean;
  driverName: string;
}

export interface ReturnRecord {
  returnedAt: number;
  closingOdometer: number;
  fuelLevelPct: number;
  condition: 'Good' | 'Minor Issue' | 'Needs Maintenance' | 'Damaged';
  issueNotes: string;
  extraExpenses: number;
  driverConfirmed: boolean;
  verifiedBy?: string;
  verifiedAt?: number;
  discrepancyFlag?: boolean;
  discrepancyReason?: string;
}

export interface Trip {
  id: number;
  tripCode?: string;
  vehicleId: number;
  origin: GeoPoint;
  destination: GeoPoint;
  stops: GeoPoint[];
  done: number;
  passengers: string[];
  cargo: string;
  when: string;
  startAtIso: string;
  expectedEndAt: string;
  durationHours: number;
  durationPreset: DurationPreset;
  durationLabel: string;
  userId?: number | null;
  requestedBy?: string;
  mine?: boolean;
  totalKm: number;
  status: TripStatus;
  createdAt: number;
  startedAt?: number;
  completedAt?: number;
  remainingKm?: number;
  nextKm?: number;
  etaMin?: number;
  percent?: number;
  line?: [number, number][];
  estimated?: boolean;
  // Enterprise fields
  staffId?: string;
  department?: string;
  purpose?: string;
  justification?: string;
  vehicleCategory?: VehicleCategory | '';
  tripScope?: 'intra-state' | 'inter-state';
  costCentre?: string;
  specialRequirements?: string;
  emergencyPriority?: 'normal' | 'network_emergency';
  estimatedCost?: number;
  shareable?: boolean;
  approvalCategory?: string;
  approvals?: ApprovalStep[];
  decisionReason?: string;
  dispatchChecklist?: DispatchChecklist;
  returnRecord?: ReturnRecord;
  openingOdometer?: number;
  closingOdometer?: number;
  gpsDistanceKm?: number;
  reconciliationFlag?: string;
  driverRating?: DriverRating;
}

export interface DriverRating {
  stars: number;
  punctuality: number;
  conduct: number;
  comment: string;
  ratedBy: string;
  ratedAt: number;
}

export interface VehicleReadiness {
  ready: boolean;
  blockers: string[];
  warnings: string[];
  driverName?: string;
}

export interface Vehicle {
  id: number;
  plate: string;
  name: string;
  seats: number;
  driverName: string;
  driverPhone: string;
  demo?: boolean;
  location: VehicleLocation | null;
  place: string | null;
  status: VehicleStatus;
  hasSignal: boolean;
  alerts: string[];
  trip: Trip | null;
  // Enterprise Module 1 fields
  fleetId?: string;
  make?: string;
  model?: string;
  year?: number;
  category?: VehicleCategory;
  ownership?: VehicleOwnership;
  branch?: string;
  region?: string;
  department?: string;
  availability?: VehicleAvailability;
  acquisitionCost?: number;
  leaseCost?: number;
  residualValue?: number;
  currentOdometer?: number;
  fuelType?: 'Petrol' | 'Diesel' | 'Hybrid' | 'Electric';
  tankLitres?: number;
  avgKmPerLitre?: number;
  readiness?: VehicleReadiness;
}

export interface OfficialUser {
  id: number;
  name: string;
  username: string;
  type: 'user';
  self: boolean;
  staffId?: string;
  department?: string;
  region?: string;
  phone?: string;
  email?: string;
  jobTitle?: string;
  active?: boolean;
  createdAt?: number | null;
  lastLoginAt?: number | null;
  userCategory?:
    | 'Board & Executive'
    | 'Senior Management'
    | 'Regional & Zonal Head'
    | 'Departmental Head'
    | 'Field Operations'
    | 'Sales & Distribution'
    | 'Technical Teams'
    | 'Other Employees';
  enterpriseRole?:
    | 'Employee / Requester'
    | 'Department Head'
    | 'Regional Head'
    | 'Fleet Manager'
    | 'Transport Officer'
    | 'Finance'
    | 'Procurement'
    | 'Security'
    | 'Executive Management'
    | 'Internal Audit';
  sponsoredContractor?: boolean;
  policyAcceptedAt?: number | null;
}

export interface AdminAccount {
  id: number;
  name: string;
  username: string;
  isPrimary: boolean;
  self: boolean;
  staffId: string;
  department: string;
  region: string;
  phone: string;
  email: string;
  jobTitle: string;
  active: boolean;
  createdAt: number | null;
  lastLoginAt: number | null;
  policyAcceptedAt: number | null;
  promotedFromOfficial?: boolean;
}

export interface ProfileData {
  role: Role;
  canEdit: boolean;
  canEditFull?: boolean;
  isPrimary?: boolean;
  id: number;
  name: string;
  username?: string;
  staffId: string;
  department?: string;
  region?: string;
  phone: string;
  email: string;
  jobTitle?: string;
  active?: boolean;
  createdAt?: number | null;
  lastLoginAt?: number | null;
  policyAcceptedAt?: number | null;
  // Official-specific
  userCategory?: string;
  enterpriseRole?: string;
  sponsoredContractor?: boolean;
  // Driver-specific
  plate?: string;
  vehicleName?: string;
  seats?: number;
  employment?: string;
  licenceNumber?: string;
  licenceCategory?: string;
  licenceExpiry?: string;
  yearsExperience?: number;
  certified?: boolean;
  defensiveTrainingDate?: string;
  availability?: string;
  punctualityScore?: number;
  fuelEfficiencyScore?: number;
  conductScore?: number;
  accidentCount?: number;
  violationCount?: number;
  address?: string;
  emergencyContact?: string;
  notes?: string;
}

export interface FleetData {
  role: 'admin' | 'user';
  name: string;
  pendingCount: number;
  vehicles: Vehicle[];
  trips: Trip[];
  users: OfficialUser[];
  admins?: AdminAccount[];
}

export interface DriverData {
  id: number;
  plate: string;
  name: string;
  driverName: string;
  seats: number;
  currentOdometer?: number;
  policyAcceptedAt?: number | null;
  trips: Trip[];
  history: Trip[];
}

export interface ConflictInfo {
  tripId: number;
  status: TripStatus;
  startAt: string;
  endAt: string;
  durationLabel: string;
  requestedBy: string;
}

export interface AlternativeVehicle {
  id: number;
  plate: string;
  name: string;
  seats: number;
  driverName?: string;
  km: number | null;
}

export interface AvailabilityResult {
  ready: boolean;
  busyMap: Record<number, ConflictInfo>;
  selectedConflict: ConflictInfo | null;
  alternatives: AlternativeVehicle[];
}

export interface ReportData {
  meta: {
    company: string;
    scope: 'company' | 'official' | 'vehicle';
    scopeLabel: string;
    dateRangeLabel: string;
    generatedAt: string;
  };
  kpis: {
    totalTrips: number;
    completedTrips: number;
    cancelledTrips: number;
    rejectedTrips: number;
    activeTrips: number;
    requestedTrips: number;
    totalKm: number;
    avgKm: number;
    totalBookedHours: number;
    completionRate: number;
    totalPassengers: number;
    totalStopsCompleted: number;
  };
  series: { label: string; sortKey: string; trips: number; km: number; hours: number }[];
  statusBreakdown: { name: string; value: number; color: string }[];
  entityBreakdown: { name: string; trips: number; km: number; hours: number; completed: number }[];
  durationBreakdown: { name: string; value: number }[];
  trips: {
    id: number;
    tripCode?: string;
    status: TripStatus;
    vehiclePlate: string;
    vehicleName: string;
    driverName: string;
    requestedBy: string;
    department?: string;
    costCentre?: string;
    purpose?: string;
    origin: string;
    stops: string[];
    stopCount: number;
    done: number;
    passengers: string[];
    cargo: string;
    startAt: string;
    expectedEndAt: string;
    durationHours: number;
    durationLabel: string;
    totalKm: number;
    openingOdometer?: number | null;
    closingOdometer?: number | null;
    gpsDistanceKm?: number;
    reconciliationFlag?: string;
    startedAt: string | null;
    completedAt: string | null;
    createdAt: string;
  }[];
}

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

export interface StopDraft {
  id: string;
  query: string;
  detail: string;
  place: GeoPoint | null;
}

export interface BookDraft {
  origin: StopDraft;
  stops: StopDraft[];
  passengersText: string;
  cargo: string;
  when: string;
  durationPreset: DurationPreset;
  customDurationValue: string;
  customDurationUnit: 'hours' | 'days';
  expectedEndOverride: string;
  vehicleId: string;
  // Enterprise booking details
  staffId?: string;
  department?: string;
  purpose?: string;
  justification?: string;
  vehicleCategory?: VehicleCategory | '';
  tripScope?: 'intra-state' | 'inter-state';
  costCentre?: string;
  specialRequirements?: string;
  emergencyPriority?: 'normal' | 'network_emergency';
  shareable?: boolean;
}

export type DashboardTab =
  | 'fleet'
  | 'book'
  | 'requests'
  | 'active'
  | 'dispatch'
  | 'trips'
  | 'executive'
  | 'drivers'
  | 'routes'
  | 'mileage'
  | 'fuel'
  | 'maintenance'
  | 'compliance'
  | 'incidents'
  | 'vendors'
  | 'reports'
  | 'policy'
  | 'audit'
  | 'profile'
  | 'manage'
  | 'add';

export interface SessionInfo {
  role: Role;
  name: string;
  username?: string;
  staffId?: string;
  isPrimary?: boolean;
  plate?: string;
  userId?: number | null;
  vehicleId?: number;
  policyAcceptedAt?: number | null;
}

// ---------- Enterprise Module Client Types ----------
export interface IntelligenceAlert {
  id: string;
  severity: 'critical' | 'warning' | 'info' | 'opportunity';
  category: 'Compliance' | 'Maintenance' | 'Fuel' | 'Safety' | 'Consolidation' | 'Utilisation' | 'Cost' | 'Mileage';
  title: string;
  detail: string;
  vehicleId?: number;
}

export interface EnterpriseDashboardData {
  kpis: {
    totalVehicles: number;
    availableVehicles: number;
    onTripVehicles: number;
    maintenanceVehicles: number;
    fleetUtilisation: number;
    qualifiedDriversAvailable: number;
    totalDrivers: number;
    pendingApprovals: number;
    totalTrips: number;
    totalKm: number;
    fuelSpend: number;
    maintenanceSpend: number;
    hireSpend: number;
    totalOperatingCost: number;
    costPerKm: number;
    avgTurnaroundMin: number;
    validDocs: number;
    expiringDocs: number;
    expiredDocs: number;
    openIncidents: number;
    exceptionsCount: number;
  };
  alerts: IntelligenceAlert[];
  regionalBreakdown: { region: string; vehicles: number; trips: number; available: number }[];
}

export interface DriverRecord {
  id: number;
  name: string;
  staffId: string;
  phone: string;
  employment: 'permanent' | 'contract' | 'outsourced';
  licenceNumber: string;
  licenceCategory: 'A' | 'B' | 'C' | 'D' | 'E';
  licenceExpiry: string;
  licenceDaysLeft?: number | null;
  yearsExperience: number;
  permittedCategories: VehicleCategory[];
  certified: boolean;
  defensiveTrainingDate: string;
  accidentCount: number;
  violationCount: number;
  availability: 'Available' | 'Assigned' | 'On Leave' | 'Off Duty';
  punctualityScore: number;
  fuelEfficiencyScore: number;
  conductScore: number;
  assignedVehicleId: number | null;
  email?: string;
  address?: string;
  emergencyContact?: string;
  notes?: string;
  lastLoginAt?: number | null;
}

export interface ApprovedRouteRecord {
  id: number;
  name: string;
  zoneType: 'office' | 'customer' | 'network' | 'vendor' | 'interstate' | 'restricted';
  state: string;
  region: string;
  originName: string;
  destinationName: string;
  plannedKm: number;
  estMinutes: number;
  restricted: boolean;
  checkInRequired: boolean;
  permittedFunctions: string[];
  notes: string;
}

export interface VehicleDocumentRecord {
  id: number;
  vehicleId: number;
  vehiclePlate?: string;
  docType:
    | 'Registration Certificate'
    | 'Vehicle Licence'
    | 'Roadworthiness Certificate'
    | 'Insurance Policy'
    | 'Commercial Permit'
    | 'Inspection Record'
    | 'Ownership Document';
  docNumber: string;
  issuer: string;
  issueDate: string;
  expiryDate: string;
  mandatory: boolean;
  fileName: string;
  notes: string;
  status?: 'valid' | 'expired' | 'expiring_7' | 'expiring_14' | 'expiring_30' | 'expiring_60';
  daysLeft?: number | null;
  reminder?: string | null;
}

export interface ApprovalRuleRecord {
  id: string;
  category: string;
  label: string;
  levels: string[];
  slaHours: number;
}

export interface FuelLogRecord {
  id: number;
  vehicleId: number;
  vehiclePlate?: string;
  driverName: string;
  tripId: number | null;
  date: string;
  litres: number;
  unitPrice: number;
  totalAmount: number;
  station: string;
  odometer: number;
  cardRef: string;
  notes: string;
  distanceSincePrev?: number | null;
  kmPerLitre?: number | null;
  costPerKm?: number | null;
  anomaly?: string | null;
}

export interface MaintenanceRecord {
  id: number;
  vehicleId: number;
  vehiclePlate?: string;
  currentVehicleOdo?: number;
  serviceType: 'Routine Service' | 'Tyre Replacement' | 'Brake Service' | 'Battery' | 'Engine / Transmission' | 'Accident Repair' | 'Safety Inspection';
  serviceDate: string;
  currentOdometer: number;
  nextServiceOdometer: number;
  nextServiceDate: string;
  engineStatus: 'Good' | 'Fair' | 'Critical';
  tyreStatus: 'Good' | 'Fair' | 'Critical';
  batteryStatus: 'Good' | 'Fair' | 'Critical';
  brakeStatus: 'Good' | 'Fair' | 'Critical';
  criticalDefect: boolean;
  cleared: boolean;
  cost: number;
  workshop: string;
  notes: string;
}

export interface IncidentRecord {
  id: number;
  vehicleId: number;
  vehiclePlate?: string;
  tripId: number | null;
  driverName: string;
  type:
    | 'Road Accident'
    | 'Vehicle Breakdown'
    | 'Theft / Attempted Theft'
    | 'Security Threat'
    | 'Traffic Violation'
    | 'Passenger Safety'
    | 'Vehicle Damage';
  severity: 'low' | 'medium' | 'high' | 'critical';
  location: string;
  occurredAt: string;
  description: string;
  evidenceNotes: string;
  status: 'open' | 'investigating' | 'resolved';
  resolutionNotes: string;
  reportedBy: string;
  reportedAt: number;
}

export interface VendorRecord {
  id: number;
  name: string;
  contactName: string;
  phone: string;
  categories: VehicleCategory[];
  dailyRate: number;
  contractExpiry: string;
  compliant: boolean;
  slaScore: number;
  notes: string;
}

export interface HireRequestRecord {
  id: number;
  vendorId: number;
  vendorName?: string;
  department: string;
  vehicleCategory: VehicleCategory;
  days: number;
  startDate: string;
  agreedRate: number;
  totalCost: number;
  invoiceRef: string;
  purpose: string;
  status: 'requested' | 'approved' | 'rejected' | 'completed';
  requestedBy: string;
  createdAt: number;
  duplicateInvoice?: boolean;
}

export interface MileageRow {
  id: number;
  tripCode: string;
  vehiclePlate: string;
  driverName: string;
  status: TripStatus;
  department: string;
  openingOdometer: number | null;
  closingOdometer: number | null;
  plannedKm: number;
  odometerKm: number | null;
  gpsKm: number;
  varianceKm: number | null;
  reconciliationFlag: string;
  when: string;
}

export interface PolicyResponse {
  items: { area: string; rule: string }[];
  acceptedAt: number | null;
  company: string;
}

export interface AuditLogRecord {
  id: number;
  at: number;
  actor: string;
  role: string;
  action: string;
  module: string;
  detail: string;
}

