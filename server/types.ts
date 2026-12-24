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

export type VehicleCategory = 'Sedan' | 'SUV' | 'Bus' | 'Van' | 'Truck' | 'Pickup';
export type VehicleOwnership = 'owned' | 'leased' | 'hired';
export type VehicleAvailability =
  | 'Available'
  | 'Assigned'
  | 'On Trip'
  | 'Under Maintenance'
  | 'Grounded'
  | 'Retired';

export interface VehicleRecord {
  id: number;
  plate: string;
  pin: string;
  seats: number;
  name: string;
  driverName: string;
  driverPhone: string;
  demo?: boolean;
  location: VehicleLocation | null;
  stoppedSince?: number | null;
  lastPlace?: string | null;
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
}

export type TripStatus = 'requested' | 'booked' | 'in_progress' | 'completed' | 'cancelled' | 'rejected';

export type DurationPreset = '2h' | '6h' | '1d' | '3d' | '7d' | 'custom';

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

export interface RouteCache {
  done: number;
  from: { lat: number; lng: number };
  time: number;
  km: number;
  min: number;
  nextKm: number;
  line: [number, number][];
  estimated: boolean;
}

export interface TripRecord {
  id: number;
  tripCode?: string;
  vehicleId: number;
  driverId?: number;
  origin: GeoPoint;
  destination: GeoPoint;
  stops?: GeoPoint[];
  done?: number;
  passengers: string[];
  cargo: string;
  when: string;
  durationPreset?: DurationPreset;
  durationHours?: number;
  expectedEndAt?: string;
  userId?: number | null;
  requestedBy?: string;
  totalKm: number;
  status: TripStatus;
  createdAt: number;
  startedAt?: number;
  completedAt?: number;
  path: [number, number, number][];
  cache?: RouteCache;
  // Enterprise Module 5, 7, 8, 9, 12 fields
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
  approvedRouteId?: number;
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

export interface UserRecord {
  id: number;
  type: 'user' | 'admin';
  name: string;
  username: string;
  salt: string;
  hash: string;
  // Enterprise Module 6 & 7 fields
  staffId?: string;
  department?: string;
  region?: string;
  phone?: string;
  email?: string;
  jobTitle?: string;
  active?: boolean;
  createdAt?: number;
  lastLoginAt?: number;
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
  policyAcceptedAt?: number;
}

export interface AdminRecord {
  id: number;
  name: string;
  username: string;
  salt: string;
  hash: string;
  isPrimary?: boolean;
  staffId: string;
  department: string;
  region: string;
  phone: string;
  email: string;
  jobTitle: string;
  active: boolean;
  createdAt: number;
  lastLoginAt?: number;
  policyAcceptedAt?: number;
  promotedFromOfficial?: boolean;
}

// Module 2: Driver Management
export interface DriverRecord {
  id: number;
  name: string;
  staffId: string;
  phone: string;
  employment: 'permanent' | 'contract' | 'outsourced';
  licenceNumber: string;
  licenceCategory: 'A' | 'B' | 'C' | 'D' | 'E';
  licenceExpiry: string;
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
  policyAcceptedAt?: number;
  email?: string;
  address?: string;
  emergencyContact?: string;
  notes?: string;
  lastLoginAt?: number;
}

// Module 3: Approved Routes & Travel Zones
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

// Module 4: Vehicle Documentation & Compliance
export type VehicleDocType =
  | 'Registration Certificate'
  | 'Vehicle Licence'
  | 'Roadworthiness Certificate'
  | 'Insurance Policy'
  | 'Commercial Permit'
  | 'Inspection Record'
  | 'Ownership Document';

export interface VehicleDocumentRecord {
  id: number;
  vehicleId: number;
  docType: VehicleDocType;
  docNumber: string;
  issuer: string;
  issueDate: string;
  expiryDate: string;
  mandatory: boolean;
  fileName: string;
  notes: string;
}

// Module 7: Configurable Approval Rule (DoA)
export interface ApprovalRuleRecord {
  id: string;
  category: string;
  label: string;
  levels: string[];
  slaHours: number;
}

// Module 10: Fuel Log
export interface FuelLogRecord {
  id: number;
  vehicleId: number;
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
}

// Module 11: Preventive Maintenance
export interface MaintenanceRecord {
  id: number;
  vehicleId: number;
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

// Module 13: Incident, Accident & Security Management
export interface IncidentRecord {
  id: number;
  vehicleId: number;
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

// Module 14: Vendor & External Hire Management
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
}

// Audit Trail & Policy Acceptance
export interface AuditLogRecord {
  id: number;
  at: number;
  actor: string;
  role: string;
  action: string;
  module: string;
  detail: string;
}

export interface AppState {
  vehicles: VehicleRecord[];
  trips: TripRecord[];
  users: UserRecord[];
  admins: AdminRecord[];
  drivers: DriverRecord[];
  routes: ApprovedRouteRecord[];
  documents: VehicleDocumentRecord[];
  approvalRules: ApprovalRuleRecord[];
  fuelLogs: FuelLogRecord[];
  maintenance: MaintenanceRecord[];
  incidents: IncidentRecord[];
  vendors: VendorRecord[];
  hires: HireRequestRecord[];
  auditLogs: AuditLogRecord[];
  adminPolicyAcceptedAt?: number;
  nextId: number;
}
