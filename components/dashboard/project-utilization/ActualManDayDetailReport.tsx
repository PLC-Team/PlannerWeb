'use client';

import React, { useMemo, useState } from 'react';
import { Calendar, Download, Filter, Loader2, Search, X } from 'lucide-react';
import {
  PROJECT_CATEGORIES,
  roundManDays,
  type ActualManDayDetailRow,
  type ProjectCategoryOrUnmapped,
  type ProjectUtilizationSummary,
} from '@/lib/projectUtilization';
import { exportProjectDetailWorkbook } from '@/lib/projectUtilizationExport';

export function ActualManDayDetailReport({
  yearLabel,
  project,
  records,
  suppliers,
  categoryFilter,
  onCategoryFilterChange,
  onClearCategoryFilter,
}: {
  yearLabel: string;
  project: ProjectUtilizationSummary;
  records: ActualManDayDetailRow[];
  suppliers: string[];
  categoryFilter: 'all' | ProjectCategoryOrUnmapped;
  onCategoryFilterChange: (cat: 'all' | ProjectCategoryOrUnmapped) => void;
  onClearCategoryFilter?: () => void;
}) {
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const [employeeType, setEmployeeType] = useState<'all' | 'Internal Employee' | 'Supplier Employee'>('all');
  const [supplierFilter, setSupplierFilter] = useState<string>('all');
  const [employeeSearch, setEmployeeSearch] = useState<string>('');
  const [exporting, setExporting] = useState<boolean>(false);

  const filteredRecords = useMemo(() => {
    const q = employeeSearch.trim().toLowerCase();
    return records.filter((r) => {
      if (categoryFilter !== 'all' && r.category !== categoryFilter) return false;
      if (dateFrom && r.date < dateFrom) return false;
      if (dateTo && r.date > dateTo) return false;
      if (employeeType !== 'all' && r.employeeType !== employeeType) return false;
      if (supplierFilter !== 'all') {
        if (r.employeeType !== 'Supplier Employee' || r.supplierName !== supplierFilter) {
          return false;
        }
      }
      if (
        q &&
        !r.employeeName.toLowerCase().includes(q) &&
        !r.employeeId.toLowerCase().includes(q) &&
        !r.activity.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [records, categoryFilter, dateFrom, dateTo, employeeType, supplierFilter, employeeSearch]);

  const filteredTotalManDays = useMemo(
    () => roundManDays(filteredRecords.reduce((s, r) => s + r.manDays, 0)),
    [filteredRecords]
  );

  const handleExport = async () => {
    setExporting(true);
    try {
      await exportProjectDetailWorkbook({
        yearLabel,
        project,
        filteredRecords,
      });
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2 flex-wrap">
            Actual Man-day Detailed Report — {project.projectCode}
            {categoryFilter !== 'all' && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-100 border border-amber-300 text-amber-900 text-xs font-bold normal-case">
                Category: {categoryFilter}
                {onClearCategoryFilter && (
                  <button
                    type="button"
                    onClick={onClearCategoryFilter}
                    className="hover:text-red-700"
                    title="Show all categories"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </span>
            )}
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Combined approved DWR consumption across Internal WorkSync and Supplier Attendance Portal ({filteredRecords.length} entries ·{' '}
            <strong className="font-mono text-slate-800">{filteredTotalManDays}</strong> man-days)
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleExport()}
          disabled={exporting}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs uppercase tracking-wider shadow-sm transition disabled:opacity-50"
        >
          {exporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
          Export Project Excel
        </button>
      </div>

      {/* Filters */}
      <div className="p-4 border-b border-slate-200 bg-white grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
        <div>
          <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
            Date From
          </label>
          <div className="relative">
            <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="w-full pl-8 pr-2 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-900"
            />
          </div>
        </div>

        <div>
          <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
            Date To
          </label>
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-900"
          />
        </div>

        <div>
          <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
            Category
          </label>
          <div className="relative">
            <Filter className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <select
              value={categoryFilter}
              onChange={(e) => onCategoryFilterChange(e.target.value as 'all' | ProjectCategoryOrUnmapped)}
              className="w-full pl-8 pr-2 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs font-semibold text-slate-900"
            >
              <option value="all">All Categories</option>
              {PROJECT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
              <option value="Unmapped">Unmapped</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
            Employee Type
          </label>
          <select
            value={employeeType}
            onChange={(e) => {
              const v = e.target.value as 'all' | 'Internal Employee' | 'Supplier Employee';
              setEmployeeType(v);
              if (v === 'Internal Employee') setSupplierFilter('all');
            }}
            className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs font-semibold text-slate-900"
          >
            <option value="all">All Employee Types</option>
            <option value="Internal Employee">Internal Employee</option>
            <option value="Supplier Employee">Supplier Employee</option>
          </select>
        </div>

        <div>
          <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
            Supplier Name
          </label>
          <select
            value={supplierFilter}
            onChange={(e) => setSupplierFilter(e.target.value)}
            disabled={employeeType === 'Internal Employee'}
            className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs font-semibold text-slate-900 disabled:opacity-50"
          >
            <option value="all">All Suppliers ({suppliers.length})</option>
            {suppliers.map((sup) => (
              <option key={sup} value={sup}>
                {sup}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
            Employee Name / ID
          </label>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={employeeSearch}
              onChange={(e) => setEmployeeSearch(e.target.value)}
              placeholder="Search employee..."
              className="w-full pl-8 pr-2 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-900"
            />
          </div>
        </div>
      </div>

      {/* Detailed Consumption Table */}
      {filteredRecords.length === 0 ? (
        <div className="py-12 text-center text-sm text-slate-500">
          No approved man-day records match the selected filters.
        </div>
      ) : (
        <div className="overflow-x-auto max-h-[520px] overflow-y-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 z-10">
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase tracking-wider text-[11px]">
                <th className="px-4 py-3 font-bold">Date</th>
                <th className="px-4 py-3 font-bold">Employee Name</th>
                <th className="px-4 py-3 font-bold">Employee ID</th>
                <th className="px-4 py-3 font-bold">Employee Type</th>
                <th className="px-4 py-3 font-bold">Source</th>
                <th className="px-4 py-3 font-bold">Project Code</th>
                <th className="px-4 py-3 font-bold">Activity</th>
                <th className="px-4 py-3 font-bold">Category</th>
                <th className="px-4 py-3 font-bold text-right">Man-days</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRecords.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50/80 transition-colors">
                  <td className="px-4 py-2.5 font-mono font-semibold text-slate-800 whitespace-nowrap">
                    {r.date}
                  </td>
                  <td className="px-4 py-2.5 font-bold text-slate-900 whitespace-nowrap">
                    {r.employeeName}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-slate-600 whitespace-nowrap">
                    {r.employeeId}
                  </td>
                  <td className="px-4 py-2.5 whitespace-nowrap">
                    <div className="flex flex-col">
                      <span
                        className={`inline-block w-fit px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                          r.employeeType === 'Internal Employee'
                            ? 'bg-sky-50 text-sky-700 border-sky-200'
                            : 'bg-purple-50 text-purple-700 border-purple-200'
                        }`}
                      >
                        {r.employeeType}
                      </span>
                      {r.employeeType === 'Supplier Employee' && r.supplierName && r.supplierName !== '-' && (
                        <span className="text-[10px] text-slate-500 mt-0.5 font-medium">
                          {r.supplierName}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-2.5 text-slate-700 whitespace-nowrap font-medium">
                    {r.source}
                  </td>
                  <td className="px-4 py-2.5 font-mono font-bold text-slate-800 whitespace-nowrap">
                    {r.projectCode}
                  </td>
                  <td className="px-4 py-2.5 text-slate-700 whitespace-nowrap">{r.activity}</td>
                  <td className="px-4 py-2.5 whitespace-nowrap">
                    <span
                      className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                        r.category === 'Unmapped'
                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                          : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      }`}
                    >
                      {r.category}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono font-bold text-slate-900">
                    {r.manDays}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
