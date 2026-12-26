'use server';

import { createClient } from '@supabase/supabase-js';
import { Pool } from 'pg';

export async function getAllProjectCodes() {
  try {
    const supabaseAdmin = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    const { data, error } = await supabaseAdmin
      .from('projects')
      .select('project_code')
      .eq('status', 'active')
      .order('project_code', { ascending: true });

    if (error) {
      console.error('Error fetching all project codes:', error);
      return { success: false, codes: [] };
    }

    const codes = data.map((p: any) => p.project_code).filter(Boolean);
    const uniqueCodes = Array.from(new Set(codes)) as string[];

    return { success: true, codes: uniqueCodes };
  } catch (err: any) {
    console.error('Unexpected error fetching all project codes:', err);
    return { success: false, codes: [] };
  }
}

export async function replacePunchPoints(projectId: string, inserts: any[]) {
  try {
    const supabaseAdmin = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    // 1. Delete existing
    const { error: delError, data: deletedData } = await supabaseAdmin
      .from('punch_points')
      .delete()
      .eq('project_id', projectId)
      .select('id');

    if (delError) throw delError;

    // 2. Insert new
    if (inserts.length > 0) {
      const { error: insError } = await supabaseAdmin
        .from('punch_points')
        .insert(inserts);
      
      if (insError) throw insError;
    }

    return { success: true, deletedCount: deletedData?.length || 0 };
  } catch (err: any) {
    console.error('Error replacing punch points:', err);
    return { success: false, error: err.message };
  }
}

export async function renameProjectLine(projectId: string, oldLineName: string, newLineName: string) {
  try {
    const supabaseAdmin = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    const { data: stages, error: fetchError } = await supabaseAdmin
      .from('project_stages')
      .select('id, stage_name')
      .eq('project_id', projectId);

    if (fetchError) throw fetchError;

    const oldStages = (stages || []).filter(s => {
      if (s.stage_name === 'Project Kickoff Meeting') return false;
      let currentLineName = 'Main Line';
      if (s.stage_name.includes(' - ')) {
        currentLineName = s.stage_name.split(' - ')[0];
      }
      return currentLineName === oldLineName;
    });

    const updatePromises = oldStages.map(stage => {
      let stageType = stage.stage_name;
      if (stage.stage_name.includes(' - ')) {
        stageType = stage.stage_name.split(' - ').slice(1).join(' - ');
      }
      
      let newStageName = stageType;
      if (newLineName !== 'Main Line') {
        newStageName = `${newLineName} - ${stageType}`;
      }

      return supabaseAdmin
        .from('project_stages')
        .update({ stage_name: newStageName })
        .eq('id', stage.id);
    });

    const results = await Promise.all(updatePromises);
    const failedUpdate = results.find(r => r.error);
    if (failedUpdate) throw failedUpdate.error;

    return { success: true };
  } catch (err: any) {
    console.error('Error renaming line:', err);
    return { success: false, error: err.message };
  }
}

export async function addProjectLine(projectId: string, stagesToInsert: any[]) {
  try {
    const supabaseAdmin = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    const { data, error } = await supabaseAdmin
      .from('project_stages')
      .insert(stagesToInsert)
      .select();

    if (error) throw error;

    return { success: true, data };
  } catch (err: any) {
    console.error('Error adding line:', err);
    return { success: false, error: err.message };
  }
}

export async function deleteProjectLine(projectId: string, lineToDelete: string) {
  try {
    const supabaseAdmin = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    const { data: stages, error: fetchError } = await supabaseAdmin
      .from('project_stages')
      .select('id, stage_name')
      .eq('project_id', projectId);

    if (fetchError) throw fetchError;

    const stagesToDelete = (stages || []).filter(s => {
      if (s.stage_name === 'Project Kickoff Meeting') return false;
      let currentLineName = 'Main Line';
      if (s.stage_name.includes(' - ')) {
        currentLineName = s.stage_name.split(' - ')[0];
      }
      return currentLineName === lineToDelete;
    });

    const stageIds = stagesToDelete.map(s => s.id);

    if (stageIds.length > 0) {
      const { error } = await supabaseAdmin
        .from('project_stages')
        .delete()
        .in('id', stageIds);
      if (error) throw error;
    }

    return { success: true, deletedIds: stageIds };
  } catch (err: any) {
    console.error('Error deleting line:', err);
    return { success: false, error: err.message };
  }
}

