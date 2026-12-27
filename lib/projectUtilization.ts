export const PROJECT_CATEGORIES = [
  'Offline Development',
  'Virtual Commissioning',
  'In-house Commissioning',
  'Onsite Commissioning',
  'Production Support',
] as const;

export type ProjectCategory = (typeof PROJECT_CATEGORIES)[number];
export type ProjectCategoryOrUnmapped = ProjectCategory | 'Unmapped';

export const NO_ACTIVITY_SENTINEL = '(No Activity Specified)';

export interface ProjectPlanCategoryValues {
  offlineDevelopment: number;
  virtualCommissioning: number;
  inHouseCommissioning: number;
  onsiteCommissioning: number;
  productionSupport: number;
}

export interface CategoryPlanSplit {
  inHouse: number;
  supplier: number;
}

export type ProjectCategoryPlanMap = Record<ProjectCategory, CategoryPlanSplit>;

export interface ProjectManDayPlanRevision extends ProjectPlanCategoryValues {
  id: string;
  version: number;
  projectId: string;
  projectCode: string;
  plannedInHouse: number;
  plannedSupplier: number;
  total: number;
  byCategory: ProjectCategoryPlanMap;
  allowAssignedTlEdit: boolean;
  changeNote: string;
  modifiedById: string;
  modifiedByName: string;
  modifiedAt: string;
}

export interface ProjectMasterRow {
  id: string;
  project_code: string;
  project_name: string;
  customer_name?: string | null;
  status?: string | null;
  assigned_team_leader_id?: string | null;
}

export interface DiscoveredActivityInfo {
  activityName: string;
  normalizedKey: string;
  mappedCategory: ProjectCategoryOrUnmapped;
  isDefaultMapping: boolean;
  sources: Array<'WorkSync DWR' | 'Supplier Attendance Portal DWR'>;
  totalDwrCount: number;
  totalManDays: number;
}

export interface ActualManDayDetailRow {
  id: string;
  date: string;
  employeeName: string;
  employeeId: string;
  employeeType: 'Internal Employee' | 'Supplier Employee';
  supplierName: string;
  source: 'WorkSync DWR' | 'Supplier Attendance Portal DWR';
  projectId: string;
  projectCode: string;
  projectName: string;
  activity: string;
  category: ProjectCategoryOrUnmapped;
  manDays: number;
  workDetails: string;
  personKey: string;
}

export interface CategoryUtilizationRow {
  category: ProjectCategoryOrUnmapped;
  plannedInHouse: number | null;
  plannedSupplier: number | null;
  plannedManDays: number | null;
  actualManDays: number;
  internalManDays: number;
  supplierManDays: number;
  balanceManDays: number | null;
  utilizationPct: number | null;
  isOverUtilized: boolean;
}

export interface ProjectUtilizationSummary {
  projectId: string;
  projectCode: string;
  projectName: string;
  customerName: string;
  status: string;
  assignedTeamLeaderId: string | null;
  hasPlan: boolean;
  plannedInHouse: number;
  plannedSupplier: number;
  plannedManDays: number;
  actualManDays: number;
  internalManDays: number;
  supplierManDays: number;
  unmappedManDays: number;
  balanceManDays: number;
  utilizationPct: number | null;
  isOverUtilized: boolean;
  categories: CategoryUtilizationRow[];
  unmappedRow: CategoryUtilizationRow | null;
}

export interface RawWorkSyncDwrInput {
  id: string;
  user_id: string;
  report_date: string;
  project_code: string;
  activity_type?: string | null;
  work_details?: string | null;
  approval_status?: string | null;
  employee_name: string;
  employee_code: string;
}

export interface RawSupplierDwrInput {
  id: string;
  reportDate: string;
  employeeDbId: string;
  employeeCode: string;
  employeeName: string;
  supplierName: string;
  projectCode: string;
  activityType: string;
  approvalStatus: string;
  calculatedManDays: number;
  workDetails: string;
}

