'use server';

import { createClient as createServerSupabase } from '@/lib/supabase/server';
import { getSupabaseAdminClient } from '@/lib/serverDb';
import { getIstNowParts } from '@/lib/utilization';
import {
  ACTIVITY_PREFIX_REGEX,
  GENERAL_NO_DETAILS_OPTIONS,
  GENERAL_NO_TIME_OPTIONS,
  isProjectCodeSelection,
  validateDwrSubmissionWindow,
} from '@/lib/dwrCutoff';

export interface SaveDailyWorkReportInput {
  id?: string;
  reportDate: string;
  projectCode: string;
  activityType?: string;
  timeIn: string;
  timeOut: string;
  workDetails: string;
}

export interface DailyReportRow {
  id: string;
  user_id: string;
  report_date: string;
  project_code: string;
  activity_type?: string | null;
  time_in: string;
  time_out: string;
  work_details: string;
  created_at: string;
  updated_at?: string;
}

/**
 * Returns authoritative server time parts in Asia/Kolkata (IST) so UI cutoffs stay aligned
 * with the server clock even if a client device clock differs.
 */
export async function getDwrServerTimeIst(): Promise<{
  nowMs: number;
  todayStr: string;
  year: number;
  month: number;
  day: number;
  hour: number;
}> {
  const now = new Date();
  return {
    nowMs: now.getTime(),
    ...getIstNowParts(now),
  };
}

/**
 * Submits or updates the authenticated user's own Daily Work Report with strict server-side
 * month-end cutoff enforcement across all user roles and access levels.
 */
export async function saveDailyWorkReport(params: SaveDailyWorkReportInput): Promise<{
  success: boolean;
  report?: DailyReportRow;
  error?: string;
  reason?: string;
  serverNowMs?: number;
}> {
  try {
    const supabase = createServerSupabase();
    const {
      data: { user: authUser },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !authUser) {
      return { success: false, error: 'Unauthorized: Please sign in again to submit your DWR.' };
    }

    const serverNow = new Date();
    const serverNowMs = serverNow.getTime();

    // Validate requested target date against month-end cutoff unconditionally (no role bypass).
    const targetWindow = validateDwrSubmissionWindow(params.reportDate, serverNow);
    if (!targetWindow.allowed) {
      return {
        success: false,
        error: targetWindow.message,
        reason: targetWindow.reason,
        serverNowMs,
      };
    }

    const supabaseAdmin = getSupabaseAdminClient();
    const { data: userRow, error: userErr } = await supabaseAdmin
      .from('users')
      .select('id, role')
      .eq('id', authUser.id)
      .single();

    if (userErr || !userRow) {
      return { success: false, error: 'Unable to verify your user profile.' };
    }

    if (!['team_member', 'team_leader', 'manager'].includes(userRow.role)) {
      return { success: false, error: 'You do not have permission to submit Daily Work Reports.' };
    }

    const existingId = String(params.id || '').trim();
    if (existingId) {
      const { data: existingRow, error: existingErr } = await supabaseAdmin
        .from('daily_work_reports')
        .select('id, user_id, report_date')
        .eq('id', existingId)
        .single();

      if (existingErr || !existingRow) {
        return { success: false, error: 'Existing Daily Work Report record was not found.' };
      }

      if (existingRow.user_id !== authUser.id) {
        return { success: false, error: 'Forbidden: You can only modify your own Daily Work Report.' };
      }

      // Ensure an already-closed month's report cannot be altered even if reportDate is tampered with.
      const existingWindow = validateDwrSubmissionWindow(String(existingRow.report_date), serverNow);
      if (!existingWindow.allowed) {
        return {
          success: false,
          error: existingWindow.message,
          reason: existingWindow.reason,
          serverNowMs,
        };
      }
    }

    const projectCode = String(params.projectCode || '').trim();
    const isTimeExempt = GENERAL_NO_TIME_OPTIONS.includes(
      projectCode as (typeof GENERAL_NO_TIME_OPTIONS)[number]
    );
    const isWorkDetailsExempt = GENERAL_NO_DETAILS_OPTIONS.includes(
      projectCode as (typeof GENERAL_NO_DETAILS_OPTIONS)[number]
    );
    const isProjectCode = isProjectCodeSelection(projectCode);
    const cleanActivityType = isProjectCode ? String(params.activityType || '').trim() : '';
    const cleanWorkDetails = isWorkDetailsExempt
      ? 'N/A'
      : String(params.workDetails || '')
          .replace(ACTIVITY_PREFIX_REGEX, '')
          .trim();

    if (
      !projectCode ||
      (!isTimeExempt && (!params.timeIn || !params.timeOut)) ||
      (isProjectCode && !cleanActivityType) ||
      (!isWorkDetailsExempt && !cleanWorkDetails)
    ) {
      return { success: false, error: 'All applicable fields are mandatory.' };
    }

    const resolvedActivityType = isProjectCode ? cleanActivityType : null;
    const basePayload = {
      user_id: authUser.id,
      report_date: targetWindow.reportDate,
      project_code: projectCode,
      activity_type: resolvedActivityType,
      time_in: isTimeExempt ? '00:00' : String(params.timeIn).slice(0, 5),
      time_out: isTimeExempt ? '00:00' : String(params.timeOut).slice(0, 5),
      work_details: cleanWorkDetails,
      updated_at: serverNow.toISOString(),
    };

    const persistReport = async (rowPayload: Record<string, unknown>) => {
      if (existingId) {
        return supabaseAdmin
          .from('daily_work_reports')
          .update(rowPayload)
          .eq('id', existingId)
          .eq('user_id', authUser.id)
          .select()
          .single();
      }
      return supabaseAdmin
        .from('daily_work_reports')
        .insert(rowPayload)
        .select()
        .single();
    };

    let { data, error } = await persistReport(basePayload);

    // Graceful fallback if Supabase daily_work_reports table has not yet had activity_type column added
    if (error && (error.code === 'PGRST204' || error.code === '42703' || error.message?.includes('activity_type'))) {
      const { activity_type: _ignored, ...legacyPayload } = basePayload;
      const fallbackRes = await persistReport({
        ...legacyPayload,
        work_details: resolvedActivityType
          ? `[Activity Type: ${resolvedActivityType}]\n${cleanWorkDetails}`
          : cleanWorkDetails,
      });
      data = fallbackRes.data;
      error = fallbackRes.error;
    }

    if (error) {
      return {
        success: false,
        error: error.message || 'Failed to save Daily Work Report.',
        serverNowMs,
      };
    }

    return {
      success: true,
      report: data as DailyReportRow,
      serverNowMs,
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'An unexpected error occurred while saving the report.';
    return { success: false, error: message };
  }
}