export interface ProjectManpowerCounts {
  success: boolean;
  inHouseManDays: number;
  inHouseEngineers: number;
  supplierManDays: number;
  supplierPersonnel: number;
  totalManDays: number;
  inHouseAvailable: boolean;
  supplierAvailable: boolean;
}

const globalForSupplierPool = globalThis as unknown as {
  __supplierAttendancePool?: Pool;
};

function getSupplierDbPool(): Pool | null {
  const connectionString = process.env.SUPPLIER_ATTENDANCE_DATABASE_URL;
  if (!connectionString) return null;

  if (!globalForSupplierPool.__supplierAttendancePool) {
    globalForSupplierPool.__supplierAttendancePool = new Pool({
      connectionString,
      ssl: { rejectUnauthorized: false },
      max: 3,
      idleTimeoutMillis: 10000,
      connectionTimeoutMillis: 8000,
    });
  }

  return globalForSupplierPool.__supplierAttendancePool;
}

async function fetchInHouseManpower(projectCode: string): Promise<{
  manDays: number;
  engineers: number;
  available: boolean;
}> {
  const normalizedCode = projectCode.trim().toLowerCase();
  if (!normalizedCode) {
    return { manDays: 0, engineers: 0, available: true };
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    return { manDays: 0, engineers: 0, available: false };
  }

  const supabaseAdmin = createClient(url, serviceKey);
  const escapedPattern = projectCode.trim().replace(/[\\%_]/g, (ch) => `\\${ch}`);
  const PAGE_SIZE = 1000;
  let from = 0;
  let manDays = 0;
  const engineerIds = new Set<string>();

  try {
    while (true) {
      const { data, error } = await supabaseAdmin
        .from('daily_work_reports')
        .select('user_id, project_code')
        .ilike('project_code', escapedPattern)
        .range(from, from + PAGE_SIZE - 1);

      if (error) throw error;
      if (!data || data.length === 0) break;

      for (const row of data) {
        if (row.project_code?.trim().toLowerCase() === normalizedCode) {
          manDays += 1;
          if (row.user_id) engineerIds.add(row.user_id);
        }
      }

      if (data.length < PAGE_SIZE) break;
      from += PAGE_SIZE;
    }

    return { manDays, engineers: engineerIds.size, available: true };
  } catch (err) {
    console.error('Error fetching in-house manpower counts:', err);
    return { manDays: 0, engineers: 0, available: false };
  }
}

async function fetchSupplierManpower(projectCode: string): Promise<{
  manDays: number;
  personnel: number;
  available: boolean;
}> {
  const trimmedCode = projectCode.trim();
  if (!trimmedCode) {
    return { manDays: 0, personnel: 0, available: true };
  }

  const pool = getSupplierDbPool();
  if (!pool) {
    return { manDays: 0, personnel: 0, available: false };
  }

  try {
    const result = await pool.query<{
      man_days: number;
      unique_personnel: number;
    }>(
      `
        SELECT
          COALESCE(SUM(CASE WHEN d."calculatedManDays" > 0 THEN d."calculatedManDays" ELSE 1 END), 0)::float8 AS man_days,
          COUNT(DISTINCT d."employeeId")::int AS unique_personnel
        FROM "DailyWorkReport" d
        INNER JOIN "Project" p ON p."id" = d."projectId"
        WHERE LOWER(BTRIM(p."projectCode")) = LOWER(BTRIM($1))
          AND d."approvalStatus" = 'Approved'
      `,
      [trimmedCode]
    );

    const row = result.rows[0];
    return {
      manDays: Number(row?.man_days || 0),
      personnel: Number(row?.unique_personnel || 0),
      available: true,
    };
  } catch (err) {
    console.error('Error fetching supplier attendance manpower counts:', err);
    return { manDays: 0, personnel: 0, available: false };
  }
}

