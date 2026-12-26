'use server';

import { createClient as createAdminClient } from '@supabase/supabase-js';
import { createClient as createServerSupabase } from '@/lib/supabase/server';
import {
  aggregateEmployeeUtilization,
  calculateEmployeeMonthlyUtilization,
  calculateEmployeeYearlyUtilization,
  DayBreakdownRow,
  DepartmentUtilizationSummary,
  EmployeeIdentity,
  EmployeeUtilizationSummary,
  getLastSixMonths,
  getYearMonths,
  HierarchyLinkRow,
  HierarchyUserRow,
  MonthKeySpec,
  MonthlyTrendPoint,
  RawDwrEntry,
  resolveTeamHierarchy,
  TeamLeaderInfo,
  TeamLeaderUtilizationSummary,
  TeamTransferRow,
} from '@/lib/utilization';

export interface EmployeeTrendSeries {
  employeeId: string;
  employeeName: string;
  teamLeaderId: string;
  points: Array<{
    monthKey: string;
    label: string;
    utilizationPct: number | null;
    productiveDays: number;
    eligibleDays: number;
  }>;
}

export interface YearlyTeamComparisonPoint {
  year: number;
  overallPct: number | null;
  productiveDays: number;
  eligibleDays: number;
  teams: Record<
    string,
    {
      teamLeaderName: string;
      pct: number | null;
      productiveDays: number;
      eligibleDays: number;
    }
  >;
}

export interface TeamUtilizationDashboardPayload {
  success: boolean;
  error?: string;
  viewerRole?: 'manager' | 'team_leader' | 'admin';
  viewerId?: string;
  viewerName?: string;
  viewMode?: 'monthly' | 'yearly';
  year?: number;
  month?: number;
  departmentSummary?: DepartmentUtilizationSummary;
  teamLeaders?: TeamLeaderUtilizationSummary[];
  employees?: EmployeeUtilizationSummary[];
  trend?: MonthlyTrendPoint[];
  employeeTrends?: EmployeeTrendSeries[];
  yearComparison?: YearlyTeamComparisonPoint[];
}

export interface EmployeeUtilizationDetailPayload {
  success: boolean;
  error?: string;
  viewMode?: 'monthly' | 'yearly';
  summary?: EmployeeUtilizationSummary;
  breakdown?: DayBreakdownRow[];
  yearlyMonths?: Array<{
    monthKey: string;
    label: string;
    year: number;
    month: number;
    summary: EmployeeUtilizationSummary;
  }>;
  employeeTrend?: Array<{
    monthKey: string;
    label: string;
    utilizationPct: number | null;
    productiveDays: number;
    eligibleDays: number;
  }>;
}

function getSupabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error('Supabase server credentials are not configured.');
  }
  return createAdminClient(url, serviceKey);
}

async function verifyAuthorizedCaller(): Promise<
  | { ok: true; user: { id: string; role: 'manager' | 'team_leader' | 'admin'; name: string } }
  | { ok: false; error: string }
> {
  const serverSupabase = createServerSupabase();
  const {
    data: { user: authUser },
    error: authError,
  } = await serverSupabase.auth.getUser();

  if (authError || !authUser) {
    return { ok: false, error: 'Unauthorized: Please sign in again.' };
  }

  const supabaseAdmin = getSupabaseAdmin();
  const { data: profile, error: profileErr } = await supabaseAdmin
    .from('users')
    .select('id, role, name')
    .eq('id', authUser.id)
    .single();

  if (profileErr || !profile) {
    return { ok: false, error: 'User profile could not be verified.' };
  }

  if (!['manager', 'team_leader', 'admin'].includes(profile.role)) {
    return { ok: false, error: 'Forbidden: Team Utilization is restricted to Managers and Team Leaders.' };
  }

  return {
    ok: true,
    user: {
      id: profile.id,
      role: profile.role as 'manager' | 'team_leader' | 'admin',
      name: profile.name,
    },
  };
}

async function loadScopedTeamHierarchy(caller: {
  id: string;
  role: 'manager' | 'team_leader' | 'admin';
}): Promise<{
  teamLeaders: TeamLeaderInfo[];
  employees: EmployeeIdentity[];
}> {
  const supabaseAdmin = getSupabaseAdmin();

  const [usersRes, hierarchyRes, transfersRes] = await Promise.all([
    supabaseAdmin.from('users').select('id, name, email, role, designation, employee_id'),
    supabaseAdmin.from('hierarchy').select('id, manager_id, team_leader_id, team_member_id'),
    supabaseAdmin
      .from('team_transfers')
      .select('team_member_id, original_tl_id, destination_tl_id, status')
      .eq('status', 'active'),
  ]);

  if (usersRes.error) throw usersRes.error;
  if (hierarchyRes.error) throw hierarchyRes.error;

  const users = (usersRes.data || []) as HierarchyUserRow[];
  const links = (hierarchyRes.data || []) as HierarchyLinkRow[];
  const activeTransfers = transfersRes.error ? [] : ((transfersRes.data || []) as TeamTransferRow[]);

  return resolveTeamHierarchy(users, links, activeTransfers, {
    role: caller.role,
    userId: caller.id,
  });
}