const GENERAL_NON_PROJECT_CODES = new Set(['leave', 'holiday', 'week-off', 'idle', 'training']);
const ACTIVITY_PREFIX_REGEX = /^\[Activity Type:\s*([^\]]+)\]\s*\n?/;

/** Canonical normalization key for matching activities consistently across systems. */
export function normalizeActivityKey(rawActivity: string | null | undefined): string {
  const cleaned = String(rawActivity || '')
    .trim()
    .replace(/\s+/g, ' ');
  if (!cleaned) return NO_ACTIVITY_SENTINEL.toLowerCase();
  return cleaned.toLowerCase();
}

export function getDisplayActivityLabel(rawActivity: string | null | undefined): string {
  const cleaned = String(rawActivity || '')
    .trim()
    .replace(/\s+/g, ' ');
  return cleaned || NO_ACTIVITY_SENTINEL;
}

export function normalizeCategoryValue(val: unknown): ProjectCategoryOrUnmapped {
  const s = String(val || '').trim().toLowerCase();
  for (const cat of PROJECT_CATEGORIES) {
    if (cat.toLowerCase() === s) return cat;
  }
  return 'Unmapped';
}

const BUILTIN_ACTIVITY_MAP: Record<string, ProjectCategory> = {
  'offline development': 'Offline Development',
  'offline logic development': 'Offline Development',
  'offline logic': 'Offline Development',
  'offline programming': 'Offline Development',
  'virtual commissioning': 'Virtual Commissioning',
  'inhouse commissioning': 'In-house Commissioning',
  'in-house commissioning': 'In-house Commissioning',
  'in house commissioning': 'In-house Commissioning',
  'onsite commissioning': 'Onsite Commissioning',
  'on-site commissioning': 'Onsite Commissioning',
  'on site commissioning': 'Onsite Commissioning',
  'site commissioning': 'Onsite Commissioning',
  'production support': 'Production Support',
};

export function getBuiltinCategoryMapping(rawActivity: string | null | undefined): ProjectCategory | null {
  const key = normalizeActivityKey(rawActivity);
  return BUILTIN_ACTIVITY_MAP[key] || null;
}

/**
 * Maps a raw Work Type / Activity Type to one of the 5 Project Categories or flags it as 'Unmapped'.
 * Custom Manager mappings take precedence over built-in equivalents.
 */
export function resolveActivityCategory(
  rawActivity: string | null | undefined,
  customRules: Record<string, ProjectCategoryOrUnmapped> = {}
): {
  category: ProjectCategoryOrUnmapped;
  isDefaultMapping: boolean;
} {
  const key = normalizeActivityKey(rawActivity);
  if (Object.prototype.hasOwnProperty.call(customRules, key)) {
    const mapped = normalizeCategoryValue(customRules[key]);
    return { category: mapped, isDefaultMapping: false };
  }

  const builtin = getBuiltinCategoryMapping(rawActivity);
  if (builtin) {
    return { category: builtin, isDefaultMapping: true };
  }

  return { category: 'Unmapped', isDefaultMapping: false };
}

export function sanitizePlanNumber(val: unknown): number {
  const n = typeof val === 'number' ? val : parseFloat(String(val ?? ''));
  if (!Number.isFinite(n) || Number.isNaN(n) || n < 0) return 0;
  return Number(n.toFixed(2));
}

export function computePlanTotal(values: ProjectPlanCategoryValues): number {
  const sum =
    sanitizePlanNumber(values.offlineDevelopment) +
    sanitizePlanNumber(values.virtualCommissioning) +
    sanitizePlanNumber(values.inHouseCommissioning) +
    sanitizePlanNumber(values.onsiteCommissioning) +
    sanitizePlanNumber(values.productionSupport);
  return Number(sum.toFixed(2));
}

const LEGACY_FIELD_BY_CATEGORY: Record<ProjectCategory, keyof ProjectPlanCategoryValues> = {
  'Offline Development': 'offlineDevelopment',
  'Virtual Commissioning': 'virtualCommissioning',
  'In-house Commissioning': 'inHouseCommissioning',
  'Onsite Commissioning': 'onsiteCommissioning',
  'Production Support': 'productionSupport',
};

