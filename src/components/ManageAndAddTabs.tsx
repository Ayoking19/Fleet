import React, { useState } from 'react';
import { Trash2, UserPlus, Car, PlayCircle, Eraser, ShieldCheck, Pencil, X } from 'lucide-react';
import type { OfficialUser, Vehicle, VehicleAvailability, VehicleCategory, VehicleOwnership } from '../types.ts';
import type { StoredDraft } from '../lib/draft.ts';

const USER_CATEGORIES: NonNullable<OfficialUser['userCategory']>[] = [
  'Board & Executive',
  'Senior Management',
  'Regional & Zonal Head',
  'Departmental Head',
  'Field Operations',
  'Sales & Distribution',
  'Technical Teams',
  'Other Employees',
];

const ENTERPRISE_ROLES: NonNullable<OfficialUser['enterpriseRole']>[] = [
  'Employee / Requester',
  'Department Head',
  'Regional Head',
  'Fleet Manager',
  'Transport Officer',
  'Finance',
  'Procurement',
  'Security',
  'Executive Management',
  'Internal Audit',
];

interface ManageProps {
  subTab: 'officials' | 'vehicles';
  onSubTabChange: (sub: 'officials' | 'vehicles') => void;
  users: OfficialUser[];
  vehicles: Vehicle[];
  onRemoveUser: (id: number) => void;
  onRemoveVehicle: (id: number) => void;
  onUpdateVehicleStatus?: (id: number, availability: VehicleAvailability) => void;
  onEditUser?: (id: number, payload: Record<string, unknown>) => Promise<boolean>;
  onEditVehicle?: (id: number, payload: Record<string, unknown>) => Promise<boolean>;
  onStartDemo: () => void;
  onRemoveDemo: () => void;
}

