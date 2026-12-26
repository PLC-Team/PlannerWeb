export type UtilizationStatus =
  | 'Productive'
  | 'Idle'
  | 'Leave'
  | 'Excess Leave'
  | 'Holiday'
  | 'Excess Holiday'
  | 'Training'
  | 'DWR Missing'
  | 'DWR Pending'
  | 'DWR Rejected'
  | 'Week-Off';

export interface AnnualUtilizationSettings {
  year: number;
  annualLeaveAllowance: number;
  annualHolidayAllowance: number;
  companyHolidayDates: string[];
  isCustom?: boolean;
  updatedByName?: string | null;
  updatedAt?: string | null;
}

export const DEFAULT_ANNUAL_LEAVE_ALLOWANCE = 12;
export const DEFAULT_ANNUAL_HOLIDAY_ALLOWANCE = 10;
export const MAX_MONTHLY_SATURDAY_WEEK_OFFS = 2;

export function getDefaultAnnualSettings(year: number): AnnualUtilizationSettings {
  return {
    year,
    annualLeaveAllowance: DEFAULT_ANNUAL_LEAVE_ALLOWANCE,
    annualHolidayAllowance: DEFAULT_ANNUAL_HOLIDAY_ALLOWANCE,
    companyHolidayDates: [],
    isCustom: false,
  };
}

export interface RawDwrEntry {
  user_id: string;
  report_date: string;
  project_code: string;
  activity_type?: string | null;
  work_details?: string | null;
  time_in?: string | null;
  time_out?: string | null;
  approval_status?: string | null;
}

export interface HierarchyUserRow {
  id: string;
  name: string;
  email: string;
  role: string;
  designation?: string | null;
  employee_id?: string | null;
}

export interface HierarchyLinkRow {
  id: string;
  manager_id: string | null;
  team_leader_id: string | null;
  team_member_id: string | null;
}

export interface TeamTransferRow {
  team_member_id: string;
  original_tl_id: string;
  destination_tl_id: string;
  status: string;
}

export interface TeamLeaderInfo {
  id: string;
  name: string;
  employeeCode: string;
  managerId: string | null;
}

export interface EmployeeIdentity {
  id: string;
  name: string;
  employeeCode: string;
  designation: string;
  role: 'team_leader' | 'team_member';
  teamLeaderId: string;
  teamLeaderName: string;
}

export interface DayBreakdownRow {
  date: string;
  day: string;
  dwrStatus: string;
  projectCode: string;
  workType: string;
  workDetails: string;
  utilizationStatus: UtilizationStatus;
}

export interface EmployeeUtilizationSummary {
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  designation: string;
  role: 'team_leader' | 'team_member';
  teamLeaderId: string;
  teamLeaderName: string;
  calendarWorkingDays: number;
  leaveDays: number;
  excessLeaveDays: number;
  holidayDays: number;
  excessHolidayDays: number;
  trainingDays: number;
  eligibleDays: number;
  productiveDays: number;
  idleDays: number;
  pendingDays: number;
  rejectedDays: number;
  missingDays: number;
  weekOffDays: number;
  utilizationPct: number | null;
}

export interface TeamLeaderUtilizationSummary {
  teamLeaderId: string;
  teamLeaderName: string;
  employeeCode: string;
  memberCount: number;
  calendarWorkingDays: number;
  leaveDays: number;
  excessLeaveDays: number;
  holidayDays: number;
  excessHolidayDays: number;
  trainingDays: number;
  eligibleDays: number;
  productiveDays: number;
  idleDays: number;
  pendingDays: number;
  rejectedDays: number;
  missingDays: number;
  utilizationPct: number | null;
}

export interface DepartmentUtilizationSummary {
  totalEmployees: number;
  calendarWorkingDays: number;
  leaveDays: number;
  excessLeaveDays: number;
  holidayDays: number;
  excessHolidayDays: number;
  trainingDays: number;
  totalEligibleDays: number;
  totalProductiveDays: number;
  totalIdleDays: number;
  totalPendingDays: number;
  totalRejectedDays: number;
  totalMissingDays: number;
  utilizationPct: number | null;
}