export function createEmptyCategoryPlanMap(): ProjectCategoryPlanMap {
  return {
    'Offline Development': { inHouse: 0, supplier: 0 },
    'Virtual Commissioning': { inHouse: 0, supplier: 0 },
    'In-house Commissioning': { inHouse: 0, supplier: 0 },
    'Onsite Commissioning': { inHouse: 0, supplier: 0 },
    'Production Support': { inHouse: 0, supplier: 0 },
  };
}

export function normalizeCategoryPlanMap(
  rawByCategory: unknown,
  legacyTotals?: Partial<ProjectPlanCategoryValues>
): ProjectCategoryPlanMap {
  const result = createEmptyCategoryPlanMap();
  const obj =
    rawByCategory && typeof rawByCategory === 'object'
      ? (rawByCategory as Record<string, unknown>)
      : null;

  for (const cat of PROJECT_CATEGORIES) {
    const rawCat = obj?.[cat];
    if (rawCat && typeof rawCat === 'object') {
      const entry = rawCat as Record<string, unknown>;
      result[cat] = {
        inHouse: sanitizePlanNumber(entry.inHouse),
        supplier: sanitizePlanNumber(entry.supplier),
      };
    } else if (legacyTotals) {
      const field = LEGACY_FIELD_BY_CATEGORY[cat];
      result[cat] = {
        inHouse: sanitizePlanNumber(legacyTotals[field]),
        supplier: 0,
      };
    }
  }
  return result;
}

export function summarizeCategoryPlanMap(byCategory: ProjectCategoryPlanMap): {
  categoryTotals: ProjectPlanCategoryValues;
  plannedInHouse: number;
  plannedSupplier: number;
  total: number;
} {
  let plannedInHouse = 0;
  let plannedSupplier = 0;
  const categoryTotals: ProjectPlanCategoryValues = {
    offlineDevelopment: 0,
    virtualCommissioning: 0,
    inHouseCommissioning: 0,
    onsiteCommissioning: 0,
    productionSupport: 0,
  };

  for (const cat of PROJECT_CATEGORIES) {
    const inH = sanitizePlanNumber(byCategory[cat]?.inHouse);
    const sup = sanitizePlanNumber(byCategory[cat]?.supplier);
    plannedInHouse += inH;
    plannedSupplier += sup;
    categoryTotals[LEGACY_FIELD_BY_CATEGORY[cat]] = roundManDays(inH + sup);
  }

  const cleanInHouse = roundManDays(plannedInHouse);
  const cleanSupplier = roundManDays(plannedSupplier);
  return {
    categoryTotals,
    plannedInHouse: cleanInHouse,
    plannedSupplier: cleanSupplier,
    total: roundManDays(cleanInHouse + cleanSupplier),
  };
}

export function getPlannedDaysForCategory(
  plan: ProjectPlanCategoryValues | null | undefined,
  category: ProjectCategory
): number {
  if (!plan) return 0;
  return sanitizePlanNumber(plan[LEGACY_FIELD_BY_CATEGORY[category]]);
}

export function getPlannedSplitForCategory(
  plan: ProjectManDayPlanRevision | null | undefined,
  category: ProjectCategory
): { inHouse: number; supplier: number; total: number } {
  if (!plan) return { inHouse: 0, supplier: 0, total: 0 };
  const split = plan.byCategory?.[category];
  if (split) {
    const inHouse = sanitizePlanNumber(split.inHouse);
    const supplier = sanitizePlanNumber(split.supplier);
    return { inHouse, supplier, total: roundManDays(inHouse + supplier) };
  }
  const legacyVal = getPlannedDaysForCategory(plan, category);
  return { inHouse: legacyVal, supplier: 0, total: legacyVal };
}

