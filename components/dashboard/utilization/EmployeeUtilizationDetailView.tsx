'use client';

import React, { useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  Download,
  User as UserIcon,
  TrendingUp,
  Loader2,
} from 'lucide-react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import type { DayBreakdownRow, EmployeeUtilizationSummary } from '@/lib/utilization';
import { exportEmployeeDetailWorkbook } from '@/lib/utilizationExport';
import {
  formatUtilizationPct,
  getDayStatusPillClass,
  getUtilizationTone,
  UtilizationProgressBar,
} from './UtilizationBadges';

export function EmployeeUtilizationDetailView({
  periodLabel,
  viewMode = 'monthly',
  summary,
  breakdown,
  yearlyMonths = [],
  employeeTrend,
  loading,
  onBack,
  onSelectMonth,
}: {
  periodLabel: string;
  viewMode?: 'monthly' | 'yearly';
  summary: EmployeeUtilizationSummary;
  breakdown: DayBreakdownRow[];
  yearlyMonths?: Array<{
    monthKey: string;
    label: string;
    year: number;
    month: number;
    summary: EmployeeUtilizationSummary;
  }>;
  employeeTrend: Array<{
    monthKey: string;
    label: string;
    utilizationPct: number | null;
    productiveDays: number;
    eligibleDays: number;
  }>;
  loading: boolean;
  onBack: () => void;
  onSelectMonth?: (year: number, month: number) => void;
}) {
  const [exporting, setExporting] = useState(false);

  const handleExport = async () => {
    setExporting(true);
    try {
      await exportEmployeeDetailWorkbook({
        periodLabel,
        summary,
        breakdown,
        viewMode,
        yearlyMonths,
      });
    } finally {
      setExporting(false);
    }
  };

  const isYearly = viewMode === 'yearly';
  const tone = getUtilizationTone(summary.utilizationPct);

  const metrics = [
    { label: 'Weekly Off (Sun + 2 Sat)', value: summary.weekOffDays, accent: 'text-slate-600' },
    { label: 'Calendar Working Days', value: summary.calendarWorkingDays, accent: 'text-slate-900' },
    { label: 'Leave (Within Allowance)', value: summary.leaveDays, accent: 'text-sky-700' },
    { label: 'Leave (Beyond Allowance)', value: summary.excessLeaveDays, accent: 'text-rose-700' },
    { label: 'Company Holidays', value: summary.holidayDays, accent: 'text-purple-700' },
    { label: 'Training Period Days', value: summary.trainingDays, accent: 'text-teal-700' },
    { label: 'Total Eligible Working Days', value: summary.eligibleDays, accent: 'text-slate-900' },
    { label: 'Productive DWR Days', value: summary.productiveDays, accent: 'text-emerald-700' },
    { label: 'Idle DWR Days', value: summary.idleDays, accent: 'text-amber-700' },
    { label: 'Pending DWR Days', value: summary.pendingDays, accent: 'text-orange-700' },
    { label: 'Rejected DWR Days', value: summary.rejectedDays, accent: 'text-rose-700' },
    { label: 'DWR Not Filled Days', value: summary.missingDays, accent: 'text-red-700' },
  ];

  const trendChartData = employeeTrend.map((t) => ({
    month: t.label,
    Utilization: t.utilizationPct,
  }));

  return (
    <div className="flex flex-col gap-5 animate-fadeIn">
      {/* Header & Employee Identity Card */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-4">
          <button
            type="button"
            onClick={onBack}
            className="mt-0.5 p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 transition shrink-0"
            title="Back to Utilization Overview"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>

          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-bold text-slate-900 font-heading flex items-center gap-2">
                <UserIcon className="w-5 h-5 text-amber-600" />
                {summary.employeeName}
              </h2>
              <span className="font-mono text-xs font-bold px-2.5 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-slate-700">
                {summary.employeeCode}
              </span>
              {summary.role === 'team_leader' && (
                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800">
                  Team Leader
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-600 pt-1">
              <span>
                <strong className="text-slate-800">Team Leader:</strong> {summary.teamLeaderName}
              </span>
              <span>
                <strong className="text-slate-800">Role / Designation:</strong> {summary.designation}
              </span>
              <span>
                <strong className="text-slate-800">Period:</strong> {periodLabel}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <div className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 min-w-[200px]">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">
              {isYearly ? 'Final Yearly Efficiency' : 'Final Monthly Utilization'}
            </span>
            <UtilizationProgressBar pct={summary.utilizationPct} />
          </div>

          <button
            type="button"
            onClick={handleExport}
            disabled={exporting || loading}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs uppercase tracking-wider shadow-sm transition disabled:opacity-50"
          >
            {exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
            {isYearly ? 'Export Yearly Excel' : 'Export Date-Wise Excel'}
          </button>
        </div>
      </div>

      {/* Particulars Metrics Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {metrics.map((m) => (
          <div
            key={m.label}
            className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm flex flex-col justify-between"
          >
            <span className="text-[11px] font-semibold text-slate-500 leading-tight">{m.label}</span>
            <span className={`text-2xl font-black font-mono mt-1.5 ${m.accent}`}>{m.value}</span>
          </div>
        ))}
      </div>

      {/* Employee Formula Verification Banner */}
      <div className={`px-4 py-3 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-2 ${tone.pill}`}>
        <span className="font-semibold">
          Formula: ({summary.productiveDays} Productive DWR Days ÷ {summary.eligibleDays} Total Eligible Working Days) × 100
        </span>
        <span className="font-mono font-bold text-sm">
          = {formatUtilizationPct(summary.utilizationPct)}
        </span>
      </div>

      {/* Employee Trend Chart (6M or Jan-Dec) */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
        <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2 mb-3">
          <TrendingUp className="w-4 h-4 text-amber-600" />
          {isYearly
            ? `Month-Wise Efficiency Trend (${summary.employeeName} · ${periodLabel})`
            : `6-Month Utilization Trend (${summary.employeeName})`}
        </h3>
        <ResponsiveContainer width="100%" height={220}>
          <LineChart data={trendChartData} margin={{ top: 8, right: 16, left: -12, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
            <XAxis dataKey="month" tick={{ fill: '#64748b', fontSize: 11 }} stroke="#cbd5e1" />
            <YAxis
              domain={[0, 100]}
              tickFormatter={(v) => `${v}%`}
              tick={{ fill: '#64748b', fontSize: 11 }}
              stroke="#cbd5e1"
            />
            <Tooltip
              formatter={(value: unknown) =>
                value === null || value === undefined ? ['N/A', 'Efficiency'] : [`${Number(value).toFixed(2)}%`, 'Efficiency']
              }
            />
            <Line
              type="monotone"
              dataKey="Utilization"
              stroke="#d97706"
              strokeWidth={2.5}
              dot={{ r: 4, fill: '#d97706' }}
              activeDot={{ r: 6 }}
              connectNulls
            />
          </LineChart>
        </ResponsiveContainer>
      </div>

      {/* Monthly Date-Wise Breakdown OR Yearly Month-Wise Breakdown */}
      {isYearly ? (
        <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
                <Calendar className="w-4 h-4 text-amber-600" />
                Month-Wise Efficiency Breakdown ({periodLabel})
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Yearly efficiency aggregates actual daily records across all 12 months. Click a month for date-wise records.
              </p>
            </div>
            <span className="text-xs text-slate-500 font-medium">
              {yearlyMonths.length} Months
            </span>
          </div>

          {loading ? (
            <div className="py-12 flex justify-center">
              <Loader2 className="w-7 h-7 text-amber-500 animate-spin" />
            </div>
          ) : yearlyMonths.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500">
              No monthly records available for {periodLabel}.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase tracking-wider text-[11px]">
                    <th className="px-4 py-3 font-bold">Month</th>
                    <th className="px-4 py-3 font-bold text-right">Working Days</th>
                    <th className="px-4 py-3 font-bold text-right">Leave / Hol / Trn</th>
                    <th className="px-4 py-3 font-bold text-right">Eligible Days</th>
                    <th className="px-4 py-3 font-bold text-right">Productive</th>
                    <th className="px-4 py-3 font-bold text-right">Idle</th>
                    <th className="px-4 py-3 font-bold text-right">Missing</th>
                    <th className="px-4 py-3 font-bold min-w-[180px]">Efficiency %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {yearlyMonths.map((m) => (
                    <tr
                      key={m.monthKey}
                      onClick={() => onSelectMonth?.(m.year, m.month)}
                      className={`hover:bg-amber-50/40 transition-colors ${onSelectMonth ? 'cursor-pointer' : ''}`}
                    >
                      <td className="px-4 py-2.5 font-bold text-slate-900 whitespace-nowrap">
                        {m.label} {m.year}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-slate-700">
                        {m.summary.calendarWorkingDays}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-slate-600">
                        {m.summary.leaveDays} / {m.summary.holidayDays} / {m.summary.trainingDays}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono font-semibold text-slate-800">
                        {m.summary.eligibleDays}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono font-bold text-emerald-700">
                        {m.summary.productiveDays}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono font-semibold text-amber-700">
                        {m.summary.idleDays}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono font-semibold text-red-700">
                        {m.summary.missingDays}
                      </td>
                      <td className="px-4 py-2.5">
                        <UtilizationProgressBar pct={m.summary.utilizationPct} compact />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
              <Calendar className="w-4 h-4 text-amber-600" />
              Date-Wise Utilization Breakdown ({periodLabel})
            </h3>
            <span className="text-xs text-slate-500 font-medium">
              {breakdown.length} Evaluated Calendar Days
            </span>
          </div>

          {loading ? (
            <div className="py-12 flex justify-center">
              <Loader2 className="w-7 h-7 text-amber-500 animate-spin" />
            </div>
          ) : breakdown.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500">
              No elapsed working dates in the selected period.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase tracking-wider text-[11px]">
                    <th className="px-4 py-3 font-bold">Date</th>
                    <th className="px-4 py-3 font-bold">Day</th>
                    <th className="px-4 py-3 font-bold">DWR Status</th>
                    <th className="px-4 py-3 font-bold">Work Type</th>
                    <th className="px-4 py-3 font-bold">Utilization Status</th>
                    <th className="px-4 py-3 font-bold">Details / Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {breakdown.map((row) => (
                    <tr
                      key={row.date}
                      className={`hover:bg-slate-50/80 transition-colors ${
                        row.utilizationStatus === 'Week-Off' ? 'bg-slate-50/50 text-slate-500' : ''
                      }`}
                    >
                      <td className="px-4 py-2.5 font-mono font-semibold text-slate-800 whitespace-nowrap">
                        {row.date}
                      </td>
                      <td className="px-4 py-2.5 text-slate-600 whitespace-nowrap">{row.day}</td>
                      <td className="px-4 py-2.5 font-medium text-slate-800 whitespace-nowrap">
                        {row.dwrStatus}
                      </td>
                      <td className="px-4 py-2.5 text-slate-700 whitespace-nowrap">
                        <span className="font-medium">{row.workType}</span>
                        {row.projectCode &&
                          row.projectCode !== '-' &&
                          row.projectCode !== row.workType && (
                            <span className="ml-1.5 text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-600">
                              {row.projectCode}
                            </span>
                          )}
                      </td>
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        <span
                          className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${getDayStatusPillClass(
                            row.utilizationStatus
                          )}`}
                        >
                          {row.utilizationStatus}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-slate-600 max-w-xs truncate" title={row.workDetails || ''}>
                        {row.workDetails || '-'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
