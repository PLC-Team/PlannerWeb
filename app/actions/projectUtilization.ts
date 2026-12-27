'use server';

import { createClient as createServerSupabase } from '@/lib/supabase/server';
import {
  fetchSupabaseAllPages,
  getSupabaseAdminClient,
  getSupplierDbPool,
} from '@/lib/serverDb';
import {
  ActualManDayDetailRow,
  buildProjectUtilizationSummary,
  consolidateActualDwrRecords,
  DiscoveredActivityInfo,
  getBuiltinCategoryMapping,
  normalizeActivityKey,
  normalizeCategoryPlanMap,
  normalizeCategoryValue,
  PROJECT_CATEGORIES,
  ProjectCategory,
  ProjectCategoryOrUnmapped,
  ProjectCategoryPlanMap,
  ProjectManDayPlanRevision,
  ProjectMasterRow,
  ProjectUtilizationSummary,
  RawSupplierDwrInput,
  RawWorkSyncDwrInput,
  sanitizePlanNumber,
  summarizeCategoryPlanMap,
} from '@/lib/projectUtilization';

const PROJECT_PLAN_ACTION = 'PROJECT_MANDAY_PLAN';
const ACTIVITY_MAPPING_ACTION = 'PROJECT_ACTIVITY_MAPPING';
const MASTER_OPTIONS_TTL_MS = 120_000;

export interface ProjectUtilizationWorkspacePayload {
  success: boolean;
  error?: string;
  viewerRole?: 'manager' | 'team_leader' | 'team_member' | 'admin';
  viewerName?: string;
  canEditMappings?: boolean;
  canManageAllPlans?: boolean;
  yearFilter?: number | 'all';
  availableYears?: number[];
  projects?: ProjectUtilizationSummary[];
  selectedProject?: {
    summary: ProjectUtilizationSummary;
    currentPlan: ProjectManDayPlanRevision | null;
    planHistory: ProjectManDayPlanRevision[];
    canEditPlan: boolean;
    canToggleTlAuthorization: boolean;
    records: ActualManDayDetailRow[];
    suppliers: string[];
  } | null;
  allRecordsCount?: number;
  customRules?: Record<string, ProjectCategoryOrUnmapped>;
  discoveredActivities?: DiscoveredActivityInfo[];
  masterActivityOptions?: string[];
  sourceStatus?: {
    inHouseAvailable: boolean;
    supplierAvailable: boolean;
    supplierError?: string;
  };
}

export interface SingleProjectPlanningPayload {
  success: boolean;
  error?: string;
  project?: ProjectMasterRow;
  currentPlan?: ProjectManDayPlanRevision | null;
  planHistory?: ProjectManDayPlanRevision[];
  canEditPlan?: boolean;
  canToggleTlAuthorization?: boolean;
  utilizationSummary?: ProjectUtilizationSummary | null;
}

const globalForMasterOptions = globalThis as unknown as {
  __supplierMasterOptionsCache?: { options: string[]; expiresAt: number };
};

function getSupabaseAdmin() {
  return getSupabaseAdminClient();
}

async function verifyCaller() {
  const serverSupabase = createServerSupabase();
  const {
    data: { user: authUser },
    error: authError,
  } = await serverSupabase.auth.getUser();

  if (authError || !authUser) {
    return { ok: false as const, error: 'Unauthorized: Please sign in again.' };
  }

  const supabaseAdmin = getSupabaseAdmin();
  const { data: profile, error: profileErr } = await supabaseAdmin
    .from('users')
    .select('id, role, name')
    .eq('id', authUser.id)
    .single();

  if (profileErr || !profile) {
    return { ok: false as const, error: 'User profile could not be verified.' };
  }

  const role = profile.role as 'manager' | 'team_leader' | 'team_member' | 'admin';
  if (!['manager', 'team_leader', 'team_member', 'admin'].includes(role)) {
    return { ok: false as const, error: 'Forbidden: Unauthorized role.' };
  }

  return {
    ok: true as const,
    user: { id: profile.id as string, role, name: profile.name as string },
  };
}