/** Fetches combined In-House (Planner DWR) and Supplier Attendance (Approved DWR) manpower counts for a project code. */
export async function getProjectManpowerCounts(projectCode: string): Promise<ProjectManpowerCounts> {
  if (!projectCode || !projectCode.trim()) {
    return {
      success: true,
      inHouseManDays: 0,
      inHouseEngineers: 0,
      supplierManDays: 0,
      supplierPersonnel: 0,
      totalManDays: 0,
      inHouseAvailable: true,
      supplierAvailable: true,
    };
  }

  const [inHouse, supplier] = await Promise.all([
    fetchInHouseManpower(projectCode),
    fetchSupplierManpower(projectCode),
  ]);

  return {
    success: inHouse.available || supplier.available,
    inHouseManDays: inHouse.manDays,
    inHouseEngineers: inHouse.engineers,
    supplierManDays: supplier.manDays,
    supplierPersonnel: supplier.personnel,
    totalManDays: inHouse.manDays + supplier.manDays,
    inHouseAvailable: inHouse.available,
    supplierAvailable: supplier.available,
  };
}

const DEFAULT_PLC_ACTIVITY_TYPES = [
  'Cycle Time Support',
  'Inhouse Commissioning',
  'Offline Logic Development',
  'Onsite Commissioning',
  'Production Support',
  'Virtual Commissioning',
];

/** Fetches active PLC Activity Types from Supplier Attendance's ActivityType table, with safe fallback defaults. */
export async function getPlcActivityTypes(): Promise<{
  success: boolean;
  activityTypes: string[];
}> {
  const pool = getSupplierDbPool();
  if (!pool) {
    return { success: true, activityTypes: DEFAULT_PLC_ACTIVITY_TYPES };
  }

  try {
    const result = await pool.query<{ name: string }>(
      `
        SELECT name
        FROM "ActivityType"
        WHERE "isActive" = true
        ORDER BY name ASC
      `
    );

    const names = Array.from(
      new Set(result.rows.map((r) => r.name?.trim()).filter(Boolean) as string[])
    );

    return {
      success: true,
      activityTypes: names.length > 0 ? names : DEFAULT_PLC_ACTIVITY_TYPES,
    };
  } catch (err) {
    console.error('Error fetching PLC Activity Types from Supplier Attendance DB:', err);
    return { success: false, activityTypes: DEFAULT_PLC_ACTIVITY_TYPES };
  }
}

export interface ProjectInHouseManpowerPerson {
  userId: string;
  name: string;
  employeeCode: string;
  designation: string;
  role: string;
  manDays: number;
  activities: string[];
  lastDate: string;
}

export interface ProjectSupplierManpowerPerson {
  employeeDbId: string;
  name: string;
  employeeCode: string;
  supplierName: string;
  department: string;
  manDays: number;
  activities: string[];
  lastDate: string;
}

export interface ProjectManpowerEntry {
  id: string;
  date: string;
  source: 'WorkSync' | 'Supplier Attendance Portal';
  employeeType: 'In-House' | 'Supplier';
  employeeName: string;
  employeeCode: string;
  supplierOrDesignation: string;
  department: string;
  activityType: string;
  workDetails: string;
  manDays: number;
}