export interface MonthKeySpec {
  year: number;
  month: number;
  monthKey: string;
  label: string;
}

export interface MonthlyTrendPoint {
  monthKey: string;
  label: string;
  year: number;
  month: number;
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

const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;
const MONTH_SHORT_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
const ACTIVITY_PREFIX_REGEX = /^\[Activity Type:\s*([^\]]+)\]\s*\n?/;

const STATUS_PRIORITY: Record<UtilizationStatus, number> = {
  Productive: 11,
  Idle: 10,
  Training: 9,
  Holiday: 8,
  'Excess Holiday': 7,
  Leave: 6,
  'Excess Leave': 5,
  'Week-Off': 4,
  'DWR Pending': 3,
  'DWR Rejected': 2,
  'DWR Missing': 1,
};

/** Returns current calendar date and hour in Asia/Kolkata (IST) for consistent cutoffs regardless of server TZ. */
export function getIstNowParts(referenceDate: Date = new Date()): {
  year: number;
  month: number;
  day: number;
  hour: number;
  todayStr: string;
} {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hour12: false,
  });
  const parts = formatter.formatToParts(referenceDate);
  const getPart = (type: string) => parts.find((p) => p.type === type)?.value || '0';
  const year = parseInt(getPart('year'), 10);
  const month = parseInt(getPart('month'), 10);
  const day = parseInt(getPart('day'), 10);
  const rawHour = parseInt(getPart('hour'), 10);
  const hour = rawHour === 24 ? 0 : rawHour;
  const todayStr = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return { year, month, day, hour, todayStr };
}

/** Extracts work/activity type and clean work details from a Planner DWR row (handles column or prefix fallback). */
export function extractDwrWorkInfo(entry: RawDwrEntry): {
  workType: string;
  cleanDetails: string;
} {
  const rawDetails = entry.work_details || '';
  const match = rawDetails.match(ACTIVITY_PREFIX_REGEX);
  const columnActivity = entry.activity_type?.trim() || '';
  const parsedActivity = match ? match[1].trim() : '';
  const cleanDetails = (match ? rawDetails.slice(match[0].length) : rawDetails).trim();
  const code = entry.project_code?.trim() || '';

  return {
    workType: columnActivity || parsedActivity || code || '-',
    cleanDetails,
  };
}