export function extractWorkSyncActivity(row: {
  activity_type?: string | null;
  work_details?: string | null;
}): { activity: string; cleanDetails: string } {
  const rawDetails = row.work_details || '';
  const match = rawDetails.match(ACTIVITY_PREFIX_REGEX);
  const colActivity = row.activity_type?.trim() || '';
  const prefixActivity = match ? match[1].trim() : '';
  const cleanDetails = (match ? rawDetails.slice(match[0].length) : rawDetails).trim();
  const activity = getDisplayActivityLabel(colActivity || prefixActivity);
  return { activity, cleanDetails };
}

function isIdleOrExcludedActivity(rawActivity: string, rawCode: string): boolean {
  const lcCode = rawCode.trim().toLowerCase();
  const lcAct = rawActivity.trim().toLowerCase();
  if (!lcCode || GENERAL_NON_PROJECT_CODES.has(lcCode)) return true;
  if (lcAct === 'idle' || lcCode === 'idle') return true;
  return false;
}

/**
 * Consolidates approved Internal WorkSync DWRs and approved Supplier Attendance Portal DWRs:
 * - Excludes Idle, Pending, Rejected, Leave, Holiday, Week-Off, Training entries.
 * - Maps project codes case-insensitively to Project Master.
 * - Deduplicates overlapping cross-system employees and enforces <= 1 man-day per employee per calendar date.
 */
