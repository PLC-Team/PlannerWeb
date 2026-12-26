import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { Pool } from 'pg';

const globalForServerDb = globalThis as unknown as {
  __sharedSupabaseAdmin?: SupabaseClient;
  __sharedSupplierAttendancePool?: Pool;
};

/** Returns a reused Supabase service-role client to avoid repeated client initialization. */
export function getSupabaseAdminClient(): SupabaseClient {
  if (!globalForServerDb.__sharedSupabaseAdmin) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !serviceKey) {
      throw new Error('Supabase server credentials are not configured.');
    }
    globalForServerDb.__sharedSupabaseAdmin = createClient(url, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return globalForServerDb.__sharedSupabaseAdmin;
}

/** Returns a shared Postgres Pool to the Supplier Attendance database across all server actions. */
export function getSupplierDbPool(): Pool | null {
  const connectionString = process.env.SUPPLIER_ATTENDANCE_DATABASE_URL;
  if (!connectionString) return null;

  if (!globalForServerDb.__sharedSupplierAttendancePool) {
    globalForServerDb.__sharedSupplierAttendancePool = new Pool({
      connectionString,
      ssl: { rejectUnauthorized: false },
      max: 6,
      idleTimeoutMillis: 15000,
      connectionTimeoutMillis: 8000,
    });
  }
  return globalForServerDb.__sharedSupplierAttendancePool;
}

export interface SupabasePageResult<T> {
  data: T[] | null;
  error: { message: string } | null;
}

/**
 * Fetches paginated Supabase rows in parallel batches instead of sequential loops,
 * eliminating COUNT(*) scan overhead while handling tables above the 1,000-row cap.
 */
export async function fetchSupabaseAllPages<T>(
  fetchPage: (from: number, to: number) => PromiseLike<SupabasePageResult<T>>,
  pageSize = 1000,
  batchConcurrency = 6
): Promise<T[]> {
  const collected: T[] = [];
  let offset = 0;

  while (true) {
    const batch: PromiseLike<SupabasePageResult<T>>[] = [];
    for (let i = 0; i < batchConcurrency; i++) {
      const from = offset + i * pageSize;
      batch.push(fetchPage(from, from + pageSize - 1));
    }

    const results = await Promise.all(batch);
    let done = false;

    for (const res of results) {
      if (res.error) throw new Error(res.error.message);
      const rows = res.data || [];
      if (rows.length > 0) collected.push(...rows);
      if (rows.length < pageSize) {
        done = true;
        break;
      }
    }

    if (done) break;
    offset += batchConcurrency * pageSize;
  }

  return collected;
}