/** Classifies raw DWR intent for a single row (before weekly-off & annual allowance resolution). */
export function classifyDwrDay(dateStr: string, entry?: RawDwrEntry): {
  utilizationStatus: UtilizationStatus;
  dwrStatus: string;
  projectCode: string;
  workType: string;
  workDetails: string;
} {
  const dow = new Date(`${dateStr}T00:00:00Z`).getUTCDay();

  if (!entry) {
    if (dow === 0) {
      return {
        utilizationStatus: 'Week-Off',
        dwrStatus: 'Sunday (Week-Off)',
        projectCode: 'Week-Off',
        workType: 'Week-Off',
        workDetails: '',
      };
    }
    return {
      utilizationStatus: 'DWR Missing',
      dwrStatus: 'Not Filled',
      projectCode: '-',
      workType: '-',
      workDetails: '',
    };
  }

  const code = entry.project_code?.trim() || '';
  const normalizedCode = code.toLowerCase();
  const { workType, cleanDetails } = extractDwrWorkInfo(entry);
  const normalizedWorkType = workType.toLowerCase();
  const approval = entry.approval_status?.trim().toLowerCase() || '';

  if (normalizedCode === 'week-off') {
    return {
      utilizationStatus: 'Week-Off',
      dwrStatus: 'Week-Off',
      projectCode: code,
      workType: 'Week-Off',
      workDetails: cleanDetails,
    };
  }

  if (normalizedCode === 'leave') {
    if (approval === 'pending') {
      return {
        utilizationStatus: 'DWR Pending',
        dwrStatus: 'Leave Pending Approval',
        projectCode: code,
        workType: 'Leave',
        workDetails: cleanDetails,
      };
    }
    if (approval === 'rejected') {
      return {
        utilizationStatus: 'DWR Rejected',
        dwrStatus: 'Leave Rejected',
        projectCode: code,
        workType: 'Leave',
        workDetails: cleanDetails,
      };
    }
    return {
      utilizationStatus: 'Leave',
      dwrStatus: 'Approved Leave',
      projectCode: code,
      workType: 'Leave',
      workDetails: cleanDetails,
    };
  }

  if (normalizedCode === 'holiday') {
    return {
      utilizationStatus: 'Holiday',
      dwrStatus: 'Company Holiday',
      projectCode: code,
      workType: 'Holiday',
      workDetails: cleanDetails,
    };
  }

  if (normalizedCode === 'training') {
    return {
      utilizationStatus: 'Training',
      dwrStatus: 'Training Period',
      projectCode: code,
      workType: 'Training',
      workDetails: cleanDetails,
    };
  }

  if (approval === 'pending') {
    return {
      utilizationStatus: 'DWR Pending',
      dwrStatus: 'Pending Approval',
      projectCode: code,
      workType,
      workDetails: cleanDetails,
    };
  }

  if (approval === 'rejected') {
    return {
      utilizationStatus: 'DWR Rejected',
      dwrStatus: 'Rejected',
      projectCode: code,
      workType,
      workDetails: cleanDetails,
    };
  }

  if (normalizedCode === 'idle' || normalizedWorkType === 'idle') {
    return {
      utilizationStatus: 'Idle',
      dwrStatus: 'Submitted (Idle)',
      projectCode: code,
      workType: workType || 'Idle',
      workDetails: cleanDetails,
    };
  }

  return {
    utilizationStatus: 'Productive',
    dwrStatus: 'Submitted',
    projectCode: code,
    workType,
    workDetails: cleanDetails,
  };
}

/** Deduplicates DWR records per employee date so multiple entries on one day never count twice. */
export function buildDeduplicatedDwrMap(dwrs: RawDwrEntry[]): Map<string, RawDwrEntry> {
  const byDate = new Map<string, RawDwrEntry>();
  for (const row of dwrs) {
    const dateStr = row.report_date?.slice(0, 10);
    if (!dateStr) continue;
    const existing = byDate.get(dateStr);
    if (!existing) {
      byDate.set(dateStr, row);
      continue;
    }
    const existingPriority = STATUS_PRIORITY[classifyDwrDay(dateStr, existing).utilizationStatus];
    const nextPriority = STATUS_PRIORITY[classifyDwrDay(dateStr, row).utilizationStatus];
    if (nextPriority > existingPriority) {
      byDate.set(dateStr, row);
    }
  }
  return byDate;
}

/** Computes Utilization % rounded to 2 decimal places, or null (displayed as N/A) when denominator is <= 0. */
export function computeUtilizationPct(productiveDays: number, eligibleDays: number): number | null {
  if (eligibleDays <= 0) return null;
  const pct = (productiveDays / eligibleDays) * 100;
  return Number(pct.toFixed(2));
}

/** Computes the ordered list of evaluated YYYY-MM-DD dates for a given month and employee DWR map. */
export function getEvaluatedMonthDates(
  year: number,
  month: number,
  dwrByDate: Map<string, RawDwrEntry>,
  nowDate: Date = new Date()
): string[] {
  const ist = getIstNowParts(nowDate);
  if (year > ist.year || (year === ist.year && month > ist.month)) {
    return [];
  }

  const daysInMonth = new Date(year, month, 0).getDate();
  let lastEvaluatedDay = daysInMonth;

  if (year === ist.year && month === ist.month) {
    // Same-day DWR unlocks at 5:00 PM IST; count up to yesterday unless after 5 PM
    lastEvaluatedDay = ist.hour >= 17 ? ist.day : Math.max(0, ist.day - 1);
  }

  const ymPrefix = `${year}-${String(month).padStart(2, '0')}`;
  const dates: string[] = [];
  for (let day = 1; day <= lastEvaluatedDay; day++) {
    dates.push(`${ymPrefix}-${String(day).padStart(2, '0')}`);
  }

  // If employee already filled today's DWR before 5 PM, include today without penalizing peers
  if (year === ist.year && month === ist.month && ist.hour < 17 && dwrByDate.has(ist.todayStr)) {
    dates.push(ist.todayStr);
  }

  return dates;
}