export function consolidateActualDwrRecords(params: {
  projects: ProjectMasterRow[];
  workSyncDwrs: RawWorkSyncDwrInput[];
  supplierDwrs: RawSupplierDwrInput[];
  customRules: Record<string, ProjectCategoryOrUnmapped>;
  yearFilter?: number | 'all';
}): {
  records: ActualManDayDetailRow[];
  discoveredActivities: DiscoveredActivityInfo[];
} {
  const { projects, workSyncDwrs, supplierDwrs, customRules, yearFilter = 'all' } = params;

  const projectByCode = new Map<string, ProjectMasterRow>();
  for (const p of projects) {
    const k = p.project_code?.trim().toLowerCase();
    if (k && !projectByCode.has(k)) projectByCode.set(k, p);
  }

  // Build lookup indexes from WorkSync employees to detect any cross-system duplicates
  const plannerIdByEmpCode = new Map<string, string>();
  const plannerIdByName = new Map<string, string>();
  for (const w of workSyncDwrs) {
    const code = w.employee_code?.trim().toLowerCase();
    const name = w.employee_name?.trim().toLowerCase();
    if (code && code !== '-' && !plannerIdByEmpCode.has(code)) {
      plannerIdByEmpCode.set(code, w.user_id);
    }
    if (name && !plannerIdByName.has(name)) {
      plannerIdByName.set(name, w.user_id);
    }
  }

  interface CandidateRow extends ActualManDayDetailRow {
    priorityScore: number;
  }

  const candidates: CandidateRow[] = [];

  // 1. Internal WorkSync DWRs
  for (const r of workSyncDwrs) {
    const dateStr = String(r.report_date || '').trim().slice(0, 10);
    if (!dateStr) continue;
    if (yearFilter !== 'all' && !dateStr.startsWith(`${yearFilter}-`)) continue;

    const approval = r.approval_status?.trim().toLowerCase() || '';
    if (approval === 'pending' || approval === 'rejected') continue;

    const rawCode = String(r.project_code || '').trim();
    const { activity, cleanDetails } = extractWorkSyncActivity(r);
    if (isIdleOrExcludedActivity(activity, rawCode)) continue;

    const project = projectByCode.get(rawCode.toLowerCase());
    if (!project) continue;

    const { category } = resolveActivityCategory(activity, customRules);
    candidates.push({
      id: `ws-${r.id}`,
      date: dateStr,
      employeeName: r.employee_name || 'Unknown Employee',
      employeeId: r.employee_code || '-',
      employeeType: 'Internal Employee',
      supplierName: '-',
      source: 'WorkSync DWR',
      projectId: project.id,
      projectCode: project.project_code,
      projectName: project.project_name,
      activity,
      category,
      manDays: 1,
      workDetails: cleanDetails,
      personKey: `internal:${r.user_id}`,
      priorityScore: (category !== 'Unmapped' ? 10 : 5) + 2, // Internal takes precedence on exact duplicate
    });
  }

  // 2. Supplier Attendance Portal DWRs (strictly Approved only)
  for (const s of supplierDwrs) {
    const approval = String(s.approvalStatus || '').trim().toLowerCase();
    if (approval !== 'approved') continue;

    const dateStr = String(s.reportDate || '').trim().slice(0, 10);
    if (!dateStr) continue;
    if (yearFilter !== 'all' && !dateStr.startsWith(`${yearFilter}-`)) continue;

    const rawCode = String(s.projectCode || '').trim();
    const activity = getDisplayActivityLabel(s.activityType);
    if (isIdleOrExcludedActivity(activity, rawCode)) continue;

    const project = projectByCode.get(rawCode.toLowerCase());
    if (!project) continue;

    const { category } = resolveActivityCategory(activity, customRules);

    // Cross-system deduplication check against WorkSync user_id via code or exact name
    const sCode = s.employeeCode?.trim().toLowerCase() || '';
    const sName = s.employeeName?.trim().toLowerCase() || '';
    const matchedUserId =
      (sCode && sCode !== '-' && plannerIdByEmpCode.get(sCode)) ||
      (sName ? plannerIdByName.get(sName) : undefined);

    const personKey = matchedUserId ? `internal:${matchedUserId}` : `supplier:${s.employeeDbId}`;
    const rawMd = sanitizePlanNumber(s.calculatedManDays);
    const manDays = Math.min(1, rawMd > 0 ? rawMd : 1);

    candidates.push({
      id: `sa-${s.id}`,
      date: dateStr,
      employeeName: s.employeeName || 'Supplier Personnel',
      employeeId: s.employeeCode || '-',
      employeeType: 'Supplier Employee',
      supplierName: s.supplierName || 'Supplier',
      source: 'Supplier Attendance Portal DWR',
      projectId: project.id,
      projectCode: project.project_code,
      projectName: project.project_name,
      activity,
      category,
      manDays,
      workDetails: s.workDetails || '',
      personKey,
      priorityScore: category !== 'Unmapped' ? 10 : 5,
    });
  }

  // 3. Deduplicate & cap at <= 1.0 man-day per (personKey, date) across both systems
  const byPersonDate = new Map<string, CandidateRow[]>();
  for (const row of candidates) {
    const key = `${row.personKey}|${row.date}`;
    const arr = byPersonDate.get(key);
    if (arr) arr.push(row);
    else byPersonDate.set(key, [row]);
  }

  const finalRecords: ActualManDayDetailRow[] = [];

  for (const rows of Array.from(byPersonDate.values())) {
    if (rows.length === 1) {
      const r = rows[0];
      finalRecords.push(stripScore(r));
      continue;
    }

    // First collapse identical (projectId, category) or same-project duplicates to single best row
    const byProject = new Map<string, CandidateRow>();
    const sorted = [...rows].sort((a, b) => b.priorityScore - a.priorityScore);
    for (const r of sorted) {
      if (!byProject.has(r.projectId)) {
        byProject.set(r.projectId, r);
      }
    }

    const distinctProjects = Array.from(byProject.values());
    if (distinctProjects.length === 1) {
      finalRecords.push(stripScore({ ...distinctProjects[0], manDays: Math.min(1, distinctProjects[0].manDays) }));
    } else {
      // Split 1.0 man-day evenly across distinct projects worked on the same day so total <= 1.0
      const splitVal = Number((1 / distinctProjects.length).toFixed(4));
      for (const r of distinctProjects) {
        finalRecords.push(stripScore({ ...r, manDays: Math.min(r.manDays, splitVal) }));
      }
    }
  }

  // Sort newest date first, then Project Code, then Employee Name
  finalRecords.sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    const pCmp = a.projectCode.localeCompare(b.projectCode);
    if (pCmp !== 0) return pCmp;
    return a.employeeName.localeCompare(b.employeeName);
  });

  // Track discovered activities from deduplicated records for Manager mapping UI
  const activityAgg = new Map<
    string,
    {
      activityName: string;
      normalizedKey: string;
      mappedCategory: ProjectCategoryOrUnmapped;
      isDefaultMapping: boolean;
      sources: Set<'WorkSync DWR' | 'Supplier Attendance Portal DWR'>;
      totalDwrCount: number;
      totalManDays: number;
    }
  >();

  for (const r of finalRecords) {
    const key = normalizeActivityKey(r.activity);
    const resolved = resolveActivityCategory(r.activity, customRules);
    let entry = activityAgg.get(key);
    if (!entry) {
      entry = {
        activityName: r.activity,
        normalizedKey: key,
        mappedCategory: resolved.category,
        isDefaultMapping: resolved.isDefaultMapping,
        sources: new Set(),
        totalDwrCount: 0,
        totalManDays: 0,
      };
      activityAgg.set(key, entry);
    }
    entry.sources.add(r.source);
    entry.totalDwrCount += 1;
    entry.totalManDays = Number((entry.totalManDays + r.manDays).toFixed(2));
  }

  const discoveredActivities: DiscoveredActivityInfo[] = Array.from(activityAgg.values())
    .map((e) => ({
      activityName: e.activityName,
      normalizedKey: e.normalizedKey,
      mappedCategory: e.mappedCategory,
      isDefaultMapping: e.isDefaultMapping,
      sources: Array.from(e.sources).sort(),
      totalDwrCount: e.totalDwrCount,
      totalManDays: e.totalManDays,
    }))
    .sort((a, b) => {
      if (a.mappedCategory === 'Unmapped' && b.mappedCategory !== 'Unmapped') return -1;
      if (a.mappedCategory !== 'Unmapped' && b.mappedCategory === 'Unmapped') return 1;
      return b.totalManDays - a.totalManDays;
    });

  return { records: finalRecords, discoveredActivities };
}