async function fetchDwrsInRange(
  userIds: string[],
  startDate: string,
  endDate: string
): Promise<RawDwrEntry[]> {
  if (userIds.length === 0) return [];

  const supabaseAdmin = getSupabaseAdmin();
  const PAGE_SIZE = 1000;
  let from = 0;
  const rows: RawDwrEntry[] = [];

  while (true) {
    const { data, error } = await supabaseAdmin
      .from('daily_work_reports')
      .select('*')
      .in('user_id', userIds)
      .gte('report_date', startDate)
      .lte('report_date', endDate)
      .range(from, from + PAGE_SIZE - 1);

    if (error) throw error;
    if (!data || data.length === 0) break;

    rows.push(...(data as RawDwrEntry[]));
    if (data.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }

  return rows;
}

function groupDwrsByUserAndMonth(rows: RawDwrEntry[]): Map<string, Map<string, RawDwrEntry[]>> {
  const map = new Map<string, Map<string, RawDwrEntry[]>>();
  for (const row of rows) {
    const monthKey = row.report_date?.slice(0, 7);
    if (!row.user_id || !monthKey) continue;
    let byMonth = map.get(row.user_id);
    if (!byMonth) {
      byMonth = new Map<string, RawDwrEntry[]>();
      map.set(row.user_id, byMonth);
    }
    const arr = byMonth.get(monthKey);
    if (arr) {
      arr.push(row);
    } else {
      byMonth.set(monthKey, [row]);
    }
  }
  return map;
}

function buildTeamLeaderSummaries(
  teamLeaders: TeamLeaderInfo[],
  employeeSummaries: EmployeeUtilizationSummary[]
): TeamLeaderUtilizationSummary[] {
  return teamLeaders.map((tl) => {
    const teamMembers = employeeSummaries.filter((e) => e.teamLeaderId === tl.id);
    const agg = aggregateEmployeeUtilization(teamMembers);
    return {
      teamLeaderId: tl.id,
      teamLeaderName: tl.name,
      employeeCode: tl.employeeCode,
      memberCount: teamMembers.length,
      calendarWorkingDays: agg.calendarWorkingDays,
      leaveDays: agg.leaveDays,
      holidayDays: agg.holidayDays,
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
}

function buildTrendWindow(
  teamLeaders: TeamLeaderInfo[],
  employees: EmployeeIdentity[],
  groupedDwrs: Map<string, Map<string, RawDwrEntry[]>>,
  monthsWindow: MonthKeySpec[]
): {
  trend: MonthlyTrendPoint[];
  employeeTrends: EmployeeTrendSeries[];
} {
  const employeeTrendsMap = new Map<string, EmployeeTrendSeries>();
  for (const emp of employees) {
    employeeTrendsMap.set(emp.id, {
      employeeId: emp.id,
      employeeName: emp.name,
      teamLeaderId: emp.teamLeaderId,
      points: [],
    });
  }

  const trend: MonthlyTrendPoint[] = monthsWindow.map((mSpec) => {
    const monthEmpSummaries = employees.map((emp) => {
      const rows = groupedDwrs.get(emp.id)?.get(mSpec.monthKey) || [];
      const res = calculateEmployeeMonthlyUtilization(emp, mSpec.year, mSpec.month, rows).summary;
      employeeTrendsMap.get(emp.id)?.points.push({
        monthKey: mSpec.monthKey,
        label: mSpec.label,
        utilizationPct: res.utilizationPct,
        productiveDays: res.productiveDays,
        eligibleDays: res.eligibleDays,
      });
      return res;
    });

    const overallAgg = aggregateEmployeeUtilization(monthEmpSummaries);
    const teamsRecord: MonthlyTrendPoint['teams'] = {};
    for (const tl of teamLeaders) {
      const tlMembers = monthEmpSummaries.filter((e) => e.teamLeaderId === tl.id);
      const tlAgg = aggregateEmployeeUtilization(tlMembers);
      teamsRecord[tl.id] = {
        teamLeaderName: tl.name,
        pct: tlAgg.utilizationPct,
        productiveDays: tlAgg.totalProductiveDays,
        eligibleDays: tlAgg.totalEligibleDays,
      };
    }

    return {
      monthKey: mSpec.monthKey,
      label: mSpec.label,
      year: mSpec.year,
      month: mSpec.month,
      overallPct: overallAgg.utilizationPct,
      productiveDays: overallAgg.totalProductiveDays,
      eligibleDays: overallAgg.totalEligibleDays,
      teams: teamsRecord,
    };
  });

  return {
    trend,
    employeeTrends: Array.from(employeeTrendsMap.values()),
  };
}

/**
 * Computes department, Team Leader, and employee utilization for Monthly (with 6-month trends)
 * or Yearly (12-month Jan-Dec actual daily aggregation + prior year comparison) mode.
 * Strictly scopes Team Leaders to their own team on the server.
 */
export async function getTeamUtilizationDashboard(params: {
  year: number;
  month: number;
  viewMode?: 'monthly' | 'yearly';
}): Promise<TeamUtilizationDashboardPayload> {
  try {
    const authResult = await verifyAuthorizedCaller();
    if (!authResult.ok) {
      return { success: false, error: authResult.error };
    }
    const caller = authResult.user;

    const viewMode = params.viewMode === 'yearly' ? 'yearly' : 'monthly';
    const year = Math.min(2100, Math.max(2020, Math.trunc(params.year)));
    const month = Math.min(12, Math.max(1, Math.trunc(params.month)));

    const { teamLeaders, employees } = await loadScopedTeamHierarchy(caller);

    if (viewMode === 'yearly') {
      const monthsWindow = getYearMonths(year);
      const prevYear = year - 1;
      const startDate = `${prevYear}-01-01`;
      const endDate = `${year}-12-31`;

      const allDwrRows = await fetchDwrsInRange(
        employees.map((e) => e.id),
        startDate,
        endDate
      );
      const groupedDwrs = groupDwrsByUserAndMonth(allDwrRows);

      const employeeSummaries: EmployeeUtilizationSummary[] = employees.map(
        (emp) => calculateEmployeeYearlyUtilization(emp, year, groupedDwrs.get(emp.id)).summary
      );
      const tlSummaries = buildTeamLeaderSummaries(teamLeaders, employeeSummaries);
      const departmentSummary = aggregateEmployeeUtilization(employeeSummaries);
      const { trend, employeeTrends } = buildTrendWindow(teamLeaders, employees, groupedDwrs, monthsWindow);

      // Build Year-wise comparison (previous year vs selected year) using exact daily totals
      const yearComparison: YearlyTeamComparisonPoint[] = [prevYear, year].map((cmpYear) => {
        const cmpEmpSummaries =
          cmpYear === year
            ? employeeSummaries
            : employees.map(
                (emp) =>
                  calculateEmployeeYearlyUtilization(emp, cmpYear, groupedDwrs.get(emp.id)).summary
              );
        const overallAgg = aggregateEmployeeUtilization(cmpEmpSummaries);
        const teams: YearlyTeamComparisonPoint['teams'] = {};
        for (const tl of teamLeaders) {
          const tlMembers = cmpEmpSummaries.filter((e) => e.teamLeaderId === tl.id);
          const tlAgg = aggregateEmployeeUtilization(tlMembers);
          teams[tl.id] = {
            teamLeaderName: tl.name,
            pct: tlAgg.utilizationPct,
            productiveDays: tlAgg.totalProductiveDays,
            eligibleDays: tlAgg.totalEligibleDays,
          };
        }
        return {
          year: cmpYear,
          overallPct: overallAgg.utilizationPct,
          productiveDays: overallAgg.totalProductiveDays,
          eligibleDays: overallAgg.totalEligibleDays,
          teams,
        };
      });

      return {
        success: true,
        viewerRole: caller.role,
        viewerId: caller.id,
        viewerName: caller.name,
        viewMode,
        year,
        month,
        departmentSummary,
        teamLeaders: tlSummaries,
        employees: employeeSummaries,
        trend,
        employeeTrends,
        yearComparison,
      };
    }

    // Default Monthly Mode
    const monthsWindow = getLastSixMonths(year, month);
    const firstMonth = monthsWindow[0];
    const lastMonth = monthsWindow[monthsWindow.length - 1];
    const startDate = `${firstMonth.monthKey}-01`;
    const endDay = new Date(lastMonth.year, lastMonth.month, 0).getDate();
    const endDate = `${lastMonth.monthKey}-${String(endDay).padStart(2, '0')}`;

    const allDwrRows = await fetchDwrsInRange(
      employees.map((e) => e.id),
      startDate,
      endDate
    );
    const groupedDwrs = groupDwrsByUserAndMonth(allDwrRows);
    const targetMonthKey = lastMonth.monthKey;

    const employeeSummaries: EmployeeUtilizationSummary[] = employees.map((emp) => {
      const monthRows = groupedDwrs.get(emp.id)?.get(targetMonthKey) || [];
      return calculateEmployeeMonthlyUtilization(emp, year, month, monthRows).summary;
    });

    const tlSummaries = buildTeamLeaderSummaries(teamLeaders, employeeSummaries);
    const departmentSummary = aggregateEmployeeUtilization(employeeSummaries);
    const { trend, employeeTrends } = buildTrendWindow(teamLeaders, employees, groupedDwrs, monthsWindow);

    return {
      success: true,
      viewerRole: caller.role,
      viewerId: caller.id,
      viewerName: caller.name,
      viewMode,
      year,
      month,
      departmentSummary,
      teamLeaders: tlSummaries,
      employees: employeeSummaries,
      trend,
      employeeTrends,
    };
  } catch (err: any) {
    console.error('Error computing team utilization dashboard:', err);
    return { success: false, error: err?.message || 'Failed to compute utilization data.' };
  }
}

/**
 * Fetches monthly date-wise or yearly 12-month utilization report and trend for a single authorized employee.
 */
export async function getEmployeeUtilizationDetail(params: {
  employeeId: string;
  year: number;
  month: number;
  viewMode?: 'monthly' | 'yearly';
}): Promise<EmployeeUtilizationDetailPayload> {
  try {
    const authResult = await verifyAuthorizedCaller();
    if (!authResult.ok) {
      return { success: false, error: authResult.error };
    }
    const caller = authResult.user;

    const viewMode = params.viewMode === 'yearly' ? 'yearly' : 'monthly';
    const year = Math.min(2100, Math.max(2020, Math.trunc(params.year)));
    const month = Math.min(12, Math.max(1, Math.trunc(params.month)));

    const { employees } = await loadScopedTeamHierarchy(caller);
    const targetEmployee = employees.find((e) => e.id === params.employeeId);
    if (!targetEmployee) {
      return {
        success: false,
        error: 'Forbidden: Employee not found within your permitted team hierarchy.',
      };
    }

    if (viewMode === 'yearly') {
      const startDate = `${year}-01-01`;
      const endDate = `${year}-12-31`;
      const rows = await fetchDwrsInRange([targetEmployee.id], startDate, endDate);
      const byMonth = groupDwrsByUserAndMonth(rows).get(targetEmployee.id);
      const yearlyRes = calculateEmployeeYearlyUtilization(targetEmployee, year, byMonth);

      return {
        success: true,
        viewMode,
        summary: yearlyRes.summary,
        yearlyMonths: yearlyRes.monthlyBreakdown,
        employeeTrend: yearlyRes.monthlyBreakdown.map((mb) => ({
          monthKey: mb.monthKey,
          label: mb.label,
          utilizationPct: mb.summary.utilizationPct,
          productiveDays: mb.summary.productiveDays,
          eligibleDays: mb.summary.eligibleDays,
        })),
      };
    }

    const monthsWindow = getLastSixMonths(year, month);
    const firstMonth = monthsWindow[0];
    const lastMonth = monthsWindow[monthsWindow.length - 1];
    const startDate = `${firstMonth.monthKey}-01`;
    const endDay = new Date(lastMonth.year, lastMonth.month, 0).getDate();
    const endDate = `${lastMonth.monthKey}-${String(endDay).padStart(2, '0')}`;

    const rows = await fetchDwrsInRange([targetEmployee.id], startDate, endDate);
    const byMonth = groupDwrsByUserAndMonth(rows).get(targetEmployee.id) || new Map<string, RawDwrEntry[]>();

    const selectedRows = byMonth.get(lastMonth.monthKey) || [];
    const { summary, breakdown } = calculateEmployeeMonthlyUtilization(
      targetEmployee,
      year,
      month,
      selectedRows
    );

    const employeeTrend = monthsWindow.map((mSpec) => {
      const mRows = byMonth.get(mSpec.monthKey) || [];
      const res = calculateEmployeeMonthlyUtilization(
        targetEmployee,
        mSpec.year,
        mSpec.month,
        mRows
      ).summary;
      return {
        monthKey: mSpec.monthKey,
        label: mSpec.label,
        utilizationPct: res.utilizationPct,
        productiveDays: res.productiveDays,
        eligibleDays: res.eligibleDays,
      };
    });

    return {
      success: true,
      viewMode,
      summary,
      breakdown,
      employeeTrend,
    };
  } catch (err: any) {
    console.error('Error computing employee utilization detail:', err);
    return { success: false, error: err?.message || 'Failed to compute employee utilization.' };
  }
}