/**
 * Selects up to 2 Weekly-Off Saturdays in the evaluated month without requiring manual selection:
 * 1) Saturdays explicitly logged as 'Week-Off' (max 2),
 * 2) Unfilled non-holiday Saturdays automatically treated as Saturday Week-Off (up to remaining quota).
 * Remaining Saturdays stay normal working days (or 'DWR Missing' if a 3rd+ 'Week-Off' was logged).
 */
function selectMonthlySaturdayWeekOffs(
  dates: string[],
  dwrByDate: Map<string, RawDwrEntry>,
  companyHolidaySet: Set<string>
): Set<string> {
  const selected = new Set<string>();
  const satDates = dates.filter((d) => new Date(`${d}T00:00:00Z`).getUTCDay() === 6);

  // Priority 1: Explicit 'Week-Off' DWR entries (capped at 2)
  for (const satDate of satDates) {
    if (selected.size >= MAX_MONTHLY_SATURDAY_WEEK_OFFS) break;
    const entry = dwrByDate.get(satDate);
    if (entry && classifyDwrDay(satDate, entry).utilizationStatus === 'Week-Off') {
      selected.add(satDate);
    }
  }

  // Priority 2: Automatic Weekly-Off on unfilled non-holiday Saturdays (no manual DWR required)
  for (const satDate of satDates) {
    if (selected.size >= MAX_MONTHLY_SATURDAY_WEEK_OFFS) break;
    if (selected.has(satDate)) continue;
    const entry = dwrByDate.get(satDate);
    if (!entry && !companyHolidaySet.has(satDate)) {
      selected.add(satDate);
    }
  }

  return selected;
}

interface CumulativeCounters {
  leaveCount: number;
  holidayCount: number;
}

/**
 * Evaluates a single month for one employee while advancing cumulative yearly Leave & Holiday
 * counters so allowance limits apply identically across Monthly and Yearly reports.
 */
