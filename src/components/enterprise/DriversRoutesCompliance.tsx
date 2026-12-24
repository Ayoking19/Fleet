import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, FileText, Map, Pencil, Plus, ShieldAlert, Star, Trash2, Users, X } from 'lucide-react';
import { api } from '../../lib/api.ts';
import type {
  ApprovedRouteRecord,
  DriverRecord,
  Vehicle,
  VehicleCategory,
  VehicleDocumentRecord,
} from '../../types.ts';

interface ToastFn {
  (msg: string, tone?: 'info' | 'success' | 'error'): void;
}

const INPUT_CLS =
  'w-full rounded-lg border border-[#cbd5e1] bg-white px-2.5 py-2 text-xs text-[#0f2238] outline-none focus:border-[#0f2238]';

// ---------- Module 2: Driver Management ----------
export const DriversPanel: React.FC<{ vehicles: Vehicle[]; onToast: ToastFn }> = ({ vehicles, onToast }) => {
  const [drivers, setDrivers] = useState<DriverRecord[]>([]);
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [licenceNumber, setLicenceNumber] = useState('');
  const [licenceCategory, setLicenceCategory] = useState<DriverRecord['licenceCategory']>('B');
  const [licenceExpiry, setLicenceExpiry] = useState('');
  const [employment, setEmployment] = useState<DriverRecord['employment']>('permanent');
  const [yearsExperience, setYearsExperience] = useState('4');
  const [defensiveTrainingDate, setDefensiveTrainingDate] = useState('');
  const [assignedVehicleId, setAssignedVehicleId] = useState('');
  const [editing, setEditing] = useState<DriverRecord | null>(null);

  const load = () => api<DriverRecord[]>('/api/enterprise/drivers').then(setDrivers).catch((e) => onToast(e.message, 'error'));
  useEffect(() => { load(); }, []);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return onToast('Enter driver name.', 'error');
    try {
      const cats: VehicleCategory[] =
        licenceCategory === 'E' ? ['Truck', 'Van', 'Pickup'] : licenceCategory === 'D' ? ['Bus', 'SUV', 'Sedan'] : ['Sedan', 'SUV'];
      await api('/api/enterprise/drivers', {
        method: 'POST',
        body: {
          name: name.trim(),
          phone,
          licenceNumber,
          licenceCategory,
          licenceExpiry,
          employment,
          yearsExperience: Number(yearsExperience) || 0,
          defensiveTrainingDate,
          permittedCategories: cats,
          assignedVehicleId: assignedVehicleId ? Number(assignedVehicleId) : null,
        },
      });
      setName('');
      setPhone('');
      setLicenceNumber('');
      setLicenceExpiry('');
      setDefensiveTrainingDate('');
      setShowAdd(false);
      onToast('Driver added.', 'success');
      load();
    } catch (err: any) {
      onToast(err.message, 'error');
    }
  };

  const toggleCertified = async (d: DriverRecord) => {
    try {
      await api(`/api/enterprise/drivers/${d.id}`, { method: 'PUT', body: { certified: !d.certified } });
      load();
    } catch (err: any) {
      onToast(err.message, 'error');
    }
  };

  const updateAvailability = async (d: DriverRecord, availability: DriverRecord['availability']) => {
    try {
      await api(`/api/enterprise/drivers/${d.id}`, { method: 'PUT', body: { availability } });
      load();
    } catch (err: any) {
      onToast(err.message, 'error');
    }
  };

  const remove = async (id: number) => {
    try {
      await api(`/api/enterprise/drivers/${id}`, { method: 'DELETE' });
      onToast('Driver removed.', 'success');
      load();
    } catch (err: any) {
      onToast(err.message, 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 font-display text-lg font-bold text-[#0f2238]">
            <Users className="h-5 w-5 text-[#f57c1f]" />
            Driver Register &amp; Qualifications
          </h2>
          <p className="text-xs text-[#526072]">
            Track licence expiry, certification, safety history, training, and dispatch eligibility.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAdd((s) => !s)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#f57c1f] px-3 py-2 text-xs font-semibold text-white cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          Add driver
        </button>
      </div>

      {showAdd && (
        <form onSubmit={handleAdd} className="grid grid-cols-1 gap-2.5 rounded-xl border border-[#e2e8f0] bg-white p-3.5 sm:p-4 sm:grid-cols-2 lg:grid-cols-4">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Full name" className={INPUT_CLS} />
          <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Phone" className={INPUT_CLS} />
          <input value={licenceNumber} onChange={(e) => setLicenceNumber(e.target.value)} placeholder="Licence number" className={INPUT_CLS} />
          <select value={licenceCategory} onChange={(e) => setLicenceCategory(e.target.value as any)} className={INPUT_CLS}>
            <option value="B">Cat B (Car/SUV)</option>
            <option value="C">Cat C (Van)</option>
            <option value="D">Cat D (Bus)</option>
            <option value="E">Cat E (Truck)</option>
          </select>
          <input type="date" value={licenceExpiry} onChange={(e) => setLicenceExpiry(e.target.value)} className={INPUT_CLS} />
          <select value={employment} onChange={(e) => setEmployment(e.target.value as any)} className={INPUT_CLS}>
            <option value="permanent">Permanent</option>
            <option value="contract">Contract</option>
            <option value="outsourced">Outsourced</option>
          </select>
          <input type="number" value={yearsExperience} onChange={(e) => setYearsExperience(e.target.value)} placeholder="Years exp." className={INPUT_CLS} />
          <label className="text-[11px] text-[#526072]">
            Defensive training
            <input type="date" value={defensiveTrainingDate} onChange={(e) => setDefensiveTrainingDate(e.target.value)} className={INPUT_CLS} />
          </label>
          <select value={assignedVehicleId} onChange={(e) => setAssignedVehicleId(e.target.value)} className={INPUT_CLS}>
            <option value="">Unassigned vehicle</option>
            {vehicles.map((v) => <option key={v.id} value={v.id}>{v.plate}</option>)}
          </select>
          <button type="submit" className="col-span-1 rounded-lg bg-[#0f2238] py-2 text-xs font-semibold text-white sm:col-span-2 lg:col-span-4 cursor-pointer">
            Save driver record
          </button>
        </form>
      )}

      <div className="overflow-x-auto rounded-xl border border-[#e2e8f0] bg-white">
        <table className="w-full text-left text-xs">
          <thead className="bg-[#f8fafc] text-[11px] font-semibold uppercase tracking-wide text-[#526072]">
            <tr>
              <th className="px-3.5 py-2.5">Driver</th>
              <th className="px-3.5 py-2.5">Licence &amp; Expiry</th>
              <th className="px-3.5 py-2.5">Certified</th>
              <th className="px-3.5 py-2.5">Scores (P/F/C)</th>
              <th className="px-3.5 py-2.5">Acc / Viol</th>
              <th className="px-3.5 py-2.5">Status</th>
              <th className="px-3.5 py-2.5"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#eef2f6]">
            {drivers.map((d) => {
              const expired = d.licenceDaysLeft !== null && d.licenceDaysLeft !== undefined && d.licenceDaysLeft < 0;
              const soon = d.licenceDaysLeft !== null && d.licenceDaysLeft !== undefined && d.licenceDaysLeft >= 0 && d.licenceDaysLeft <= 30;
              const v = vehicles.find((x) => x.id === d.assignedVehicleId);
              return (
                <tr key={d.id}>
                  <td className="px-3.5 py-2.5">
                    <p className="font-semibold text-[#0f2238]">{d.name}</p>
                    <p className="text-[11px] text-[#64748b] font-mono-num">
                      {d.staffId} · {d.employment}{v ? ` · ${v.plate}` : ''}
                    </p>
                  </td>
                  <td className="px-3.5 py-2.5">
                    <p className="font-mono-num text-[#0f2238]">Cat {d.licenceCategory} · {d.licenceNumber}</p>
                    <p className={`text-[11px] font-medium ${expired ? 'text-[#b91c1c]' : soon ? 'text-[#b45309]' : 'text-[#15803d]'}`}>
                      {d.licenceExpiry || 'Not set'}
                      {expired ? ` (EXPIRED ${Math.abs(d.licenceDaysLeft!)}d)` : soon ? ` (Due in ${d.licenceDaysLeft}d)` : ''}
                    </p>
                  </td>
                  <td className="px-3.5 py-2.5">
                    <button
                      type="button"
                      onClick={() => toggleCertified(d)}
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold cursor-pointer ${
                        d.certified ? 'bg-emerald-50 text-[#15803d]' : 'bg-red-50 text-[#b91c1c]'
                      }`}
                    >
                      {d.certified ? <CheckCircle2 className="h-3 w-3" /> : <AlertTriangle className="h-3 w-3" />}
                      {d.certified ? 'Yes' : 'No'}
                    </button>
                  </td>
                  <td className="px-3.5 py-2.5 font-mono-num text-[#334155]">
                    {d.punctualityScore} / {d.fuelEfficiencyScore} / {d.conductScore}
                  </td>
                  <td className="px-3.5 py-2.5 font-mono-num text-[#334155]">
                    {d.accidentCount} / {d.violationCount}
                  </td>
                  <td className="px-3.5 py-2.5">
                    <select
                      value={d.availability}
                      onChange={(e) => updateAvailability(d, e.target.value as any)}
                      className="rounded-md border border-[#cbd5e1] bg-[#f8fafc] px-2 py-1 text-[11px]"
                    >
                      <option value="Available">Available</option>
                      <option value="Assigned">Assigned</option>
                      <option value="On Leave">On Leave</option>
                      <option value="Off Duty">Off Duty</option>
                    </select>
                  </td>
                  <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => setEditing(d)}
                      title="Rate or edit driver"
                      className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-1 text-[11px] font-semibold text-[#0f2238] hover:bg-[#f57c1f] hover:text-white mr-1 cursor-pointer"
                    >
                      <Star className="h-3 w-3" />
                      Rate / Edit
                    </button>
                    <button type="button" onClick={() => remove(d.id)} className="text-[#b91c1c] hover:bg-red-50 p-1 rounded cursor-pointer align-middle">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {editing && (
        <div className="fixed inset-0 z-[2100] flex items-center justify-center bg-[#0f2238]/60 p-3 sm:p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await api(`/api/enterprise/drivers/${editing.id}`, {
                  method: 'PUT',
                  body: {
                    name: editing.name,
                    staffId: editing.staffId,
                    phone: editing.phone,
                    email: editing.email || '',
                    address: editing.address || '',
                    emergencyContact: editing.emergencyContact || '',
                    notes: editing.notes || '',
                    employment: editing.employment,
                    licenceNumber: editing.licenceNumber,
                    licenceCategory: editing.licenceCategory,
                    licenceExpiry: editing.licenceExpiry,
                    yearsExperience: Number(editing.yearsExperience) || 0,
                    defensiveTrainingDate: editing.defensiveTrainingDate,
                    assignedVehicleId: editing.assignedVehicleId || null,
                    punctualityScore: Number(editing.punctualityScore),
                    fuelEfficiencyScore: Number(editing.fuelEfficiencyScore),
                    conductScore: Number(editing.conductScore),
                    accidentCount: Number(editing.accidentCount) || 0,
                    violationCount: Number(editing.violationCount) || 0,
                  },
                });
                onToast(`Updated profile & scores for ${editing.name}.`, 'success');
                setEditing(null);
                load();
              } catch (err: any) {
                onToast(err.message, 'error');
              }
            }}
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-[#e2e8f0] bg-white p-4 sm:p-5 space-y-3 text-xs shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#e2e8f0] pb-2.5">
              <h3 className="text-sm font-bold text-[#0f2238]">Rate &amp; Edit Driver: {editing.name}</h3>
              <button type="button" onClick={() => setEditing(null)} className="p-1 text-slate-500 hover:text-[#0f2238] cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
              <label className="space-y-1 font-medium text-[#334155]">
                Full Name
                <input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} className={INPUT_CLS} />
              </label>
              <label className="space-y-1 font-medium text-[#334155]">
                Staff ID
                <input value={editing.staffId} onChange={(e) => setEditing({ ...editing, staffId: e.target.value })} className={INPUT_CLS} />
              </label>
              <label className="space-y-1 font-medium text-[#334155]">
                Phone
                <input value={editing.phone} onChange={(e) => setEditing({ ...editing, phone: e.target.value })} className={INPUT_CLS} />
              </label>
              <label className="space-y-1 font-medium text-[#334155] sm:col-span-2">
                Email Address
                <input type="email" value={editing.email || ''} onChange={(e) => setEditing({ ...editing, email: e.target.value })} placeholder="driver@company.com" className={INPUT_CLS} />
              </label>
              <label className="space-y-1 font-medium text-[#334155]">
                Employment
                <select value={editing.employment} onChange={(e) => setEditing({ ...editing, employment: e.target.value as any })} className={INPUT_CLS}>
                  <option value="permanent">Permanent</option>
                  <option value="contract">Contract</option>
                  <option value="outsourced">Outsourced</option>
                </select>
              </label>
              <label className="space-y-1 font-medium text-[#334155] sm:col-span-2">
                Home Address
                <input value={editing.address || ''} onChange={(e) => setEditing({ ...editing, address: e.target.value })} placeholder="Residential address" className={INPUT_CLS} />
              </label>
              <label className="space-y-1 font-medium text-[#334155]">
                Emergency Contact
                <input value={editing.emergencyContact || ''} onChange={(e) => setEditing({ ...editing, emergencyContact: e.target.value })} placeholder="Name & phone" className={INPUT_CLS} />
              </label>
              <label className="space-y-1 font-medium text-[#334155]">
                Punctuality (0-100)
                <input type="number" min={0} max={100} value={editing.punctualityScore} onChange={(e) => setEditing({ ...editing, punctualityScore: Number(e.target.value) })} className={INPUT_CLS} />
              </label>
              <label className="space-y-1 font-medium text-[#334155]">
                Fuel Efficiency (0-100)
                <input type="number" min={0} max={100} value={editing.fuelEfficiencyScore} onChange={(e) => setEditing({ ...editing, fuelEfficiencyScore: Number(e.target.value) })} className={INPUT_CLS} />
              </label>
              <label className="space-y-1 font-medium text-[#334155]">
                Conduct (0-100)
                <input type="number" min={0} max={100} value={editing.conductScore} onChange={(e) => setEditing({ ...editing, conductScore: Number(e.target.value) })} className={INPUT_CLS} />
              </label>
              <label className="space-y-1 font-medium text-[#334155]">
                Accidents
                <input type="number" min={0} value={editing.accidentCount} onChange={(e) => setEditing({ ...editing, accidentCount: Number(e.target.value) })} className={INPUT_CLS} />
              </label>
              <label className="space-y-1 font-medium text-[#334155]">
                Violations
                <input type="number" min={0} value={editing.violationCount} onChange={(e) => setEditing({ ...editing, violationCount: Number(e.target.value) })} className={INPUT_CLS} />
              </label>
              <label className="space-y-1 font-medium text-[#334155]">
                Years Experience
                <input type="number" min={0} value={editing.yearsExperience} onChange={(e) => setEditing({ ...editing, yearsExperience: Number(e.target.value) })} className={INPUT_CLS} />
              </label>
              <label className="space-y-1 font-medium text-[#334155]">
                Licence Number
                <input value={editing.licenceNumber} onChange={(e) => setEditing({ ...editing, licenceNumber: e.target.value })} className={INPUT_CLS} />
              </label>
              <label className="space-y-1 font-medium text-[#334155]">
                Licence Expiry
                <input type="date" value={editing.licenceExpiry} onChange={(e) => setEditing({ ...editing, licenceExpiry: e.target.value })} className={INPUT_CLS} />
              </label>
              <label className="space-y-1 font-medium text-[#334155]">
                Defensive Training
                <input type="date" value={editing.defensiveTrainingDate || ''} onChange={(e) => setEditing({ ...editing, defensiveTrainingDate: e.target.value })} className={INPUT_CLS} />
              </label>
              <label className="space-y-1 font-medium text-[#334155]">
                Licence Category
                <select value={editing.licenceCategory} onChange={(e) => setEditing({ ...editing, licenceCategory: e.target.value as any })} className={INPUT_CLS}>
                  <option value="B">Cat B</option>
                  <option value="C">Cat C</option>
                  <option value="D">Cat D</option>
                  <option value="E">Cat E</option>
                </select>
              </label>
              <label className="space-y-1 font-medium text-[#334155] sm:col-span-2">
                Assigned Vehicle
                <select value={editing.assignedVehicleId || ''} onChange={(e) => setEditing({ ...editing, assignedVehicleId: e.target.value ? Number(e.target.value) : null })} className={INPUT_CLS}>
                  <option value="">Unassigned</option>
                  {vehicles.map((v) => <option key={v.id} value={v.id}>{v.plate}</option>)}
                </select>
              </label>
              <label className="space-y-1 font-medium text-[#334155] sm:col-span-2 md:col-span-3">
                Profile Notes (admin only)
                <textarea rows={2} value={editing.notes || ''} onChange={(e) => setEditing({ ...editing, notes: e.target.value })} placeholder="Optional HR or operational notes" className={INPUT_CLS} />
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditing(null)} className="rounded-lg bg-slate-100 px-3 py-2 font-semibold text-[#0f2238] cursor-pointer">
                Cancel
              </button>
              <button type="submit" className="rounded-lg bg-[#f57c1f] px-4 py-2 font-semibold text-white cursor-pointer">
                Save Scores &amp; Profile
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

// ---------- Module 3: Approved Routes & Travel Zones ----------
export const RoutesPanel: React.FC<{ onToast: ToastFn }> = ({ onToast }) => {
  const [routes, setRoutes] = useState<ApprovedRouteRecord[]>([]);
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState('');
  const [zoneType, setZoneType] = useState<ApprovedRouteRecord['zoneType']>('office');
  const [stateName, setStateName] = useState('Lagos');
  const [region, setRegion] = useState('Lagos Region');
  const [originName, setOriginName] = useState('');
  const [destinationName, setDestinationName] = useState('');
  const [plannedKm, setPlannedKm] = useState('15');
  const [estMinutes, setEstMinutes] = useState('45');
  const [checkInRequired, setCheckInRequired] = useState(false);
  const [restricted, setRestricted] = useState(false);
  const [permittedFunctions, setPermittedFunctions] = useState('Field Operations, Administration');
  const [notes, setNotes] = useState('');
  const [editingRoute, setEditingRoute] = useState<ApprovedRouteRecord | null>(null);

  const load = () => api<ApprovedRouteRecord[]>('/api/enterprise/routes').then(setRoutes).catch((e) => onToast(e.message, 'error'));
  useEffect(() => { load(); }, []);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return onToast('Enter a route name.', 'error');
    try {
      await api('/api/enterprise/routes', {
        method: 'POST',
        body: {
          name: name.trim(),
          zoneType,
          state: stateName,
          region,
          originName,
          destinationName,
          plannedKm: Number(plannedKm) || 0,
          estMinutes: Number(estMinutes) || 0,
          checkInRequired,
          restricted,
          permittedFunctions: permittedFunctions.split(',').map((s) => s.trim()).filter(Boolean),
          notes,
        },
      });
      setName('');
      setOriginName('');
      setDestinationName('');
      setNotes('');
      setShowAdd(false);
      onToast('Approved route added.', 'success');
      load();
    } catch (err: any) {
      onToast(err.message, 'error');
    }
  };

  const remove = async (id: number) => {
    await api(`/api/enterprise/routes/${id}`, { method: 'DELETE' });
    load();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 font-display text-lg font-bold text-[#0f2238]">
            <Map className="h-5 w-5 text-[#f57c1f]" />
            Approved Routes &amp; Travel Zones
          </h2>
          <p className="text-xs text-[#526072]">
            Standard corridors, inter-state hubs, restricted areas, and mandatory check-in zones.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAdd((s) => !s)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#f57c1f] px-3 py-2 text-xs font-semibold text-white cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          Add route
        </button>
      </div>

      {showAdd && (
        <form onSubmit={handleAdd} className="grid grid-cols-1 gap-2.5 rounded-xl border border-[#e2e8f0] bg-white p-3.5 sm:p-4 sm:grid-cols-2 lg:grid-cols-4">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Route / zone name" className={`${INPUT_CLS} sm:col-span-2`} />
          <select value={zoneType} onChange={(e) => setZoneType(e.target.value as any)} className={INPUT_CLS}>
            <option value="office">Office corridor</option>
            <option value="customer">Customer / partner</option>
            <option value="network">Network / field site</option>
            <option value="vendor">Vendor / hub</option>
            <option value="interstate">Inter-state route</option>
            <option value="restricted">Restricted zone</option>
          </select>
          <input value={stateName} onChange={(e) => setStateName(e.target.value)} placeholder="State" className={INPUT_CLS} />
          <input value={originName} onChange={(e) => setOriginName(e.target.value)} placeholder="Origin" className={INPUT_CLS} />
          <input value={destinationName} onChange={(e) => setDestinationName(e.target.value)} placeholder="Destination" className={INPUT_CLS} />
          <input type="number" value={plannedKm} onChange={(e) => setPlannedKm(e.target.value)} placeholder="Planned km" className={INPUT_CLS} />
          <input type="number" value={estMinutes} onChange={(e) => setEstMinutes(e.target.value)} placeholder="Est. minutes" className={INPUT_CLS} />
          <input value={region} onChange={(e) => setRegion(e.target.value)} placeholder="Region" className={INPUT_CLS} />
          <input value={permittedFunctions} onChange={(e) => setPermittedFunctions(e.target.value)} placeholder="Permitted functions (comma-separated)" className={`${INPUT_CLS} sm:col-span-2`} />
          <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Security / routing notes" className={`${INPUT_CLS} sm:col-span-2`} />
          <div className="flex flex-wrap items-center gap-3 text-xs text-[#334155] sm:col-span-2">
            <label className="flex items-center gap-1"><input type="checkbox" checked={checkInRequired} onChange={(e) => setCheckInRequired(e.target.checked)} />Check-in required</label>
            <label className="flex items-center gap-1"><input type="checkbox" checked={restricted} onChange={(e) => setRestricted(e.target.checked)} />Restricted</label>
          </div>
          <button type="submit" className="col-span-1 rounded-lg bg-[#0f2238] py-2 text-xs font-semibold text-white sm:col-span-2 lg:col-span-4 cursor-pointer">
            Save approved route
          </button>
        </form>
      )}

      <div className="grid gap-3 md:grid-cols-2">
        {routes.map((r) => (
          <div key={r.id} className="rounded-xl border border-[#e2e8f0] bg-white p-4 space-y-1.5 text-xs">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-semibold text-[#0f2238]">{r.name}</p>
                <p className="text-[11px] text-[#526072]">
                  {r.zoneType.toUpperCase()} · {r.state} ({r.region})
                </p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button type="button" onClick={() => setEditingRoute(r)} className="text-[#0f2238] p-1 hover:bg-slate-100 rounded cursor-pointer" title="Edit route">
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button type="button" onClick={() => remove(r.id)} className="text-[#b91c1c] p-1 hover:bg-red-50 rounded cursor-pointer">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
            <p className="text-[#334155]">{r.originName} → {r.destinationName}</p>
            <p className="font-mono-num text-[11px] text-[#64748b]">
              {r.plannedKm} km · ~{r.estMinutes} min
              {r.checkInRequired ? ' · Check-in required' : ''}
              {r.restricted ? ' · RESTRICTED' : ''}
            </p>
            {r.permittedFunctions?.length > 0 && (
              <p className="text-[11px] text-[#526072]">Allowed: {r.permittedFunctions.join(', ')}</p>
            )}
            {r.notes && <p className="text-[11px] text-[#526072]">{r.notes}</p>}
          </div>
        ))}
      </div>

      {editingRoute && (
        <div className="fixed inset-0 z-[2100] flex items-center justify-center bg-[#0f2238]/60 p-3 sm:p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await api(`/api/enterprise/routes/${editingRoute.id}`, { method: 'PUT', body: editingRoute });
                onToast('Route updated.', 'success');
                setEditingRoute(null);
                load();
              } catch (err: any) {
                onToast(err.message, 'error');
              }
            }}
            className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl border border-[#e2e8f0] bg-white p-4 sm:p-5 space-y-3 text-xs shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#e2e8f0] pb-2">
              <h3 className="text-sm font-bold text-[#0f2238]">Edit Approved Route</h3>
              <button type="button" onClick={() => setEditingRoute(null)} className="cursor-pointer"><X className="h-4 w-4" /></button>
            </div>
            <input value={editingRoute.name} onChange={(e) => setEditingRoute({ ...editingRoute, name: e.target.value })} placeholder="Route name" className={INPUT_CLS} />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input value={editingRoute.originName} onChange={(e) => setEditingRoute({ ...editingRoute, originName: e.target.value })} placeholder="Origin" className={INPUT_CLS} />
              <input value={editingRoute.destinationName} onChange={(e) => setEditingRoute({ ...editingRoute, destinationName: e.target.value })} placeholder="Destination" className={INPUT_CLS} />
              <input type="number" step="0.1" value={editingRoute.plannedKm} onChange={(e) => setEditingRoute({ ...editingRoute, plannedKm: Number(e.target.value) })} placeholder="Planned km" className={INPUT_CLS} />
              <input type="number" value={editingRoute.estMinutes} onChange={(e) => setEditingRoute({ ...editingRoute, estMinutes: Number(e.target.value) })} placeholder="Est. minutes" className={INPUT_CLS} />
            </div>
            <input value={editingRoute.notes} onChange={(e) => setEditingRoute({ ...editingRoute, notes: e.target.value })} placeholder="Notes" className={INPUT_CLS} />
            <div className="flex items-center gap-4">
              <label className="flex items-center gap-1"><input type="checkbox" checked={editingRoute.checkInRequired} onChange={(e) => setEditingRoute({ ...editingRoute, checkInRequired: e.target.checked })} />Check-in required</label>
              <label className="flex items-center gap-1"><input type="checkbox" checked={editingRoute.restricted} onChange={(e) => setEditingRoute({ ...editingRoute, restricted: e.target.checked })} />Restricted</label>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditingRoute(null)} className="rounded-lg bg-slate-100 px-3 py-2 font-semibold cursor-pointer">Cancel</button>
              <button type="submit" className="rounded-lg bg-[#f57c1f] px-4 py-2 font-semibold text-white cursor-pointer">Save</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

// ---------- Module 4: Vehicle Documentation & Compliance ----------
export const CompliancePanel: React.FC<{ vehicles: Vehicle[]; onToast: ToastFn }> = ({ vehicles, onToast }) => {
  const [docs, setDocs] = useState<VehicleDocumentRecord[]>([]);
  const [showAdd, setShowAdd] = useState(false);
  const [vehicleId, setVehicleId] = useState(String(vehicles[0]?.id || ''));
  const [docType, setDocType] = useState<VehicleDocumentRecord['docType']>('Roadworthiness Certificate');
  const [docNumber, setDocNumber] = useState('');
  const [issuer, setIssuer] = useState('');
  const [issueDate, setIssueDate] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [fileName, setFileName] = useState('');
  const [mandatory, setMandatory] = useState(true);
  const [notes, setNotes] = useState('');
  const [editingDoc, setEditingDoc] = useState<VehicleDocumentRecord | null>(null);

  const load = () => api<VehicleDocumentRecord[]>('/api/enterprise/documents').then(setDocs).catch((e) => onToast(e.message, 'error'));
  useEffect(() => { load(); }, []);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vehicleId || !expiryDate) return onToast('Select a vehicle and expiry date.', 'error');
    try {
      await api('/api/enterprise/documents', {
        method: 'POST',
        body: { vehicleId: Number(vehicleId), docType, docNumber, issuer, issueDate, expiryDate, fileName, mandatory, notes },
      });
      setDocNumber('');
      setIssuer('');
      setIssueDate('');
      setExpiryDate('');
      setFileName('');
      setNotes('');
      setShowAdd(false);
      onToast('Compliance document saved.', 'success');
      load();
    } catch (err: any) {
      onToast(err.message, 'error');
    }
  };

  const remove = async (id: number) => {
    await api(`/api/enterprise/documents/${id}`, { method: 'DELETE' });
    load();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 font-display text-lg font-bold text-[#0f2238]">
            <FileText className="h-5 w-5 text-[#f57c1f]" />
            Vehicle Documentation &amp; Compliance
          </h2>
          <p className="text-xs text-[#526072]">
            Automated 60 / 30 / 14 / 7-day expiry alerts. Expired mandatory documents automatically block dispatch.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAdd((s) => !s)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#f57c1f] px-3 py-2 text-xs font-semibold text-white cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          Add document
        </button>
      </div>

      {showAdd && (
        <form onSubmit={handleAdd} className="grid grid-cols-1 gap-2.5 rounded-xl border border-[#e2e8f0] bg-white p-3.5 sm:p-4 sm:grid-cols-2 lg:grid-cols-3">
          <select value={vehicleId} onChange={(e) => setVehicleId(e.target.value)} className={INPUT_CLS}>
            {vehicles.map((v) => <option key={v.id} value={v.id}>{v.plate} {v.name}</option>)}
          </select>
          <select value={docType} onChange={(e) => setDocType(e.target.value as any)} className={INPUT_CLS}>
            <option value="Registration Certificate">Registration Certificate</option>
            <option value="Vehicle Licence">Vehicle Licence</option>
            <option value="Roadworthiness Certificate">Roadworthiness Certificate</option>
            <option value="Insurance Policy">Insurance Policy</option>
            <option value="Commercial Permit">Commercial Permit</option>
            <option value="Inspection Record">Inspection Record</option>
            <option value="Ownership Document">Ownership Document</option>
          </select>
          <input value={docNumber} onChange={(e) => setDocNumber(e.target.value)} placeholder="Document number" className={INPUT_CLS} />
          <input value={issuer} onChange={(e) => setIssuer(e.target.value)} placeholder="Issuing authority" className={INPUT_CLS} />
          <label className="text-[11px] text-[#526072]">
            Issue date
            <input type="date" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} className={INPUT_CLS} />
          </label>
          <label className="text-[11px] text-[#526072]">
            Expiry date
            <input type="date" value={expiryDate} onChange={(e) => setExpiryDate(e.target.value)} className={INPUT_CLS} />
          </label>
          <input value={fileName} onChange={(e) => setFileName(e.target.value)} placeholder="File / scan ref (e.g. cert.pdf)" className={INPUT_CLS} />
          <label className="flex items-center gap-2 text-xs text-[#334155]">
            <input type="checkbox" checked={mandatory} onChange={(e) => setMandatory(e.target.checked)} />
            Mandatory (blocks dispatch if expired)
          </label>
          <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Notes" className={`${INPUT_CLS} sm:col-span-2 lg:col-span-3`} />
          <button type="submit" className="col-span-1 rounded-lg bg-[#0f2238] py-2 text-xs font-semibold text-white sm:col-span-2 lg:col-span-3 cursor-pointer">
            Save document
          </button>
        </form>
      )}

      <div className="overflow-x-auto rounded-xl border border-[#e2e8f0] bg-white">
        <table className="w-full text-left text-xs">
          <thead className="bg-[#f8fafc] text-[11px] font-semibold uppercase tracking-wide text-[#526072]">
            <tr>
              <th className="px-3.5 py-2.5">Vehicle</th>
              <th className="px-3.5 py-2.5">Document</th>
              <th className="px-3.5 py-2.5">Number / Issuer</th>
              <th className="px-3.5 py-2.5">Expiry</th>
              <th className="px-3.5 py-2.5">Compliance Status</th>
              <th className="px-3.5 py-2.5"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#eef2f6]">
            {docs.map((doc) => {
              const expired = doc.status === 'expired';
              const expiring = Boolean(doc.reminder) && !expired;
              return (
                <tr key={doc.id}>
                  <td className="px-3.5 py-2.5 font-mono-num font-semibold text-[#0f2238]">{doc.vehiclePlate}</td>
                  <td className="px-3.5 py-2.5 text-[#0f2238]">
                    {doc.docType}
                    {doc.mandatory && <span className="ml-1 text-[10px] font-semibold text-[#b91c1c]">(Mandatory)</span>}
                  </td>
                  <td className="px-3.5 py-2.5 text-[#526072]">
                    <span className="font-mono-num">{doc.docNumber}</span> · {doc.issuer}
                  </td>
                  <td className="px-3.5 py-2.5 font-mono-num text-[#0f2238]">{doc.expiryDate}</td>
                  <td className="px-3.5 py-2.5">
                    {expired ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-[#b91c1c]">
                        <ShieldAlert className="h-3.5 w-3.5" />
                        {doc.reminder} — Dispatch blocked
                      </span>
                    ) : expiring ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-[#b45309]">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        {doc.reminder}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 font-semibold text-[#15803d]">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Valid
                      </span>
                    )}
                  </td>
                  <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => setEditingDoc(doc)}
                      className="rounded-md bg-slate-100 px-2 py-1 text-[11px] font-semibold text-[#0f2238] hover:bg-[#f57c1f] hover:text-white mr-1 cursor-pointer"
                    >
                      Renew / Edit
                    </button>
                    <button type="button" onClick={() => remove(doc.id)} className="text-[#b91c1c] p-1 hover:bg-red-50 rounded cursor-pointer align-middle">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {editingDoc && (
        <div className="fixed inset-0 z-[2100] flex items-center justify-center bg-[#0f2238]/60 p-3 sm:p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await api(`/api/enterprise/documents/${editingDoc.id}`, {
                  method: 'PUT',
                  body: {
                    docNumber: editingDoc.docNumber,
                    issuer: editingDoc.issuer,
                    issueDate: editingDoc.issueDate,
                    expiryDate: editingDoc.expiryDate,
                    fileName: editingDoc.fileName,
                    mandatory: editingDoc.mandatory,
                    notes: editingDoc.notes,
                  },
                });
                onToast('Document updated.', 'success');
                setEditingDoc(null);
                load();
              } catch (err: any) {
                onToast(err.message, 'error');
              }
            }}
            className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl border border-[#e2e8f0] bg-white p-4 sm:p-5 space-y-3 text-xs shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#e2e8f0] pb-2">
              <h3 className="text-sm font-bold text-[#0f2238]">Renew / Edit {editingDoc.docType}</h3>
              <button type="button" onClick={() => setEditingDoc(null)} className="cursor-pointer"><X className="h-4 w-4" /></button>
            </div>
            <input value={editingDoc.docNumber} onChange={(e) => setEditingDoc({ ...editingDoc, docNumber: e.target.value })} placeholder="Document number" className={INPUT_CLS} />
            <input value={editingDoc.issuer} onChange={(e) => setEditingDoc({ ...editingDoc, issuer: e.target.value })} placeholder="Issuing authority" className={INPUT_CLS} />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <label className="space-y-1 text-[11px] text-[#526072]">
                Issue date
                <input type="date" value={editingDoc.issueDate || ''} onChange={(e) => setEditingDoc({ ...editingDoc, issueDate: e.target.value })} className={INPUT_CLS} />
              </label>
              <label className="space-y-1 text-[11px] text-[#526072]">
                Expiry date
                <input type="date" value={editingDoc.expiryDate} onChange={(e) => setEditingDoc({ ...editingDoc, expiryDate: e.target.value })} className={INPUT_CLS} />
              </label>
            </div>
            <input value={editingDoc.fileName || ''} onChange={(e) => setEditingDoc({ ...editingDoc, fileName: e.target.value })} placeholder="File / scan reference" className={INPUT_CLS} />
            <input value={editingDoc.notes || ''} onChange={(e) => setEditingDoc({ ...editingDoc, notes: e.target.value })} placeholder="Notes" className={INPUT_CLS} />
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={editingDoc.mandatory} onChange={(e) => setEditingDoc({ ...editingDoc, mandatory: e.target.checked })} />
              Mandatory (blocks dispatch if expired)
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditingDoc(null)} className="rounded-lg bg-slate-100 px-3 py-2 font-semibold cursor-pointer">Cancel</button>
              <button type="submit" className="rounded-lg bg-[#f57c1f] px-4 py-2 font-semibold text-white cursor-pointer">Save</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
