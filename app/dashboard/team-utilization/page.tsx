'use client';

import React, { useMemo, useState } from 'react';
import useSWR from 'swr';
import useUser from '@/lib/hooks/useUser';
import {
  getEmployeeUtilizationDetail,
  getTeamUtilizationDashboard,
} from '@/app/actions/utilization';
import {
  aggregateEmployeeUtilization,
  getDefaultAnnualSettings,
  getIstNowParts,
  type EmployeeUtilizationSummary,
  type TeamLeaderUtilizationSummary,
} from '@/lib/utilization';
import { exportDepartmentWorkbook } from '@/lib/utilizationExport';
import {
  SummaryKpiCard,
  UtilizationProgressBar,
  formatUtilizationPct,
} from '@/components/dashboard/utilization/UtilizationBadges';
import { UtilizationTrendCharts } from '@/components/dashboard/utilization/UtilizationTrendCharts';
import { EmployeeUtilizationDetailView } from '@/components/dashboard/utilization/EmployeeUtilizationDetailView';
import { LeaveHolidaySettingsPanel } from '@/components/dashboard/utilization/LeaveHolidaySettingsPanel';
import {
  AlertCircle,
  ArrowLeft,
  BarChart3,
  Calendar,
  ChevronRight,
  Download,
  Filter,
  Loader2,
  PauseCircle,
  RefreshCw,
  Search,
  ShieldAlert,
  TrendingUp,
  Users,
  CheckCircle,
  Clock,
} from 'lucide-react';

const MONTH_OPTIONS = [
  { value: 1, label: 'January' },
  { value: 2, label: 'February' },
  { value: 3, label: 'March' },
  { value: 4, label: 'April' },
  { value: 5, label: 'May' },
  { value: 6, label: 'June' },
  { value: 7, label: 'July' },
  { value: 8, label: 'August' },
  { value: 9, label: 'September' },
  { value: 10, label: 'October' },
  { value: 11, label: 'November' },
  { value: 12, label: 'December' },
];

