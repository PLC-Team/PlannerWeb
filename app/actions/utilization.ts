'use server';

import { createClient as createAdminClient } from '@supabase/supabase-js';
import { createClient as createServerSupabase } from '@/lib/supabase/server';
import {
  aggregateEmployeeUtilization,
  AnnualUtilizationSettings,
  calculateEmployeeYearlyUtilization,
  DayBreakdownRow,
  DEFAULT_ANNUAL_HOLIDAY_ALLOWANCE,
  DEFAULT_ANNUAL_LEAVE_ALLOWANCE,
  DepartmentUtilizationSummary,
  EmployeeIdentity,
  EmployeeUtilizationSummary,
  getDefaultAnnualSettings,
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

const ANNUAL_SETTINGS_ACTION = 'UTILIZATION_ANNUAL_SETTINGS';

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
  settings?: AnnualUtilizationSettings;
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
  settings?: AnnualUtilizationSettings;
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

function normalizeNonNegativeInt(val: unknown, fallback: number, max = 365): number {
  const n = typeof val === 'number' ? val : parseInt(String(val ?? ''), 10);
  if (!Number.isFinite(n) || Number.isNaN(n)) return fallback;
  return Math.min(max, Math.max(0, Math.trunc(n)));
}

function sanitizeHolidayDatesForYear(dates: unknown, year: number): string[] {
  if (!Array.isArray(dates)) return [];
  const prefix = `${year}-`;
  const clean = new Set<string>();
  for (const item of dates) {
    const s = String(item || '').trim().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || !s.startsWith(prefix)) continue;
    const d = new Date(`${s}T00:00:00Z`);
    if (!Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s) {
      clean.add(s);
    }
  }
  return Array.from(clean).sort();
}

async function loadAnnualSettingsMap(years: number[]): Promise<Map<number, AnnualUtilizationSettings>> {
  const map = new Map<number, AnnualUtilizationSettings>();
  for (const y of years) {
    map.set(y, getDefaultAnnualSettings(y));
  }

  try {
    const supabaseAdmin = getSupabaseAdmin();
    const { data, error } = await supabaseAdmin
      .from('activity_logs')
      .select('details, created_at')
      .eq('action', ANNUAL_SETTINGS_ACTION)
      .order('created_at', { ascending: false })
      .limit(200);

    if (error || !data) return map;

    const seenYears = new Set<number>();
    for (const row of data) {
      const details = (row as { details?: Record<string, unknown>; created_at?: string }).details;
      const yRaw = details?.year;
      const y = typeof yRaw === 'number' ? yRaw : parseInt(String(yRaw || ''), 10);
      if (!Number.isFinite(y) || seenYears.has(y)) continue;
      if (!map.has(y)) continue;

      seenYears.add(y);
      map.set(y, {
        year: y,
        annualLeaveAllowance: normalizeNonNegativeInt(
          details?.annualLeaveAllowance,
          DEFAULT_ANNUAL_LEAVE_ALLOWANCE
        ),
        annualHolidayAllowance: normalizeNonNegativeInt(
          details?.annualHolidayAllowance,
          DEFAULT_ANNUAL_HOLIDAY_ALLOWANCE
        ),
        companyHolidayDates: sanitizeHolidayDatesForYear(details?.companyHolidayDates, y),
        isCustom: true,
        updatedByName: typeof details?.updatedByName === 'string' ? details.updatedByName : null,
        updatedAt:
          typeof details?.updatedAt === 'string'
            ? details.updatedAt
            : (row as { created_at?: string }).created_at || null,
      });
    }
  } catch (err) {
    console.error('Error loading annual utilization settings:', err);
  }

  return map;
}

