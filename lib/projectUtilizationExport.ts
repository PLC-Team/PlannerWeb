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
    'Planned Man-days(Inhouse)': p.plannedInHouse,
    'Planned Man-days(Supplier)': p.plannedSupplier,
    'Total Planned Man-days': p.plannedManDays,
    'Utilized Man-days(Inhouse)': p.internalManDays,
    'Utilized Man-days(Supplier)': p.supplierManDays,
    'Total Utilized Man-days': p.actualManDays,
    'Unmapped Man-days': p.unmappedManDays,
    Balance: p.balanceManDays,
    Utilization: formatPctText(p.utilizationPct),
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
    Category: c.category === 'Unmapped' ? 'Other Category' : c.category,
    'Planned Man-days(Inhouse)': c.plannedInHouse === null ? 'N/A' : c.plannedInHouse,
    'Planned Man-days(Supplier)': c.plannedSupplier === null ? 'N/A' : c.plannedSupplier,
    'Total Planned Man-days': c.plannedManDays === null ? 'N/A' : c.plannedManDays,
    'Utilized Man-days(Inhouse)': c.internalManDays,
    'Utilized Man-days(Supplier)': c.supplierManDays,
    'Total Utilized Man-days': c.actualManDays,
    Balance: c.balanceManDays === null ? 'N/A' : c.balanceManDays,
    Utilization: formatPctText(c.utilizationPct),
  }));

  catSheetRows.push({
    Category: 'Total',
    'Planned Man-days(Inhouse)': project.plannedInHouse,
    'Planned Man-days(Supplier)': project.plannedSupplier,
    'Total Planned Man-days': project.plannedManDays,
    'Utilized Man-days(Inhouse)': project.internalManDays,
    'Utilized Man-days(Supplier)': project.supplierManDays,
    'Total Utilized Man-days': project.actualManDays,
    Balance: project.balanceManDays,
    Utilization: formatPctText(project.utilizationPct),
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
