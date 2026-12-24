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
