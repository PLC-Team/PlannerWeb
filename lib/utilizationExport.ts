import type {
  DayBreakdownRow,
  DepartmentUtilizationSummary,
  EmployeeUtilizationSummary,
  MonthlyTrendPoint,
  TeamLeaderUtilizationSummary,
} from './utilization';

const formatPctText = (pct: number | null): string =>
  pct === null ? 'N/A' : `${pct.toFixed(2)}%`;

const sanitizeSheetName = (name: string): string =>
  name.replace(/[\\/?*[\]:]/g, '_').slice(0, 31);

async function writeSheetsToXlsx(
  filename: string,
  sheets: Array<{ name: string; rows: Record<string, string | number>[] }>
) {
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();

  for (const sheet of sheets) {
    const safeRows = sheet.rows.length > 0 ? sheet.rows : [{ Info: 'No records match the current filters' }];
    const ws = XLSX.utils.json_to_sheet(safeRows);
    const cols = Object.keys(safeRows[0]).map((key) => ({
      wch: Math.max(key.length + 4, 16),
    }));
    ws['!cols'] = cols;
    XLSX.utils.book_append_sheet(wb, ws, sanitizeSheetName(sheet.name));
  }

  XLSX.writeFile(wb, filename);
}

export async function exportDepartmentWorkbook(params: {
  periodLabel: string;
  departmentSummary: DepartmentUtilizationSummary;
  teamLeaders: TeamLeaderUtilizationSummary[];
  employees: EmployeeUtilizationSummary[];
  includeDepartmentSheet: boolean;
  filterSuffix?: string;
  mode?: 'full' | 'department' | 'tl' | 'employee';
  isYearly?: boolean;
  monthlyTrend?: MonthlyTrendPoint[];
}) {
  const {
    periodLabel,
    departmentSummary,
    teamLeaders,
    employees,
    includeDepartmentSheet,
    filterSuffix,
    mode = 'full',
    isYearly = false,
    monthlyTrend = [],
  } = params;
  const safePeriod = periodLabel.replace(/\s+/g, '_');

  const sheets: Array<{ name: string; rows: Record<string, string | number>[] }> = [];

  if ((mode === 'full' && includeDepartmentSheet) || mode === 'department') {
    sheets.push({
      name: isYearly ? 'Yearly Department Summary' : 'Department Summary',
      rows: [
        {
          Period: periodLabel,
          'Total Employees (Incl. TL)': departmentSummary.totalEmployees,
          'Total Calendar Working Days': departmentSummary.calendarWorkingDays,
          'Approved Leave (Within Allowance)': departmentSummary.leaveDays,
          'Leave Beyond Allowance (Absence)': departmentSummary.excessLeaveDays,
          'Company Holidays': departmentSummary.holidayDays,
          'Training Period Days': departmentSummary.trainingDays,
          'Total Eligible Man-days': departmentSummary.totalEligibleDays,
          'Total Productive Man-days': departmentSummary.totalProductiveDays,
          'Total Idle Man-days': departmentSummary.totalIdleDays,
          'Pending DWR Days': departmentSummary.totalPendingDays,
          'Rejected DWR Days': departmentSummary.totalRejectedDays,
          'DWR Missing Man-days': departmentSummary.totalMissingDays,
          [isYearly ? 'Overall Yearly Efficiency %' : 'Overall Utilization %']: formatPctText(
            departmentSummary.utilizationPct
          ),
        },
      ],
    });
  }

  if (mode === 'full' || mode === 'tl') {
    sheets.push({
      name: 'Team Leader Utilization',
      rows: teamLeaders.map((tl) => ({
        Period: periodLabel,
        'Team Leader Name': tl.teamLeaderName,
        'Employee ID': tl.employeeCode,
        'Employees (Incl. TL)': tl.memberCount,
        'Total Eligible Man-days': tl.eligibleDays,
        'Productive DWR Man-days': tl.productiveDays,
        'Idle Man-days': tl.idleDays,
        'Leave Days (Excluded)': tl.leaveDays,
        'Leave Beyond Allowance': tl.excessLeaveDays,
        'Holiday Days': tl.holidayDays,
        'Training Days': tl.trainingDays,
        'DWR Missing Man-days': tl.missingDays,
        [isYearly ? 'Yearly Efficiency %' : 'Monthly Utilization %']: formatPctText(tl.utilizationPct),
      })),
    });
  }

  if (mode === 'full' || mode === 'employee') {
    sheets.push({
      name: 'Employee Utilization',
      rows: employees.map((emp) => ({
        Period: periodLabel,
        'Employee ID': emp.employeeCode,
        'Employee Name': emp.employeeName,
        Role: emp.role === 'team_leader' ? 'Team Leader' : 'Team Member',
        'Team Leader': emp.teamLeaderName,
        Designation: emp.designation,
        'Calendar Working Days': emp.calendarWorkingDays,
        'Approved Leave (Excluded)': emp.leaveDays,
        'Leave Beyond Allowance': emp.excessLeaveDays,
        Holidays: emp.holidayDays,
        Training: emp.trainingDays,
        'Eligible Days': emp.eligibleDays,
        'Productive Days': emp.productiveDays,
        'Idle Days': emp.idleDays,
        'Pending DWR': emp.pendingDays,
        'Rejected DWR': emp.rejectedDays,
        'DWR Missing': emp.missingDays,
        [isYearly ? 'Yearly Efficiency %' : 'Utilization %']: formatPctText(emp.utilizationPct),
      })),
    });
  }

  if (isYearly && monthlyTrend.length > 0 && (mode === 'full' || mode === 'department')) {
    sheets.push({
      name: 'Jan-Dec Monthly Trend',
      rows: monthlyTrend.map((pt) => {
        const row: Record<string, string | number> = {
          Month: pt.label,
          'Eligible Man-days': pt.eligibleDays,
          'Productive Man-days': pt.productiveDays,
          'Overall Efficiency %': formatPctText(pt.overallPct),
        };
        if (includeDepartmentSheet) {
          for (const tl of teamLeaders) {
            row[`${tl.teamLeaderName} %`] = formatPctText(pt.teams[tl.teamLeaderId]?.pct ?? null);
          }
        }
        return row;
      }),
    });
  }

  const suffix = filterSuffix ? `_${filterSuffix.replace(/\s+/g, '_')}` : '';
  const prefix =
    mode === 'tl'
      ? 'Team_Leader_Utilization'
      : mode === 'employee'
      ? 'Employee_Utilization_List'
      : mode === 'department'
      ? 'Department_Utilization'
      : isYearly
      ? 'Yearly_Team_Utilization'
      : 'Team_Utilization';
  await writeSheetsToXlsx(`${prefix}_${safePeriod}${suffix}.xlsx`, sheets);
}