async function loadScopedProjects(caller: {
  id: string;
  role: 'manager' | 'team_leader' | 'team_member' | 'admin';
}): Promise<ProjectMasterRow[]> {
  const supabaseAdmin = getSupabaseAdmin();

  if (caller.role === 'manager' || caller.role === 'admin') {
    const { data, error } = await supabaseAdmin
      .from('projects')
      .select('id, project_code, project_name, customer_name, status, assigned_team_leader_id')
      .order('project_code', { ascending: true });
    if (error) throw error;
    return (data || []) as ProjectMasterRow[];
  }

  if (caller.role === 'team_leader') {
    const { data, error } = await supabaseAdmin
      .from('projects')
      .select('id, project_code, project_name, customer_name, status, assigned_team_leader_id')
      .eq('assigned_team_leader_id', caller.id)
      .order('project_code', { ascending: true });
    if (error) throw error;
    return (data || []) as ProjectMasterRow[];
  }

  // Team Member: only projects explicitly assigned via project_members
  const { data: pmRows, error: pmErr } = await supabaseAdmin
    .from('project_members')
    .select('project_id')
    .eq('team_member_id', caller.id);
  if (pmErr) throw pmErr;

  const projectIds = Array.from(new Set((pmRows || []).map((r) => r.project_id).filter(Boolean)));
  if (projectIds.length === 0) return [];

  const { data, error } = await supabaseAdmin
    .from('projects')
    .select('id, project_code, project_name, customer_name, status, assigned_team_leader_id')
    .in('id', projectIds)
    .order('project_code', { ascending: true });
  if (error) throw error;
  return (data || []) as ProjectMasterRow[];
}

function parsePlanRevision(row: {
  id: string;
  project_id: string | null;
  user_id: string | null;
  details: Record<string, unknown> | null;
  created_at: string;
}): ProjectManDayPlanRevision | null {
  if (!row.project_id || !row.details) return null;
  const d = row.details;
  const byCategory = normalizeCategoryPlanMap(d.byCategory, {
    offlineDevelopment: sanitizePlanNumber(d.offlineDevelopment),
    virtualCommissioning: sanitizePlanNumber(d.virtualCommissioning),
    inHouseCommissioning: sanitizePlanNumber(d.inHouseCommissioning),
    onsiteCommissioning: sanitizePlanNumber(d.onsiteCommissioning),
    productionSupport: sanitizePlanNumber(d.productionSupport),
  });
  const { categoryTotals, plannedInHouse, plannedSupplier, total } =
    summarizeCategoryPlanMap(byCategory);

  return {
    id: row.id,
    version: typeof d.version === 'number' ? d.version : 1,
    projectId: row.project_id,
    projectCode: typeof d.projectCode === 'string' ? d.projectCode : '',
    ...categoryTotals,
    plannedInHouse,
    plannedSupplier,
    total,
    byCategory,
    allowAssignedTlEdit: Boolean(d.allowAssignedTlEdit),
    changeNote: typeof d.changeNote === 'string' ? d.changeNote : '',
    modifiedById: row.user_id || '',
    modifiedByName: typeof d.modifiedByName === 'string' ? d.modifiedByName : 'Unknown',
    modifiedAt: typeof d.modifiedAt === 'string' ? d.modifiedAt : row.created_at,
  };
}

async function loadProjectPlansByProject(
  projectIds: string[] | null
): Promise<Map<string, ProjectManDayPlanRevision[]>> {
  const map = new Map<string, ProjectManDayPlanRevision[]>();
  if (projectIds !== null && projectIds.length === 0) return map;

  const supabaseAdmin = getSupabaseAdmin();
  let query = supabaseAdmin
    .from('activity_logs')
    .select('id, project_id, user_id, details, created_at')
    .eq('action', PROJECT_PLAN_ACTION)
    .order('created_at', { ascending: false })
    .limit(1000);

  if (projectIds !== null) {
    query = query.in('project_id', projectIds);
  }

  const { data, error } = await query;

  if (error || !data) return map;

  for (const row of data) {
    const parsed = parsePlanRevision(row as {
      id: string;
      project_id: string | null;
      user_id: string | null;
      details: Record<string, unknown> | null;
      created_at: string;
    });
    if (!parsed) continue;
    const arr = map.get(parsed.projectId);
    if (arr) arr.push(parsed);
    else map.set(parsed.projectId, [parsed]);
  }

  return map;
}