export interface ProjectManpowerDetailsPayload {
  success: boolean;
  error?: string;
  projectCode: string;
  inHouseAvailable: boolean;
  supplierAvailable: boolean;
  supplierError?: string;
  inHouseManDays: number;
  inHouseEngineersCount: number;
  supplierManDays: number;
  supplierPersonnelCount: number;
  supplierCompaniesCount: number;
  totalManDays: number;
  inHousePeople: ProjectInHouseManpowerPerson[];
  supplierPeople: ProjectSupplierManpowerPerson[];
  entries: ProjectManpowerEntry[];
}

const DWR_ACTIVITY_PREFIX_RE = /^\[Activity Type:\s*([^\]]+)\]\s*\n?/;

/**
 * Fetches full In-House (WorkSync daily_work_reports) and Approved Supplier (Supplier Attendance Portal)
 * person-wise summaries and date-wise work logs for a project code.
 */
export async function getProjectManpowerDetails(
  projectCode: string
): Promise<ProjectManpowerDetailsPayload> {
  const trimmedCode = (projectCode || '').trim();
  const normalizedCode = trimmedCode.toLowerCase();

  const emptyResult: ProjectManpowerDetailsPayload = {
    success: true,
    projectCode: trimmedCode,
    inHouseAvailable: true,
    supplierAvailable: true,
    inHouseManDays: 0,
    inHouseEngineersCount: 0,
    supplierManDays: 0,
    supplierPersonnelCount: 0,
    supplierCompaniesCount: 0,
    totalManDays: 0,
    inHousePeople: [],
    supplierPeople: [],
    entries: [],
  };

  if (!normalizedCode) return emptyResult;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    return {
      ...emptyResult,
      success: false,
      inHouseAvailable: false,
      error: 'Supabase credentials are not configured.',
    };
  }

  const supabaseAdmin = createClient(url, serviceKey);
  const escapedPattern = trimmedCode.replace(/[\\%_]/g, (ch) => `\\${ch}`);

  let inHouseAvailable = true;
  let supplierAvailable = true;
  let supplierError: string | undefined;

  const inHouseRows: Array<{
    id: string;
    user_id: string;
    report_date: string;
    project_code: string;
    activity_type?: string | null;
    work_details?: string | null;
  }> = [];

  const inHouseUsersMap = new Map<
    string,
    { name: string; employee_id: string | null; designation: string | null; role: string | null }
  >();

  const inHousePromise = (async () => {
    try {
      let from = 0;
      const PAGE_SIZE = 1000;
      while (true) {
        const { data, error } = await supabaseAdmin
          .from('daily_work_reports')
          .select('id, user_id, report_date, project_code, activity_type, work_details')
          .ilike('project_code', escapedPattern)
          .range(from, from + PAGE_SIZE - 1);
        if (error) throw error;
        if (!data || data.length === 0) break;

        for (const r of data) {
          if (r.project_code?.trim().toLowerCase() === normalizedCode) {
            inHouseRows.push(r);
          }
        }
        if (data.length < PAGE_SIZE) break;
        from += PAGE_SIZE;
      }

      const uniqueUserIds = Array.from(
        new Set(inHouseRows.map((r) => r.user_id).filter(Boolean))
      );
      if (uniqueUserIds.length > 0) {
        const { data: usersData, error: usersErr } = await supabaseAdmin
          .from('users')
          .select('id, name, employee_id, designation, role')
          .in('id', uniqueUserIds);
        if (usersErr) throw usersErr;
        for (const u of usersData || []) {
          inHouseUsersMap.set(u.id, {
            name: u.name || 'Unknown Engineer',
            employee_id: u.employee_id || null,
            designation: u.designation || null,
            role: u.role || null,
          });
        }
      }
    } catch (err) {
      inHouseAvailable = false;
      console.error('Error fetching in-house manpower details:', err);
    }
  })();

  interface SupplierRawRow {
    id: string;
    report_date: string;
    employee_db_id: string;
    employee_code: string;
    employee_name: string;
    supplier_name: string;
    department: string;
    activity_type: string;
    work_details: string;
    man_days: number;
  }

  let supplierRawRows: SupplierRawRow[] = [];
  const supplierPromise = (async () => {
    const pool = getSupplierDbPool();
    if (!pool) {
      supplierAvailable = false;
      supplierError = 'SUPPLIER_ATTENDANCE_DATABASE_URL is not configured.';
      return;
    }

    try {
      const result = await pool.query<SupplierRawRow>(
        `
          SELECT
            d."id",
            d."reportDate" AS report_date,
            COALESCE(d."employeeId", '') AS employee_db_id,
            COALESCE(se."employeeId", '') AS employee_code,
            COALESCE(se."fullName", 'Supplier Staff') AS employee_name,
            COALESCE(s."companyName", 'Supplier') AS supplier_name,
            COALESCE(d."department", '') AS department,
            COALESCE(d."activityType", '') AS activity_type,
            COALESCE(d."workDetails", '') AS work_details,
            COALESCE(CASE WHEN d."calculatedManDays" > 0 THEN d."calculatedManDays" ELSE 1 END, 1)::float8 AS man_days
          FROM "DailyWorkReport" d
          INNER JOIN "Project" p ON p."id" = d."projectId"
          LEFT JOIN "SupplierEmployee" se ON se."id" = d."employeeId"
          LEFT JOIN "Supplier" s ON s."id" = COALESCE(d."supplierId", se."supplierId")
          WHERE LOWER(BTRIM(p."projectCode")) = LOWER(BTRIM($1))
            AND d."approvalStatus" = 'Approved'
          ORDER BY d."reportDate" DESC, employee_name ASC
        `,
        [trimmedCode]
      );
      supplierRawRows = result.rows || [];
    } catch (err: unknown) {
      supplierAvailable = false;
      supplierError = err instanceof Error ? err.message : 'Unable to query Supplier Attendance DB.';
      console.error('Error fetching supplier manpower details:', err);
    }
  })();

  await Promise.all([inHousePromise, supplierPromise]);

  const entries: ProjectManpowerEntry[] = [];
  const inHousePersonAgg = new Map<
    string,
    ProjectInHouseManpowerPerson & { activitySet: Set<string> }
  >();
  let inHouseManDays = 0;

  // Deduplicate same user + same date within project for accurate <= 1 man-day per day
  const seenInHouseUserDate = new Set<string>();
  const sortedInHouse = [...inHouseRows].sort((a, b) =>
    String(b.report_date || '').localeCompare(String(a.report_date || ''))
  );

  for (const r of sortedInHouse) {
    const dateStr = String(r.report_date || '').slice(0, 10);
    if (!dateStr || !r.user_id) continue;
    const dedupKey = `${r.user_id}|${dateStr}`;
    if (seenInHouseUserDate.has(dedupKey)) continue;
    seenInHouseUserDate.add(dedupKey);

    const uInfo = inHouseUsersMap.get(r.user_id);
    const rawDetails = r.work_details || '';
    const match = rawDetails.match(DWR_ACTIVITY_PREFIX_RE);
    const colActivity = r.activity_type?.trim() || '';
    const prefixActivity = match ? match[1].trim() : '';
    const cleanDetails = (match ? rawDetails.slice(match[0].length) : rawDetails).trim();
    const activityType = colActivity || prefixActivity || '-';
    if (activityType.toLowerCase() === 'idle') continue;

    const manDays = 1;
    inHouseManDays += manDays;

    const empName = uInfo?.name || 'Unknown Engineer';
    const empCode = uInfo?.employee_id || '-';
    const designation =
      uInfo?.designation ||
      (uInfo?.role === 'team_leader' ? 'Team Leader' : 'Team Member');

    entries.push({
      id: `ws-${r.id}`,
      date: dateStr,
      source: 'WorkSync',
      employeeType: 'In-House',
      employeeName: empName,
      employeeCode: empCode,
      supplierOrDesignation: designation,
      department: 'In-House',
      activityType,
      workDetails: cleanDetails,
      manDays,
    });

    let p = inHousePersonAgg.get(r.user_id);
    if (!p) {
      p = {
        userId: r.user_id,
        name: empName,
        employeeCode: empCode,
        designation,
        role: uInfo?.role || 'team_member',
        manDays: 0,
        activities: [],
        lastDate: dateStr,
        activitySet: new Set(),
      };
      inHousePersonAgg.set(r.user_id, p);
    }
    p.manDays += manDays;
    if (activityType !== '-') p.activitySet.add(activityType);
    if (dateStr > p.lastDate) p.lastDate = dateStr;
  }

  const supplierPersonAgg = new Map<
    string,
    ProjectSupplierManpowerPerson & { activitySet: Set<string> }
  >();
  const supplierCompanies = new Set<string>();
  let supplierManDays = 0;

  for (const s of supplierRawRows) {
    const dateStr = String(s.report_date || '').slice(0, 10);
    if (!dateStr) continue;
    const act = (s.activity_type || '').trim() || '-';
    if (act.toLowerCase() === 'idle') continue;

    const md = Number(s.man_days || 1);
    const clampedMd = Math.min(1, md > 0 ? Number(md.toFixed(2)) : 1);
    supplierManDays = Number((supplierManDays + clampedMd).toFixed(2));
    if (s.supplier_name) supplierCompanies.add(s.supplier_name);

    entries.push({
      id: `sa-${s.id}`,
      date: dateStr,
      source: 'Supplier Attendance Portal',
      employeeType: 'Supplier',
      employeeName: s.employee_name || 'Supplier Staff',
      employeeCode: s.employee_code || '-',
      supplierOrDesignation: s.supplier_name || 'Supplier',
      department: s.department || '-',
      activityType: act,
      workDetails: (s.work_details || '').trim(),
      manDays: clampedMd,
    });

    const key = s.employee_db_id || `${s.employee_name}|${s.supplier_name}`;
    let sp = supplierPersonAgg.get(key);
    if (!sp) {
      sp = {
        employeeDbId: key,
        name: s.employee_name || 'Supplier Staff',
        employeeCode: s.employee_code || '-',
        supplierName: s.supplier_name || 'Supplier',
        department: s.department || '-',
        manDays: 0,
        activities: [],
        lastDate: dateStr,
        activitySet: new Set(),
      };
      supplierPersonAgg.set(key, sp);
    }
    sp.manDays = Number((sp.manDays + clampedMd).toFixed(2));
    if (act !== '-') sp.activitySet.add(act);
    if (dateStr > sp.lastDate) sp.lastDate = dateStr;
  }

  entries.sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    return a.employeeName.localeCompare(b.employeeName);
  });

  const inHousePeople: ProjectInHouseManpowerPerson[] = Array.from(inHousePersonAgg.values())
    .map(({ activitySet, ...rest }) => ({
      ...rest,
      activities: Array.from(activitySet).sort(),
    }))
    .sort((a, b) => b.manDays - a.manDays || a.name.localeCompare(b.name));

  const supplierPeople: ProjectSupplierManpowerPerson[] = Array.from(supplierPersonAgg.values())
    .map(({ activitySet, ...rest }) => ({
      ...rest,
      activities: Array.from(activitySet).sort(),
    }))
    .sort((a, b) => b.manDays - a.manDays || a.name.localeCompare(b.name));

  return {
    success: inHouseAvailable || supplierAvailable,
    projectCode: trimmedCode,
    inHouseAvailable,
    supplierAvailable,
    supplierError,
    inHouseManDays,
    inHouseEngineersCount: inHousePeople.length,
    supplierManDays,
    supplierPersonnelCount: supplierPeople.length,
    supplierCompaniesCount: supplierCompanies.size,
    totalManDays: Number((inHouseManDays + supplierManDays).toFixed(2)),
    inHousePeople,
    supplierPeople,
    entries,
  };
}