function stripScore(row: ActualManDayDetailRow & { priorityScore?: number }): ActualManDayDetailRow {
  const { priorityScore: _unused, ...clean } = row;
  void _unused;
  return clean;
}

export function computeProjectUtilizationPct(actual: number, planned: number): number | null {
  if (planned <= 0) return null;
  return Number(((actual / planned) * 100).toFixed(2));
}

export function roundManDays(val: number): number {
  return Number(val.toFixed(2));
}

/** Builds Project-level + 5-Category Planned vs Actual summary rows for one project. */
export function buildProjectUtilizationSummary(
  project: ProjectMasterRow,
  plan: ProjectManDayPlanRevision | null,
  projectRecords: ActualManDayDetailRow[]
): ProjectUtilizationSummary {
  const catStats = new Map<
    ProjectCategoryOrUnmapped,
    { actual: number; internal: number; supplier: number }
  >();
  for (const c of PROJECT_CATEGORIES) {
    catStats.set(c, { actual: 0, internal: 0, supplier: 0 });
  }
  catStats.set('Unmapped', { actual: 0, internal: 0, supplier: 0 });

  for (const r of projectRecords) {
    const stat = catStats.get(r.category) || catStats.get('Unmapped')!;
    stat.actual += r.manDays;
    if (r.employeeType === 'Internal Employee') stat.internal += r.manDays;
    else stat.supplier += r.manDays;
  }

  const categories: CategoryUtilizationRow[] = PROJECT_CATEGORIES.map((category) => {
    const split = getPlannedSplitForCategory(plan, category);
    const stat = catStats.get(category)!;
    const actual = roundManDays(stat.actual);
    const balance = roundManDays(split.total - actual);
    return {
      category,
      plannedInHouse: split.inHouse,
      plannedSupplier: split.supplier,
      plannedManDays: split.total,
      actualManDays: actual,
      internalManDays: roundManDays(stat.internal),
      supplierManDays: roundManDays(stat.supplier),
      balanceManDays: balance,
      utilizationPct: computeProjectUtilizationPct(actual, split.total),
      isOverUtilized: actual > split.total && split.total >= 0 && actual > 0,
    };
  });

  const unmappedStat = catStats.get('Unmapped')!;
  const unmappedActual = roundManDays(unmappedStat.actual);
  const unmappedRow: CategoryUtilizationRow | null =
    unmappedActual > 0
      ? {
          category: 'Unmapped',
          plannedInHouse: null,
          plannedSupplier: null,
          plannedManDays: null,
          actualManDays: unmappedActual,
          internalManDays: roundManDays(unmappedStat.internal),
          supplierManDays: roundManDays(unmappedStat.supplier),
          balanceManDays: null,
          utilizationPct: null,
          isOverUtilized: false,
        }
      : null;

  const totalPlannedInHouse = plan ? roundManDays(plan.plannedInHouse) : 0;
  const totalPlannedSupplier = plan ? roundManDays(plan.plannedSupplier) : 0;
  const totalPlanned = plan ? roundManDays(plan.total) : 0;
  const totalActual = roundManDays(
    categories.reduce((s, c) => s + c.actualManDays, 0) + unmappedActual
  );
  const totalInternal = roundManDays(
    categories.reduce((s, c) => s + c.internalManDays, 0) + roundManDays(unmappedStat.internal)
  );
  const totalSupplier = roundManDays(
    categories.reduce((s, c) => s + c.supplierManDays, 0) + roundManDays(unmappedStat.supplier)
  );
  const totalBalance = roundManDays(totalPlanned - totalActual);

  return {
    projectId: project.id,
    projectCode: project.project_code,
    projectName: project.project_name,
    customerName: project.customer_name || '-',
    status: project.status || 'active',
    assignedTeamLeaderId: project.assigned_team_leader_id || null,
    hasPlan: Boolean(plan),
    plannedInHouse: totalPlannedInHouse,
    plannedSupplier: totalPlannedSupplier,
    plannedManDays: totalPlanned,
    actualManDays: totalActual,
    internalManDays: totalInternal,
    supplierManDays: totalSupplier,
    unmappedManDays: unmappedActual,
    balanceManDays: totalBalance,
    utilizationPct: computeProjectUtilizationPct(totalActual, totalPlanned),
    isOverUtilized: totalActual > totalPlanned && totalActual > 0,
    categories,
    unmappedRow,
  };
}