async function loadCustomActivityRules(): Promise<Record<string, ProjectCategoryOrUnmapped>> {
  try {
    const supabaseAdmin = getSupabaseAdmin();
    const { data, error } = await supabaseAdmin
      .from('activity_logs')
      .select('details')
      .eq('action', ACTIVITY_MAPPING_ACTION)
      .order('created_at', { ascending: false })
      .limit(1);

    if (error || !data || data.length === 0) return {};
    const rules = (data[0] as { details?: { rules?: Record<string, unknown> } }).details?.rules;
    if (!rules || typeof rules !== 'object') return {};

    const clean: Record<string, ProjectCategoryOrUnmapped> = {};
    for (const [k, v] of Object.entries(rules)) {
      const normKey = normalizeActivityKey(k);
      clean[normKey] = normalizeCategoryValue(v);
    }
    return clean;
  } catch (err) {
    console.error('Error loading custom activity category mappings:', err);
    return {};
  }
}

async function fetchWorkSyncProjectDwrs(params: {
  projectCodes: string[] | null;
  yearFilter?: number | 'all';
}): Promise<{
  available: boolean;
  rows: RawWorkSyncDwrInput[];
}> {
  const { projectCodes, yearFilter = 'all' } = params;
  if (projectCodes !== null && projectCodes.length === 0) {
    return { available: true, rows: [] };
  }

  try {
    const supabaseAdmin = getSupabaseAdmin();
    const singleCode = projectCodes && projectCodes.length === 1 ? projectCodes[0].trim() : null;
    const escapedSingle = singleCode ? singleCode.replace(/[\\%_]/g, (ch) => `\\${ch}`) : null;
    const concurrency = singleCode ? 1 : 6;

    const [usersRes, rawDwrs] = await Promise.all([
      supabaseAdmin.from('users').select('id, name, employee_id'),
      fetchSupabaseAllPages<{
        id: string;
        user_id: string;
        report_date: string;
        project_code: string;
        activity_type?: string | null;
        work_details?: string | null;
      }>(
        (from, to) => {
          let q = supabaseAdmin
            .from('daily_work_reports')
            .select('id, user_id, report_date, project_code, activity_type, work_details')
            .not('project_code', 'is', null)
            .not('project_code', 'in', '("Leave","Holiday","Week-Off","Idle","Training")');

          if (yearFilter !== 'all') {
            q = q.gte('report_date', `${yearFilter}-01-01`).lte('report_date', `${yearFilter}-12-31`);
          }
          if (escapedSingle) {
            q = q.ilike('project_code', `%${escapedSingle}%`);
          }

          return q.range(from, to);
        },
        1000,
        concurrency
      ),
    ]);

    if (usersRes.error) throw usersRes.error;

    const userMap = new Map<string, { name: string; code: string }>();
    for (const u of usersRes.data || []) {
      userMap.set(u.id, { name: u.name || 'Unknown', code: u.employee_id || '-' });
    }

    const codeSet = projectCodes
      ? new Set(projectCodes.map((c) => c.trim().toLowerCase()).filter(Boolean))
      : null;

    const rows: RawWorkSyncDwrInput[] = [];
    for (const r of rawDwrs) {
      const lc = String(r.project_code || '').trim().toLowerCase();
      if (codeSet && !codeSet.has(lc)) continue;
      const uInfo = userMap.get(r.user_id);
      rows.push({
        id: r.id,
        user_id: r.user_id,
        report_date: r.report_date,
        project_code: r.project_code,
        activity_type: r.activity_type,
        work_details: r.work_details,
        employee_name: uInfo?.name || 'Internal Employee',
        employee_code: uInfo?.code || '-',
      });
    }

    return { available: true, rows };
  } catch (err) {
    console.error('Error fetching WorkSync project DWRs:', err);
    return { available: false, rows: [] };
  }
}

