import type {
  ActualManDayDetailRow,
  CategoryUtilizationRow,
  ProjectUtilizationSummary,
} from './projectUtilization';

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
    const safeRows =
      sheet.rows.length > 0 ? sheet.rows : [{ Info: 'No records match the selected filters' }];
    const ws = XLSX.utils.json_to_sheet(safeRows);
    ws['!cols'] = Object.keys(safeRows[0]).map((key) => ({
      wch: Math.max(key.length + 4, 16),
    }));
    XLSX.utils.book_append_sheet(wb, ws, sanitizeSheetName(sheet.name));
  }

  XLSX.writeFile(wb, filename);
}

export async function exportProjectSummaryWorkbook(params: {
  yearLabel: string;
  projects: ProjectUtilizationSummary[];
}) {
  const { yearLabel, projects } = params;
  const rows = projects.map((p) => ({
    'Project Code': p.projectCode,
    'Project Name': p.projectName,
    Customer: p.customerName,
    Status: p.status,
    'Planned Man-days': p.plannedManDays,
    'Actual Man-days (Total)': p.actualManDays,
    'Internal Man-days': p.internalManDays,
    'Supplier Man-days': p.supplierManDays,
    'Unmapped Man-days': p.unmappedManDays,
    'Balance Man-days': p.balanceManDays,
    'Utilization %': formatPctText(p.utilizationPct),
    'Over-Utilized': p.isOverUtilized ? 'YES' : 'NO',
  }));

  const safeYear = yearLabel.replace(/\s+/g, '_');
  await writeSheetsToXlsx(`Project_Manday_Summary_${safeYear}.xlsx`, [
    { name: 'Projects Summary', rows },
  ]);
}

export async function exportProjectDetailWorkbook(params: {
  yearLabel: string;
  project: ProjectUtilizationSummary;
  filteredRecords: ActualManDayDetailRow[];
}) {
  const { yearLabel, project, filteredRecords } = params;

  const categoryRows: CategoryUtilizationRow[] = [
    ...project.categories,
    ...(project.unmappedRow ? [project.unmappedRow] : []),
  ];

  const catSheetRows: Record<string, string | number>[] = categoryRows.map((c) => ({
    Category: c.category === 'Unmapped' ? 'Unmapped Activities' : c.category,
    'Planned Man-days': c.plannedManDays === null ? 'N/A' : c.plannedManDays,
    'Actual Man-days': c.actualManDays,
    'Internal Man-days': c.internalManDays,
    'Supplier Man-days': c.supplierManDays,
    'Balance Man-days': c.balanceManDays === null ? 'N/A' : c.balanceManDays,
    'Utilization %': formatPctText(c.utilizationPct),
  }));

  catSheetRows.push({
    Category: 'Total',
    'Planned Man-days': project.plannedManDays,
    'Actual Man-days': project.actualManDays,
    'Internal Man-days': project.internalManDays,
    'Supplier Man-days': project.supplierManDays,
    'Balance Man-days': project.balanceManDays,
    'Utilization %': formatPctText(project.utilizationPct),
  });

  const detailSheetRows = filteredRecords.map((r) => ({
    Date: r.date,
    'Employee Name': r.employeeName,
    'Employee ID': r.employeeId,
    'Employee Type': r.employeeType,
    Supplier: r.supplierName,
    Source: r.source,
    'Project Code': r.projectCode,
    Activity: r.activity,
    Category: r.category,
    'Man-days': r.manDays,
  }));

  const safeCode = project.projectCode.replace(/[^a-zA-Z0-9_-]+/g, '_');
  const safeYear = yearLabel.replace(/\s+/g, '_');
  await writeSheetsToXlsx(`Project_Utilization_${safeCode}_${safeYear}.xlsx`, [
    { name: 'Category Planned vs Actual', rows: catSheetRows },
    { name: 'Actual Man-day Details', rows: detailSheetRows },
  ]);
}