export const ManageTab: React.FC<ManageProps> = ({
  subTab,
  onSubTabChange,
  users,
  vehicles,
  onRemoveUser,
  onRemoveVehicle,
  onUpdateVehicleStatus,
  onEditUser,
  onEditVehicle,
  onStartDemo,
  onRemoveDemo,
}) => {
  const [editingUser, setEditingUser] = useState<OfficialUser | null>(null);
  const [editingVehicle, setEditingVehicle] = useState<(Vehicle & { newPin?: string }) | null>(null);
  const editInputCls = 'w-full rounded-lg border border-[#cbd5e1] bg-white px-2.5 py-1.5 text-xs text-[#0f2238] outline-none focus:border-[#0f2238]';

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1">
        <button
          type="button"
          onClick={() => onSubTabChange('officials')}
          className={`rounded-lg py-2 text-xs font-semibold transition cursor-pointer ${
            subTab === 'officials' ? 'bg-[#f57c1f] text-white' : 'text-[#526072] hover:text-[#0f2238]'
          }`}
        >
          Officials ({users.length})
        </button>
        <button
          type="button"
          onClick={() => onSubTabChange('vehicles')}
          className={`rounded-lg py-2 text-xs font-semibold transition cursor-pointer ${
            subTab === 'vehicles' ? 'bg-[#f57c1f] text-white' : 'text-[#526072] hover:text-[#0f2238]'
          }`}
        >
          Vehicles ({vehicles.length})
        </button>
      </div>

      {subTab === 'officials' ? (
        <div className="space-y-2.5">
          {users.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[#cbd5e1] bg-white p-5 text-center text-xs text-[#526072]">
              No official accounts yet. Open the Add tab to create one.
            </p>
          ) : (
            users.map((u) => (
              <div
                key={u.id}
                className="flex items-start justify-between gap-3 rounded-xl border border-[#e2e8f0] bg-white px-4 py-3"
              >
                <div className="min-w-0 space-y-0.5">
                  <p className="text-sm font-semibold text-[#0f2238] truncate">{u.name}</p>
                  <p className="text-xs text-[#526072] font-mono-num">
                    {u.username} {u.staffId ? `· ${u.staffId}` : ''}
                  </p>
                  <p className="text-[11px] text-[#64748b]">
                    {u.userCategory || 'Other Employees'} · {u.enterpriseRole || 'Employee / Requester'}
                  </p>
                  <p className="text-[11px] text-[#64748b]">
                    {u.department || 'Operations'} · {u.region || 'Lagos Region'}
                    {u.sponsoredContractor ? ' · Sponsored Contractor' : ''}
                  </p>
                  <p className={`text-[11px] font-medium ${u.policyAcceptedAt ? 'text-[#15803d]' : 'text-[#b45309]'}`}>
                    {u.policyAcceptedAt ? 'Policy accepted' : 'Policy pending'}
                  </p>
                </div>
                <div className="flex flex-col gap-1 shrink-0">
                  {onEditUser && (
                    <button
                      type="button"
                      onClick={() => setEditingUser(u)}
                      className="inline-flex items-center justify-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-[#0f2238] hover:bg-slate-200 min-h-[30px] cursor-pointer"
                    >
                      <Pencil className="h-3 w-3" />
                      Edit
                    </button>
                  )}
                  {u.self ? (
                    <span className="text-xs text-[#526072] text-right">You</span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onRemoveUser(u.id)}
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-[#b91c1c] transition hover:bg-red-50 min-h-[30px] cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Remove
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
          <div className="rounded-xl border border-[#e2e8f0] bg-[#f8fafc] p-3 text-[11px] text-[#334155] space-y-1">
            <p className="flex items-center gap-1.5 font-semibold text-[#0f2238]">
              <ShieldCheck className="h-3.5 w-3.5 text-[#f57c1f]" />
              Authorised User Eligibility (Module 6)
            </p>
            <p>
              Board/Executives, Senior Management, Regional Heads, Departmental Heads, Field Operations, Sales, Technical Teams, and approved Employees may request fleet vehicles according to their assigned category. Third-party contractors require sponsorship.
            </p>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="divide-y divide-[#eef2f6] rounded-xl border border-[#e2e8f0] bg-white">
            {vehicles.length === 0 ? (
              <p className="p-5 text-center text-xs text-[#526072]">No vehicles registered yet.</p>
            ) : (
              vehicles.map((v) => (
                <div key={v.id} className="space-y-2 px-4 py-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-mono-num text-sm font-semibold text-[#0f2238]">
                        {v.plate}{' '}
                        <span className="font-sans font-normal text-[#526072]">{v.name}</span>
                      </p>
                      <p className="text-xs text-[#526072]">
                        {v.driverName || 'No driver set'} · {v.seats} seats · {v.category || 'Sedan'}
                        {v.demo ? ' · Demo' : ''}
                      </p>
                      <p className="text-[11px] text-[#64748b] font-mono-num">
                        {v.fleetId || `FLT-${v.id}`} · {v.region || 'Lagos Region'} · {(v.currentOdometer || 0).toLocaleString()} km
                      </p>
                    </div>
                    <div className="flex flex-col gap-1 shrink-0">
                      {onEditVehicle && (
                        <button
                          type="button"
                          onClick={() => setEditingVehicle({ ...v, newPin: '' })}
                          className="inline-flex items-center justify-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-[#0f2238] hover:bg-slate-200 min-h-[30px] cursor-pointer"
                        >
                          <Pencil className="h-3 w-3" />
                          Edit
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onRemoveVehicle(v.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-[#b91c1c] transition hover:bg-red-50 min-h-[30px] cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Remove
                      </button>
                    </div>
                  </div>
                  {onUpdateVehicleStatus && (
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] text-[#526072]">Lifecycle status:</span>
                      <select
                        value={v.availability || 'Available'}
                        onChange={(e) => onUpdateVehicleStatus(v.id, e.target.value as VehicleAvailability)}
                        className="rounded-lg border border-[#cbd5e1] bg-[#f8fafc] px-2 py-1 text-[11px] font-medium text-[#0f2238]"
                      >
                        <option value="Available">Available</option>
                        <option value="Assigned">Assigned</option>
                        <option value="On Trip">On Trip</option>
                        <option value="Under Maintenance">Under Maintenance</option>
                        <option value="Grounded">Grounded</option>
                        <option value="Retired">Retired</option>
                      </select>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          <div className="space-y-2 rounded-xl border border-[#e2e8f0] bg-white p-4">
            <p className="text-xs font-semibold text-[#0f2238]">Simulation Controls</p>
            <button
              type="button"
              onClick={onStartDemo}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#0f2238] px-3 py-2.5 text-xs font-semibold text-white transition hover:bg-[#173252] min-h-[40px] cursor-pointer"
            >
              <PlayCircle className="h-4 w-4" />
              Start demo (simulated moving vehicles)
            </button>
            <button
              type="button"
              onClick={onRemoveDemo}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-slate-100 px-3 py-2.5 text-xs font-semibold text-[#0f2238] transition hover:bg-slate-200 min-h-[40px] cursor-pointer"
            >
              <Eraser className="h-4 w-4" />
              Remove demo data
            </button>
          </div>
        </div>
      )}

      {editingUser && onEditUser && (
        <div className="fixed inset-0 z-[2100] flex items-center justify-center bg-[#0f2238]/60 p-3 sm:p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const ok = await onEditUser(editingUser.id, {
                name: editingUser.name,
                staffId: editingUser.staffId,
                department: editingUser.department,
                region: editingUser.region,
                userCategory: editingUser.userCategory,
                enterpriseRole: editingUser.enterpriseRole,
                sponsoredContractor: editingUser.sponsoredContractor,
              });
              if (ok) setEditingUser(null);
            }}
            className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl border border-[#e2e8f0] bg-white p-4 sm:p-5 space-y-2.5 text-xs shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#e2e8f0] pb-2">
              <h3 className="text-sm font-bold text-[#0f2238]">Edit Official: {editingUser.username}</h3>
              <button type="button" onClick={() => setEditingUser(null)} className="cursor-pointer"><X className="h-4 w-4" /></button>
            </div>
            <input value={editingUser.name} onChange={(e) => setEditingUser({ ...editingUser, name: e.target.value })} placeholder="Full name" className={editInputCls} />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input value={editingUser.staffId || ''} onChange={(e) => setEditingUser({ ...editingUser, staffId: e.target.value })} placeholder="Staff ID" className={editInputCls} />
              <input value={editingUser.department || ''} onChange={(e) => setEditingUser({ ...editingUser, department: e.target.value })} placeholder="Department" className={editInputCls} />
              <input value={editingUser.region || ''} onChange={(e) => setEditingUser({ ...editingUser, region: e.target.value })} placeholder="Region" className={editInputCls} />
              <select value={editingUser.userCategory || 'Other Employees'} onChange={(e) => setEditingUser({ ...editingUser, userCategory: e.target.value as any })} className={editInputCls}>
                {USER_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <select value={editingUser.enterpriseRole || 'Employee / Requester'} onChange={(e) => setEditingUser({ ...editingUser, enterpriseRole: e.target.value as any })} className={editInputCls}>
              {ENTERPRISE_ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
            <label className="flex items-center gap-2 text-xs text-[#334155]">
              <input type="checkbox" checked={Boolean(editingUser.sponsoredContractor)} onChange={(e) => setEditingUser({ ...editingUser, sponsoredContractor: e.target.checked })} />
              Sponsored third-party contractor
            </label>
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setEditingUser(null)} className="rounded-lg bg-slate-100 px-3 py-2 font-semibold cursor-pointer">Cancel</button>
              <button type="submit" className="rounded-lg bg-[#f57c1f] px-4 py-2 font-semibold text-white cursor-pointer">Save</button>
            </div>
          </form>
        </div>
      )}

      {editingVehicle && onEditVehicle && (
        <div className="fixed inset-0 z-[2100] flex items-center justify-center bg-[#0f2238]/60 p-3 sm:p-4 overflow-y-auto">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const payload: Record<string, unknown> = {
                name: editingVehicle.name,
                seats: editingVehicle.seats,
                driverName: editingVehicle.driverName,
                driverPhone: editingVehicle.driverPhone,
                category: editingVehicle.category,
                ownership: editingVehicle.ownership,
                region: editingVehicle.region,
                branch: editingVehicle.branch,
                department: editingVehicle.department,
                fuelType: editingVehicle.fuelType,
                currentOdometer: editingVehicle.currentOdometer,
                tankLitres: editingVehicle.tankLitres,
                avgKmPerLitre: editingVehicle.avgKmPerLitre,
                acquisitionCost: editingVehicle.acquisitionCost,
                residualValue: editingVehicle.residualValue,
              };
              if (editingVehicle.newPin && editingVehicle.newPin.trim()) payload.pin = editingVehicle.newPin.trim();
              const ok = await onEditVehicle(editingVehicle.id, payload);
              if (ok) setEditingVehicle(null);
            }}
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-[#e2e8f0] bg-white p-4 sm:p-5 space-y-2.5 text-xs shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#e2e8f0] pb-2">
              <h3 className="text-sm font-bold text-[#0f2238]">Edit Vehicle: {editingVehicle.plate}</h3>
              <button type="button" onClick={() => setEditingVehicle(null)} className="cursor-pointer"><X className="h-4 w-4" /></button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
              <input value={editingVehicle.name} onChange={(e) => setEditingVehicle({ ...editingVehicle, name: e.target.value })} placeholder="Model / name" className={editInputCls} />
              <input value={editingVehicle.driverName} onChange={(e) => setEditingVehicle({ ...editingVehicle, driverName: e.target.value })} placeholder="Driver name" className={editInputCls} />
              <input value={editingVehicle.driverPhone} onChange={(e) => setEditingVehicle({ ...editingVehicle, driverPhone: e.target.value })} placeholder="Driver phone" className={editInputCls} />
              <input type="number" value={editingVehicle.seats} onChange={(e) => setEditingVehicle({ ...editingVehicle, seats: Number(e.target.value) })} placeholder="Seats" className={editInputCls} />
              <input value={editingVehicle.region || ''} onChange={(e) => setEditingVehicle({ ...editingVehicle, region: e.target.value })} placeholder="Region" className={editInputCls} />
              <input value={editingVehicle.branch || ''} onChange={(e) => setEditingVehicle({ ...editingVehicle, branch: e.target.value })} placeholder="Branch" className={editInputCls} />
              <input value={editingVehicle.department || ''} onChange={(e) => setEditingVehicle({ ...editingVehicle, department: e.target.value })} placeholder="Department" className={editInputCls} />
              <input type="number" value={editingVehicle.currentOdometer || 0} onChange={(e) => setEditingVehicle({ ...editingVehicle, currentOdometer: Number(e.target.value) })} placeholder="Odometer km" className={editInputCls} />
              <input type="number" value={editingVehicle.tankLitres || 55} onChange={(e) => setEditingVehicle({ ...editingVehicle, tankLitres: Number(e.target.value) })} placeholder="Tank (L)" className={editInputCls} />
              <input type="number" step="0.1" value={editingVehicle.avgKmPerLitre || 10} onChange={(e) => setEditingVehicle({ ...editingVehicle, avgKmPerLitre: Number(e.target.value) })} placeholder="Avg km/L" className={editInputCls} />
              <input type="number" value={editingVehicle.acquisitionCost || 0} onChange={(e) => setEditingVehicle({ ...editingVehicle, acquisitionCost: Number(e.target.value) })} placeholder="Acquisition ₦" className={editInputCls} />
              <input type="number" value={editingVehicle.residualValue || 0} onChange={(e) => setEditingVehicle({ ...editingVehicle, residualValue: Number(e.target.value) })} placeholder="Residual value ₦" className={editInputCls} />
            </div>
            <input inputMode="numeric" value={editingVehicle.newPin || ''} onChange={(e) => setEditingVehicle({ ...editingVehicle, newPin: e.target.value })} placeholder="New driver PIN (leave blank to keep current)" className={editInputCls} />
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setEditingVehicle(null)} className="rounded-lg bg-slate-100 px-3 py-2 font-semibold cursor-pointer">Cancel</button>
              <button type="submit" className="rounded-lg bg-[#f57c1f] px-4 py-2 font-semibold text-white cursor-pointer">Save Vehicle</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

interface AddProps {
  subTab: 'official' | 'vehicle';
  onSubTabChange: (sub: 'official' | 'vehicle') => void;
  officialDraft: StoredDraft['addOfficial'];
  vehicleDraft: StoredDraft['addVehicle'];
  onOfficialDraftChange: (d: NonNullable<StoredDraft['addOfficial']>) => void;
  onVehicleDraftChange: (d: NonNullable<StoredDraft['addVehicle']>) => void;
  onAddOfficial: (payload: Record<string, unknown>) => Promise<boolean>;
  onAddVehicle: (payload: Record<string, unknown>) => Promise<boolean>;
  onToast: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

export const AddTab: React.FC<AddProps> = ({
  subTab,
  onSubTabChange,
  officialDraft,
  vehicleDraft,
  onOfficialDraftChange,
  onVehicleDraftChange,
  onAddOfficial,
  onAddVehicle,
  onToast,
}) => {
  const [offName, setOffName] = useState(officialDraft?.name || '');
  const [offUser, setOffUser] = useState(officialDraft?.username || '');
  const [offPass, setOffPass] = useState('');
  const [offStaffId, setOffStaffId] = useState('');
  const [offDept, setOffDept] = useState('Operations');
  const [offRegion, setOffRegion] = useState('Lagos Region');
  const [offCategory, setOffCategory] = useState<NonNullable<OfficialUser['userCategory']>>('Field Operations');
  const [offRole, setOffRole] = useState<NonNullable<OfficialUser['enterpriseRole']>>('Employee / Requester');
  const [offContractor, setOffContractor] = useState(false);

  const [plate, setPlate] = useState(vehicleDraft?.plate || '');
  const [vName, setVName] = useState(vehicleDraft?.name || '');
  const [seats, setSeats] = useState(vehicleDraft?.seats || '4');
  const [driverName, setDriverName] = useState(vehicleDraft?.driverName || '');
  const [driverPhone, setDriverPhone] = useState(vehicleDraft?.driverPhone || '');
  const [pin, setPin] = useState('');
  const [category, setCategory] = useState<VehicleCategory>('Sedan');
  const [ownership, setOwnership] = useState<VehicleOwnership>('owned');
  const [region, setRegion] = useState('Lagos Region');
  const [branch, setBranch] = useState('Ikeja HQ');
  const [department, setDepartment] = useState('Administration');
  const [odometer, setOdometer] = useState('0');
  const [fuelType, setFuelType] = useState<'Petrol' | 'Diesel' | 'Hybrid' | 'Electric'>('Petrol');
  const [tankLitres, setTankLitres] = useState('55');
  const [avgKmPerLitre, setAvgKmPerLitre] = useState('11');
  const [acquisitionCost, setAcquisitionCost] = useState('');
  const [residualValue, setResidualValue] = useState('');
  const [saving, setSaving] = useState(false);

  const handleOfficialSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!offName.trim()) return onToast('Please fill in: Full name', 'error');
    if (!offUser.trim()) return onToast('Please fill in: Username', 'error');
    if (offPass.length < 8) return onToast('Password must be at least 8 characters.', 'error');
    setSaving(true);
    try {
      const ok = await onAddOfficial({
        name: offName.trim(),
        username: offUser.trim(),
        password: offPass,
        staffId: offStaffId.trim(),
        department: offDept.trim(),
        region: offRegion.trim(),
        userCategory: offCategory,
        enterpriseRole: offRole,
        sponsoredContractor: offContractor,
      });
      if (ok) {
        setOffName('');
        setOffUser('');
        setOffPass('');
        setOffStaffId('');
        setOffContractor(false);
        onOfficialDraftChange({ name: '', username: '' });
      }
    } finally {
      setSaving(false);
    }
  };

  const handleVehicleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!plate.trim()) return onToast('Please fill in: Plate number', 'error');
    if (!/^\d{4,12}$/.test(pin.trim())) return onToast('Driver PIN must be 4 to 12 digits.', 'error');
    setSaving(true);
    try {
      const ok = await onAddVehicle({
        plate: plate.trim(),
        name: vName.trim(),
        seats,
        driverName: driverName.trim(),
        driverPhone: driverPhone.trim(),
        pin: pin.trim(),
        category,
        ownership,
        region: region.trim(),
        branch: branch.trim(),
        department: department.trim(),
        currentOdometer: Number(odometer) || 0,
        fuelType,
        tankLitres: Number(tankLitres) || 55,
        avgKmPerLitre: Number(avgKmPerLitre) || 10,
        acquisitionCost: Number(acquisitionCost) || 0,
        residualValue: Number(residualValue) || 0,
      });
      if (ok) {
        setPlate('');
        setVName('');
        setSeats('4');
        setDriverName('');
        setDriverPhone('');
        setPin('');
        setOdometer('0');
        setAcquisitionCost('');
        setResidualValue('');
        onVehicleDraftChange({ plate: '', name: '', seats: '4', driverName: '', driverPhone: '' });
      }
    } finally {
      setSaving(false);
    }
  };

  const inputCls =
    'w-full rounded-lg border border-[#cbd5e1] bg-white px-3 py-2 text-xs text-[#0f2238] outline-none transition focus:border-[#0f2238] focus:ring-2 focus:ring-[#0f2238]/10 min-h-[38px]';

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1">
        <button
          type="button"
          onClick={() => onSubTabChange('official')}
          className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition cursor-pointer ${
            subTab === 'official' ? 'bg-[#f57c1f] text-white' : 'text-[#526072] hover:text-[#0f2238]'
          }`}
        >
          <UserPlus className="h-3.5 w-3.5" />
          Official
        </button>
        <button
          type="button"
          onClick={() => onSubTabChange('vehicle')}
          className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition cursor-pointer ${
            subTab === 'vehicle' ? 'bg-[#f57c1f] text-white' : 'text-[#526072] hover:text-[#0f2238]'
          }`}
        >
          <Car className="h-3.5 w-3.5" />
          Vehicle
        </button>
      </div>

      {subTab === 'official' ? (
        <form onSubmit={handleOfficialSubmit} className="space-y-2.5 rounded-xl border border-[#e2e8f0] bg-white p-4" noValidate>
          <h3 className="text-sm font-bold text-[#0f2238]">Add an authorised official</h3>
          <input
            value={offName}
            onChange={(e) => {
              setOffName(e.target.value);
              onOfficialDraftChange({ name: e.target.value, username: offUser });
            }}
            placeholder="Full name"
            className={inputCls}
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              value={offUser}
              onChange={(e) => {
                setOffUser(e.target.value);
                onOfficialDraftChange({ name: offName, username: e.target.value });
              }}
              placeholder="Username (3+ chars)"
              autoComplete="off"
              className={inputCls}
            />
            <input
              value={offStaffId}
              onChange={(e) => setOffStaffId(e.target.value)}
              placeholder="Staff ID (optional)"
              className={inputCls}
            />
          </div>
          <input
            type="password"
            value={offPass}
            onChange={(e) => setOffPass(e.target.value)}
            placeholder="Password (8+ characters)"
            autoComplete="new-password"
            className={inputCls}
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              value={offDept}
              onChange={(e) => setOffDept(e.target.value)}
              placeholder="Department"
              className={inputCls}
            />
            <input
              value={offRegion}
              onChange={(e) => setOffRegion(e.target.value)}
              placeholder="Region"
              className={inputCls}
            />
          </div>
          <select value={offCategory} onChange={(e) => setOffCategory(e.target.value as any)} className={inputCls}>
            {USER_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <select value={offRole} onChange={(e) => setOffRole(e.target.value as any)} className={inputCls}>
            {ENTERPRISE_ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
          <label className="flex items-center gap-2 text-xs text-[#334155]">
            <input type="checkbox" checked={offContractor} onChange={(e) => setOffContractor(e.target.checked)} />
            Sponsored third-party contractor
          </label>
          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-lg bg-[#f57c1f] py-2.5 text-sm font-semibold text-white transition hover:bg-[#de6c15] disabled:opacity-60 min-h-[42px] cursor-pointer"
          >
            {saving ? 'Creating…' : 'Create account'}
          </button>
        </form>
      ) : (
        <form onSubmit={handleVehicleSubmit} className="space-y-2.5 rounded-xl border border-[#e2e8f0] bg-white p-4" noValidate>
          <h3 className="text-sm font-bold text-[#0f2238]">Register vehicle &amp; driver</h3>
          <div className="grid grid-cols-2 gap-2">
            <input
              value={plate}
              onChange={(e) => {
                setPlate(e.target.value);
                onVehicleDraftChange({ plate: e.target.value, name: vName, seats, driverName, driverPhone });
              }}
              placeholder="Plate (e.g. KJA-234XY)"
              className={inputCls}
            />
            <input
              value={vName}
              onChange={(e) => {
                setVName(e.target.value);
                onVehicleDraftChange({ plate, name: e.target.value, seats, driverName, driverPhone });
              }}
              placeholder="Make & model"
              className={inputCls}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <select value={category} onChange={(e) => setCategory(e.target.value as VehicleCategory)} className={inputCls}>
              <option value="Sedan">Sedan</option>
              <option value="SUV">SUV</option>
              <option value="Bus">Bus</option>
              <option value="Van">Van</option>
              <option value="Pickup">Pickup</option>
              <option value="Truck">Truck</option>
            </select>
            <select value={ownership} onChange={(e) => setOwnership(e.target.value as VehicleOwnership)} className={inputCls}>
              <option value="owned">Owned</option>
              <option value="leased">Leased</option>
              <option value="hired">Hired</option>
            </select>
            <input
              type="number"
              min={0}
              max={100}
              value={seats}
              onChange={(e) => {
                setSeats(e.target.value);
                onVehicleDraftChange({ plate, name: vName, seats: e.target.value, driverName, driverPhone });
              }}
              placeholder="Seats"
              className={inputCls}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input value={region} onChange={(e) => setRegion(e.target.value)} placeholder="Region" className={inputCls} />
            <input value={branch} onChange={(e) => setBranch(e.target.value)} placeholder="Branch / Hub" className={inputCls} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input value={department} onChange={(e) => setDepartment(e.target.value)} placeholder="Department" className={inputCls} />
            <select value={fuelType} onChange={(e) => setFuelType(e.target.value as any)} className={inputCls}>
              <option value="Petrol">Petrol</option>
              <option value="Diesel">Diesel</option>
              <option value="Hybrid">Hybrid</option>
              <option value="Electric">Electric</option>
            </select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input type="number" value={odometer} onChange={(e) => setOdometer(e.target.value)} placeholder="Odometer km" className={inputCls} />
            <input type="number" value={tankLitres} onChange={(e) => setTankLitres(e.target.value)} placeholder="Tank (L)" className={inputCls} />
            <input type="number" step="0.1" value={avgKmPerLitre} onChange={(e) => setAvgKmPerLitre(e.target.value)} placeholder="Peer km/L" className={inputCls} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input type="number" value={acquisitionCost} onChange={(e) => setAcquisitionCost(e.target.value)} placeholder="Acquisition cost ₦" className={inputCls} />
            <input type="number" value={residualValue} onChange={(e) => setResidualValue(e.target.value)} placeholder="Residual value ₦" className={inputCls} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              value={driverName}
              onChange={(e) => {
                setDriverName(e.target.value);
                onVehicleDraftChange({ plate, name: vName, seats, driverName: e.target.value, driverPhone });
              }}
              placeholder="Driver name"
              className={inputCls}
            />
            <input
              value={driverPhone}
              onChange={(e) => {
                setDriverPhone(e.target.value);
                onVehicleDraftChange({ plate, name: vName, seats, driverName, driverPhone: e.target.value });
              }}
              placeholder="Driver phone"
              className={inputCls}
            />
          </div>
          <input
            inputMode="numeric"
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            placeholder="Driver PIN (4+ digits, never saved in draft)"
            className={inputCls}
          />
          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-lg bg-[#f57c1f] py-2.5 text-sm font-semibold text-white transition hover:bg-[#de6c15] disabled:opacity-60 min-h-[42px] cursor-pointer"
          >
            {saving ? 'Adding…' : 'Add vehicle'}
          </button>
        </form>
      )}
    </div>
  );
};