async function fetchSupplierMasterOptionsCached(): Promise<string[]> {
  const cached = globalForMasterOptions.__supplierMasterOptionsCache;
  if (cached && Date.now() < cached.expiresAt) {
    return cached.options;
  }

  const pool = getSupplierDbPool();
  if (!pool) return [];

  const [plcActRes, robActRes] = await Promise.all([
    pool.query<{ name: string }>(`SELECT name FROM "ActivityType" WHERE "isActive" = true`).catch(() => ({ rows: [] })),
    pool
      .query<{ name: string }>(
        `SELECT name FROM "DwrMasterOption" WHERE "isActive" = true AND category IN ('ROBOTICS_WORK_TYPE', 'PLC_ACTIVITY_TYPE')`
      )
      .catch(() => ({ rows: [] })),
  ]);

  const masterOptions = Array.from(
    new Set([
      ...plcActRes.rows.map((r) => r.name?.trim()).filter(Boolean),
      ...robActRes.rows.map((r) => r.name?.trim()).filter(Boolean),
    ] as string[])
  ).sort();

  if (masterOptions.length > 0) {
    globalForMasterOptions.__supplierMasterOptionsCache = {
      options: masterOptions,
      expiresAt: Date.now() + MASTER_OPTIONS_TTL_MS,
    };
  }

  return masterOptions;
}

