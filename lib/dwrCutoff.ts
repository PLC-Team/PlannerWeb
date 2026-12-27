import { getIstNowParts } from './utilization';

export const GENERAL_NO_TIME_OPTIONS = ['Leave', 'Holiday', 'Week-Off', 'Idle'] as const;
export const GENERAL_NO_DETAILS_OPTIONS = ['Leave', 'Holiday', 'Week-Off'] as const;
export const GENERAL_WORK_REPORT_OPTIONS = ['Leave', 'Holiday', 'Week-Off', 'Idle', 'Training'] as const;

export const isProjectCodeSelection = (code: string): boolean =>
  Boolean(code) &&
  !GENERAL_WORK_REPORT_OPTIONS.includes(code as (typeof GENERAL_WORK_REPORT_OPTIONS)[number]);

export const ACTIVITY_PREFIX_REGEX = /^\[Activity Type:\s*([^\]]+)\]\s*\n?/;

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

const SHORT_MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

/** Extracts Activity Type and clean Work Details from a Planner DWR row (handles column or prefix fallback). */
export function extractActivityAndDetails(report: {
  activity_type?: string | null;
  work_details?: string | null;
}): { activityType: string; workDetails: string } {
  const rawDetails = report.work_details || '';
  if (report.activity_type) {
    return {
      activityType: report.activity_type,
      workDetails: rawDetails.replace(ACTIVITY_PREFIX_REGEX, ''),
    };
  }
  const match = rawDetails.match(ACTIVITY_PREFIX_REGEX);
  if (match) {
    return {
      activityType: match[1].trim(),
      workDetails: rawDetails.slice(match[0].length),
    };
  }
  return {
    activityType: '',
    workDetails: rawDetails,
  };
}

/** Formats 1-based year, month, day components as strict YYYY-MM-DD. */
export function formatYmd(year: number, monthOneBased: number, day: number): string {
  return `${year}-${String(monthOneBased).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** Parses and validates a strict YYYY-MM-DD calendar date (returns null for invalid dates like 2026-02-30). */
export function parseYmd(dateStr: string): { year: number; month: number; day: number } | null {
  const trimmed = String(dateStr || '').trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return null;
  const [yStr, mStr, dStr] = trimmed.split('-');
  const year = parseInt(yStr, 10);
  const month = parseInt(mStr, 10);
  const day = parseInt(dStr, 10);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

/** Returns the last calendar day (YYYY-MM-DD) for a given 1-based year & month. */
export function getMonthEndDateStr(year: number, monthOneBased: number): string {
  const lastDay = new Date(Date.UTC(year, monthOneBased, 0)).getUTCDate();
  return formatYmd(year, monthOneBased, lastDay);
}

/** Returns human-readable month-end label (e.g. "31 Dec 2026") for 1-based month. */
export function getDwrMonthDeadlineLabel(year: number, monthOneBased: number): string {
  const lastDay = new Date(Date.UTC(year, monthOneBased, 0)).getUTCDate();
  return `${String(lastDay).padStart(2, '0')} ${SHORT_MONTH_NAMES[monthOneBased - 1]} ${year}`;
}

/** Returns human-readable first day of the following month (e.g. "01 Jan 2027") for 1-based month. */
export function getDwrNextMonthStartLabel(year: number, monthOneBased: number): string {
  const nextMonth = monthOneBased === 12 ? 1 : monthOneBased + 1;
  const nextYear = monthOneBased === 12 ? year + 1 : year;
  return `01 ${SHORT_MONTH_NAMES[nextMonth - 1]} ${nextYear}`;
}

/** Returns true when current IST calendar date has passed the last calendar day of the target YYYY-MM-DD month. */
export function isDwrMonthClosed(reportDateStr: string, referenceDate: Date = new Date()): boolean {
  const parsed = parseYmd(reportDateStr);
  if (!parsed) return false;
  const monthEndStr = getMonthEndDateStr(parsed.year, parsed.month);
  const { todayStr } = getIstNowParts(referenceDate);
  return todayStr > monthEndStr;
}

/** Convenience helper for 0-based JS Date month numbers used by calendar views. */
export function isCalendarMonthClosed(
  year: number,
  monthZeroBased: number,
  referenceDate: Date = new Date()
): boolean {
  const monthEndStr = getMonthEndDateStr(year, monthZeroBased + 1);
  const { todayStr } = getIstNowParts(referenceDate);
  return todayStr > monthEndStr;
}

/** Builds a clear user-facing explanation when a DWR month has passed its calendar month-end cutoff. */
export function getDwrMonthClosedMessage(reportDateStr: string): string {
  const parsed = parseYmd(reportDateStr);
  if (!parsed) {
    return 'DWR submission window for this month has closed.';
  }
  const monthName = MONTH_NAMES[parsed.month - 1];
  const deadline = getDwrMonthDeadlineLabel(parsed.year, parsed.month);
  const lockedFrom = getDwrNextMonthStartLabel(parsed.year, parsed.month);
  return `DWR submission and modification for ${monthName} ${parsed.year} closed after ${deadline}. Since ${lockedFrom} has begun, pending or existing ${monthName} ${parsed.year} reports can no longer be submitted or modified.`;
}

export type DwrWindowValidationResult =
  | {
      allowed: true;
      reportDate: string;
      monthEndDateStr: string;
      todayStr: string;
    }
  | {
      allowed: false;
      reason: 'invalid_date' | 'month_closed' | 'future_date' | 'before_cutoff_time';
      message: string;
      monthEndDateStr?: string;
      todayStr: string;
    };

/**
 * Validates whether a DWR for `reportDateStr` can be submitted or modified at `referenceDate` (IST calendar).
 * Enforces: (1) month-end cutoff for all roles, (2) no future dates, (3) current-day 5:00 PM IST threshold.
 */
export function validateDwrSubmissionWindow(
  reportDateStr: string,
  referenceDate: Date = new Date()
): DwrWindowValidationResult {
  const { todayStr, hour } = getIstNowParts(referenceDate);
  const parsed = parseYmd(reportDateStr);
  if (!parsed) {
    return {
      allowed: false,
      reason: 'invalid_date',
      message: 'Invalid report date format. Expected YYYY-MM-DD.',
      todayStr,
    };
  }

  const normalizedDate = formatYmd(parsed.year, parsed.month, parsed.day);
  const monthEndDateStr = getMonthEndDateStr(parsed.year, parsed.month);

  if (todayStr > monthEndDateStr) {
    return {
      allowed: false,
      reason: 'month_closed',
      message: getDwrMonthClosedMessage(normalizedDate),
      monthEndDateStr,
      todayStr,
    };
  }

  if (normalizedDate > todayStr) {
    return {
      allowed: false,
      reason: 'future_date',
      message: 'You cannot submit or fill a work report for a future date.',
      monthEndDateStr,
      todayStr,
    };
  }

  if (normalizedDate === todayStr && hour < 17) {
    return {
      allowed: false,
      reason: 'before_cutoff_time',
      message: 'You cannot submit or fill the work report for the current day before 5:00 PM.',
      monthEndDateStr,
      todayStr,
    };
  }

  return {
    allowed: true,
    reportDate: normalizedDate,
    monthEndDateStr,
    todayStr,
  };
}