function evaluateSingleMonthWithState(
  employee: EmployeeIdentity,
  year: number,
  month: number,
  employeeDwrs: RawDwrEntry[],
  settings: AnnualUtilizationSettings,
  counters: CumulativeCounters,
  nowDate: Date
): {
  summary: EmployeeUtilizationSummary;
  breakdown: DayBreakdownRow[];
} {
  const dwrByDate = buildDeduplicatedDwrMap(employeeDwrs);
  const dates = getEvaluatedMonthDates(year, month, dwrByDate, nowDate);
  const companyHolidaySet = new Set(settings.companyHolidayDates || []);
  const satWeekOffSet = selectMonthlySaturdayWeekOffs(dates, dwrByDate, companyHolidaySet);

  let calendarWorkingDays = 0;
  let leaveDays = 0;
  let excessLeaveDays = 0;
  let holidayDays = 0;
  let excessHolidayDays = 0;
  let trainingDays = 0;
  let productiveDays = 0;
  let idleDays = 0;
  let pendingDays = 0;
  let rejectedDays = 0;
  let missingDays = 0;
  let weekOffDays = 0;

  const breakdown: DayBreakdownRow[] = [];

  for (const dateStr of dates) {
    const dow = new Date(`${dateStr}T00:00:00Z`).getUTCDay();
    const dayName = WEEKDAY_NAMES[dow];
    const entry = dwrByDate.get(dateStr);
    const raw = classifyDwrDay(dateStr, entry);
    const isDeclaredHoliday = companyHolidaySet.has(dateStr);

    let resolvedStatus: UtilizationStatus = raw.utilizationStatus;
    let resolvedDwrStatus = raw.dwrStatus;
    let resolvedProjectCode = raw.projectCode;
    let resolvedWorkType = raw.workType;
    const resolvedDetails = raw.workDetails;

    if (dow === 0) {
      // Every Sunday is Weekly-Off unless productive work was actually logged;
      // overlapping Holiday/Leave/Training logs on Sunday never double-count or consume allowance.
      if (raw.utilizationStatus !== 'Productive') {
        resolvedStatus = 'Week-Off';
        resolvedDwrStatus = 'Sunday (Week-Off)';
        resolvedProjectCode = raw.projectCode === '-' ? 'Week-Off' : raw.projectCode;
        resolvedWorkType = 'Week-Off';
      }
    } else if (satWeekOffSet.has(dateStr)) {
      resolvedStatus = 'Week-Off';
      resolvedDwrStatus = entry ? 'Saturday (Week-Off)' : 'Saturday (Auto Week-Off)';
      resolvedProjectCode = entry ? raw.projectCode : 'Week-Off';
      resolvedWorkType = 'Week-Off';
    } else {
      // Normal working day (Monday-Friday OR Remaining Saturday)
      if (raw.utilizationStatus === 'Week-Off') {
        // Explicit 'Week-Off' beyond the 2-Saturday monthly allowance counts as unworked working day
        resolvedStatus = 'DWR Missing';
        resolvedDwrStatus = 'Week-Off Limit Exceeded (2 Sat/Mo)';
        resolvedProjectCode = raw.projectCode;
        resolvedWorkType = 'Week-Off (Exceeded)';
      } else if (raw.utilizationStatus === 'Leave') {
        counters.leaveCount += 1;
        if (counters.leaveCount <= settings.annualLeaveAllowance) {
          resolvedStatus = 'Leave';
          resolvedDwrStatus = `Approved Leave (${counters.leaveCount}/${settings.annualLeaveAllowance})`;
        } else {
          resolvedStatus = 'Excess Leave';
          resolvedDwrStatus = `Leave Beyond Allowance (${counters.leaveCount}/${settings.annualLeaveAllowance})`;
        }
      } else if (
        raw.utilizationStatus === 'Holiday' ||
        (raw.utilizationStatus === 'DWR Missing' && isDeclaredHoliday)
      ) {
        if (counters.holidayCount < settings.annualHolidayAllowance) {
          counters.holidayCount += 1;
          resolvedStatus = 'Holiday';
          resolvedDwrStatus = `Company Holiday (${counters.holidayCount}/${settings.annualHolidayAllowance})`;
          resolvedProjectCode = raw.projectCode === '-' ? 'Holiday' : raw.projectCode;
          resolvedWorkType = 'Holiday';
        } else if (raw.utilizationStatus === 'Holiday') {
          counters.holidayCount += 1;
          resolvedStatus = 'Excess Holiday';
          resolvedDwrStatus = `Holiday Beyond Allowance (${counters.holidayCount}/${settings.annualHolidayAllowance})`;
        } else {
          // Declared holiday exceeded annual allowance and employee has no DWR -> Missing
          resolvedStatus = 'DWR Missing';
          resolvedDwrStatus = 'Not Filled';
        }
      }
    }

    breakdown.push({
      date: dateStr,
      day: dayName,
      dwrStatus: resolvedDwrStatus,
      projectCode: resolvedProjectCode,
      workType: resolvedWorkType,
      workDetails: resolvedDetails,
      utilizationStatus: resolvedStatus,
    });

    switch (resolvedStatus) {
      case 'Week-Off':
        weekOffDays += 1;
        break;
      case 'Leave':
        calendarWorkingDays += 1;
        leaveDays += 1;
        break;
      case 'Excess Leave':
        // Counted as eligible working day with 0 productive days (absence beyond allowance)
        calendarWorkingDays += 1;
        excessLeaveDays += 1;
        break;
      case 'Holiday':
        calendarWorkingDays += 1;
        holidayDays += 1;
        break;
      case 'Excess Holiday':
        calendarWorkingDays += 1;
        excessHolidayDays += 1;
        break;
      case 'Training':
        calendarWorkingDays += 1;
        trainingDays += 1;
        break;
      case 'Productive':
        calendarWorkingDays += 1;
        productiveDays += 1;
        break;
      case 'Idle':
        calendarWorkingDays += 1;
        idleDays += 1;
        break;
      case 'DWR Pending':
        calendarWorkingDays += 1;
        pendingDays += 1;
        break;
      case 'DWR Rejected':
        calendarWorkingDays += 1;
        rejectedDays += 1;
        break;
      case 'DWR Missing':
        calendarWorkingDays += 1;
        missingDays += 1;
        break;
    }
  }

  const eligibleDays = Math.max(0, calendarWorkingDays - leaveDays - holidayDays - trainingDays);
  const utilizationPct = computeUtilizationPct(productiveDays, eligibleDays);

  return {
    summary: {
      employeeId: employee.id,
      employeeCode: employee.employeeCode,
      employeeName: employee.name,
      designation: employee.designation,
      role: employee.role,
      teamLeaderId: employee.teamLeaderId,
      teamLeaderName: employee.teamLeaderName,
      calendarWorkingDays,
      leaveDays,
      excessLeaveDays,
      holidayDays,
      excessHolidayDays,
      trainingDays,
      eligibleDays,
      productiveDays,
      idleDays,
      pendingDays,
      rejectedDays,
      missingDays,
      weekOffDays,
      utilizationPct,
    },
    breakdown,
  };
}