/** Returns Leave & Holiday Settings for a given calendar year (viewable by Manager & Team Leader). */
export async function getAnnualUtilizationSettings(year: number): Promise<{
  success: boolean;
  error?: string;
  settings?: AnnualUtilizationSettings;
}> {
  try {
    const authResult = await verifyAuthorizedCaller();
    if (!authResult.ok) return { success: false, error: authResult.error };

    const safeYear = Math.min(2100, Math.max(2020, Math.trunc(year)));
    const map = await loadAnnualSettingsMap([safeYear]);
    return { success: true, settings: map.get(safeYear) || getDefaultAnnualSettings(safeYear) };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to load settings.';
    return { success: false, error: message };
  }
}

/** Updates annual Leave & Holiday allowance settings for a given year (Manager/Admin only). */
export async function saveAnnualUtilizationSettings(params: {
  year: number;
  annualLeaveAllowance: number;
  annualHolidayAllowance: number;
  companyHolidayDates?: string[];
}): Promise<{
  success: boolean;
  error?: string;
  settings?: AnnualUtilizationSettings;
}> {
  try {
    const authResult = await verifyAuthorizedCaller();
    if (!authResult.ok) return { success: false, error: authResult.error };

    const caller = authResult.user;
    if (caller.role === 'team_leader') {
      return {
        success: false,
        error: 'Forbidden: Only Managers can modify Leave & Holiday Settings.',
      };
    }

    const safeYear = Math.min(2100, Math.max(2020, Math.trunc(params.year)));
    const annualLeaveAllowance = normalizeNonNegativeInt(
      params.annualLeaveAllowance,
      DEFAULT_ANNUAL_LEAVE_ALLOWANCE
    );
    const annualHolidayAllowance = normalizeNonNegativeInt(
      params.annualHolidayAllowance,
      DEFAULT_ANNUAL_HOLIDAY_ALLOWANCE
    );
    const companyHolidayDates = sanitizeHolidayDatesForYear(params.companyHolidayDates, safeYear);
    const updatedAt = new Date().toISOString();

    const settingsPayload: AnnualUtilizationSettings = {
      year: safeYear,
      annualLeaveAllowance,
      annualHolidayAllowance,
      companyHolidayDates,
      isCustom: true,
      updatedByName: caller.name,
      updatedAt,
    };

    const supabaseAdmin = getSupabaseAdmin();
    const { error } = await supabaseAdmin.from('activity_logs').insert({
      user_id: caller.id,
      action: ANNUAL_SETTINGS_ACTION,
      details: {
        ...settingsPayload,
        updatedBy: caller.id,
      },
    });

    if (error) throw error;

    return { success: true, settings: settingsPayload };
  } catch (err: unknown) {
    console.error('Error saving annual utilization settings:', err);
    const message = err instanceof Error ? err.message : 'Failed to save Leave & Holiday settings.';
    return { success: false, error: message };
  }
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
}

type EvaluatedYearResult = ReturnType<typeof calculateEmployeeYearlyUtilization>;

function evaluateEmployeesAcrossYears(
  employees: EmployeeIdentity[],
  years: number[],
  groupedDwrs: Map<string, Map<string, RawDwrEntry[]>>,
  settingsMap: Map<number, AnnualUtilizationSettings>,
  nowDate: Date
): Map<string, EvaluatedYearResult> {
  const results = new Map<string, EvaluatedYearResult>();
  const uniqueYears = Array.from(new Set(years));

  for (const emp of employees) {
    const empDwrs = groupedDwrs.get(emp.id);
    for (const y of uniqueYears) {
      const settings = settingsMap.get(y) || getDefaultAnnualSettings(y);
      results.set(
        `${emp.id}|${y}`,
        calculateEmployeeYearlyUtilization(emp, y, empDwrs, nowDate, settings)
      );
    }
  }

  return results;
}