async function fetchSupplierProjectDwrs(params: {
  projectCodes: string[] | null;
  includeMasterOptions?: boolean;
  includeWorkDetails?: boolean;
}): Promise<{
  available: boolean;
  error?: string;
  rows: RawSupplierDwrInput[];
  masterOptions: string[];
}> {
  const { projectCodes, includeMasterOptions = true, includeWorkDetails = true } = params;
  const pool = getSupplierDbPool();
  if (!pool) {
    return {
      available: false,
      error: 'SUPPLIER_ATTENDANCE_DATABASE_URL is not configured.',
      rows: [],
      masterOptions: [],
    };
  }

  try {
    const normalizedCodes =
      projectCodes === null
        ? null
        : Array.from(new Set(projectCodes.map((c) => c.trim().toLowerCase()).filter(Boolean)));

    const shouldQueryDwrs = normalizedCodes === null || normalizedCodes.length > 0;
    const workDetailsCol = includeWorkDetails
      ? `COALESCE(d."workDetails", '') AS work_details`
      : `''::text AS work_details`;

    const dwrQueryPromise = shouldQueryDwrs
      ? pool.query<{
          id: string;
          report_date: string;
          employee_db_id: string;
          employee_code: string;
          employee_name: string;
          supplier_name: string;
          project_code: string;
          activity_type: string;
          approval_status: string;
          calculated_man_days: number;
          work_details: string;
        }>(
          `
            SELECT
              d."id",
              d."reportDate" AS report_date,
              COALESCE(d."employeeId", '') AS employee_db_id,
              COALESCE(se."employeeId", '') AS employee_code,
              COALESCE(se."fullName", 'Supplier Employee') AS employee_name,
              COALESCE(s."companyName", 'Supplier') AS supplier_name,
              p."projectCode" AS project_code,
              COALESCE(d."activityType", '') AS activity_type,
              d."approvalStatus" AS approval_status,
              COALESCE(d."calculatedManDays", 1)::float8 AS calculated_man_days,
              ${workDetailsCol}
            FROM "DailyWorkReport" d
            INNER JOIN "Project" p ON p."id" = d."projectId"
            LEFT JOIN "SupplierEmployee" se ON se."id" = d."employeeId"
            LEFT JOIN "Supplier" s ON s."id" = COALESCE(d."supplierId", se."supplierId")
            WHERE d."approvalStatus" = 'Approved'
              ${normalizedCodes !== null ? 'AND LOWER(BTRIM(p."projectCode")) = ANY($1)' : ''}
          `,
          normalizedCodes !== null ? [normalizedCodes] : []
        )
      : Promise.resolve({ rows: [] });

    const [dwrRes, masterOptions] = await Promise.all([
      dwrQueryPromise,
      includeMasterOptions ? fetchSupplierMasterOptionsCached() : Promise.resolve([]),
    ]);

    return {
      available: true,
      rows: dwrRes.rows.map((r) => ({
        id: r.id,
        reportDate: r.report_date,
        employeeDbId: r.employee_db_id,
        employeeCode: r.employee_code || '-',
        employeeName: r.employee_name,
        supplierName: r.supplier_name,
        projectCode: r.project_code,
        activityType: r.activity_type,
        approvalStatus: r.approval_status,
        calculatedManDays: Number(r.calculated_man_days || 1),
        workDetails: r.work_details,
      })),
      masterOptions,
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unable to reach Supplier Attendance database.';
    console.error('Error querying Supplier Attendance DWRs:', err);
    return {
      available: false,
      error: message,
      rows: [],
      masterOptions: [],
    };
  }
}

/** Loads complete Project Man-day Utilization workspace data (all visible projects + optional selected project detail). */
export async function getProjectUtilizationWorkspace(params: {
  yearFilter?: number | 'all';
  projectId?: string;
}): Promise<ProjectUtilizationWorkspacePayload> {
  try {
    const callerRes = await verifyCaller();
    if (!callerRes.ok) return { success: false, error: callerRes.error };
    const caller = callerRes.user;

    const yearFilter =
      params.yearFilter === 'all' || !params.yearFilter ? 'all' : Math.trunc(params.yearFilter);
    const isManagerOrAdmin = caller.role === 'manager' || caller.role === 'admin';

    let projects: ProjectMasterRow[];
    let plansByProject: Map<string, ProjectManDayPlanRevision[]>;
    let customRules: Record<string, ProjectCategoryOrUnmapped>;
    let internalRes: { available: boolean; rows: RawWorkSyncDwrInput[] };
    let supplierRes: {
      available: boolean;
      error?: string;
      rows: RawSupplierDwrInput[];
      masterOptions: string[];
    };

    if (params.projectId) {
      projects = await loadScopedProjects(caller);
      const targetProject = projects.find((p) => p.id === params.projectId);
      const targetCodes = targetProject?.project_code ? [targetProject.project_code] : [];

      [plansByProject, customRules, internalRes, supplierRes] = await Promise.all([
        loadProjectPlansByProject(projects.map((p) => p.id)),
        loadCustomActivityRules(),
        fetchWorkSyncProjectDwrs({ projectCodes: targetCodes, yearFilter }),
        fetchSupplierProjectDwrs({
          projectCodes: targetCodes,
          includeMasterOptions: true,
          includeWorkDetails: true,
        }),
      ]);
    } else if (isManagerOrAdmin) {
      [projects, plansByProject, customRules, internalRes, supplierRes] = await Promise.all([
        loadScopedProjects(caller),
        loadProjectPlansByProject(null),
        loadCustomActivityRules(),
        fetchWorkSyncProjectDwrs({ projectCodes: null, yearFilter }),
        fetchSupplierProjectDwrs({
          projectCodes: null,
          includeMasterOptions: true,
          includeWorkDetails: false,
        }),
      ]);
    } else {
      projects = await loadScopedProjects(caller);
      const projectIds = projects.map((p) => p.id);
      const projectCodes = projects.map((p) => p.project_code).filter(Boolean);

      [plansByProject, customRules, internalRes, supplierRes] = await Promise.all([
        loadProjectPlansByProject(projectIds),
        loadCustomActivityRules(),
        fetchWorkSyncProjectDwrs({ projectCodes, yearFilter }),
        fetchSupplierProjectDwrs({
          projectCodes,
          includeMasterOptions: true,
          includeWorkDetails: false,
        }),
      ]);
    }

    const currentYear = new Date().getFullYear();
    const yearSet = new Set<number>([2025, 2026, 2027, currentYear, currentYear + 1]);
    for (const r of internalRes.rows) {
      const y = parseInt(String(r.report_date || '').slice(0, 4), 10);
      if (y >= 2020 && y <= 2100) yearSet.add(y);
    }
    for (const s of supplierRes.rows) {
      const y = parseInt(String(s.reportDate || '').slice(0, 4), 10);
      if (y >= 2020 && y <= 2100) yearSet.add(y);
    }

    const { records, discoveredActivities } = consolidateActualDwrRecords({
      projects,
      workSyncDwrs: internalRes.rows,
      supplierDwrs: supplierRes.rows,
      customRules,
      yearFilter,
    });

    // Include any unused Master Options from Supplier DB inside discoveredActivities list so Manager can map proactively
    const seenActKeys = new Set(discoveredActivities.map((d) => d.normalizedKey));
    const allActivities = [...discoveredActivities];
    for (const opt of supplierRes.masterOptions) {
      const key = normalizeActivityKey(opt);
      if (seenActKeys.has(key)) continue;
      seenActKeys.add(key);
      const custom = customRules[key];
      const builtin = getBuiltinCategoryMapping(opt);
      allActivities.push({
        activityName: opt,
        normalizedKey: key,
        mappedCategory: custom ?? builtin ?? 'Unmapped',
        isDefaultMapping: !custom && Boolean(builtin),
        sources: [],
        totalDwrCount: 0,
        totalManDays: 0,
      });
    }

    const recordsByProject = new Map<string, ActualManDayDetailRow[]>();
    for (const rec of records) {
      const arr = recordsByProject.get(rec.projectId);
      if (arr) arr.push(rec);
      else recordsByProject.set(rec.projectId, [rec]);
    }

    const projectSummaries: ProjectUtilizationSummary[] = projects.map((proj) => {
      const history = plansByProject.get(proj.id) || [];
      const currentPlan = history[0] || null;
      return buildProjectUtilizationSummary(proj, currentPlan, recordsByProject.get(proj.id) || []);
    });

    let selectedProject: ProjectUtilizationWorkspacePayload['selectedProject'] = null;

    if (params.projectId) {
      const targetSummary = projectSummaries.find((p) => p.projectId === params.projectId);
      if (targetSummary) {
        const history = plansByProject.get(targetSummary.projectId) || [];
        const currentPlan = history[0] || null;
        const projRecords = recordsByProject.get(targetSummary.projectId) || [];
        const suppliers = Array.from(
          new Set(
            projRecords
              .filter((r) => r.employeeType === 'Supplier Employee' && r.supplierName && r.supplierName !== '-')
              .map((r) => r.supplierName)
          )
        ).sort();
        const isAssignedTl =
          caller.role === 'team_leader' && targetSummary.assignedTeamLeaderId === caller.id;
        const canEditPlan =
          isManagerOrAdmin || (isAssignedTl && Boolean(currentPlan?.allowAssignedTlEdit));

        selectedProject = {
          summary: targetSummary,
          currentPlan,
          planHistory: history,
          canEditPlan,
          canToggleTlAuthorization: isManagerOrAdmin,
          records: projRecords,
          suppliers,
        };
      }
    }

    return {
      success: true,
      viewerRole: caller.role,
      viewerName: caller.name,
      canEditMappings: isManagerOrAdmin,
      canManageAllPlans: isManagerOrAdmin,
      yearFilter,
      availableYears: Array.from(yearSet).sort((a, b) => b - a),
      projects: projectSummaries,
      selectedProject,
      allRecordsCount: records.length,
      customRules,
      discoveredActivities: allActivities,
      masterActivityOptions: supplierRes.masterOptions,
      sourceStatus: {
        inHouseAvailable: internalRes.available,
        supplierAvailable: supplierRes.available,
        supplierError: supplierRes.error,
      },
    };
  } catch (err: unknown) {
    console.error('Error loading project utilization workspace:', err);
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to load Project Man-day Utilization.',
    };
  }
}