export async function exportEmployeeDetailWorkbook(params: {
  periodLabel: string;
  summary: EmployeeUtilizationSummary;
  breakdown: DayBreakdownRow[];
  viewMode?: 'monthly' | 'yearly';
  yearlyMonths?: Array<{
    monthKey: string;
    label: string;
    year: number;
    month: number;
    summary: EmployeeUtilizationSummary;
  }>;
}) {
  const { periodLabel, summary, breakdown, viewMode = 'monthly', yearlyMonths = [] } = params;
  const safePeriod = periodLabel.replace(/\s+/g, '_');
  const safeEmpName = summary.employeeName.replace(/[^a-zA-Z0-9_-]+/g, '_');

  const summaryRows: Record<string, string | number>[] = [
    { Particular: 'Employee Name', Value: summary.employeeName },
    { Particular: 'Employee ID', Value: summary.employeeCode },
    { Particular: 'Role', Value: summary.role === 'team_leader' ? 'Team Leader' : 'Team Member' },
    { Particular: 'Team Leader', Value: summary.teamLeaderName },
    { Particular: 'Designation', Value: summary.designation },
    { Particular: 'Selected Period', Value: periodLabel },
    { Particular: 'Weekly Off Days (Sun + 2 Sat)', Value: summary.weekOffDays },
    { Particular: 'Total Calendar Working Days', Value: summary.calendarWorkingDays },
    { Particular: 'Approved Leave (Within Allowance)', Value: summary.leaveDays },
    { Particular: 'Leave Beyond Allowance (Absence)', Value: summary.excessLeaveDays },
    { Particular: 'Company Holidays (Excluded)', Value: summary.holidayDays },
    { Particular: 'Training Period Days', Value: summary.trainingDays },
    { Particular: 'Total Eligible Working Days', Value: summary.eligibleDays },
    { Particular: 'Productive DWR Days', Value: summary.productiveDays },
    { Particular: 'Idle DWR Days', Value: summary.idleDays },
    { Particular: 'Pending DWR Days', Value: summary.pendingDays },
    { Particular: 'Rejected DWR Days', Value: summary.rejectedDays },
    { Particular: 'DWR Not Filled Days', Value: summary.missingDays },
    {
      Particular: viewMode === 'yearly' ? 'Final Yearly Efficiency %' : 'Final Monthly Utilization %',
      Value: formatPctText(summary.utilizationPct),
    },
  ];

  const sheets: Array<{ name: string; rows: Record<string, string | number>[] }> = [
    { name: 'Summary', rows: summaryRows },
  ];

  if (viewMode === 'yearly' && yearlyMonths.length > 0) {
    sheets.push({
      name: 'Month-Wise Breakdown',
      rows: yearlyMonths.map((m) => ({
        Month: `${m.label} ${m.year}`,
        'Calendar Working Days': m.summary.calendarWorkingDays,
        'Approved Leave': m.summary.leaveDays,
        'Leave Beyond Allowance': m.summary.excessLeaveDays,
        Holidays: m.summary.holidayDays,
        Training: m.summary.trainingDays,
        'Eligible Days': m.summary.eligibleDays,
        'Productive Days': m.summary.productiveDays,
        'Idle Days': m.summary.idleDays,
        'Pending DWR': m.summary.pendingDays,
        'Rejected DWR': m.summary.rejectedDays,
        'DWR Missing': m.summary.missingDays,
        'Efficiency %': formatPctText(m.summary.utilizationPct),
      })),
    });
  } else {
    const dateWiseRows: Record<string, string | number>[] = breakdown.map((row) => ({
      Date: row.date,
      Day: row.day,
      'DWR Status': row.dwrStatus,
      'Project Code': row.projectCode,
      'Work Type': row.workType,
      'Utilization Status': row.utilizationStatus,
      'Work Details': row.workDetails || '-',
    }));
    sheets.push({ name: 'Date-Wise Breakdown', rows: dateWiseRows });
  }

  await writeSheetsToXlsx(`Employee_Utilization_${safeEmpName}_${safePeriod}.xlsx`, sheets);
}
