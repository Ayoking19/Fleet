import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Fuel,
  Gauge,
  Pencil,
  Plus,
  ShieldAlert,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api } from '../../lib/api.ts';
import type {
  FuelLogRecord,
  HireRequestRecord,
  IncidentRecord,
  MaintenanceRecord,
  MileageRow,
  Vehicle,
  VehicleCategory,
  VendorRecord,
} from '../../types.ts';

type ToastFn = (msg: string, tone?: 'info' | 'success' | 'error') => void;
const INPUT_CLS =
  'w-full rounded-lg border border-[#cbd5e1] bg-white px-2.5 py-2 text-xs text-[#0f2238] outline-none focus:border-[#0f2238]';

// ---------- Module 9: Mileage Tracking & Reconciliation ----------
export const MileagePanel: React.FC<{ onToast: ToastFn }> = ({ onToast }) => {
  const [data, setData] = useState<{
    summary: { totalPlannedKm: number; totalOdometerKm: number; totalGpsKm: number; flaggedCount: number };
    rows: MileageRow[];
  } | null>(null);

  useEffect(() => {
    api('/api/enterprise/mileage').then(setData as any).catch((e) => onToast(e.message, 'error'));
  }, []);

  if (!data) return <div className="p-8 text-center text-xs text-[#526072]">Loading mileage reconciliation…</div>;

  return (
    <div className="space-y-4">
      <div>
        <h2 className="flex items-center gap-2 font-display text-lg font-bold text-[#0f2238]">
          <Gauge className="h-5 w-5 text-[#f57c1f]" />
          Mileage Tracking &amp; Reconciliation
        </h2>
        <p className="text-xs text-[#526072]">
          Compare planned route distance, opening/closing odometer logs, and GPS-tracked distance per trip.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-[#e2e8f0] bg-white p-3.5">
          <p className="text-[11px] text-[#526072]">Planned Distance</p>
          <p className="mt-1 font-mono-num text-lg font-bold text-[#0f2238]">{data.summary.totalPlannedKm.toLocaleString()} km</p>
        </div>
        <div className="rounded-xl border border-[#e2e8f0] bg-white p-3.5">
          <p className="text-[11px] text-[#526072]">Odometer Logged</p>
          <p className="mt-1 font-mono-num text-lg font-bold text-[#0f2238]">{data.summary.totalOdometerKm.toLocaleString()} km</p>
        </div>
        <div className="rounded-xl border border-[#e2e8f0] bg-white p-3.5">
          <p className="text-[11px] text-[#526072]">GPS Tracked</p>
          <p className="mt-1 font-mono-num text-lg font-bold text-[#0f2238]">{data.summary.totalGpsKm.toLocaleString()} km</p>
        </div>
        <div className="rounded-xl border border-[#e2e8f0] bg-white p-3.5">
          <p className="text-[11px] text-[#526072]">Discrepancy Flags</p>
          <p className={`mt-1 font-mono-num text-lg font-bold ${data.summary.flaggedCount ? 'text-[#b91c1c]' : 'text-[#15803d]'}`}>
            {data.summary.flaggedCount}
          </p>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-[#e2e8f0] bg-white">
        <table className="w-full text-left text-xs">
          <thead className="bg-[#f8fafc] text-[11px] font-semibold uppercase tracking-wide text-[#526072]">
            <tr>
              <th className="px-3.5 py-2.5">Trip</th>
              <th className="px-3.5 py-2.5">Vehicle</th>
              <th className="px-3.5 py-2.5">Opening / Closing Odo</th>
              <th className="px-3.5 py-2.5">Planned</th>
              <th className="px-3.5 py-2.5">Odometer km</th>
              <th className="px-3.5 py-2.5">GPS km</th>
              <th className="px-3.5 py-2.5">Reconciliation</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#eef2f6]">
            {data.rows.map((r) => (
              <tr key={r.id}>
                <td className="px-3.5 py-2.5">
                  <p className="font-mono-num font-semibold text-[#0f2238]">{r.tripCode}</p>
                  <p className="text-[11px] text-[#64748b] capitalize">{r.status.replace('_', ' ')}</p>
                </td>
                <td className="px-3.5 py-2.5 font-mono-num text-[#0f2238]">{r.vehiclePlate}</td>
                <td className="px-3.5 py-2.5 font-mono-num text-[#334155]">
                  {r.openingOdometer !== null ? r.openingOdometer.toLocaleString() : '—'} →{' '}
                  {r.closingOdometer !== null ? r.closingOdometer.toLocaleString() : '—'}
                </td>
                <td className="px-3.5 py-2.5 font-mono-num">{r.plannedKm.toFixed(1)} km</td>
                <td className="px-3.5 py-2.5 font-mono-num">{r.odometerKm !== null ? `${r.odometerKm.toFixed(1)} km` : '—'}</td>
                <td className="px-3.5 py-2.5 font-mono-num">{r.gpsKm.toFixed(1)} km</td>
                <td className="px-3.5 py-2.5">
                  {r.reconciliationFlag ? (
                    <span className="inline-flex items-center gap-1 font-medium text-[#b45309]">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      {r.reconciliationFlag}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 font-medium text-[#15803d]">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      OK
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

// ---------- Module 10: Fuel Management ----------
export const FuelPanel: React.FC<{ vehicles: Vehicle[]; onToast: ToastFn }> = ({ vehicles, onToast }) => {
  const [logs, setLogs] = useState<FuelLogRecord[]>([]);
  const [showAdd, setShowAdd] = useState(false);
  const [vehicleId, setVehicleId] = useState(String(vehicles[0]?.id || ''));
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [litres, setLitres] = useState('');
  const [unitPrice, setUnitPrice] = useState('950');
  const [station, setStation] = useState('');
  const [odometer, setOdometer] = useState('');
  const [cardRef, setCardRef] = useState('');
  const [driverName, setDriverName] = useState('');
  const [notes, setNotes] = useState('');

  const load = () => api<FuelLogRecord[]>('/api/enterprise/fuel').then(setLogs).catch((e) => onToast(e.message, 'error'));
  useEffect(() => { load(); }, []);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vehicleId || !litres || !unitPrice) return onToast('Fill vehicle, litres, and price per litre.', 'error');
    try {
      await api('/api/enterprise/fuel', {
        method: 'POST',
        body: {
          vehicleId: Number(vehicleId),
          driverName: driverName.trim() || undefined,
          date,
          litres: Number(litres),
          unitPrice: Number(unitPrice),
          station,
          odometer: Number(odometer) || undefined,
          cardRef,
          notes,
        },
      });
      setLitres('');
      setStation('');
      setOdometer('');
      setCardRef('');
      setDriverName('');
      setNotes('');
      setShowAdd(false);
      onToast('Fuel purchase logged.', 'success');
      load();
    } catch (err: any) {
      onToast(err.message, 'error');
    }
  };

  const remove = async (id: number) => {
    await api(`/api/enterprise/fuel/${id}`, { method: 'DELETE' });
    load();
  };

  const byVehicle = vehicles.map((v) => ({
    name: v.plate,
    spend: logs.filter((l) => l.vehicleId === v.id).reduce((s, l) => s + l.totalAmount, 0),
  })).filter((x) => x.spend > 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 font-display text-lg font-bold text-[#0f2238]">
            <Fuel className="h-5 w-5 text-[#f57c1f]" />
            Fuel Management &amp; Efficiency
          </h2>
          <p className="text-xs text-[#526072]">
            Track fuel purchases, litres, odometer readings, km/L efficiency, cost/km, and anomaly alerts.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAdd((s) => !s)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#f57c1f] px-3 py-2 text-xs font-semibold text-white cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          Log fuel purchase
        </button>
      </div>

      {showAdd && (
        <form onSubmit={handleAdd} className="grid grid-cols-1 gap-2.5 rounded-xl border border-[#e2e8f0] bg-white p-3.5 sm:p-4 sm:grid-cols-2 lg:grid-cols-4">
          <select value={vehicleId} onChange={(e) => setVehicleId(e.target.value)} className={INPUT_CLS}>
            {vehicles.map((v) => <option key={v.id} value={v.id}>{v.plate}</option>)}
          </select>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={INPUT_CLS} />
          <input type="number" step="0.1" value={litres} onChange={(e) => setLitres(e.target.value)} placeholder="Litres" className={INPUT_CLS} />
          <input type="number" value={unitPrice} onChange={(e) => setUnitPrice(e.target.value)} placeholder="Price / litre (₦)" className={INPUT_CLS} />
          <input value={station} onChange={(e) => setStation(e.target.value)} placeholder="Fuel station" className={INPUT_CLS} />
          <input type="number" value={odometer} onChange={(e) => setOdometer(e.target.value)} placeholder="Odometer reading (km)" className={INPUT_CLS} />
          <input value={cardRef} onChange={(e) => setCardRef(e.target.value)} placeholder="Card / receipt ref" className={INPUT_CLS} />
          <input value={driverName} onChange={(e) => setDriverName(e.target.value)} placeholder="Driver name (optional)" className={INPUT_CLS} />
          <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Notes (e.g. tank top-up)" className={`${INPUT_CLS} sm:col-span-2 lg:col-span-3`} />
          <button type="submit" className="rounded-lg bg-[#0f2238] py-2 text-xs font-semibold text-white cursor-pointer">
            Save log
          </button>
        </form>
      )}

      {byVehicle.length > 0 && (
        <div className="rounded-xl border border-[#e2e8f0] bg-white p-4">
          <h3 className="text-xs font-bold text-[#0f2238]">Fuel Spend by Vehicle (₦)</h3>
          <div className="mt-2 h-48 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={byVehicle}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#526072' }} />
                <YAxis tick={{ fontSize: 11, fill: '#526072' }} />
                <Tooltip formatter={(val: unknown) => `₦${Number(val).toLocaleString()}`} />
                <Bar dataKey="spend" name="Fuel Spend" fill="#f57c1f" radius={[4, 4, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      <div className="overflow-x-auto rounded-xl border border-[#e2e8f0] bg-white">
        <table className="w-full text-left text-xs">
          <thead className="bg-[#f8fafc] text-[11px] font-semibold uppercase tracking-wide text-[#526072]">
            <tr>
              <th className="px-3.5 py-2.5">Date</th>
              <th className="px-3.5 py-2.5">Vehicle</th>
              <th className="px-3.5 py-2.5">Station / Ref</th>
              <th className="px-3.5 py-2.5">Qty &amp; Amount</th>
              <th className="px-3.5 py-2.5">Odometer</th>
              <th className="px-3.5 py-2.5">Efficiency</th>
              <th className="px-3.5 py-2.5"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#eef2f6]">
            {logs.map((f) => (
              <tr key={f.id}>
                <td className="px-3.5 py-2.5 font-mono-num">{f.date}</td>
                <td className="px-3.5 py-2.5 font-mono-num font-semibold text-[#0f2238]">{f.vehiclePlate}</td>
                <td className="px-3.5 py-2.5 text-[#334155]">
                  {f.station} {f.cardRef ? <span className="font-mono-num text-[11px] text-[#64748b]">· {f.cardRef}</span> : null}
                </td>
                <td className="px-3.5 py-2.5 font-mono-num">
                  {f.litres} L · <strong className="text-[#0f2238]">₦{f.totalAmount.toLocaleString()}</strong>
                </td>
                <td className="px-3.5 py-2.5 font-mono-num">{f.odometer.toLocaleString()} km</td>
                <td className="px-3.5 py-2.5">
                  {f.anomaly ? (
                    <span className="inline-flex items-center gap-1 font-medium text-[#b45309]">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      {f.anomaly}
                    </span>
                  ) : f.kmPerLitre ? (
                    <span className="font-mono-num text-[#15803d]">{f.kmPerLitre} km/L (₦{f.costPerKm}/km)</span>
                  ) : (
                    <span className="text-[#64748b]">Baseline</span>
                  )}
                </td>
                <td className="px-3.5 py-2.5 text-right">
                  <button type="button" onClick={() => remove(f.id)} className="text-[#b91c1c] p-1 hover:bg-red-50 rounded cursor-pointer">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

// ---------- Module 11: Preventive Maintenance & Hold ----------
export const MaintenancePanel: React.FC<{ vehicles: Vehicle[]; onToast: ToastFn }> = ({ vehicles, onToast }) => {
  const [records, setRecords] = useState<MaintenanceRecord[]>([]);
  const [showAdd, setShowAdd] = useState(false);
  const [vehicleId, setVehicleId] = useState(String(vehicles[0]?.id || ''));
  const [serviceType, setServiceType] = useState<MaintenanceRecord['serviceType']>('Routine Service');
  const [serviceDate, setServiceDate] = useState(new Date().toISOString().slice(0, 10));
  const [currentOdometer, setCurrentOdometer] = useState('');
  const [nextServiceOdometer, setNextServiceOdometer] = useState('');
  const [nextServiceDate, setNextServiceDate] = useState('');
  const [cost, setCost] = useState('');
  const [workshop, setWorkshop] = useState('');
  const [engineStatus, setEngineStatus] = useState<'Good' | 'Fair' | 'Critical'>('Good');
  const [tyreStatus, setTyreStatus] = useState<'Good' | 'Fair' | 'Critical'>('Good');
  const [batteryStatus, setBatteryStatus] = useState<'Good' | 'Fair' | 'Critical'>('Good');
  const [brakeStatus, setBrakeStatus] = useState<'Good' | 'Fair' | 'Critical'>('Good');
  const [notes, setNotes] = useState('');

  const load = () => api<MaintenanceRecord[]>('/api/enterprise/maintenance').then(setRecords).catch((e) => onToast(e.message, 'error'));
  useEffect(() => { load(); }, []);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await api<{ ok: boolean; holdActive: boolean }>('/api/enterprise/maintenance', {
        method: 'POST',
        body: {
          vehicleId: Number(vehicleId),
          serviceType,
          serviceDate,
          currentOdometer: Number(currentOdometer) || undefined,
          nextServiceOdometer: Number(nextServiceOdometer) || undefined,
          nextServiceDate: nextServiceDate || undefined,
          cost: Number(cost) || 0,
          workshop,
          engineStatus,
          tyreStatus,
          batteryStatus,
          brakeStatus,
          notes,
        },
      });
      setCurrentOdometer('');
      setNextServiceDate('');
      setCost('');
      setWorkshop('');
      setNotes('');
      setShowAdd(false);
      onToast(
        res.holdActive
          ? 'Maintenance logged — critical defect automatically placed vehicle on DISPATCH HOLD.'
          : 'Maintenance record saved.',
        res.holdActive ? 'info' : 'success',
      );
      load();
    } catch (err: any) {
      onToast(err.message, 'error');
    }
  };

  const clearHold = async (id: number) => {
    await api(`/api/enterprise/maintenance/${id}/clear`, { method: 'POST' });
    onToast('Maintenance hold cleared. Vehicle released to pool.', 'success');
    load();
  };

  const deleteMaint = async (id: number) => {
    await api(`/api/enterprise/maintenance/${id}`, { method: 'DELETE' });
    onToast('Maintenance record removed.', 'success');
    load();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 font-display text-lg font-bold text-[#0f2238]">
            <Wrench className="h-5 w-5 text-[#f57c1f]" />
            Preventive Maintenance &amp; Safety Holds
          </h2>
          <p className="text-xs text-[#526072]">
            Service schedules, component health tracking, repair spend, and automatic critical-defect dispatch holds.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAdd((s) => !s)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#f57c1f] px-3 py-2 text-xs font-semibold text-white cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          Log service / defect
        </button>
      </div>

      {showAdd && (
        <form onSubmit={handleAdd} className="grid grid-cols-1 gap-2.5 rounded-xl border border-[#e2e8f0] bg-white p-3.5 sm:p-4 sm:grid-cols-2 lg:grid-cols-4">
          <select value={vehicleId} onChange={(e) => setVehicleId(e.target.value)} className={INPUT_CLS}>
            {vehicles.map((v) => <option key={v.id} value={v.id}>{v.plate}</option>)}
          </select>
          <select value={serviceType} onChange={(e) => setServiceType(e.target.value as any)} className={INPUT_CLS}>
            <option value="Routine Service">Routine Service</option>
            <option value="Tyre Replacement">Tyre Replacement</option>
            <option value="Brake Service">Brake Service</option>
            <option value="Battery">Battery</option>
            <option value="Engine / Transmission">Engine / Transmission</option>
            <option value="Accident Repair">Accident Repair</option>
            <option value="Safety Inspection">Safety Inspection</option>
          </select>
          <input type="date" value={serviceDate} onChange={(e) => setServiceDate(e.target.value)} className={INPUT_CLS} />
          <input type="number" value={cost} onChange={(e) => setCost(e.target.value)} placeholder="Cost (₦)" className={INPUT_CLS} />
          <input value={workshop} onChange={(e) => setWorkshop(e.target.value)} placeholder="Workshop" className={INPUT_CLS} />
          <input type="number" value={currentOdometer} onChange={(e) => setCurrentOdometer(e.target.value)} placeholder="Current odo (km)" className={INPUT_CLS} />
          <input type="number" value={nextServiceOdometer} onChange={(e) => setNextServiceOdometer(e.target.value)} placeholder="Next service odo (km)" className={INPUT_CLS} />
          <label className="text-[11px] text-[#526072]">
            Next service date
            <input type="date" value={nextServiceDate} onChange={(e) => setNextServiceDate(e.target.value)} className={INPUT_CLS} />
          </label>
          <select value={engineStatus} onChange={(e) => setEngineStatus(e.target.value as any)} className={INPUT_CLS}>
            <option value="Good">Engine: Good</option>
            <option value="Fair">Engine: Fair</option>
            <option value="Critical">Engine: Critical (Hold)</option>
          </select>
          <select value={brakeStatus} onChange={(e) => setBrakeStatus(e.target.value as any)} className={INPUT_CLS}>
            <option value="Good">Brakes: Good</option>
            <option value="Fair">Brakes: Fair</option>
            <option value="Critical">Brakes: Critical (Hold)</option>
          </select>
          <select value={tyreStatus} onChange={(e) => setTyreStatus(e.target.value as any)} className={INPUT_CLS}>
            <option value="Good">Tyres: Good</option>
            <option value="Fair">Tyres: Fair</option>
            <option value="Critical">Tyres: Critical (Hold)</option>
          </select>
          <select value={batteryStatus} onChange={(e) => setBatteryStatus(e.target.value as any)} className={INPUT_CLS}>
            <option value="Good">Battery: Good</option>
            <option value="Fair">Battery: Fair</option>
            <option value="Critical">Battery: Critical (Hold)</option>
          </select>
          <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Work notes" className={`${INPUT_CLS} sm:col-span-2 lg:col-span-4`} />
          <button type="submit" className="col-span-1 rounded-lg bg-[#0f2238] py-2 text-xs font-semibold text-white sm:col-span-2 lg:col-span-4 cursor-pointer">
            Save maintenance record
          </button>
        </form>
      )}

      <div className="space-y-2.5">
        {records.map((m) => {
          const onHold = m.criticalDefect && !m.cleared;
          return (
            <div key={m.id} className="rounded-xl border border-[#e2e8f0] bg-white p-4 text-xs flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono-num font-bold text-[#0f2238]">{m.vehiclePlate}</span>
                  <span className="font-semibold text-[#334155]">{m.serviceType}</span>
                  <span className="font-mono-num text-[#64748b]">{m.serviceDate}</span>
                  {onHold && <span className="font-semibold text-[#b91c1c]">HOLD ACTIVE (Dispatch blocked)</span>}
                </div>
                <p className="text-[#526072]">
                  Engine: {m.engineStatus} · Brakes: {m.brakeStatus} · Tyres: {m.tyreStatus} · Battery: {m.batteryStatus}
                </p>
                <p className="font-mono-num text-[11px] text-[#64748b]">
                  Cost: ₦{m.cost.toLocaleString()} · Workshop: {m.workshop || '—'} · Next service: {m.nextServiceOdometer.toLocaleString()} km
                </p>
                {m.notes && <p className="text-[#334155]">{m.notes}</p>}
              </div>
              <div className="flex items-center gap-2">
                {onHold && (
                  <button
                    type="button"
                    onClick={() => clearHold(m.id)}
                    className="rounded-lg bg-[#168a4a] px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                  >
                    Clear hold &amp; release
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => deleteMaint(m.id)}
                  className="text-[#b91c1c] p-1.5 hover:bg-red-50 rounded cursor-pointer"
                  title="Delete maintenance record"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

// ---------- Module 13: Incident, Accident & Security Management ----------
export const IncidentsPanel: React.FC<{ vehicles: Vehicle[]; onToast: ToastFn }> = ({ vehicles, onToast }) => {
  const [incidents, setIncidents] = useState<IncidentRecord[]>([]);
  const [showAdd, setShowAdd] = useState(false);
  const [vehicleId, setVehicleId] = useState(String(vehicles[0]?.id || ''));
  const [type, setType] = useState<IncidentRecord['type']>('Vehicle Breakdown');
  const [severity, setSeverity] = useState<IncidentRecord['severity']>('medium');
  const [location, setLocation] = useState('');
  const [driverName, setDriverName] = useState('');
  const [occurredAt, setOccurredAt] = useState('');
  const [evidenceNotes, setEvidenceNotes] = useState('');
  const [description, setDescription] = useState('');
  const [resDrafts, setResDrafts] = useState<Record<number, string>>({});

  const load = () => api<IncidentRecord[]>('/api/enterprise/incidents').then((rows) => {
    setIncidents(rows);
    const map: Record<number, string> = {};
    rows.forEach((r) => { map[r.id] = r.resolutionNotes || ''; });
    setResDrafts(map);
  }).catch((e) => onToast(e.message, 'error'));
  useEffect(() => { load(); }, []);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!description.trim()) return onToast('Describe the incident.', 'error');
    try {
      await api('/api/enterprise/incidents', {
        method: 'POST',
        body: {
          vehicleId: Number(vehicleId),
          driverName: driverName.trim() || undefined,
          type,
          severity,
          location,
          occurredAt: occurredAt || undefined,
          evidenceNotes: evidenceNotes.trim() || undefined,
          description,
        },
      });
      setLocation('');
      setDriverName('');
      setOccurredAt('');
      setEvidenceNotes('');
      setDescription('');
      setShowAdd(false);
      onToast('Incident recorded.', 'success');
      load();
    } catch (err: any) {
      onToast(err.message, 'error');
    }
  };

  const updateIncident = async (id: number, patch: Partial<Pick<IncidentRecord, 'status' | 'resolutionNotes'>>) => {
    await api(`/api/enterprise/incidents/${id}`, { method: 'PUT', body: patch });
    onToast('Incident updated.', 'success');
    load();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 font-display text-lg font-bold text-[#0f2238]">
            <ShieldAlert className="h-5 w-5 text-[#f57c1f]" />
            Incidents, Accidents &amp; Security
          </h2>
          <p className="text-xs text-[#526072]">
            Track accidents, breakdowns, security threats, traffic violations, and resolution progress.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAdd((s) => !s)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#f57c1f] px-3 py-2 text-xs font-semibold text-white cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          Report incident
        </button>
      </div>

      {showAdd && (
        <form onSubmit={handleAdd} className="grid grid-cols-1 gap-2.5 rounded-xl border border-[#e2e8f0] bg-white p-3.5 sm:p-4 sm:grid-cols-2 lg:grid-cols-4">
          <select value={vehicleId} onChange={(e) => setVehicleId(e.target.value)} className={INPUT_CLS}>
            {vehicles.map((v) => <option key={v.id} value={v.id}>{v.plate}</option>)}
          </select>
          <select value={type} onChange={(e) => setType(e.target.value as any)} className={INPUT_CLS}>
            <option value="Road Accident">Road Accident</option>
            <option value="Vehicle Breakdown">Vehicle Breakdown</option>
            <option value="Theft / Attempted Theft">Theft / Attempted Theft</option>
            <option value="Security Threat">Security Threat</option>
            <option value="Traffic Violation">Traffic Violation</option>
            <option value="Passenger Safety">Passenger Safety</option>
            <option value="Vehicle Damage">Vehicle Damage</option>
          </select>
          <select value={severity} onChange={(e) => setSeverity(e.target.value as any)} className={INPUT_CLS}>
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
            <option value="critical">Critical</option>
          </select>
          <input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Location" className={INPUT_CLS} />
          <input value={driverName} onChange={(e) => setDriverName(e.target.value)} placeholder="Driver involved" className={INPUT_CLS} />
          <input type="datetime-local" value={occurredAt} onChange={(e) => setOccurredAt(e.target.value)} className={INPUT_CLS} />
          <input value={evidenceNotes} onChange={(e) => setEvidenceNotes(e.target.value)} placeholder="Evidence / police / photo ref" className={`${INPUT_CLS} sm:col-span-2`} />
          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Incident details, injuries, third parties, action taken"
            className={`${INPUT_CLS} sm:col-span-2 lg:col-span-4`}
          />
          <button type="submit" className="col-span-1 rounded-lg bg-[#0f2238] py-2 text-xs font-semibold text-white sm:col-span-2 lg:col-span-4 cursor-pointer">
            Submit incident report
          </button>
        </form>
      )}

      {incidents.length === 0 ? (
        <p className="rounded-xl border border-dashed border-[#cbd5e1] bg-white p-6 text-center text-xs text-[#526072]">
          No incidents recorded. Zero open safety events.
        </p>
      ) : (
        <div className="space-y-2.5">
          {incidents.map((inc) => (
            <div key={inc.id} className="rounded-xl border border-[#e2e8f0] bg-white p-4 text-xs flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono-num font-bold text-[#0f2238]">{inc.vehiclePlate}</span>
                  <span className="font-semibold text-[#0f2238]">{inc.type}</span>
                  <span className={`font-semibold uppercase text-[10px] ${inc.severity === 'critical' || inc.severity === 'high' ? 'text-[#b91c1c]' : 'text-[#b45309]'}`}>
                    {inc.severity}
                  </span>
                </div>
                <p className="text-[#334155]">{inc.description}</p>
                <p className="text-[11px] text-[#64748b]">
                  {inc.location || 'Location not specified'} · Driver: {inc.driverName || '—'} · Reported by {inc.reportedBy}
                  {inc.evidenceNotes ? ` · Evidence: ${inc.evidenceNotes}` : ''}
                </p>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <input
                    value={resDrafts[inc.id] ?? ''}
                    onChange={(e) => setResDrafts((p) => ({ ...p, [inc.id]: e.target.value }))}
                    placeholder="Resolution / investigation notes…"
                    className="min-w-0 w-full sm:w-auto sm:min-w-[220px] flex-1 rounded-lg border border-[#cbd5e1] bg-[#f8fafc] px-2.5 py-1 text-[11px]"
                  />
                  <button
                    type="button"
                    onClick={() => updateIncident(inc.id, { resolutionNotes: resDrafts[inc.id] || '' })}
                    className="rounded-lg bg-[#0f2238] px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer"
                  >
                    Save note
                  </button>
                </div>
              </div>
              <select
                value={inc.status}
                onChange={(e) => updateIncident(inc.id, { status: e.target.value as any })}
                className="rounded-lg border border-[#cbd5e1] bg-[#f8fafc] px-2.5 py-1.5 text-xs font-medium"
              >
                <option value="open">Open</option>
                <option value="investigating">Investigating</option>
                <option value="resolved">Resolved</option>
              </select>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

// ---------- Module 14: Vendor & External Hire Management ----------
export const VendorsPanel: React.FC<{ onToast: ToastFn }> = ({ onToast }) => {
  const [vendors, setVendors] = useState<VendorRecord[]>([]);
  const [hires, setHires] = useState<HireRequestRecord[]>([]);
  const [sub, setSub] = useState<'hires' | 'vendors'>('hires');

  const [vName, setVName] = useState('');
  const [vContact, setVContact] = useState('');
  const [vPhone, setVPhone] = useState('');
  const [vRate, setVRate] = useState('65000');
  const [vExpiry, setVExpiry] = useState('');
  const [vSla, setVSla] = useState('90');
  const [vCompliant, setVCompliant] = useState(true);
  const [vNotes, setVNotes] = useState('');
  const [editingVendor, setEditingVendor] = useState<VendorRecord | null>(null);

  const [hVendorId, setHVendorId] = useState('');
  const [hDept, setHDept] = useState('Operations');
  const [hCat, setHCat] = useState<VehicleCategory>('SUV');
  const [hDays, setHDays] = useState('2');
  const [hInvoice, setHInvoice] = useState('');
  const [hPurpose, setHPurpose] = useState('');

  const load = async () => {
    const [vs, hs] = await Promise.all([
      api<VendorRecord[]>('/api/enterprise/vendors'),
      api<HireRequestRecord[]>('/api/enterprise/hires'),
    ]);
    setVendors(vs);
    setHires(hs);
    if (!hVendorId && vs[0]) setHVendorId(String(vs[0].id));
  };
  useEffect(() => { load().catch((e) => onToast(e.message, 'error')); }, []);

  const addVendor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vName.trim()) return onToast('Enter vendor name.', 'error');
    await api('/api/enterprise/vendors', {
      method: 'POST',
      body: {
        name: vName.trim(),
        contactName: vContact,
        phone: vPhone,
        dailyRate: Number(vRate) || 0,
        contractExpiry: vExpiry,
        slaScore: Number(vSla) || 0,
        compliant: vCompliant,
        notes: vNotes,
        categories: ['Sedan', 'SUV', 'Bus'],
      },
    });
    setVName(''); setVContact(''); setVPhone(''); setVExpiry(''); setVNotes('');
    onToast('Approved vendor added.', 'success');
    load();
  };

  const deleteVendor = async (id: number) => {
    await api(`/api/enterprise/vendors/${id}`, { method: 'DELETE' });
    onToast('Vendor removed.', 'success');
    load();
  };

  const addHire = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hVendorId) return onToast('Choose a vendor.', 'error');
    await api('/api/enterprise/hires', {
      method: 'POST',
      body: {
        vendorId: Number(hVendorId),
        department: hDept,
        vehicleCategory: hCat,
        days: Number(hDays) || 1,
        invoiceRef: hInvoice,
        purpose: hPurpose,
      },
    });
    setHInvoice(''); setHPurpose('');
    onToast('External hire request logged.', 'success');
    load();
  };

  const setHireStatus = async (id: number, status: HireRequestRecord['status']) => {
    await api(`/api/enterprise/hires/${id}`, { method: 'PUT', body: { status } });
    load();
  };

  const selectedVendor = vendors.find((v) => String(v.id) === hVendorId);
  const estExternal = (selectedVendor?.dailyRate || 65000) * (Number(hDays) || 1);
  const estInternal = 18500 * (Number(hDays) || 1);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 font-display text-lg font-bold text-[#0f2238]">
            <Building2 className="h-5 w-5 text-[#f57c1f]" />
            Vendors &amp; External Vehicle Hire
          </h2>
          <p className="text-xs text-[#526072]">
            Manage approved rental vendors, compare internal vs external cost, and detect duplicate invoices.
          </p>
        </div>
        <div className="flex gap-1.5 rounded-lg bg-slate-100 p-1">
          <button type="button" onClick={() => setSub('hires')} className={`rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer ${sub === 'hires' ? 'bg-[#0f2238] text-white' : 'text-[#526072]'}`}>
            Hire Requests ({hires.length})
          </button>
          <button type="button" onClick={() => setSub('vendors')} className={`rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer ${sub === 'vendors' ? 'bg-[#0f2238] text-white' : 'text-[#526072]'}`}>
            Vendors ({vendors.length})
          </button>
        </div>
      </div>

      {sub === 'hires' ? (
        <div className="space-y-4">
          <form onSubmit={addHire} className="grid grid-cols-1 gap-2.5 rounded-xl border border-[#e2e8f0] bg-white p-3.5 sm:p-4 sm:grid-cols-2 lg:grid-cols-3">
            <select value={hVendorId} onChange={(e) => setHVendorId(e.target.value)} className={INPUT_CLS}>
              {vendors.map((v) => <option key={v.id} value={v.id}>{v.name} (₦{v.dailyRate.toLocaleString()}/d)</option>)}
            </select>
            <input value={hDept} onChange={(e) => setHDept(e.target.value)} placeholder="Department" className={INPUT_CLS} />
            <select value={hCat} onChange={(e) => setHCat(e.target.value as any)} className={INPUT_CLS}>
              <option value="Sedan">Sedan</option>
              <option value="SUV">SUV</option>
              <option value="Bus">Bus</option>
              <option value="Van">Van</option>
              <option value="Truck">Truck</option>
            </select>
            <input type="number" min={1} value={hDays} onChange={(e) => setHDays(e.target.value)} placeholder="Days" className={INPUT_CLS} />
            <input value={hInvoice} onChange={(e) => setHInvoice(e.target.value)} placeholder="Invoice ref (checked for duplicates)" className={INPUT_CLS} />
            <input value={hPurpose} onChange={(e) => setHPurpose(e.target.value)} placeholder="Purpose" className={INPUT_CLS} />
            <div className="col-span-1 sm:col-span-2 lg:col-span-3 rounded-lg bg-[#f8fafc] border border-[#e2e8f0] px-3 py-2 text-[11px] text-[#334155] flex flex-wrap justify-between gap-2 font-mono-num">
              <span>Est. internal pool cost: <strong>₦{estInternal.toLocaleString()}</strong></span>
              <span>Est. external hire cost: <strong className="text-[#b45309]">₦{estExternal.toLocaleString()}</strong></span>
              <span>Variance: <strong>+₦{Math.max(0, estExternal - estInternal).toLocaleString()}</strong></span>
            </div>
            <button type="submit" className="col-span-1 rounded-lg bg-[#f57c1f] py-2 text-xs font-semibold text-white sm:col-span-2 lg:col-span-3 cursor-pointer">
              Create external hire request
            </button>
          </form>

          <div className="space-y-2">
            {hires.map((h) => (
              <div key={h.id} className="rounded-xl border border-[#e2e8f0] bg-white p-4 text-xs flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-semibold text-[#0f2238]">
                    {h.vendorName} · {h.vehicleCategory} ({h.days} day{h.days > 1 ? 's' : ''})
                  </p>
                  <p className="text-[11px] text-[#526072] font-mono-num">
                    ₦{h.totalCost.toLocaleString()} · Dept: {h.department} · Invoice: {h.invoiceRef || '—'}
                  </p>
                  {h.duplicateInvoice && (
                    <p className="mt-1 inline-flex items-center gap-1 font-semibold text-[#b91c1c]">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      DUPLICATE INVOICE DETECTED — hold payment for audit
                    </p>
                  )}
                </div>
                <select
                  value={h.status}
                  onChange={(e) => setHireStatus(h.id, e.target.value as any)}
                  className="rounded-lg border border-[#cbd5e1] bg-[#f8fafc] px-2.5 py-1.5 text-xs"
                >
                  <option value="requested">Requested</option>
                  <option value="approved">Approved</option>
                  <option value="rejected">Rejected</option>
                  <option value="completed">Completed</option>
                </select>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <form onSubmit={addVendor} className="grid grid-cols-1 gap-2.5 rounded-xl border border-[#e2e8f0] bg-white p-3.5 sm:p-4 sm:grid-cols-2 lg:grid-cols-4">
            <input value={vName} onChange={(e) => setVName(e.target.value)} placeholder="Vendor name" className={INPUT_CLS} />
            <input value={vContact} onChange={(e) => setVContact(e.target.value)} placeholder="Contact person" className={INPUT_CLS} />
            <input value={vPhone} onChange={(e) => setVPhone(e.target.value)} placeholder="Phone" className={INPUT_CLS} />
            <input type="number" value={vRate} onChange={(e) => setVRate(e.target.value)} placeholder="Daily rate (₦)" className={INPUT_CLS} />
            <input type="date" value={vExpiry} onChange={(e) => setVExpiry(e.target.value)} className={INPUT_CLS} />
            <input type="number" min={0} max={100} value={vSla} onChange={(e) => setVSla(e.target.value)} placeholder="SLA score %" className={INPUT_CLS} />
            <input value={vNotes} onChange={(e) => setVNotes(e.target.value)} placeholder="Contract / service notes" className={INPUT_CLS} />
            <label className="flex items-center gap-2 text-xs text-[#334155]">
              <input type="checkbox" checked={vCompliant} onChange={(e) => setVCompliant(e.target.checked)} />
              Compliant vendor
            </label>
            <button type="submit" className="col-span-1 rounded-lg bg-[#0f2238] py-2 text-xs font-semibold text-white sm:col-span-2 lg:col-span-4 cursor-pointer">
              Add approved vendor
            </button>
          </form>

          <div className="grid gap-3 md:grid-cols-2">
            {vendors.map((v) => (
              <div key={v.id} className="rounded-xl border border-[#e2e8f0] bg-white p-4 text-xs space-y-1">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-bold text-[#0f2238]">{v.name}</p>
                    <p className="text-[#526072]">{v.contactName} · {v.phone}</p>
                  </div>
                  <div className="flex items-center gap-1">
                    <button type="button" onClick={() => setEditingVendor(v)} className="p-1 text-[#0f2238] hover:bg-slate-100 rounded cursor-pointer" title="Edit vendor">
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button type="button" onClick={() => deleteVendor(v.id)} className="p-1 text-[#b91c1c] hover:bg-red-50 rounded cursor-pointer" title="Delete vendor">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <p className="font-mono-num text-[#0f2238]">
                  ₦{v.dailyRate.toLocaleString()}/day · SLA score: {v.slaScore}% · {v.compliant ? 'Compliant' : 'Non-compliant'}
                </p>
                <p className="text-[11px] text-[#64748b]">Contract expiry: {v.contractExpiry || '—'}</p>
                {v.notes && <p className="text-[11px] text-[#526072]">{v.notes}</p>}
              </div>
            ))}
          </div>

          {editingVendor && (
            <div className="fixed inset-0 z-[2100] flex items-center justify-center bg-[#0f2238]/60 p-3 sm:p-4">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await api(`/api/enterprise/vendors/${editingVendor.id}`, { method: 'PUT', body: editingVendor });
                  onToast('Vendor updated.', 'success');
                  setEditingVendor(null);
                  load();
                }}
                className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl border border-[#e2e8f0] bg-white p-4 sm:p-5 space-y-3 text-xs shadow-2xl"
              >
                <div className="flex items-center justify-between border-b border-[#e2e8f0] pb-2">
                  <h3 className="text-sm font-bold text-[#0f2238]">Edit Vendor</h3>
                  <button type="button" onClick={() => setEditingVendor(null)} className="cursor-pointer"><X className="h-4 w-4" /></button>
                </div>
                <input value={editingVendor.name} onChange={(e) => setEditingVendor({ ...editingVendor, name: e.target.value })} placeholder="Vendor name" className={INPUT_CLS} />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input value={editingVendor.contactName} onChange={(e) => setEditingVendor({ ...editingVendor, contactName: e.target.value })} placeholder="Contact" className={INPUT_CLS} />
                  <input value={editingVendor.phone} onChange={(e) => setEditingVendor({ ...editingVendor, phone: e.target.value })} placeholder="Phone" className={INPUT_CLS} />
                  <input type="number" value={editingVendor.dailyRate} onChange={(e) => setEditingVendor({ ...editingVendor, dailyRate: Number(e.target.value) })} placeholder="Daily rate" className={INPUT_CLS} />
                  <input type="number" min={0} max={100} value={editingVendor.slaScore} onChange={(e) => setEditingVendor({ ...editingVendor, slaScore: Number(e.target.value) })} placeholder="SLA %" className={INPUT_CLS} />
                  <input type="date" value={editingVendor.contractExpiry} onChange={(e) => setEditingVendor({ ...editingVendor, contractExpiry: e.target.value })} className={INPUT_CLS} />
                  <label className="flex items-center gap-2"><input type="checkbox" checked={editingVendor.compliant} onChange={(e) => setEditingVendor({ ...editingVendor, compliant: e.target.checked })} />Compliant</label>
                </div>
                <input value={editingVendor.notes} onChange={(e) => setEditingVendor({ ...editingVendor, notes: e.target.value })} placeholder="Notes" className={INPUT_CLS} />
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setEditingVendor(null)} className="rounded-lg bg-slate-100 px-3 py-2 font-semibold cursor-pointer">Cancel</button>
                  <button type="submit" className="rounded-lg bg-[#f57c1f] px-4 py-2 font-semibold text-white cursor-pointer">Save</button>
                </div>
              </form>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