/** Recomputes category and total Planned / Balance / Utilization % in memory after saving a new plan revision. */
export function applyPlanRevisionToSummary(
  summary: ProjectUtilizationSummary,
  plan: ProjectManDayPlanRevision
): ProjectUtilizationSummary {
  const updatedCategories: CategoryUtilizationRow[] = summary.categories.map((cat) => {
    if (cat.category === 'Unmapped') return cat;
    const split = getPlannedSplitForCategory(plan, cat.category as ProjectCategory);
    const balance = roundManDays(split.total - cat.actualManDays);
    return {
      ...cat,
      plannedInHouse: split.inHouse,
      plannedSupplier: split.supplier,
      plannedManDays: split.total,
      balanceManDays: balance,
      utilizationPct: computeProjectUtilizationPct(cat.actualManDays, split.total),
      isOverUtilized: cat.actualManDays > split.total && split.total >= 0 && cat.actualManDays > 0,
    };
  });

  const totalPlannedInHouse = roundManDays(plan.plannedInHouse);
  const totalPlannedSupplier = roundManDays(plan.plannedSupplier);
  const totalPlanned = roundManDays(plan.total);
  const totalBalance = roundManDays(totalPlanned - summary.actualManDays);

  return {
    ...summary,
    hasPlan: true,
    plannedInHouse: totalPlannedInHouse,
    plannedSupplier: totalPlannedSupplier,
    plannedManDays: totalPlanned,
    balanceManDays: totalBalance,
    utilizationPct: computeProjectUtilizationPct(summary.actualManDays, totalPlanned),
    isOverUtilized: summary.actualManDays > totalPlanned && summary.actualManDays > 0,
    categories: updatedCategories,
  };
}