/**
 * Calculates utilization metrics and date-wise breakdown for one employee in a specific month.
 * Note: For exact cumulative annual leave/holiday limits across prior months of the year,
 * prefer calculateEmployeeYearlyUtilization which returns every month computed cumulatively from Jan 1.
 */
export function calculateEmployeeMonthlyUtilization(
  employee: EmployeeIdentity,
  year: number,
  month: number,
  employeeDwrs: RawDwrEntry[],
  nowDate: Date = new Date(),
  settings: AnnualUtilizationSettings = getDefaultAnnualSettings(year)
): {
  summary: EmployeeUtilizationSummary;
  breakdown: DayBreakdownRow[];
} {
  return evaluateSingleMonthWithState(
    employee,
    year,
    month,
    employeeDwrs,
    settings,
    { leaveCount: 0, holidayCount: 0 },
    nowDate
  );
}

/** Sums day counts across employees to compute weighted Team Leader or Department utilization. */
export function aggregateEmployeeUtilization(
  summaries: EmployeeUtilizationSummary[]
): DepartmentUtilizationSummary {
  let calendarWorkingDays = 0;
  let leaveDays = 0;
  let excessLeaveDays = 0;
  let holidayDays = 0;
  let excessHolidayDays = 0;
  let trainingDays = 0;
  let totalEligibleDays = 0;
  let totalProductiveDays = 0;
  let totalIdleDays = 0;
  let totalPendingDays = 0;
  let totalRejectedDays = 0;
  let totalMissingDays = 0;

  for (const s of summaries) {
    calendarWorkingDays += s.calendarWorkingDays;
    leaveDays += s.leaveDays;
    excessLeaveDays += s.excessLeaveDays;
    holidayDays += s.holidayDays;
    excessHolidayDays += s.excessHolidayDays;
    trainingDays += s.trainingDays;
    totalEligibleDays += s.eligibleDays;
    totalProductiveDays += s.productiveDays;
    totalIdleDays += s.idleDays;
    totalPendingDays += s.pendingDays;
    totalRejectedDays += s.rejectedDays;
    totalMissingDays += s.missingDays;
  }

  return {
    totalEmployees: summaries.length,
    calendarWorkingDays,
    leaveDays,
    excessLeaveDays,
    holidayDays,
    excessHolidayDays,
    trainingDays,
    totalEligibleDays,
    totalProductiveDays,
    totalIdleDays,
    totalPendingDays,
    totalRejectedDays,
    totalMissingDays,
    utilizationPct: computeUtilizationPct(totalProductiveDays, totalEligibleDays),
  };
}