/** Lightweight fetch used inside the Project Management [id] module's "Man-day Planning" tab. */
export async function getProjectManDayPlanningData(
  projectId: string
): Promise<SingleProjectPlanningPayload> {
  try {
    const callerRes = await verifyCaller();
    if (!callerRes.ok) return { success: false, error: callerRes.error };
    const caller = callerRes.user;

    const supabaseAdmin = getSupabaseAdmin();
    const isManagerOrAdmin = caller.role === 'manager' || caller.role === 'admin';

    const [projRes, plansByProject, customRules, memberCheckRes] = await Promise.all([
      supabaseAdmin
        .from('projects')
        .select('id, project_code, project_name, customer_name, status, assigned_team_leader_id')
        .eq('id', projectId)
        .single(),
      loadProjectPlansByProject([projectId]),
      loadCustomActivityRules(),
      caller.role === 'team_member'
        ? supabaseAdmin
            .from('project_members')
            .select('project_id')
            .eq('project_id', projectId)
            .eq('team_member_id', caller.id)
            .limit(1)
        : Promise.resolve({ data: null, error: null }),
    ]);

    if (projRes.error || !projRes.data) {
      return { success: false, error: 'Project not found or access not permitted.' };
    }

    const targetProject = projRes.data as ProjectMasterRow;
    if (
      caller.role === 'team_leader' &&
      targetProject.assigned_team_leader_id !== caller.id
    ) {
      return { success: false, error: 'Project not found or access not permitted.' };
    }
    if (
      caller.role === 'team_member' &&
      (!memberCheckRes.data || memberCheckRes.data.length === 0)
    ) {
      return { success: false, error: 'Project not found or access not permitted.' };
    }

    const [internalRes, supplierRes] = await Promise.all([
      fetchWorkSyncProjectDwrs({ projectCodes: [targetProject.project_code], yearFilter: 'all' }),
      fetchSupplierProjectDwrs({
        projectCodes: [targetProject.project_code],
        includeMasterOptions: false,
        includeWorkDetails: false,
      }),
    ]);

    const history = plansByProject.get(projectId) || [];
    const currentPlan = history[0] || null;

    const { records } = consolidateActualDwrRecords({
      projects: [targetProject],
      workSyncDwrs: internalRes.rows,
      supplierDwrs: supplierRes.rows,
      customRules,
      yearFilter: 'all',
    });

    const utilizationSummary = buildProjectUtilizationSummary(targetProject, currentPlan, records);

    const isAssignedTl =
      caller.role === 'team_leader' && targetProject.assigned_team_leader_id === caller.id;
    const canEditPlan =
      isManagerOrAdmin || (isAssignedTl && Boolean(currentPlan?.allowAssignedTlEdit));

    return {
      success: true,
      project: targetProject,
      currentPlan,
      planHistory: history,
      canEditPlan,
      canToggleTlAuthorization: isManagerOrAdmin,
      utilizationSummary,
    };
  } catch (err: unknown) {
    console.error('Error loading project planning data:', err);
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to load Project Man-day Planning.',
    };
  }
}

