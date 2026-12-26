import type {
  DayBreakdownRow,
  DepartmentUtilizationSummary,
  EmployeeUtilizationSummary,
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
}) {
  const {
    periodLabel,
    departmentSummary,
    teamLeaders,
    employees,
    includeDepartmentSheet,
    filterSuffix,
    mode = 'full',
  } = params;
  const safePeriod = periodLabel.replace(/\s+/g, '_');

  const sheets: Array<{ name: string; rows: Record<string, string | number>[] }> = [];

  if ((mode === 'full' && includeDepartmentSheet) || mode === 'department') {
    sheets.push({
      name: 'Department Summary',
      rows: [
        {
          Period: periodLabel,
          'Total Employees': departmentSummary.totalEmployees,
          'Total Calendar Working Days': departmentSummary.calendarWorkingDays,
          'Approved Leave Days': departmentSummary.leaveDays,
          'Company Holidays': departmentSummary.holidayDays,
          'Training Period Days': departmentSummary.trainingDays,
          'Total Eligible Man-days': departmentSummary.totalEligibleDays,
          'Total Productive Man-days': departmentSummary.totalProductiveDays,
          'Total Idle Man-days': departmentSummary.totalIdleDays,
          'Pending DWR Days': departmentSummary.totalPendingDays,
          'Rejected DWR Days': departmentSummary.totalRejectedDays,
          'DWR Missing Man-days': departmentSummary.totalMissingDays,
          'Overall Utilization %': formatPctText(departmentSummary.utilizationPct),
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
        'Team Members': tl.memberCount,
        'Total Eligible Man-days': tl.eligibleDays,
        'Productive DWR Man-days': tl.productiveDays,
        'Idle Man-days': tl.idleDays,
        'Leave Days': tl.leaveDays,
        'Holiday Days': tl.holidayDays,
        'Training Days': tl.trainingDays,
        'DWR Missing Man-days': tl.missingDays,
        'Monthly Utilization %': formatPctText(tl.utilizationPct),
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
        'Team Leader': emp.teamLeaderName,
        Designation: emp.designation,
        'Calendar Working Days': emp.calendarWorkingDays,
        'Approved Leave': emp.leaveDays,
        Holidays: emp.holidayDays,
        Training: emp.trainingDays,
        'Eligible Days': emp.eligibleDays,
        'Productive Days': emp.productiveDays,
        'Idle Days': emp.idleDays,
        'Pending DWR': emp.pendingDays,
        'Rejected DWR': emp.rejectedDays,
        'DWR Missing': emp.missingDays,
        'Utilization %': formatPctText(emp.utilizationPct),
      })),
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
      : 'Team_Utilization';
  await writeSheetsToXlsx(`${prefix}_${safePeriod}${suffix}.xlsx`, sheets);
}

export async function exportEmployeeDetailWorkbook(params: {
  periodLabel: string;
  summary: EmployeeUtilizationSummary;
  breakdown: DayBreakdownRow[];
}) {
  const { periodLabel, summary, breakdown } = params;
  const safePeriod = periodLabel.replace(/\s+/g, '_');
  const safeEmpName = summary.employeeName.replace(/[^a-zA-Z0-9_-]+/g, '_');

  const summaryRows: Record<string, string | number>[] = [
    { Particular: 'Employee Name', Value: summary.employeeName },
    { Particular: 'Employee ID', Value: summary.employeeCode },
    { Particular: 'Team Leader', Value: summary.teamLeaderName },
    { Particular: 'Designation', Value: summary.designation },
    { Particular: 'Selected Period', Value: periodLabel },
    { Particular: 'Total Calendar Working Days', Value: summary.calendarWorkingDays },
    { Particular: 'Approved Leave Days', Value: summary.leaveDays },
    { Particular: 'Company Holidays', Value: summary.holidayDays },
    { Particular: 'Training Period Days', Value: summary.trainingDays },
    { Particular: 'Total Eligible Working Days', Value: summary.eligibleDays },
    { Particular: 'Productive DWR Days', Value: summary.productiveDays },
    { Particular: 'Idle DWR Days', Value: summary.idleDays },
    { Particular: 'Pending DWR Days', Value: summary.pendingDays },
    { Particular: 'Rejected DWR Days', Value: summary.rejectedDays },
    { Particular: 'DWR Not Filled Days', Value: summary.missingDays },
    { Particular: 'Final Monthly Utilization %', Value: formatPctText(summary.utilizationPct) },
  ];

  const dateWiseRows: Record<string, string | number>[] = breakdown.map((row) => ({
    Date: row.date,
    Day: row.day,
    'DWR Status': row.dwrStatus,
    'Project Code': row.projectCode,
    'Work Type': row.workType,
    'Utilization Status': row.utilizationStatus,
    'Work Details': row.workDetails || '-',
  }));

  await writeSheetsToXlsx(`Employee_Utilization_${safeEmpName}_${safePeriod}.xlsx`, [
    { name: 'Summary', rows: summaryRows },
    { name: 'Date-Wise Breakdown', rows: dateWiseRows },
  ]);
}