/**
 * Resolves unique Team Leaders and deduplicated Team Members using existing hierarchy and active transfers.
 * Ensures each employee maps to at most one current Team Leader so totals never double-count.
 */
export function resolveTeamHierarchy(
  users: HierarchyUserRow[],
  hierarchyLinks: HierarchyLinkRow[],
  activeTransfers: TeamTransferRow[],
  scope?: { role: string; userId: string }
): {
  teamLeaders: TeamLeaderInfo[];
  employees: EmployeeIdentity[];
} {
  const userMap = new Map(users.map((u) => [u.id, u]));
  const activeTransferByMember = new Map(
    activeTransfers.filter((t) => t.status === 'active').map((t) => [t.team_member_id, t])
  );

  // Filter links according to caller's role scope
  const relevantLinks = hierarchyLinks.filter((h) => {
    if (!scope) return true;
    if (scope.role === 'team_leader') return h.team_leader_id === scope.userId;
    if (scope.role === 'manager') return h.manager_id === scope.userId;
    return true;
  });

  // Collect Team Leaders in deterministic order
  const tlMap = new Map<string, TeamLeaderInfo>();
  for (const link of relevantLinks) {
    if (!link.team_leader_id) continue;
    const tlUser = userMap.get(link.team_leader_id);
    if (!tlUser) continue;
    if (!tlMap.has(tlUser.id)) {
      tlMap.set(tlUser.id, {
        id: tlUser.id,
        name: tlUser.name,
        employeeCode: tlUser.employee_id || '-',
        managerId: link.manager_id,
      });
    }
  }

  // Ensure a Team Leader with an empty hierarchy still sees their header
  if (scope?.role === 'team_leader' && !tlMap.has(scope.userId)) {
    const tlUser = userMap.get(scope.userId);
    if (tlUser) {
      tlMap.set(tlUser.id, {
        id: tlUser.id,
        name: tlUser.name,
        employeeCode: tlUser.employee_id || '-',
        managerId: null,
      });
    }
  }

  const teamLeaders = Array.from(tlMap.values()).sort((a, b) => a.name.localeCompare(b.name));

  // Register every Team Leader once in employeeMap so TL man-days count cleanly without duplication
  const employeeMap = new Map<string, EmployeeIdentity>();
  for (const tl of teamLeaders) {
    const tlUser = userMap.get(tl.id);
    employeeMap.set(tl.id, {
      id: tl.id,
      name: tl.name,
      employeeCode: tl.employeeCode,
      designation: tlUser?.designation || 'Team Leader',
      role: 'team_leader',
      teamLeaderId: tl.id,
      teamLeaderName: tl.name,
    });
  }

  // Resolve each team_member to a single active Team Leader (avoiding duplicate counts)
  for (const link of relevantLinks) {
    if (!link.team_member_id || !link.team_leader_id) continue;
    const memberUser = userMap.get(link.team_member_id);
    if (!memberUser || memberUser.role !== 'team_member') continue;
    if (employeeMap.has(memberUser.id)) continue; // Deduplicated (and prevents double-counting if TL appears here)

    const transfer = activeTransferByMember.get(memberUser.id);
    if (transfer && link.team_leader_id === transfer.original_tl_id) {
      // Skip original team mapping while member is actively transferred out
      continue;
    }

    const effectiveTlId = transfer ? transfer.destination_tl_id : link.team_leader_id;
    const tlInfo = tlMap.get(effectiveTlId) || userMap.get(effectiveTlId);
    if (!tlMap.has(effectiveTlId)) continue; // Exclude outside scoped TL if member transferred out

    employeeMap.set(memberUser.id, {
      id: memberUser.id,
      name: memberUser.name,
      employeeCode: memberUser.employee_id || '-',
      designation: memberUser.designation || 'Team Member',
      role: 'team_member',
      teamLeaderId: effectiveTlId,
      teamLeaderName: tlInfo?.name || 'Unknown TL',
    });
  }

  const employees = Array.from(employeeMap.values()).sort((a, b) => {
    if (a.role !== b.role) return a.role === 'team_leader' ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
  return { teamLeaders, employees };
}

/** Returns the chronological 6-month sequence ending at (year, month). */
export function getLastSixMonths(year: number, month: number): MonthKeySpec[] {
  const result: MonthKeySpec[] = [];
  for (let offset = 5; offset >= 0; offset--) {
    const d = new Date(Date.UTC(year, month - 1 - offset, 1));
    const y = d.getUTCFullYear();
    const m = d.getUTCMonth() + 1;
    result.push({
      year: y,
      month: m,
      monthKey: `${y}-${String(m).padStart(2, '0')}`,
      label: `${MONTH_SHORT_NAMES[m - 1]} ${y}`,
    });
  }
  return result;
}

/** Returns all 12 calendar months (Jan..Dec) for the given year. */
export function getYearMonths(year: number): MonthKeySpec[] {
  const result: MonthKeySpec[] = [];
  for (let m = 1; m <= 12; m++) {
    result.push({
      year,
      month: m,
      monthKey: `${year}-${String(m).padStart(2, '0')}`,
      label: `${MONTH_SHORT_NAMES[m - 1]} ${year}`,
    });
  }
  return result;
}

/**
 * Evaluates all 12 months (Jan..Dec) for one employee in chronological order with cumulative
 * yearly leave & holiday allowance tracking, returning both the aggregated yearly summary
 * and each month's exact summary + date-wise breakdown.
 */
export function calculateEmployeeYearlyUtilization(
  employee: EmployeeIdentity,
  year: number,
  dwrsByMonth: Map<string, RawDwrEntry[]> | undefined,
  nowDate: Date = new Date(),
  settings: AnnualUtilizationSettings = getDefaultAnnualSettings(year)
): {
  summary: EmployeeUtilizationSummary;
  monthlyBreakdown: Array<{
    monthKey: string;
    label: string;
    year: number;
    month: number;
    summary: EmployeeUtilizationSummary;
    breakdown: DayBreakdownRow[];
  }>;
} {
  const months = getYearMonths(year);
  const monthlySummaries: EmployeeUtilizationSummary[] = [];
  const monthlyBreakdown: Array<{
    monthKey: string;
    label: string;
    year: number;
    month: number;
    summary: EmployeeUtilizationSummary;
    breakdown: DayBreakdownRow[];
  }> = [];

  const counters: CumulativeCounters = { leaveCount: 0, holidayCount: 0 };

  for (const mSpec of months) {
    const mRows = dwrsByMonth?.get(mSpec.monthKey) || [];
    const { summary, breakdown } = evaluateSingleMonthWithState(
      employee,
      mSpec.year,
      mSpec.month,
      mRows,
      settings,
      counters,
      nowDate
    );
    monthlySummaries.push(summary);
    monthlyBreakdown.push({
      monthKey: mSpec.monthKey,
      label: mSpec.label,
      year: mSpec.year,
      month: mSpec.month,
      summary,
      breakdown,
    });
  }

  const agg = aggregateEmployeeUtilization(monthlySummaries);
  const weekOffDays = monthlySummaries.reduce((sum, s) => sum + s.weekOffDays, 0);

  return {
    summary: {
      employeeId: employee.id,
      employeeCode: employee.employeeCode,
      employeeName: employee.name,
      designation: employee.designation,
      role: employee.role,
      teamLeaderId: employee.teamLeaderId,
      teamLeaderName: employee.teamLeaderName,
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
      weekOffDays,
      utilizationPct: agg.utilizationPct,
    },
    monthlyBreakdown,
  };
}