/** Saves a new revision of Project Man-day Plan against the Project Master, keeping complete revision history. */
export async function saveProjectManDayPlan(params: {
  projectId: string;
  byCategory?: Partial<Record<ProjectCategory, { inHouse?: number; supplier?: number }>>;
  offlineDevelopment?: number;
  virtualCommissioning?: number;
  inHouseCommissioning?: number;
  onsiteCommissioning?: number;
  productionSupport?: number;
  allowAssignedTlEdit?: boolean;
  changeNote?: string;
}): Promise<{
  success: boolean;
  error?: string;
  revision?: ProjectManDayPlanRevision;
}> {
  try {
    const callerRes = await verifyCaller();
    if (!callerRes.ok) return { success: false, error: callerRes.error };
    const caller = callerRes.user;

    if (caller.role === 'team_member') {
      return {
        success: false,
        error: 'Forbidden: Only Manager or an authorized Project Manager can modify this project plan.',
      };
    }

    const supabaseAdmin = getSupabaseAdmin();
    const [projRes, latestLogRes] = await Promise.all([
      supabaseAdmin
        .from('projects')
        .select('id, project_code, assigned_team_leader_id')
        .eq('id', params.projectId)
        .single(),
      supabaseAdmin
        .from('activity_logs')
        .select('id, project_id, user_id, details, created_at')
        .eq('action', PROJECT_PLAN_ACTION)
        .eq('project_id', params.projectId)
        .order('created_at', { ascending: false })
        .limit(1),
    ]);

    if (projRes.error || !projRes.data) {
      return { success: false, error: 'Project not found or not assigned to you.' };
    }

    const project = projRes.data as {
      id: string;
      project_code: string;
      assigned_team_leader_id: string | null;
    };

    const isManagerOrAdmin = caller.role === 'manager' || caller.role === 'admin';
    const isAssignedTl =
      caller.role === 'team_leader' && project.assigned_team_leader_id === caller.id;

    if (!isManagerOrAdmin && !isAssignedTl) {
      return { success: false, error: 'Project not found or not assigned to you.' };
    }

    const latestRow = latestLogRes.data?.[0] as
      | {
          id: string;
          project_id: string | null;
          user_id: string | null;
          details: Record<string, unknown> | null;
          created_at: string;
        }
      | undefined;
    const latestPlan = latestRow ? parsePlanRevision(latestRow) : null;

    if (!isManagerOrAdmin && !(isAssignedTl && latestPlan?.allowAssignedTlEdit)) {
      return {
        success: false,
        error: 'Forbidden: Only Manager or an authorized Project Manager can modify this project plan.',
      };
    }

    const byCategory: ProjectCategoryPlanMap = normalizeCategoryPlanMap(params.byCategory, {
      offlineDevelopment: sanitizePlanNumber(params.offlineDevelopment),
      virtualCommissioning: sanitizePlanNumber(params.virtualCommissioning),
      inHouseCommissioning: sanitizePlanNumber(params.inHouseCommissioning),
      onsiteCommissioning: sanitizePlanNumber(params.onsiteCommissioning),
      productionSupport: sanitizePlanNumber(params.productionSupport),
    });
    const { categoryTotals, plannedInHouse, plannedSupplier, total } =
      summarizeCategoryPlanMap(byCategory);

    const allowAssignedTlEdit = isManagerOrAdmin
      ? typeof params.allowAssignedTlEdit === 'boolean'
        ? params.allowAssignedTlEdit
        : Boolean(latestPlan?.allowAssignedTlEdit)
      : Boolean(latestPlan?.allowAssignedTlEdit);

    const nextVersion = (latestPlan?.version || 0) + 1;
    const modifiedAt = new Date().toISOString();
    const changeNote = String(params.changeNote || '').trim();

    const details = {
      version: nextVersion,
      projectCode: project.project_code,
      ...categoryTotals,
      plannedInHouse,
      plannedSupplier,
      total,
      byCategory,
      allowAssignedTlEdit,
      changeNote: changeNote || (nextVersion === 1 ? 'Initial Plan' : `Revision ${nextVersion}`),
      modifiedByName: caller.name,
      modifiedAt,
    };

    const { data, error } = await supabaseAdmin
      .from('activity_logs')
      .insert({
        project_id: project.id,
        user_id: caller.id,
        action: PROJECT_PLAN_ACTION,
        details,
      })
      .select('id, project_id, user_id, details, created_at')
      .single();

    if (error) throw error;

    const revision = parsePlanRevision(data as {
      id: string;
      project_id: string | null;
      user_id: string | null;
      details: Record<string, unknown> | null;
      created_at: string;
    });

    return { success: true, revision: revision || undefined };
  } catch (err: unknown) {
    console.error('Error saving project man-day plan:', err);
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to save Project Man-day Plan.',
    };
  }
}

