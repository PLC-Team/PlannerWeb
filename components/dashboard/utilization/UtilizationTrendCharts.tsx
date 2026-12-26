'use client';

import React, { useState } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { TrendingUp, BarChart3, CalendarRange } from 'lucide-react';
import type { MonthlyTrendPoint, TeamLeaderUtilizationSummary } from '@/lib/utilization';
import type {
  EmployeeTrendSeries,
  YearlyTeamComparisonPoint,
} from '@/app/actions/utilization';

const SERIES_COLORS = [
  '#d97706', // Amber
  '#0284c7', // Sky
  '#059669', // Emerald
  '#7c3aed', // Violet
  '#e11d48', // Rose
  '#0d9488', // Teal
  '#ea580c', // Orange
  '#4f46e5', // Indigo
  '#65a30d', // Lime
  '#db2777', // Pink
];

interface ChartTooltipEntry {
  name?: string;
  value?: number | string | null;
  color?: string;
}

function CustomTrendTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: ChartTooltipEntry[];
  label?: string;
}) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="bg-white border border-slate-200 rounded-xl shadow-lg p-3 text-xs min-w-[170px]">
      <div className="font-bold text-slate-900 border-b border-slate-100 pb-1.5 mb-2">{label}</div>
      <div className="space-y-1">
        {payload.map((entry, idx) => (
          <div key={idx} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-slate-600 truncate max-w-[140px]">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: entry.color || '#d97706' }}
              />
              {entry.name}
            </span>
            <span className="font-mono font-bold text-slate-900">
              {entry.value === null || entry.value === undefined ? 'N/A' : `${Number(entry.value).toFixed(2)}%`}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function UtilizationTrendCharts({
  viewerRole,
  viewMode = 'monthly',
  year,
  trend,
  teamLeaders,
  employeeTrends,
  yearComparison = [],
  selectedTeamLeaderId,
}: {
  viewerRole: 'manager' | 'team_leader' | 'admin';
  viewMode?: 'monthly' | 'yearly';
  year?: number;
  trend: MonthlyTrendPoint[];
  teamLeaders: TeamLeaderUtilizationSummary[];
  employeeTrends: EmployeeTrendSeries[];
  yearComparison?: YearlyTeamComparisonPoint[];
  selectedTeamLeaderId: string;
}) {
  const [chartType, setChartType] = useState<'line' | 'bar'>(
    viewMode === 'yearly' ? 'bar' : 'line'
  );

  const isManagerOverview = viewerRole !== 'team_leader' && !selectedTeamLeaderId;
  const isYearly = viewMode === 'yearly';

  // 1. Primary Chart Data: Overall Department (or Selected Team) over trend window (6M or Jan-Dec)
  const overallData = trend.map((pt) => {
    const selectedTeam = selectedTeamLeaderId ? pt.teams[selectedTeamLeaderId] : null;
    const util = selectedTeam ? selectedTeam.pct : pt.overallPct;
    return {
      month: pt.label,
      Utilization: util,
    };
  });

  // 2. Secondary Comparison Data:
  // - Manager Overview: all Team Leaders across the window
  // - Team View (TL or Manager drilled into a TL): Employee-wise trend
  const comparisonSeries = isManagerOverview
    ? teamLeaders.map((tl, idx) => ({
        key: tl.teamLeaderId,
        label: tl.teamLeaderName,
        color: SERIES_COLORS[(idx + 1) % SERIES_COLORS.length],
      }))
    : employeeTrends.map((emp, idx) => ({
        key: emp.employeeId,
        label: emp.employeeName,
        color: SERIES_COLORS[idx % SERIES_COLORS.length],
      }));

  const comparisonData = trend.map((pt) => {
    const row: Record<string, string | number | null> = { month: pt.label };
    if (isManagerOverview) {
      for (const tl of teamLeaders) {
        row[tl.teamLeaderId] = pt.teams[tl.teamLeaderId]?.pct ?? null;
      }
    } else {
      for (const emp of employeeTrends) {
        const mPt = emp.points.find((p) => p.monthKey === pt.monthKey);
        row[emp.employeeId] = mPt?.utilizationPct ?? null;
      }
    }
    return row;
  });

  // 3. Year-Wise Comparison Data (Year-1 vs Selected Year)
  const yoyCategories: Array<{ key: string; label: string }> = isManagerOverview
    ? [
        { key: '__overall__', label: 'Department' },
        ...teamLeaders.map((tl) => ({
          key: tl.teamLeaderId,
          label: tl.teamLeaderName.split(' ')[0] || tl.teamLeaderName,
        })),
      ]
    : [
        {
          key: selectedTeamLeaderId || '__overall__',
          label:
            teamLeaders.find((t) => t.teamLeaderId === selectedTeamLeaderId)?.teamLeaderName ||
            'My Team',
        },
      ];

  const yoyChartData = yoyCategories.map((cat) => {
    const row: Record<string, string | number | null> = { month: cat.label };
    for (const yc of yearComparison) {
      if (cat.key === '__overall__') {
        row[String(yc.year)] = yc.overallPct;
      } else {
        row[String(yc.year)] = yc.teams[cat.key]?.pct ?? null;
      }
    }
    return row;
  });

  const yoySeries = yearComparison.map((yc, idx) => ({
    key: String(yc.year),
    label: `Year ${yc.year}`,
    color: idx === yearComparison.length - 1 ? '#d97706' : '#0284c7',
  }));

  const renderChartBody = (
    data: Record<string, string | number | null>[],
    seriesList: Array<{ key: string; label: string; color: string }>,
    forceBar = false
  ) => (
    <ResponsiveContainer width="100%" height={270}>
      {chartType === 'line' && !forceBar ? (
        <LineChart data={data} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
          <XAxis dataKey="month" tick={{ fill: '#64748b', fontSize: 11 }} stroke="#cbd5e1" />
          <YAxis
            domain={[0, 100]}
            tickFormatter={(v) => `${v}%`}
            tick={{ fill: '#64748b', fontSize: 11 }}
            stroke="#cbd5e1"
          />
          <Tooltip content={<CustomTrendTooltip />} />
          <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
          {seriesList.map((s) => (
            <Line
              key={s.key}
              type="monotone"
              dataKey={s.key}
              name={s.label}
              stroke={s.color}
              strokeWidth={2.5}
              dot={{ r: 4, fill: s.color }}
              activeDot={{ r: 6 }}
              connectNulls
            />
          ))}
        </LineChart>
      ) : (
        <BarChart data={data} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
          <XAxis dataKey="month" tick={{ fill: '#64748b', fontSize: 11 }} stroke="#cbd5e1" />
          <YAxis
            domain={[0, 100]}
            tickFormatter={(v) => `${v}%`}
            tick={{ fill: '#64748b', fontSize: 11 }}
            stroke="#cbd5e1"
          />
          <Tooltip content={<CustomTrendTooltip />} />
          <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
          {seriesList.map((s) => (
            <Bar
              key={s.key}
              dataKey={s.key}
              name={s.label}
              fill={s.color}
              radius={[4, 4, 0, 0]}
              maxBarSize={36}
            />
          ))}
        </BarChart>
      )}
    </ResponsiveContainer>
  );

  const sectionHeading = isYearly
    ? `Jan – Dec ${year || ''} Monthly Efficiency Comparison`
    : '6-Month Utilization Trends';

  const sectionSubtitle = isYearly
    ? `Month-on-month efficiency comparison across January to December ${year || ''} (Teams include Team Leaders)`
    : 'Month-on-month performance comparison across the selected 6-month window';

  const primaryTitle = isYearly
    ? isManagerOverview
      ? `Overall Department Efficiency (Jan–Dec ${year || ''})`
      : `Team Monthly Efficiency Trend (Jan–Dec ${year || ''})`
    : isManagerOverview
    ? 'Overall Department Utilization (Last 6 Months)'
    : 'Team Monthly Utilization Trend (Last 6 Months)';

  const secondaryTitle = isYearly
    ? isManagerOverview
      ? `Team Leader Month-Wise Comparison (Jan–Dec ${year || ''})`
      : `Employee-Wise Monthly Trend (Jan–Dec ${year || ''})`
    : isManagerOverview
    ? 'Team Leader Comparison (Last 6 Months)'
    : 'Employee-Wise Utilization Trend (Last 6 Months)';

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm flex flex-col gap-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-amber-600" />
            {sectionHeading}
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">{sectionSubtitle}</p>
        </div>

        <div className="inline-flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setChartType('line')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
              chartType === 'line'
                ? 'bg-amber-500 text-slate-950 font-bold shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5" />
            Line Chart
          </button>
          <button
            type="button"
            onClick={() => setChartType('bar')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition ${
              chartType === 'bar'
                ? 'bg-amber-500 text-slate-950 font-bold shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            Bar Chart
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <div className="bg-slate-50/70 border border-slate-200 rounded-xl p-4">
          <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-3">
            {primaryTitle}
          </h4>
          {renderChartBody(overallData, [
            {
              key: 'Utilization',
              label: isManagerOverview ? 'Department Efficiency %' : 'Team Efficiency %',
              color: '#d97706',
            },
          ])}
        </div>

        <div className="bg-slate-50/70 border border-slate-200 rounded-xl p-4">
          <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-3">
            {secondaryTitle}
          </h4>
          {comparisonSeries.length > 0 ? (
            renderChartBody(comparisonData, comparisonSeries)
          ) : (
            <div className="h-[270px] flex items-center justify-center text-xs text-slate-400 font-medium">
              No comparison data available for the active filter.
            </div>
          )}
        </div>
      </div>

      {isYearly && yearComparison.length > 0 && (
        <div className="bg-slate-50/70 border border-slate-200 rounded-xl p-4 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2">
              <CalendarRange className="w-4 h-4 text-amber-600" />
              {isManagerOverview
                ? `Year-Wise Team & Department Comparison (${yearComparison.map((y) => y.year).join(' vs ')})`
                : `Team Year-Wise Comparison (${yearComparison.map((y) => y.year).join(' vs ')})`}
            </h4>
            <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono text-slate-600">
              {yearComparison.map((yc) => (
                <span key={yc.year} className="px-2 py-0.5 rounded bg-white border border-slate-200">
                  <strong>{yc.year}:</strong>{' '}
                  {yc.overallPct === null ? 'N/A' : `${yc.overallPct.toFixed(2)}%`} (
                  {yc.productiveDays}/{yc.eligibleDays})
                </span>
              ))}
            </div>
          </div>
          {renderChartBody(yoyChartData, yoySeries, true)}
        </div>
      )}
    </div>
  );
}