export default function TeamUtilizationPage() {
  const { user } = useUser();
  const istNow = useMemo(() => getIstNowParts(), []);

  const [viewMode, setViewMode] = useState<'monthly' | 'yearly'>('monthly');
  const [selectedYear, setSelectedYear] = useState<number>(istNow.year);
  const [selectedMonth, setSelectedMonth] = useState<number>(istNow.month);
  const [selectedTeamLeaderId, setSelectedTeamLeaderId] = useState<string>('');
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>('');
  const [employeeSearch, setEmployeeSearch] = useState<string>('');
  const [exporting, setExporting] = useState<boolean>(false);

  const yearOptions = useMemo(() => {
    const startYear = 2025;
    const endYear = Math.max(istNow.year + 1, 2027);
    const list: number[] = [];
    for (let y = endYear; y >= startYear; y--) list.push(y);
    return list;
  }, [istNow.year]);

  const periodLabel =
    viewMode === 'yearly'
      ? `Year ${selectedYear}`
      : `${MONTH_OPTIONS.find((m) => m.value === selectedMonth)?.label || ''} ${selectedYear}`;
  const isAuthorized = Boolean(user && ['manager', 'team_leader', 'admin'].includes(user.role));

  // Main dashboard data (Manager / Team Leader)
  const {
    data: dashData,
    error: dashError,
    isLoading: dashLoading,
    mutate: reloadDash,
  } = useSWR(
    user && isAuthorized ? ['team-utilization', user.id, viewMode, selectedYear, selectedMonth] : null,
    () => getTeamUtilizationDashboard({ year: selectedYear, month: selectedMonth, viewMode }),
    { revalidateOnFocus: false, dedupingInterval: 10000 }
  );

  // Employee drill-down breakdown data
  const {
    data: empDetailData,
    isLoading: empDetailLoading,
  } = useSWR(
    user && isAuthorized && selectedEmployeeId
      ? ['employee-utilization-detail', selectedEmployeeId, viewMode, selectedYear, selectedMonth]
      : null,
    () =>
      getEmployeeUtilizationDetail({
        employeeId: selectedEmployeeId,
        year: selectedYear,
        month: selectedMonth,
        viewMode,
      }),
    { revalidateOnFocus: false, dedupingInterval: 10000 }
  );

  // Derive filtered lists strictly from server-scoped data
  const viewerRole = dashData?.viewerRole || (user?.role as 'manager' | 'team_leader' | 'admin');
  const allTeamLeaders = dashData?.teamLeaders || [];
  const allEmployees = dashData?.employees || [];
  const allTrends = dashData?.trend || [];
  const allEmployeeTrends = dashData?.employeeTrends || [];
  const yearComparison = dashData?.yearComparison || [];

  const effectiveTeamLeaderId =
    viewerRole === 'team_leader' ? user?.id || '' : selectedTeamLeaderId;

  const filteredEmployees: EmployeeUtilizationSummary[] = useMemo(() => {
    const query = employeeSearch.trim().toLowerCase();
    return allEmployees.filter((emp) => {
      if (effectiveTeamLeaderId && emp.teamLeaderId !== effectiveTeamLeaderId) return false;
      if (
        query &&
        !emp.employeeName.toLowerCase().includes(query) &&
        !emp.employeeCode.toLowerCase().includes(query)
      ) {
        return false;
      }
      return true;
    });
  }, [allEmployees, effectiveTeamLeaderId, employeeSearch]);

  const filteredTeamLeaders: TeamLeaderUtilizationSummary[] = useMemo(() => {
    if (!effectiveTeamLeaderId && !employeeSearch.trim()) {
      return allTeamLeaders;
    }
    return allTeamLeaders
      .filter((tl) => !effectiveTeamLeaderId || tl.teamLeaderId === effectiveTeamLeaderId)
      .map((tl) => {
        const scopedMembers = filteredEmployees.filter((e) => e.teamLeaderId === tl.teamLeaderId);
        const agg = aggregateEmployeeUtilization(scopedMembers);
        return {
          ...tl,
          memberCount: scopedMembers.length,
          calendarWorkingDays: agg.calendarWorkingDays,
          leaveDays: agg.leaveDays,
          excessLeaveDays: agg.excessLeaveDays,
          holidayDays: agg.holidayDays,
          excessHolidayDays: agg.excessHolidayDays,
          trainingDays: agg.trainingDays,
          eligibleDays: agg.totalEligibleDays,
          productiveDays: agg.totalProductiveDays,
          idleDays: agg.totalIdleDays,
          pendingDays: agg.totalPendingDays,
          rejectedDays: agg.totalRejectedDays,
          missingDays: agg.totalMissingDays,
          utilizationPct: agg.utilizationPct,
        };
      });
  }, [allTeamLeaders, effectiveTeamLeaderId, employeeSearch, filteredEmployees]);

  // Weighted summary recomputed dynamically whenever filters change (never simple average)
  const activeSummary = useMemo(
    () => aggregateEmployeeUtilization(filteredEmployees),
    [filteredEmployees]
  );

  const scopedEmployeeTrends = useMemo(() => {
    const visibleIds = new Set(filteredEmployees.map((e) => e.employeeId));
    return allEmployeeTrends.filter((t) => visibleIds.has(t.employeeId));
  }, [allEmployeeTrends, filteredEmployees]);

  const selectedTeamLeaderInfo = allTeamLeaders.find(
    (tl) => tl.teamLeaderId === effectiveTeamLeaderId
  );

  const selectedEmployeeSummary =
    empDetailData?.summary ||
    allEmployees.find((e) => e.employeeId === selectedEmployeeId) ||
    null;

  const handleMonthOrYearChange = (nextYear: number, nextMonth: number) => {
    setSelectedYear(nextYear);
    setSelectedMonth(nextMonth);
  };

  const handleExportWorkbook = async (
    mode: 'full' | 'department' | 'tl' | 'employee' = 'full'
  ) => {
    if (!dashData?.success) return;
    setExporting(true);
    try {
      const includeDept = viewerRole !== 'team_leader' && !effectiveTeamLeaderId && !employeeSearch.trim();
      const filterSuffix = effectiveTeamLeaderId
        ? selectedTeamLeaderInfo?.teamLeaderName || 'Team'
        : employeeSearch.trim()
        ? 'Filtered'
        : viewerRole === 'team_leader'
        ? user?.name || 'MyTeam'
        : 'Department';

      await exportDepartmentWorkbook({
        periodLabel,
        departmentSummary: activeSummary,
        teamLeaders: filteredTeamLeaders,
        employees: filteredEmployees,
        includeDepartmentSheet: includeDept,
        filterSuffix,
        mode,
        isYearly: viewMode === 'yearly',
        monthlyTrend: allTrends,
      });
    } finally {
      setExporting(false);
    }
  };

  if (!user) return null;

  if (!isAuthorized) {
    return (
      <div className="max-w-xl mx-auto mt-16 bg-white border border-red-200 rounded-2xl p-8 text-center shadow-sm">
        <ShieldAlert className="w-10 h-10 text-red-600 mx-auto mb-3" />
        <h2 className="text-lg font-bold text-slate-900">Access Restricted</h2>
        <p className="text-xs text-slate-600 mt-1.5">
          Team Utilization reports are accessible only to Managers and Team Leaders.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5 max-w-7xl mx-auto pb-12 animated-fade">
      {/* Top Header & Controls */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm flex flex-col gap-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <div className="flex items-center gap-2 text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-1">
              <button
                type="button"
                onClick={() => {
                  setSelectedEmployeeId('');
                  if (viewerRole !== 'team_leader') setSelectedTeamLeaderId('');
                }}
                className="hover:text-amber-700 transition-colors"
              >
                {viewerRole === 'team_leader' ? 'Team Overview' : 'Department Overview'}
              </button>
              {viewerRole !== 'team_leader' && selectedTeamLeaderInfo && (
                <>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                  <button
                    type="button"
                    onClick={() => setSelectedEmployeeId('')}
                    className="hover:text-amber-700 transition-colors text-slate-700"
                  >
                    {selectedTeamLeaderInfo.teamLeaderName}
                  </button>
                </>
              )}
              {selectedEmployeeSummary && (
                <>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                  <span className="text-amber-700 font-bold">
                    {selectedEmployeeSummary.employeeName}
                  </span>
                </>
              )}
            </div>

            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 font-heading flex items-center gap-2.5 flex-wrap">
              <span className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600 shrink-0">
                <BarChart3 className="w-5 h-5" />
              </span>
              Team Utilization
              <span className="text-xs font-mono font-bold px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                {periodLabel}
              </span>
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Monthly / Yearly Efficiency Switcher */}
            <div className="inline-flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200">
              <button
                type="button"
                onClick={() => setViewMode('monthly')}
                className={`px-3 py-1.5 rounded-lg text-xs transition ${
                  viewMode === 'monthly'
                    ? 'bg-amber-500 text-slate-950 font-bold shadow-sm'
                    : 'font-semibold text-slate-600 hover:text-slate-900'
                }`}
              >
                Monthly Efficiency
              </button>
              <button
                type="button"
                onClick={() => setViewMode('yearly')}
                className={`px-3 py-1.5 rounded-lg text-xs transition ${
                  viewMode === 'yearly'
                    ? 'bg-amber-500 text-slate-950 font-bold shadow-sm'
                    : 'font-semibold text-slate-600 hover:text-slate-900'
                }`}
              >
                Yearly Efficiency
              </button>
            </div>

            <button
              type="button"
              onClick={() => void reloadDash()}
              disabled={dashLoading}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 transition disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${dashLoading ? 'animate-spin' : ''}`} />
              Refresh
            </button>

            {!selectedEmployeeId && (
              <button
                type="button"
                onClick={() => void handleExportWorkbook('full')}
                disabled={exporting || dashLoading || !dashData?.success}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs uppercase tracking-wider shadow-sm transition disabled:opacity-50"
              >
                {exporting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
                Export Full Excel
              </button>
            )}
          </div>
        </div>

        {/* Filters Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
              Month
            </label>
            <div className="relative">
              <Calendar className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              {viewMode === 'yearly' ? (
                <div className="w-full pl-9 pr-3 py-2 bg-slate-100 border border-slate-200 rounded-xl text-xs font-semibold text-slate-500 select-none">
                  All Months (Jan – Dec)
                </div>
              ) : (
                <select
                  value={selectedMonth}
                  onChange={(e) => handleMonthOrYearChange(selectedYear, parseInt(e.target.value, 10))}
                  className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500 focus:border-amber-500"
                >
                  {MONTH_OPTIONS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
              Year
            </label>
            <select
              value={selectedYear}
              onChange={(e) => handleMonthOrYearChange(parseInt(e.target.value, 10), selectedMonth)}
              className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500 focus:border-amber-500"
            >
              {yearOptions.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>

          {viewerRole !== 'team_leader' && (
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                Team Leader Filter
              </label>
              <div className="relative">
                <Filter className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <select
                  value={selectedTeamLeaderId}
                  onChange={(e) => {
                    setSelectedTeamLeaderId(e.target.value);
                    setSelectedEmployeeId('');
                  }}
                  className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500 focus:border-amber-500"
                >
                  <option value="">All Team Leaders ({allTeamLeaders.length})</option>
                  {allTeamLeaders.map((tl) => (
                    <option key={tl.teamLeaderId} value={tl.teamLeaderId}>
                      {tl.teamLeaderName}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <div className={viewerRole === 'team_leader' ? 'lg:col-span-2' : ''}>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
              Employee Name / ID
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={employeeSearch}
                onChange={(e) => {
                  setEmployeeSearch(e.target.value);
                  if (selectedEmployeeId) setSelectedEmployeeId('');
                }}
                placeholder="Search by employee name or ID..."
                className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500 focus:border-amber-500"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Annual Leave & Holiday Settings Panel (Manager editable, Team Leader view-only) */}
      <LeaveHolidaySettingsPanel
        year={selectedYear}
        viewerRole={viewerRole || 'team_leader'}
        settings={dashData?.settings || getDefaultAnnualSettings(selectedYear)}
        yearOptions={yearOptions}
        onSaved={(savedYear) => {
          if (savedYear === selectedYear) {
            void reloadDash();
          } else {
            setSelectedYear(savedYear);
          }
        }}
      />

      {/* Loading / Error State */}
      {dashLoading ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-16 flex flex-col items-center justify-center gap-3 shadow-sm">
          <Loader2 className="w-9 h-9 text-amber-500 animate-spin" />
          <p className="text-xs font-bold uppercase tracking-widest text-slate-500">
            Calculating {periodLabel} Efficiency...
          </p>
        </div>
      ) : dashError || !dashData?.success ? (
        <div className="bg-white border border-red-200 rounded-2xl p-8 text-center shadow-sm">
          <ShieldAlert className="w-8 h-8 text-red-600 mx-auto mb-2" />
          <p className="text-sm font-bold text-slate-900">Unable to Load Utilization Data</p>
          <p className="text-xs text-red-700 mt-1">
            {dashData?.error || dashError?.message || 'Unexpected error'}
          </p>
        </div>
      ) : selectedEmployeeId && selectedEmployeeSummary ? (
        /* LEVEL 3: EMPLOYEE DETAILED MONTHLY OR YEARLY REPORT */
        <EmployeeUtilizationDetailView
          periodLabel={periodLabel}
          viewMode={viewMode}
          summary={selectedEmployeeSummary}
          breakdown={empDetailData?.breakdown || []}
          yearlyMonths={empDetailData?.yearlyMonths || []}
          employeeTrend={empDetailData?.employeeTrend || []}
          loading={empDetailLoading}
          onBack={() => setSelectedEmployeeId('')}
          onSelectMonth={(y, m) => {
            setViewMode('monthly');
            setSelectedYear(y);
            setSelectedMonth(m);
          }}
        />
      ) : (
        /* LEVEL 1 (MANAGER OVERVIEW) & LEVEL 2 (TEAM LEADER VIEW) */
        <>
          {/* Team Drill-down Return Banner for Manager */}
          {viewerRole !== 'team_leader' && selectedTeamLeaderInfo && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-xs text-amber-900">
                <button
                  type="button"
                  onClick={() => setSelectedTeamLeaderId('')}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-amber-900 font-bold hover:bg-amber-100 transition"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  All Teams
                </button>
                <span>
                  Viewing team report for <strong>{selectedTeamLeaderInfo.teamLeaderName}</strong>
                </span>
              </div>
              <span className="text-[11px] font-mono font-semibold text-amber-800">
                {filteredEmployees.length} Employees (Incl. Team Leader)
              </span>
            </div>
          )}

          {/* SUMMARY KPI CARDS: 6 cards in Yearly View, 4 cards in Monthly View */}
          {viewMode === 'yearly' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <SummaryKpiCard
                label="Total Employees (Incl. Team Leaders)"
                value={activeSummary.totalEmployees}
                subtitle={`${filteredTeamLeaders.length} Team ${filteredTeamLeaders.length === 1 ? 'Leader' : 'Leaders'} + Members`}
                tone="sky"
                icon={<Users className="w-5 h-5" />}
              />
              <SummaryKpiCard
                label="Total Eligible Man-days"
                value={activeSummary.totalEligibleDays}
                subtitle={`Excludes ${activeSummary.leaveDays} Leave · ${activeSummary.holidayDays} Holiday · ${activeSummary.trainingDays} Training`}
                tone="amber"
                icon={<Clock className="w-5 h-5" />}
              />
              <SummaryKpiCard
                label="Total Productive Man-days"
                value={activeSummary.totalProductiveDays}
                subtitle={`Jan–Dec ${selectedYear} Approved Productive DWRs`}
                tone="emerald"
                icon={<CheckCircle className="w-5 h-5" />}
              />
              <SummaryKpiCard
                label="Total Idle Man-days"
                value={activeSummary.totalIdleDays}
                subtitle="Idle DWR entries across selected year"
                tone="amber"
                icon={<PauseCircle className="w-5 h-5" />}
              />
              <SummaryKpiCard
                label="Total DWR Missing Man-days"
                value={activeSummary.totalMissingDays}
                subtitle={
                  activeSummary.excessLeaveDays > 0
                    ? `Unfilled DWRs (+ ${activeSummary.excessLeaveDays} Excess Leave Absence)`
                    : 'Eligible working days without DWR entry'
                }
                tone="red"
                icon={<AlertCircle className="w-5 h-5" />}
              />
              <SummaryKpiCard
                label={
                  viewerRole === 'team_leader' || Boolean(selectedTeamLeaderInfo)
                    ? 'Team Yearly Efficiency (%)'
                    : 'Overall Yearly Efficiency (%)'
                }
                value={formatUtilizationPct(activeSummary.utilizationPct)}
                progressPct={activeSummary.utilizationPct}
                subtitle={`${activeSummary.totalProductiveDays} Productive ÷ ${activeSummary.totalEligibleDays} Eligible Man-days`}
                tone="utilization"
                icon={<TrendingUp className="w-5 h-5" />}
              />
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <SummaryKpiCard
                label={
                  viewerRole === 'team_leader' || Boolean(selectedTeamLeaderInfo)
                    ? 'Total Team Employees'
                    : 'Total Employees'
                }
                value={activeSummary.totalEmployees}
                subtitle={`Includes ${filteredTeamLeaders.length} Team ${filteredTeamLeaders.length === 1 ? 'Leader' : 'Leaders'}`}
                tone="sky"
                icon={<Users className="w-5 h-5" />}
              />
              <SummaryKpiCard
                label="Total Eligible Man-days"
                value={activeSummary.totalEligibleDays}
                subtitle={`Excludes ${activeSummary.leaveDays} Leave · ${activeSummary.holidayDays} Holiday · ${activeSummary.trainingDays} Training`}
                tone="amber"
                icon={<Clock className="w-5 h-5" />}
              />
              <SummaryKpiCard
                label="Total Productive DWR Man-days"
                value={activeSummary.totalProductiveDays}
                subtitle={`Idle: ${activeSummary.totalIdleDays} · Missing: ${activeSummary.totalMissingDays}${
                  activeSummary.excessLeaveDays > 0 ? ` · Excess Leave: ${activeSummary.excessLeaveDays}` : ''
                }`}
                tone="emerald"
                icon={<CheckCircle className="w-5 h-5" />}
              />
              <SummaryKpiCard
                label={
                  viewerRole === 'team_leader' || Boolean(selectedTeamLeaderInfo)
                    ? 'Team Monthly Utilization %'
                    : 'Overall Monthly Utilization %'
                }
                value={formatUtilizationPct(activeSummary.utilizationPct)}
                progressPct={activeSummary.utilizationPct}
                subtitle={`${activeSummary.totalProductiveDays} Productive ÷ ${activeSummary.totalEligibleDays} Eligible Man-days`}
                tone="utilization"
                icon={<TrendingUp className="w-5 h-5" />}
              />
            </div>
          )}

          {/* TEAM LEADER COMPARISON TABLE (Manager Department View) */}
          {viewerRole !== 'team_leader' && !effectiveTeamLeaderId && (
            <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wider">
                    Team Leader-Wise {viewMode === 'yearly' ? 'Yearly Efficiency' : 'Utilization'} ({periodLabel})
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Includes each Team Leader&apos;s own man-days together with their team members. Click any row to drill down.
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-xs font-semibold text-slate-600">
                    {filteredTeamLeaders.length} Teams
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleExportWorkbook('tl')}
                    disabled={exporting}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold text-slate-700 bg-white border border-slate-300 hover:bg-amber-50 hover:border-amber-300 hover:text-amber-900 transition disabled:opacity-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export TL Excel
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase tracking-wider text-[11px]">
                      <th className="px-4 py-3 font-bold">Team Leader Name</th>
                      <th className="px-4 py-3 font-bold text-center">Employees (Incl. TL)</th>
                      <th className="px-4 py-3 font-bold text-right">Total Eligible Man-days</th>
                      <th className="px-4 py-3 font-bold text-right">Productive DWR Man-days</th>
                      <th className="px-4 py-3 font-bold text-right">Idle Man-days</th>
                      <th className="px-4 py-3 font-bold text-right">DWR Missing Man-days</th>
                      <th className="px-4 py-3 font-bold min-w-[200px]">
                        {viewMode === 'yearly' ? 'Yearly Efficiency %' : 'Monthly Utilization %'}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredTeamLeaders.map((tl) => (
                      <tr
                        key={tl.teamLeaderId}
                        onClick={() => {
                          setSelectedTeamLeaderId(tl.teamLeaderId);
                          setSelectedEmployeeId('');
                        }}
                        className="hover:bg-amber-50/40 cursor-pointer transition-colors group"
                      >
                        <td className="px-4 py-3 font-bold text-slate-900 group-hover:text-amber-700 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <span>{tl.teamLeaderName}</span>
                            <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-amber-600" />
                          </div>
                        </td>
                        <td className="px-4 py-3 text-center font-mono font-semibold text-slate-700">
                          {tl.memberCount}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold text-slate-800">
                          {tl.eligibleDays}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-bold text-emerald-700">
                          {tl.productiveDays}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold text-amber-700">
                          {tl.idleDays}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold text-red-700">
                          {tl.missingDays}
                        </td>
                        <td className="px-4 py-3">
                          <UtilizationProgressBar pct={tl.utilizationPct} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* EMPLOYEE-WISE UTILIZATION TABLE */}
          <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wider">
                  Employee-Wise {viewMode === 'yearly' ? 'Yearly Efficiency' : 'Utilization'} ({periodLabel})
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Includes Team Leaders and team members. Click any row for full particulars and breakdown.
                </p>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-xs font-semibold text-slate-600">
                  {filteredEmployees.length} {filteredEmployees.length === 1 ? 'Employee' : 'Employees'}
                </span>
                <button
                  type="button"
                  onClick={() => void handleExportWorkbook('employee')}
                  disabled={exporting || filteredEmployees.length === 0}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold text-slate-700 bg-white border border-slate-300 hover:bg-amber-50 hover:border-amber-300 hover:text-amber-900 transition disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export Employees Excel
                </button>
              </div>
            </div>

            {filteredEmployees.length === 0 ? (
              <div className="py-12 text-center text-sm text-slate-500">
                No employees match the selected filters.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase tracking-wider text-[11px]">
                      <th className="px-4 py-3 font-bold">Employee Name</th>
                      {viewerRole !== 'team_leader' && !effectiveTeamLeaderId && (
                        <th className="px-4 py-3 font-bold">Team Leader</th>
                      )}
                      <th className="px-4 py-3 font-bold text-right">Eligible Days</th>
                      <th className="px-4 py-3 font-bold text-right">Productive Days</th>
                      <th className="px-4 py-3 font-bold text-right">Idle Days</th>
                      <th className="px-4 py-3 font-bold text-right">DWR Missing</th>
                      <th className="px-4 py-3 font-bold min-w-[200px]">
                        {viewMode === 'yearly' ? 'Yearly Efficiency %' : 'Utilization %'}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredEmployees.map((emp) => (
                      <tr
                        key={emp.employeeId}
                        onClick={() => setSelectedEmployeeId(emp.employeeId)}
                        className="hover:bg-amber-50/40 cursor-pointer transition-colors group"
                      >
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="font-bold text-slate-900 group-hover:text-amber-700 flex items-center gap-2">
                            <span>{emp.employeeName}</span>
                            <span className="font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-600">
                              {emp.employeeCode}
                            </span>
                            {emp.role === 'team_leader' && (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800">
                                Team Leader
                              </span>
                            )}
                          </div>
                        </td>
                        {viewerRole !== 'team_leader' && !effectiveTeamLeaderId && (
                          <td className="px-4 py-3 text-slate-600 font-medium whitespace-nowrap">
                            {emp.teamLeaderName}
                          </td>
                        )}
                        <td className="px-4 py-3 text-right font-mono font-semibold text-slate-800">
                          {emp.eligibleDays}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-bold text-emerald-700">
                          {emp.productiveDays}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold text-amber-700">
                          {emp.idleDays}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold text-red-700">
                          {emp.missingDays}
                        </td>
                        <td className="px-4 py-3">
                          <UtilizationProgressBar pct={emp.utilizationPct} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* UTILIZATION TRENDS (6-Month in Monthly View, Jan-Dec + YoY in Yearly View) */}
          <UtilizationTrendCharts
            viewerRole={viewerRole}
            viewMode={viewMode}
            year={selectedYear}
            trend={allTrends}
            teamLeaders={allTeamLeaders}
            employeeTrends={scopedEmployeeTrends}
            yearComparison={yearComparison}
            selectedTeamLeaderId={effectiveTeamLeaderId}
          />
        </>
      )}
    </div>
  );
}