/** Saves global Activity-to-Category mapping rules across WorkSync and Supplier Attendance DWRs (Manager/Admin only). */
export async function saveActivityCategoryMappings(params: {
  rules: Record<string, string>;
}): Promise<{
  success: boolean;
  error?: string;
  rules?: Record<string, ProjectCategoryOrUnmapped>;
}> {
  try {
    const callerRes = await verifyCaller();
    if (!callerRes.ok) return { success: false, error: callerRes.error };
    const caller = callerRes.user;

    if (caller.role !== 'manager' && caller.role !== 'admin') {
      return {
        success: false,
        error: 'Forbidden: Only Managers can modify activity-to-category mappings.',
      };
    }

    const allowedSet = new Set<string>(PROJECT_CATEGORIES);
    const cleanedRules: Record<string, ProjectCategory | 'Unmapped'> = {};
    for (const [rawKey, rawVal] of Object.entries(params.rules || {})) {
      const k = normalizeActivityKey(rawKey);
      const valStr = String(rawVal || '').trim();
      const matched = Array.from(allowedSet).find((c) => c.toLowerCase() === valStr.toLowerCase());
      if (matched) {
        cleanedRules[k] = matched as ProjectCategory;
      } else if (valStr.toLowerCase() === 'unmapped' && getBuiltinCategoryMapping(rawKey)) {
        cleanedRules[k] = 'Unmapped';
      }
    }

    const supabaseAdmin = getSupabaseAdmin();
    const { error } = await supabaseAdmin.from('activity_logs').insert({
      user_id: caller.id,
      action: ACTIVITY_MAPPING_ACTION,
      details: {
        rules: cleanedRules,
        updatedByName: caller.name,
        updatedAt: new Date().toISOString(),
      },
    });

    if (error) throw error;
    return { success: true, rules: cleanedRules };
  } catch (err: unknown) {
    console.error('Error saving activity mappings:', err);
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to save activity mapping.',
    };
  }
}
