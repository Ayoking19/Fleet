import React, { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, FileText, Printer, X } from 'lucide-react';
import { api, downloadManagementReportCsv, downloadReportCsv, formatDateTime } from '../lib/api.ts';
import type {
  ManagementReport,
  ManagementReportType,
  OfficialUser,
  ReportData,
  Role,
  Vehicle,
} from '../types.ts';

const MGMT_REPORTS: { id: ManagementReportType; label: string }[] = [
  { id: 'utilisation', label: 'Fleet Utilisation' },
  { id: 'cost', label: 'Transport Cost' },
  { id: 'driver_performance', label: 'Driver Performance' },
  { id: 'compliance', label: 'Vehicle Compliance' },
  { id: 'trip_efficiency', label: 'Trip Efficiency' },
];

interface Props {
  role: Role;
  users?: OfficialUser[];
  vehicles?: Vehicle[];
  defaultTitle?: string;
  onClose?: () => void;
  compact?: boolean;
  onToast: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

type RangePreset = 'all' | '7d' | '30d' | 'custom';

function rangeToDates(preset: RangePreset, customFrom: string, customTo: string) {
  const fmt = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  if (preset === '7d') {
    const end = new Date();
    const start = new Date(Date.now() - 6 * 86400e3);
    return { from: fmt(start), to: fmt(end) };
  }
  if (preset === '30d') {
    const end = new Date();
    const start = new Date(Date.now() - 29 * 86400e3);
    return { from: fmt(start), to: fmt(end) };
  }
  if (preset === 'custom') return { from: customFrom, to: customTo };
  return { from: '', to: '' };
}

export const ReportsPanel: React.FC<Props> = ({
  role,
  users = [],
  vehicles = [],
  defaultTitle,
  onClose,
  compact = false,
  onToast,
}) => {
  const isAdmin = role === 'admin';
  const [reportMode, setReportMode] = useState<'trips' | 'management'>('trips');
  const [mgmtType, setMgmtType] = useState<ManagementReportType>('utilisation');
  const [mgmtReport, setMgmtReport] = useState<ManagementReport | null>(null);
  const [mgmtLoading, setMgmtLoading] = useState(false);

  const [scope, setScope] = useState<'company' | 'official' | 'vehicle'>(isAdmin ? 'company' : 'company');
  const [targetId, setTargetId] = useState<string>('');
  const [rangePreset, setRangePreset] = useState<RangePreset>('all');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [report, setReport] = useState<ReportData | null>(null);
  const [loading, setLoading] = useState(true);
  const [exportingCsv, setExportingCsv] = useState(false);

  // Ensure sensible default target when admin switches scope
  useEffect(() => {
    if (!isAdmin) return;
    if (scope === 'official' && !users.some((u) => String(u.id) === targetId)) {
      setTargetId(users[0] ? String(users[0].id) : '');
    } else if (scope === 'vehicle' && !vehicles.some((v) => String(v.id) === targetId)) {
      setTargetId(vehicles[0] ? String(vehicles[0].id) : '');
    } else if (scope === 'company') {
      setTargetId('');
    }
  }, [isAdmin, scope, users, vehicles]);

  const queryString = useMemo(() => {
    const params = new URLSearchParams();
    if (isAdmin) {
      params.set('scope', scope);
      if (scope !== 'company' && targetId) params.set('targetId', targetId);
    }
    const { from, to } = rangeToDates(rangePreset, customFrom, customTo);
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    return params.toString();
  }, [isAdmin, scope, targetId, rangePreset, customFrom, customTo]);

  useEffect(() => {
    if (isAdmin && scope !== 'company' && !targetId) {
      setReport(null);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    api<ReportData>(`/api/reports?${queryString}`)
      .then((data) => {
        if (!cancelled) setReport(data);
      })
      .catch((err: any) => {
        if (!cancelled) onToast(err.message || 'Could not load report.', 'error');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [queryString, isAdmin, scope, targetId]);

  useEffect(() => {
    if (!isAdmin || reportMode !== 'management') return;
    let cancelled = false;
    setMgmtLoading(true);
    api<ManagementReport>(`/api/enterprise/reports/${mgmtType}`)
      .then((data) => {
        if (!cancelled) setMgmtReport(data);
      })
      .catch((err: any) => {
        if (!cancelled) onToast(err.message || 'Could not load management report.', 'error');
      })
      .finally(() => {
        if (!cancelled) setMgmtLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isAdmin, reportMode, mgmtType]);

  const handleCsv = async () => {
    setExportingCsv(true);
    try {
      if (isAdmin && reportMode === 'management') {
        await downloadManagementReportCsv(mgmtType);
        onToast('Management CSV report downloaded.', 'success');
      } else {
        await downloadReportCsv(queryString);
        onToast('CSV trip report downloaded.', 'success');
      }
    } catch (err: any) {
      onToast(err.message || 'CSV export failed.', 'error');
    } finally {
      setExportingCsv(false);
    }
  };

  const handlePrintPdf = () => {
    if (isAdmin && reportMode === 'management') {
      if (!mgmtReport) return;
      window.print();
      return;
    }
    if (!report) return;
    window.print();
  };

  const kpiCards = report
    ? [
        { label: 'Total trips', value: String(report.kpis.totalTrips) },
        { label: 'Completed', value: String(report.kpis.completedTrips) },
        { label: 'Total distance', value: `${report.kpis.totalKm.toFixed(1)} km` },
        { label: 'Booked hours', value: `${report.kpis.totalBookedHours.toFixed(1)} h` },
        { label: 'Completion rate', value: `${report.kpis.completionRate}%` },
        { label: 'Passengers', value: String(report.kpis.totalPassengers) },
      ]
    : [];

  return (
    <div className="print-only-root space-y-4">
      {/* Header & controls (hidden during PDF print) */}
      <div className="no-print space-y-3 rounded-xl border border-[#e2e8f0] bg-white p-3.5 sm:p-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="inline-flex items-center gap-1.5 text-sm font-bold text-[#0f2238]">
              <FileText className="h-4 w-4 text-[#f57c1f]" />
              <span>{defaultTitle || 'Trip Reports & Analytics'}</span>
            </h3>
            <p className="mt-0.5 text-xs text-[#526072]">
              Preview charts and export a print-ready PDF or CSV spreadsheet.
            </p>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close report"
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-[#0f2238] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Admin mode switcher: Trip Reports vs 5 Critical Management Reports */}
        {isAdmin && (
          <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-slate-100 p-1 border-t border-[#eef2f6]">
            <button
              type="button"
              onClick={() => setReportMode('trips')}
              className={`rounded-md py-2 text-xs font-semibold transition cursor-pointer ${
                reportMode === 'trips' ? 'bg-[#0f2238] text-white' : 'text-[#526072] hover:text-[#0f2238]'
              }`}
            >
              Trip Reports
            </button>
            <button
              type="button"
              onClick={() => setReportMode('management')}
              className={`rounded-md py-2 text-xs font-semibold transition cursor-pointer ${
                reportMode === 'management' ? 'bg-[#f57c1f] text-white' : 'text-[#526072] hover:text-[#0f2238]'
              }`}
            >
              5 Management Reports
            </button>
          </div>
        )}

        {/* 5 Management Reports selector */}
        {isAdmin && reportMode === 'management' && (
          <div className="flex flex-wrap gap-1.5 border-t border-[#eef2f6] pt-3">
            {MGMT_REPORTS.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setMgmtType(r.id)}
                className={`rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition cursor-pointer ${
                  mgmtType === r.id
                    ? 'bg-[#0f2238] text-white'
                    : 'bg-slate-100 text-[#526072] hover:text-[#0f2238]'
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>
        )}

        {/* Admin scope selector (Trip Reports mode) */}
        {isAdmin && reportMode === 'trips' && (
          <div className="space-y-2 border-t border-[#eef2f6] pt-3">
            <div className="grid grid-cols-3 gap-1.5 rounded-lg bg-slate-100 p-1">
              {(
                [
                  ['company', 'Company'],
                  ['official', 'Official'],
                  ['vehicle', 'Driver / Car'],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setScope(k)}
                  className={`rounded-md py-1.5 text-xs font-semibold transition whitespace-nowrap cursor-pointer ${
                    scope === k ? 'bg-[#0f2238] text-white' : 'text-[#526072] hover:text-[#0f2238]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {scope === 'official' && (
              <select
                value={targetId}
                onChange={(e) => setTargetId(e.target.value)}
                className="w-full rounded-lg border border-[#cbd5e1] bg-white px-3 py-2 text-xs text-[#0f2238]"
              >
                {users.length === 0 ? (
                  <option value="">No officials added yet</option>
                ) : (
                  users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} ({u.username})
                    </option>
                  ))
                )}
              </select>
            )}

            {scope === 'vehicle' && (
              <select
                value={targetId}
                onChange={(e) => setTargetId(e.target.value)}
                className="w-full rounded-lg border border-[#cbd5e1] bg-white px-3 py-2 text-xs text-[#0f2238]"
              >
                {vehicles.length === 0 ? (
                  <option value="">No vehicles added yet</option>
                ) : (
                  vehicles.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.driverName || 'Unassigned'} — {v.plate} {v.name}
                    </option>
                  ))
                )}
              </select>
            )}
          </div>
        )}

        {/* Date range selector (Trip Reports mode) */}
        {(!isAdmin || reportMode === 'trips') && (
          <div className="space-y-2 border-t border-[#eef2f6] pt-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {(
                [
                  ['all', 'All time'],
                  ['7d', '7 days'],
                  ['30d', '30 days'],
                  ['custom', 'Custom'],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setRangePreset(k)}
                  className={`rounded-md py-1.5 text-[11px] font-semibold transition cursor-pointer ${
                    rangePreset === k ? 'bg-[#f57c1f] text-white' : 'bg-slate-100 text-[#526072] hover:text-[#0f2238]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            {rangePreset === 'custom' && (
              <div className="grid grid-cols-2 gap-2">
                <label className="block text-[11px] text-[#526072]">
                  From
                  <input
                    type="date"
                    value={customFrom}
                    onChange={(e) => setCustomFrom(e.target.value)}
                    className="mt-0.5 w-full rounded-lg border border-[#cbd5e1] px-2 py-1.5 text-xs text-[#0f2238]"
                  />
                </label>
                <label className="block text-[11px] text-[#526072]">
                  To
                  <input
                    type="date"
                    value={customTo}
                    onChange={(e) => setCustomTo(e.target.value)}
                    className="mt-0.5 w-full rounded-lg border border-[#cbd5e1] px-2 py-1.5 text-xs text-[#0f2238]"
                  />
                </label>
              </div>
            )}
          </div>
        )}

        {/* Export actions */}
        <div className="flex flex-wrap gap-2 border-t border-[#eef2f6] pt-3">
          <button
            type="button"
            disabled={isAdmin && reportMode === 'management' ? !mgmtReport || mgmtLoading : !report || loading}
            onClick={handlePrintPdf}
            className="flex-1 min-w-[130px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#0f2238] px-3 py-2.5 text-xs font-semibold text-white transition hover:bg-[#173252] disabled:opacity-50 min-h-[40px] cursor-pointer whitespace-nowrap"
          >
            <Printer className="h-3.5 w-3.5" />
            Print / Save PDF
          </button>
          <button
            type="button"
            disabled={
              exportingCsv ||
              (isAdmin && reportMode === 'management' ? !mgmtReport || mgmtLoading : !report || loading)
            }
            onClick={handleCsv}
            className="flex-1 min-w-[130px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#f57c1f] px-3 py-2.5 text-xs font-semibold text-white transition hover:bg-[#de6c15] disabled:opacity-50 min-h-[40px] cursor-pointer whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            {exportingCsv ? 'Exporting…' : 'Download CSV'}
          </button>
        </div>
      </div>

      {/* Management Report Content */}
      {isAdmin && reportMode === 'management' && mgmtLoading && (
        <div className="space-y-3 rounded-xl border border-[#e2e8f0] bg-white p-4 animate-pulse">
          <div className="h-5 w-48 rounded bg-slate-200" />
          <div className="grid grid-cols-3 gap-2">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-14 rounded-lg bg-slate-100" />
            ))}
          </div>
          <div className="h-44 rounded-lg bg-slate-100" />
        </div>
      )}

      {isAdmin && reportMode === 'management' && !mgmtLoading && mgmtReport && (
        <div className="space-y-4 rounded-xl border border-[#e2e8f0] bg-white p-3.5 sm:p-5 print:border-0 print:p-0">
          <div className="print-break-avoid flex flex-wrap items-start justify-between gap-3 border-b-2 border-[#0f2238] pb-3">
            <div>
              <p className="text-xs font-semibold tracking-wide text-[#f57c1f]">{mgmtReport.company}</p>
              <h2 className="mt-0.5 text-lg font-bold text-[#0f2238]">{mgmtReport.title}</h2>
              <p className="text-xs text-[#526072]">{mgmtReport.subtitle}</p>
            </div>
            <div className="text-right text-[11px] text-[#526072]">
              <p className="font-semibold text-[#0f2238]">Management Report</p>
              <p>Generated {formatDateTime(mgmtReport.generatedAt)}</p>
            </div>
          </div>

          <div className={`print-break-avoid grid gap-2 ${compact ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-4'}`}>
            {mgmtReport.kpis.map((k) => (
              <div key={k.label} className="rounded-lg border border-[#e2e8f0] bg-[#f8fafc] p-2.5">
                <p className="text-[11px] text-[#526072]">{k.label}</p>
                <p className="mt-0.5 font-mono-num text-base font-bold text-[#0f2238]">{k.value}</p>
              </div>
            ))}
          </div>

          {mgmtReport.chartData.length > 0 && (
            <div className="print-break-avoid rounded-xl border border-[#e2e8f0] p-3.5">
              <h4 className="text-xs font-bold text-[#0f2238]">{mgmtReport.chartTitle}</h4>
              <p className="text-[11px] text-[#526072]">Unit: {mgmtReport.chartUnit}</p>
              <div className="mt-2 h-[220px] w-full">
                <ResponsiveContainer width="100%" height={220}>
                  <BarChart data={mgmtReport.chartData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#526072' }} />
                    <YAxis tick={{ fontSize: 10, fill: '#526072' }} />
                    <Tooltip
                      contentStyle={{ fontSize: '12px', borderRadius: '8px', border: '1px solid #e2e8f0' }}
                    />
                    <Bar
                      dataKey="value"
                      name={mgmtReport.chartUnit}
                      fill="#f57c1f"
                      radius={[4, 4, 0, 0]}
                      isAnimationActive={false}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          <div className="overflow-x-auto rounded-xl border border-[#e2e8f0]">
            <table className="print-table w-full min-w-[560px] border-collapse text-left text-xs">
              <thead className="bg-[#f8fafc] text-[11px] font-semibold text-[#526072]">
                <tr className="border-b border-[#e2e8f0]">
                  {mgmtReport.columns.map((col) => (
                    <th key={col} className="px-3 py-2 whitespace-nowrap">
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eef2f6]">
                {mgmtReport.rows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={mgmtReport.columns.length}
                      className="px-3 py-6 text-center text-xs text-[#526072]"
                    >
                      No records available for this management report yet.
                    </td>
                  </tr>
                ) : (
                  mgmtReport.rows.map((row, idx) => (
                    <tr key={idx} className="hover:bg-[#f8fafc]">
                      {row.map((cell, ci) => (
                        <td
                          key={ci}
                          className={`px-3 py-2 ${typeof cell === 'number' ? 'font-mono-num text-[#0f2238]' : 'text-[#334155]'}`}
                        >
                          {String(cell)}
                        </td>
                      ))}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Loading skeleton */}
      {(!isAdmin || reportMode === 'trips') && loading && (
        <div className="space-y-3 rounded-xl border border-[#e2e8f0] bg-white p-4 animate-pulse">
          <div className="h-5 w-48 rounded bg-slate-200" />
          <div className="grid grid-cols-3 gap-2">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-14 rounded-lg bg-slate-100" />
            ))}
          </div>
          <div className="h-44 rounded-lg bg-slate-100" />
        </div>
      )}

      {/* Printable Report Content */}
      {(!isAdmin || reportMode === 'trips') && !loading && report && (
        <div className="space-y-4 rounded-xl border border-[#e2e8f0] bg-white p-3.5 sm:p-5 print:border-0 print:p-0">
          {/* Letterhead */}
          <div className="print-break-avoid flex flex-wrap items-start justify-between gap-3 border-b-2 border-[#0f2238] pb-3">
            <div>
              <p className="text-xs font-semibold tracking-wide text-[#f57c1f]">{report.meta.company}</p>
              <h2 className="mt-0.5 text-lg font-bold text-[#0f2238]">{report.meta.scopeLabel}</h2>
              <p className="text-xs text-[#526072]">Period: {report.meta.dateRangeLabel}</p>
            </div>
            <div className="text-right text-[11px] text-[#526072]">
              <p className="font-semibold text-[#0f2238]">Comprehensive Trip Report</p>
              <p>Generated {formatDateTime(report.meta.generatedAt)}</p>
            </div>
          </div>

          {/* KPI strip */}
          <div className={`print-break-avoid grid gap-2 ${compact ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-6'}`}>
            {kpiCards.map((k) => (
              <div key={k.label} className="rounded-lg border border-[#e2e8f0] bg-[#f8fafc] p-2.5">
                <p className="text-[11px] text-[#526072]">{k.label}</p>
                <p className="mt-0.5 font-mono-num text-base font-bold text-[#0f2238]">{k.value}</p>
              </div>
            ))}
          </div>

          {report.trips.length === 0 ? (
            <p className="rounded-lg border border-dashed border-[#cbd5e1] p-6 text-center text-xs text-[#526072]">
              No trips match this report filter yet.
            </p>
          ) : (
            <>
              {/* Charts Grid */}
              <div className={`grid gap-4 ${compact ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-2'}`}>
                {/* Daily distance bar chart */}
                <div className="print-break-avoid rounded-xl border border-[#e2e8f0] p-3.5">
                  <h4 className="text-xs font-bold text-[#0f2238]">Distance & Trip Activity by Date</h4>
                  <p className="text-[11px] text-[#526072]">Total kilometres scheduled per day</p>
                  <div className="mt-2 h-[200px] w-full">
                    <ResponsiveContainer width="100%" height={200}>
                      <BarChart data={report.series} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="label" tick={{ fontSize: 10, fill: '#526072' }} />
                        <YAxis tick={{ fontSize: 10, fill: '#526072' }} />
                        <Tooltip
                          contentStyle={{ fontSize: '12px', borderRadius: '8px', border: '1px solid #e2e8f0' }}
                        />
                        <Bar dataKey="km" name="Distance (km)" fill="#f57c1f" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* Status breakdown donut chart */}
                <div className="print-break-avoid rounded-xl border border-[#e2e8f0] p-3.5">
                  <h4 className="text-xs font-bold text-[#0f2238]">Trip Status Breakdown</h4>
                  <p className="text-[11px] text-[#526072]">Completed, active, pending, cancelled & rejected</p>
                  <div className="mt-2 flex flex-col sm:flex-row items-center gap-3">
                    <div className="h-[175px] w-[175px] shrink-0">
                      <ResponsiveContainer width="100%" height={175}>
                        <PieChart>
                          <Pie
                            data={report.statusBreakdown}
                            dataKey="value"
                            nameKey="name"
                            innerRadius={44}
                            outerRadius={72}
                            paddingAngle={2}
                            isAnimationActive={false}
                          >
                            {report.statusBreakdown.map((entry) => (
                              <Cell key={entry.name} fill={entry.color} />
                            ))}
                          </Pie>
                          <Tooltip contentStyle={{ fontSize: '12px', borderRadius: '8px' }} />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                    <div className="flex-1 w-full space-y-1.5 text-xs">
                      {report.statusBreakdown.map((entry) => (
                        <div key={entry.name} className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-[#334155]">
                            <span className="h-2.5 w-2.5 rounded-sm shrink-0" style={{ background: entry.color }} />
                            {entry.name}
                          </span>
                          <span className="font-mono-num font-semibold text-[#0f2238]">{entry.value}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Vehicle/Driver or Route distance comparison */}
                <div className="print-break-avoid rounded-xl border border-[#e2e8f0] p-3.5">
                  <h4 className="text-xs font-bold text-[#0f2238]">
                    {report.meta.scope === 'vehicle' ? 'Top Destinations (km)' : 'Distance by Vehicle / Driver (km)'}
                  </h4>
                  <p className="text-[11px] text-[#526072]">Highest usage comparison</p>
                  <div className="mt-2 h-[200px] w-full">
                    <ResponsiveContainer width="100%" height={200}>
                      <BarChart
                        data={report.entityBreakdown}
                        layout="vertical"
                        margin={{ top: 4, right: 16, left: 10, bottom: 0 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis type="number" tick={{ fontSize: 10, fill: '#526072' }} />
                        <YAxis
                          type="category"
                          dataKey="name"
                          width={110}
                          tick={{ fontSize: 10, fill: '#334155' }}
                        />
                        <Tooltip contentStyle={{ fontSize: '12px', borderRadius: '8px' }} />
                        <Bar dataKey="km" name="Distance (km)" fill="#0f2238" radius={[0, 4, 4, 0]} isAnimationActive={false} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                {/* Booking duration distribution */}
                <div className="print-break-avoid rounded-xl border border-[#e2e8f0] p-3.5">
                  <h4 className="text-xs font-bold text-[#0f2238]">Booking Duration Mix</h4>
                  <p className="text-[11px] text-[#526072]">Trips grouped by longest expected duration</p>
                  <div className="mt-2 h-[200px] w-full">
                    <ResponsiveContainer width="100%" height={200}>
                      <BarChart data={report.durationBreakdown} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                        <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#526072' }} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: '#526072' }} />
                        <Tooltip contentStyle={{ fontSize: '12px', borderRadius: '8px' }} />
                        <Bar dataKey="value" name="Trips" fill="#2563c9" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>

              {/* Trip Register Table */}
              <div className="overflow-x-auto rounded-xl border border-[#e2e8f0]">
                <table className="print-table w-full min-w-[600px] border-collapse text-left text-xs">
                  <thead className="bg-[#f8fafc] text-[11px] font-semibold text-[#526072]">
                    <tr className="border-b border-[#e2e8f0]">
                      <th className="px-3 py-2">#</th>
                      <th className="px-3 py-2">Date & Duration</th>
                      <th className="px-3 py-2">Vehicle / Driver</th>
                      <th className="px-3 py-2">Route</th>
                      <th className="px-3 py-2">People</th>
                      <th className="px-3 py-2 text-right">Distance</th>
                      <th className="px-3 py-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#eef2f6]">
                    {report.trips.map((t) => (
                      <tr key={t.id} className="align-top hover:bg-[#f8fafc]">
                        <td className="px-3 py-2 font-mono-num text-[#526072]">{t.id}</td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          <p className="font-medium text-[#0f2238]">{formatDateTime(t.startAt)}</p>
                          <p className="text-[11px] text-[#526072]">{t.durationLabel}</p>
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          <p className="font-mono-num font-semibold text-[#0f2238]">{t.vehiclePlate}</p>
                          <p className="text-[11px] text-[#526072]">{t.driverName}</p>
                        </td>
                        <td className="px-3 py-2 max-w-[230px]">
                          <p className="text-[#0f2238]">{t.origin.split(',')[0]}</p>
                          <p className="text-[11px] text-[#526072]">
                            → {t.stops.map((s) => s.split(',')[0]).join(' → ')}
                          </p>
                        </td>
                        <td className="px-3 py-2 text-[#526072]">
                          {t.passengers.length ? t.passengers.join(', ') : '—'}
                        </td>
                        <td className="px-3 py-2 text-right font-mono-num font-medium text-[#0f2238] whitespace-nowrap">
                          {t.totalKm.toFixed(1)} km
                        </td>
                        <td className="px-3 py-2 capitalize whitespace-nowrap font-medium text-[#334155]">
                          {t.status.replace('_', ' ')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
