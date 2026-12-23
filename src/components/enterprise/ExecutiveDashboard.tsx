import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Car,
  CheckCircle2,
  Clock,
  FileWarning,
  Info,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../../lib/api.ts';
import type { EnterpriseDashboardData, IntelligenceAlert } from '../../types.ts';

interface Props {
  onNavigate?: (tab: 'compliance' | 'maintenance' | 'fuel' | 'drivers' | 'incidents' | 'requests' | 'mileage') => void;
}

export const ExecutiveDashboard: React.FC<Props> = ({ onNavigate }) => {
  const [data, setData] = useState<EnterpriseDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [severityFilter, setSeverityFilter] = useState<'all' | IntelligenceAlert['severity']>('all');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api<EnterpriseDashboardData>('/api/enterprise/dashboard');
      setData(res);
    } catch (err: any) {
      setError(err.message || 'Could not load executive dashboard.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const filteredAlerts = useMemo(() => {
    if (!data) return [];
    return severityFilter === 'all'
      ? data.alerts
      : data.alerts.filter((a) => a.severity === severityFilter);
  }, [data, severityFilter]);

  if (loading && !data) {
    return <div className="p-8 text-center text-sm text-[#526072]">Loading executive dashboard…</div>;
  }
  if (error || !data) {
    return (
      <div className="p-8 text-center">
        <p className="text-sm font-medium text-[#b91c1c]">{error || 'No dashboard data available.'}</p>
        <button
          type="button"
          onClick={load}
          className="mt-3 rounded-lg bg-[#0f2238] px-4 py-2 text-xs font-semibold text-white cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  const { kpis } = data;
  const costBreakdown = [
    { name: 'Fuel', value: kpis.fuelSpend, color: '#f57c1f' },
    { name: 'Maintenance', value: kpis.maintenanceSpend, color: '#0f2238' },
    { name: 'External Hire', value: kpis.hireSpend, color: '#2563c9' },
  ].filter((x) => x.value > 0);

  const cards = [
    { label: 'Total Vehicles', value: kpis.totalVehicles, sub: `${kpis.availableVehicles} available · ${kpis.onTripVehicles} on trip`, icon: Car },
    { label: 'Fleet Utilisation', value: `${kpis.fleetUtilisation}%`, sub: `${kpis.maintenanceVehicles} in maintenance / hold`, icon: TrendingUp },
    { label: 'Qualified Drivers Free', value: `${kpis.qualifiedDriversAvailable} / ${kpis.totalDrivers}`, sub: 'Certified & valid licence', icon: Users },
    { label: 'Pending Approvals', value: kpis.pendingApprovals, sub: `Avg turnaround: ${kpis.avgTurnaroundMin} min`, icon: Clock, nav: 'requests' as const },
    { label: 'Total Distance', value: `${kpis.totalKm.toLocaleString()} km`, sub: `${kpis.totalTrips} recorded trips`, icon: CheckCircle2 },
    { label: 'Total Operating Cost', value: `₦${kpis.totalOperatingCost.toLocaleString()}`, sub: `₦${kpis.costPerKm.toLocaleString()} per km`, icon: Wallet },
    { label: 'Fuel Spend', value: `₦${kpis.fuelSpend.toLocaleString()}`, sub: 'Logged station purchases', icon: Wallet, nav: 'fuel' as const },
    { label: 'Maintenance Spend', value: `₦${kpis.maintenanceSpend.toLocaleString()}`, sub: 'Preventive & repairs', icon: FileWarning, nav: 'maintenance' as const },
    { label: 'External Hire Spend', value: `₦${kpis.hireSpend.toLocaleString()}`, sub: 'Approved vendor rentals', icon: Car },
    { label: 'Document Compliance', value: `${kpis.validDocs} valid`, sub: `${kpis.expiringDocs} expiring · ${kpis.expiredDocs} expired`, icon: ShieldAlert, nav: 'compliance' as const },
    { label: 'Open Incidents', value: kpis.openIncidents, sub: 'Safety & breakdown log', icon: AlertTriangle, nav: 'incidents' as const },
    { label: 'Active Exceptions', value: kpis.exceptionsCount, sub: 'Critical & warning alerts', icon: Sparkles },
  ];

  const severityMeta: Record<IntelligenceAlert['severity'], { cls: string; icon: React.ReactNode; label: string }> = {
    critical: { cls: 'border-red-200 bg-red-50 text-[#991b1b]', icon: <ShieldAlert className="h-4 w-4 shrink-0" />, label: 'Critical' },
    warning: { cls: 'border-amber-200 bg-amber-50 text-[#92400e]', icon: <AlertTriangle className="h-4 w-4 shrink-0" />, label: 'Warning' },
    opportunity: { cls: 'border-blue-200 bg-blue-50 text-[#1e40af]', icon: <Sparkles className="h-4 w-4 shrink-0" />, label: 'Opportunity' },
    info: { cls: 'border-[#e2e8f0] bg-[#f8fafc] text-[#334155]', icon: <Info className="h-4 w-4 shrink-0" />, label: 'Info' },
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-[#0f2238]">Executive Fleet Intelligence</h2>
          <p className="text-xs text-[#526072]">
            Explainable, rule-based operational KPIs, compliance holds, and optimisation recommendations.
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-2 text-xs font-semibold text-[#0f2238] hover:bg-slate-200 min-h-[36px] cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {cards.map((c) => {
          const Icon = c.icon;
          const inner = (
            <>
              <div className="flex items-center justify-between gap-2 text-[#526072]">
                <span className="text-[11px] font-medium">{c.label}</span>
                <Icon className="h-3.5 w-3.5 text-[#f57c1f]" />
              </div>
              <p className="mt-1.5 font-mono-num text-xl font-bold text-[#0f2238]">{c.value}</p>
              <p className="mt-0.5 text-[11px] text-[#64748b]">{c.sub}</p>
            </>
          );
          if (c.nav && onNavigate) {
            return (
              <button
                key={c.label}
                type="button"
                onClick={() => onNavigate(c.nav!)}
                className="rounded-xl border border-[#e2e8f0] bg-white p-3.5 text-left transition hover:border-[#0f2238] cursor-pointer"
              >
                {inner}
              </button>
            );
          }
          return (
            <div key={c.label} className="rounded-xl border border-[#e2e8f0] bg-white p-3.5">
              {inner}
            </div>
          );
        })}
      </div>

      {/* Charts */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-[#e2e8f0] bg-white p-4">
          <h3 className="text-sm font-bold text-[#0f2238]">Regional Fleet Capacity &amp; Trips</h3>
          <div className="mt-3 h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.regionalBreakdown}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="region" tick={{ fontSize: 11, fill: '#526072' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#526072' }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="vehicles" name="Vehicles" fill="#0f2238" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                <Bar dataKey="available" name="Available" fill="#168a4a" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                <Bar dataKey="trips" name="Trips" fill="#f57c1f" radius={[4, 4, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-[#e2e8f0] bg-white p-4">
          <h3 className="text-sm font-bold text-[#0f2238]">Operating Cost Breakdown (₦)</h3>
          <div className="mt-3 h-60 w-full">
            {costBreakdown.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-[#64748b]">
                Log fuel, maintenance, or vendor hire to see cost distribution.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={costBreakdown}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    outerRadius={80}
                    label={({ name, value }) => `${name}: ₦${Number(value).toLocaleString()}`}
                    isAnimationActive={false}
                  >
                    {costBreakdown.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(val: unknown) => `₦${Number(val).toLocaleString()}`} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* Explainable Intelligence Alerts */}
      <div className="rounded-xl border border-[#e2e8f0] bg-white p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[#0f2238]">
              Intelligence Alerts &amp; Recommendations ({filteredAlerts.length})
            </h3>
            <p className="text-[11px] text-[#526072]">
              Every recommendation is transparent, rule-based, auditable, and requires human approval before action.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(['all', 'critical', 'warning', 'opportunity', 'info'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSeverityFilter(s)}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold capitalize transition cursor-pointer ${
                  severityFilter === s
                    ? 'bg-[#0f2238] text-white'
                    : 'bg-slate-100 text-[#526072] hover:bg-slate-200'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        {filteredAlerts.length === 0 ? (
          <p className="rounded-lg bg-[#f8fafc] p-4 text-center text-xs text-[#526072]">
            No alerts in this category. Fleet operations look healthy.
          </p>
        ) : (
          <div className="space-y-2">
            {filteredAlerts.map((a) => {
              const meta = severityMeta[a.severity];
              return (
                <div
                  key={a.id}
                  className={`flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-xs ${meta.cls}`}
                >
                  <div className="mt-0.5">{meta.icon}</div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2">
                      <span className="font-semibold">{a.title}</span>
                      <span className="text-[10px] font-semibold uppercase tracking-wide opacity-75">
                        {a.category} · {meta.label}
                      </span>
                    </div>
                    <p className="mt-0.5 opacity-90">{a.detail}</p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