function buildTrendWindowFromEvaluated(
  teamLeaders: TeamLeaderInfo[],
  employees: EmployeeIdentity[],
  monthsWindow: MonthKeySpec[],
  evaluatedMap: Map<string, EvaluatedYearResult>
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
      const evalYear = evaluatedMap.get(`${emp.id}|${mSpec.year}`);
      const mRes = evalYear?.monthlyBreakdown.find((b) => b.monthKey === mSpec.monthKey)?.summary;
      if (!mRes) {
        throw new Error(`Missing evaluated month ${mSpec.monthKey} for ${emp.id}`);
      }
      employeeTrendsMap.get(emp.id)?.points.push({
        monthKey: mSpec.monthKey,
        label: mSpec.label,
        utilizationPct: mRes.utilizationPct,
        productiveDays: mRes.productiveDays,
        eligibleDays: mRes.eligibleDays,
      });
      return mRes;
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
 * Applies weekly-off (Sundays + 2 Saturdays/month) and cumulative annual Leave & Holiday settings identically across both views.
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
    const nowDate = new Date();

    if (viewMode === 'yearly') {
      const monthsWindow = getYearMonths(year);
      const prevYear = year - 1;
      const neededYears = [prevYear, year];
      const settingsMap = await loadAnnualSettingsMap(neededYears);

      const allDwrRows = await fetchDwrsInRange(
        employees.map((e) => e.id),
        `${prevYear}-01-01`,
        `${year}-12-31`
      );
      const groupedDwrs = groupDwrsByUserAndMonth(allDwrRows);
      const evaluatedMap = evaluateEmployeesAcrossYears(
        employees,
        neededYears,
        groupedDwrs,
        settingsMap,
        nowDate
      );

      const employeeSummaries: EmployeeUtilizationSummary[] = employees.map(
        (emp) => evaluatedMap.get(`${emp.id}|${year}`)!.summary
      );
      const tlSummaries = buildTeamLeaderSummaries(teamLeaders, employeeSummaries);
      const departmentSummary = aggregateEmployeeUtilization(employeeSummaries);
      const { trend, employeeTrends } = buildTrendWindowFromEvaluated(
        teamLeaders,
        employees,
        monthsWindow,
        evaluatedMap
      );

      const yearComparison: YearlyTeamComparisonPoint[] = neededYears.map((cmpYear) => {
        const cmpEmpSummaries = employees.map(
          (emp) => evaluatedMap.get(`${emp.id}|${cmpYear}`)!.summary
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
        settings: settingsMap.get(year) || getDefaultAnnualSettings(year),
        departmentSummary,
        teamLeaders: tlSummaries,
        employees: employeeSummaries,
        trend,
        employeeTrends,
        yearComparison,
      };
    }

    // Monthly Mode: fetch from Jan 1 of earliest window year so cumulative annual leaves/holidays apply accurately
    const monthsWindow = getLastSixMonths(year, month);
    const neededYears = Array.from(new Set([year, ...monthsWindow.map((m) => m.year)]));
    const earliestYear = Math.min(...neededYears);
    const lastMonth = monthsWindow[monthsWindow.length - 1];
    const endDay = new Date(lastMonth.year, lastMonth.month, 0).getDate();
    const startDate = `${earliestYear}-01-01`;
    const endDate = `${lastMonth.monthKey}-${String(endDay).padStart(2, '0')}`;

    const [settingsMap, allDwrRows] = await Promise.all([
      loadAnnualSettingsMap(neededYears),
      fetchDwrsInRange(
        employees.map((e) => e.id),
        startDate,
        endDate
      ),
    ]);
    const groupedDwrs = groupDwrsByUserAndMonth(allDwrRows);
    const evaluatedMap = evaluateEmployeesAcrossYears(
      employees,
      neededYears,
      groupedDwrs,
      settingsMap,
      nowDate
    );

    const targetMonthKey = lastMonth.monthKey;
    const employeeSummaries: EmployeeUtilizationSummary[] = employees.map((emp) => {
      const mRes = evaluatedMap
        .get(`${emp.id}|${year}`)
        ?.monthlyBreakdown.find((b) => b.monthKey === targetMonthKey)?.summary;
      return mRes!;
    });

    const tlSummaries = buildTeamLeaderSummaries(teamLeaders, employeeSummaries);
    const departmentSummary = aggregateEmployeeUtilization(employeeSummaries);
    const { trend, employeeTrends } = buildTrendWindowFromEvaluated(
      teamLeaders,
      employees,
      monthsWindow,
      evaluatedMap
    );

    return {
      success: true,
      viewerRole: caller.role,
      viewerId: caller.id,
      viewerName: caller.name,
      viewMode,
      year,
      month,
      settings: settingsMap.get(year) || getDefaultAnnualSettings(year),
      departmentSummary,
      teamLeaders: tlSummaries,
      employees: employeeSummaries,
      trend,
      employeeTrends,
    };
  } catch (err: unknown) {
    console.error('Error computing team utilization dashboard:', err);
    const message = err instanceof Error ? err.message : 'Failed to compute utilization data.';
    return { success: false, error: message };
  }
}

/**
 * Fetches monthly date-wise or yearly 12-month utilization report and trend for a single authorized employee,
 * applying weekly-off rules and cumulative annual leave & holiday allowances.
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

    const nowDate = new Date();

    if (viewMode === 'yearly') {
      const [settingsMap, rows] = await Promise.all([
        loadAnnualSettingsMap([year]),
        fetchDwrsInRange([targetEmployee.id], `${year}-01-01`, `${year}-12-31`),
      ]);
      const settings = settingsMap.get(year) || getDefaultAnnualSettings(year);
      const byMonth = groupDwrsByUserAndMonth(rows).get(targetEmployee.id);
      const yearlyRes = calculateEmployeeYearlyUtilization(
        targetEmployee,
        year,
        byMonth,
        nowDate,
        settings
      );

      return {
        success: true,
        viewMode,
        settings,
        summary: yearlyRes.summary,
        yearlyMonths: yearlyRes.monthlyBreakdown.map((mb) => ({
          monthKey: mb.monthKey,
          label: mb.label,
          year: mb.year,
          month: mb.month,
          summary: mb.summary,
        })),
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
    const neededYears = Array.from(new Set([year, ...monthsWindow.map((m) => m.year)]));
    const earliestYear = Math.min(...neededYears);
    const lastMonth = monthsWindow[monthsWindow.length - 1];
    const endDay = new Date(lastMonth.year, lastMonth.month, 0).getDate();
    const startDate = `${earliestYear}-01-01`;
    const endDate = `${lastMonth.monthKey}-${String(endDay).padStart(2, '0')}`;

    const [settingsMap, rows] = await Promise.all([
      loadAnnualSettingsMap(neededYears),
      fetchDwrsInRange([targetEmployee.id], startDate, endDate),
    ]);
    const byMonth = groupDwrsByUserAndMonth(rows).get(targetEmployee.id);

    const yearEvaluations = new Map<number, EvaluatedYearResult>();
    for (const y of neededYears) {
      yearEvaluations.set(
        y,
        calculateEmployeeYearlyUtilization(
          targetEmployee,
          y,
          byMonth,
          nowDate,
          settingsMap.get(y) || getDefaultAnnualSettings(y)
        )
      );
    }

    const selectedMonthEntry = yearEvaluations
      .get(year)!
      .monthlyBreakdown.find((b) => b.monthKey === lastMonth.monthKey)!;

    const employeeTrend = monthsWindow.map((mSpec) => {
      const mRes = yearEvaluations
        .get(mSpec.year)!
        .monthlyBreakdown.find((b) => b.monthKey === mSpec.monthKey)!.summary;
      return {
        monthKey: mSpec.monthKey,
        label: mSpec.label,
        utilizationPct: mRes.utilizationPct,
        productiveDays: mRes.productiveDays,
        eligibleDays: mRes.eligibleDays,
      };
    });

    return {
      success: true,
      viewMode,
      settings: settingsMap.get(year) || getDefaultAnnualSettings(year),
      summary: selectedMonthEntry.summary,
      breakdown: selectedMonthEntry.breakdown,
      employeeTrend,
    };
  } catch (err: unknown) {
    console.error('Error computing employee utilization detail:', err);
    const message = err instanceof Error ? err.message : 'Failed to compute employee utilization.';
    return { success: false, error: message };
  }
}
