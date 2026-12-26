'use client';

import React, { useMemo, useState } from 'react';
import useSWR from 'swr';
import {
  Activity,
  Building2,
  Calendar,
  Download,
  Loader2,
  RefreshCw,
  Search,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  getProjectManpowerDetails,
  type ProjectManpowerEntry,
} from '@/app/actions/projects';

export type ManpowerSourceFilter = 'all' | 'in-house' | 'supplier';

export function ProjectManpowerDetailsPanel({
  projectCode,
  projectName,
  initialSourceFilter = 'all',
}: {
  projectCode: string;
  projectName?: string;
  initialSourceFilter?: ManpowerSourceFilter;
}) {
  const [sourceFilter, setSourceFilter] = useState<ManpowerSourceFilter>(initialSourceFilter);
  const [supplierFilter, setSupplierFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const [exporting, setExporting] = useState<boolean>(false);

  // Update local source filter if parent Overview card clicked a different card
  React.useEffect(() => {
    setSourceFilter(initialSourceFilter);
    if (initialSourceFilter === 'in-house') setSupplierFilter('all');
  }, [initialSourceFilter]);

  const { data, error, isLoading, mutate } = useSWR(
    projectCode ? ['project-manpower-details', projectCode] : null,
    () => getProjectManpowerDetails(projectCode),
    { revalidateOnFocus: false, dedupingInterval: 10000 }
  );

  const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

  const supplierCompanies = useMemo(() => {
    if (!data?.supplierPeople) return [];
    return Array.from(
      new Set(data.supplierPeople.map((p) => p.supplierName).filter(Boolean))
    ).sort();
  }, [data]);

  const filteredEntries: ProjectManpowerEntry[] = useMemo(() => {
    if (!data?.entries) return [];
    const q = searchQuery.trim().toLowerCase();
    return data.entries.filter((entry) => {
      if (sourceFilter === 'in-house' && entry.employeeType !== 'In-House') return false;
      if (sourceFilter === 'supplier' && entry.employeeType !== 'Supplier') return false;
      if (
        supplierFilter !== 'all' &&
        (entry.employeeType !== 'Supplier' || entry.supplierOrDesignation !== supplierFilter)
      ) {
        return false;
      }
      if (dateFrom && entry.date < dateFrom) return false;
      if (dateTo && entry.date > dateTo) return false;
      if (
        q &&
        !entry.employeeName.toLowerCase().includes(q) &&
        !entry.employeeCode.toLowerCase().includes(q) &&
        !entry.activityType.toLowerCase().includes(q) &&
        !entry.supplierOrDesignation.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [data, sourceFilter, supplierFilter, dateFrom, dateTo, searchQuery]);

  const filteredEntriesManDays = useMemo(
    () => Number(filteredEntries.reduce((s, r) => s + r.manDays, 0).toFixed(2)),
    [filteredEntries]
  );

  const handleExportExcel = async () => {
    if (!data) return;
    setExporting(true);
    try {
      const XLSX = await import('xlsx');
      const wb = XLSX.utils.book_new();

      const addSheet = (name: string, rows: Record<string, string | number>[]) => {
        const safe = rows.length > 0 ? rows : [{ Info: 'No records' }];
        const ws = XLSX.utils.json_to_sheet(safe);
        ws['!cols'] = Object.keys(safe[0]).map((k) => ({ wch: Math.max(k.length + 4, 16) }));
        XLSX.utils.book_append_sheet(wb, ws, name.slice(0, 31));
      };

      addSheet('Manpower Summary', [
        {
          'Project Code': data.projectCode,
          'Project Name': projectName || '-',
          'In-House Man-days (WorkSync)': data.inHouseManDays,
          'In-House Engineers': data.inHouseEngineersCount,
          'Supplier Man-days (Supplier Portal)': data.supplierManDays,
          'Supplier Personnel': data.supplierPersonnelCount,
          'Supplier Companies': data.supplierCompaniesCount,
          'Total Manpower Man-days': data.totalManDays,
        },
      ]);

      addSheet(
        'In-House (WorkSync)',
        data.inHousePeople.map((p) => ({
          'Employee Name': p.name,
          'Employee ID': p.employeeCode,
          Designation: p.designation,
          'Man-days': p.manDays,
          'Activities Performed': p.activities.join(', ') || '-',
          'Last Worked Date': p.lastDate,
        }))
      );

      addSheet(
        'Supplier (Attendance Portal)',
        data.supplierPeople.map((p) => ({
          'Supplier Company': p.supplierName,
          'Staff Name': p.name,
          'Employee ID': p.employeeCode,
          Department: p.department,
          'Approved Man-days': p.manDays,
          'Activities Performed': p.activities.join(', ') || '-',
          'Last Worked Date': p.lastDate,
        }))
      );

      addSheet(
        'Date-Wise DWR Log',
        filteredEntries.map((r) => ({
          Date: r.date,
          Source: r.source,
          Type: r.employeeType,
          'Employee Name': r.employeeName,
          'Employee ID': r.employeeCode,
          'Supplier / Designation': r.supplierOrDesignation,
          Department: r.department,
          'Activity Type': r.activityType,
          'Work Details': r.workDetails || '-',
          'Man-days': r.manDays,
        }))
      );

      const safeCode = data.projectCode.replace(/[^a-zA-Z0-9_-]+/g, '_');
      XLSX.writeFile(wb, `Project_Manpower_${safeCode}.xlsx`);
    } finally {
      setExporting(false);
    }
  };

  if (isLoading) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-14 flex flex-col items-center justify-center gap-3 shadow-sm mt-4">
        <Loader2 className="w-8 h-8 text-amber-500 animate-spin" />
        <p className="text-xs font-bold uppercase tracking-widest text-slate-500">
          Loading WorkSync &amp; Supplier Attendance Manpower Details...
        </p>
      </div>
    );
  }

  if (error || !data?.success) {
    return (
      <div className="bg-white border border-red-200 rounded-2xl p-8 text-center shadow-sm mt-4">
        <p className="text-sm font-bold text-slate-900">Unable to Load Manpower Details</p>
        <p className="text-xs text-red-700 mt-1">
          {data?.error || error?.message || 'Unexpected error'}
        </p>
      </div>
    );
  }

  const showInHouse = sourceFilter === 'all' || sourceFilter === 'in-house';
  const showSupplier = sourceFilter === 'all' || sourceFilter === 'supplier';

  return (
    <div className="flex flex-col gap-5 mt-4 animate-fadeIn">
      {/* KPI Cards & Source Controls */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <button
          type="button"
          onClick={() => setSourceFilter('in-house')}
          className={`text-left bg-white border p-4 rounded-2xl flex items-center justify-between gap-3 shadow-sm transition-all ${
            sourceFilter === 'in-house'
              ? 'border-sky-400 ring-2 ring-sky-100'
              : 'border-sky-200 hover:border-sky-300'
          }`}
        >
          <div className="min-w-0">
            <span className="text-[10px] font-bold tracking-widest text-slate-500 block uppercase">
              In-House Manpower (WorkSync)
            </span>
            <span className="text-3xl font-black font-mono text-sky-700 block mt-0.5">
              {fmt(data.inHouseManDays)}
            </span>
            <span className="text-[11px] font-medium text-slate-500 block mt-0.5">
              {data.inHouseEngineersCount}{' '}
              {data.inHouseEngineersCount === 1 ? 'Engineer' : 'Engineers'} · WorkSync DWR
            </span>
          </div>
          <div className="w-11 h-11 rounded-xl border bg-sky-50 text-sky-600 border-sky-200 flex items-center justify-center shrink-0">
            <Users className="w-5 h-5" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => setSourceFilter('supplier')}
          className={`text-left bg-white border p-4 rounded-2xl flex items-center justify-between gap-3 shadow-sm transition-all ${
            sourceFilter === 'supplier'
              ? 'border-purple-400 ring-2 ring-purple-100'
              : 'border-amber-200 hover:border-amber-300'
          }`}
        >
          <div className="min-w-0">
            <span className="text-[10px] font-bold tracking-widest text-slate-500 block uppercase">
              Supplier Manpower (Supplier Portal)
            </span>
            <span className="text-3xl font-black font-mono text-amber-700 block mt-0.5">
              {data.supplierAvailable ? fmt(data.supplierManDays) : 'N/A'}
            </span>
            <span className="text-[11px] font-medium text-slate-500 block mt-0.5">
              {data.supplierAvailable
                ? `${data.supplierPersonnelCount} Staff · ${data.supplierCompaniesCount} ${
                    data.supplierCompaniesCount === 1 ? 'Supplier' : 'Suppliers'
                  }`
                : 'Supplier DB unavailable'}
            </span>
          </div>
          <div className="w-11 h-11 rounded-xl border bg-amber-50 text-amber-600 border-amber-200 flex items-center justify-center shrink-0">
            <UserCheck className="w-5 h-5" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => setSourceFilter('all')}
          className={`text-left bg-white border p-4 rounded-2xl flex items-center justify-between gap-3 shadow-sm transition-all ${
            sourceFilter === 'all'
              ? 'border-emerald-400 ring-2 ring-emerald-100'
              : 'border-emerald-200 hover:border-emerald-300'
          }`}
        >
          <div className="min-w-0">
            <span className="text-[10px] font-bold tracking-widest text-slate-500 block uppercase">
              Total Combined Manpower
            </span>
            <span className="text-3xl font-black font-mono text-emerald-700 block mt-0.5">
              {fmt(data.totalManDays)}
            </span>
            <span className="text-[11px] font-medium text-slate-500 block mt-0.5">
              In-House ({fmt(data.inHouseManDays)}) + Supplier ({fmt(data.supplierManDays)})
            </span>
          </div>
          <div className="w-11 h-11 rounded-xl border bg-emerald-50 text-emerald-600 border-emerald-200 flex items-center justify-center shrink-0">
            <Activity className="w-5 h-5" />
          </div>
        </button>
      </div>

      {/* Filter & Export Toolbar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200">
          {(
            [
              { id: 'all', label: `All (${fmt(data.totalManDays)})` },
              { id: 'in-house', label: `In-House · WorkSync (${fmt(data.inHouseManDays)})` },
              { id: 'supplier', label: `Supplier · Portal (${fmt(data.supplierManDays)})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setSourceFilter(tab.id);
                if (tab.id === 'in-house') setSupplierFilter('all');
              }}
              className={`px-3 py-1.5 rounded-lg text-xs transition ${
                sourceFilter === tab.id
                  ? 'bg-amber-500 text-slate-950 font-bold shadow-sm'
                  : 'font-semibold text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void mutate()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => void handleExportExcel()}
            disabled={exporting}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs shadow-sm transition disabled:opacity-50"
          >
            {exporting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
            Export Manpower Excel
          </button>
        </div>
      </div>

      {/* Person-Wise Breakdown Tables */}
      <div className={`grid grid-cols-1 ${showInHouse && showSupplier ? 'xl:grid-cols-2' : ''} gap-5`}>
        {showInHouse && (
          <div className="bg-white border border-sky-200 rounded-2xl shadow-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-sky-100 bg-sky-50/70 flex items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
                  <Users className="w-4 h-4 text-sky-700" />
                  In-House Manpower Details (From WorkSync)
                </h3>
                <p className="text-[11px] text-slate-600 mt-0.5">
                  {data.inHousePeople.length}{' '}
                  {data.inHousePeople.length === 1 ? 'engineer' : 'engineers'} ·{' '}
                  <strong className="font-mono">{fmt(data.inHouseManDays)}</strong> man-days
                </p>
              </div>
            </div>

            {data.inHousePeople.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No WorkSync Daily Work Reports found for project {data.projectCode}.
              </div>
            ) : (
              <div className="overflow-x-auto max-h-[340px] overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[10px] tracking-wider">
                    <tr>
                      <th className="px-4 py-2.5 font-bold">Engineer Name</th>
                      <th className="px-4 py-2.5 font-bold">ID</th>
                      <th className="px-4 py-2.5 font-bold">Designation</th>
                      <th className="px-4 py-2.5 font-bold">Activities</th>
                      <th className="px-4 py-2.5 font-bold">Last Worked</th>
                      <th className="px-4 py-2.5 font-bold text-right">Man-days</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.inHousePeople.map((p) => (
                      <tr
                        key={p.userId}
                        onClick={() => setSearchQuery(p.name)}
                        className="hover:bg-sky-50/40 cursor-pointer transition-colors"
                        title="Click to filter WorkSync DWR log below"
                      >
                        <td className="px-4 py-2.5 font-bold text-slate-900 whitespace-nowrap">
                          {p.name}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-slate-600 whitespace-nowrap">
                          {p.employeeCode}
                        </td>
                        <td className="px-4 py-2.5 text-slate-700 whitespace-nowrap">
                          {p.designation}
                        </td>
                        <td className="px-4 py-2.5 text-slate-600 max-w-[180px] truncate" title={p.activities.join(', ')}>
                          {p.activities.length > 0 ? p.activities.join(', ') : '-'}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-slate-600 whitespace-nowrap">
                          {p.lastDate}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono font-bold text-sky-700">
                          {fmt(p.manDays)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {showSupplier && (
          <div className="bg-white border border-amber-200 rounded-2xl shadow-sm overflow-hidden">
            <div className="px-5 py-3.5 border-b border-amber-100 bg-amber-50/70 flex items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-amber-700" />
                  Supplier Manpower Details (From Supplier Attendance Portal)
                </h3>
                <p className="text-[11px] text-slate-600 mt-0.5">
                  {data.supplierAvailable
                    ? `${data.supplierPeople.length} staff across ${data.supplierCompaniesCount} ${
                        data.supplierCompaniesCount === 1 ? 'supplier' : 'suppliers'
                      } · ${fmt(data.supplierManDays)} approved man-days`
                    : data.supplierError || 'Supplier Attendance database unavailable'}
                </p>
              </div>
            </div>

            {!data.supplierAvailable ? (
              <div className="p-8 text-center text-xs text-red-600">
                Could not connect to Supplier Attendance Portal database.
              </div>
            ) : data.supplierPeople.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No approved Supplier Attendance DWR records found for project {data.projectCode}.
              </div>
            ) : (
              <div className="overflow-x-auto max-h-[340px] overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[10px] tracking-wider">
                    <tr>
                      <th className="px-4 py-2.5 font-bold">Staff Name</th>
                      <th className="px-4 py-2.5 font-bold">ID</th>
                      <th className="px-4 py-2.5 font-bold">Supplier Company</th>
                      <th className="px-4 py-2.5 font-bold">Dept</th>
                      <th className="px-4 py-2.5 font-bold">Activities</th>
                      <th className="px-4 py-2.5 font-bold">Last Worked</th>
                      <th className="px-4 py-2.5 font-bold text-right">Man-days</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.supplierPeople.map((p) => (
                      <tr
                        key={p.employeeDbId}
                        onClick={() => setSearchQuery(p.name)}
                        className="hover:bg-amber-50/40 cursor-pointer transition-colors"
                        title="Click to filter Supplier DWR log below"
                      >
                        <td className="px-4 py-2.5 font-bold text-slate-900 whitespace-nowrap">
                          {p.name}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-slate-600 whitespace-nowrap">
                          {p.employeeCode}
                        </td>
                        <td className="px-4 py-2.5 font-semibold text-purple-800 whitespace-nowrap">
                          {p.supplierName}
                        </td>
                        <td className="px-4 py-2.5 text-slate-600 whitespace-nowrap">
                          {p.department}
                        </td>
                        <td className="px-4 py-2.5 text-slate-600 max-w-[160px] truncate" title={p.activities.join(', ')}>
                          {p.activities.length > 0 ? p.activities.join(', ') : '-'}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-slate-600 whitespace-nowrap">
                          {p.lastDate}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono font-bold text-amber-700">
                          {fmt(p.manDays)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Combined / Filterable Date-Wise DWR Log */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
              Date-Wise Manpower Attendance &amp; Work Log — {data.projectCode}
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {filteredEntries.length} matching records ·{' '}
              <strong className="font-mono text-slate-800">{fmt(filteredEntriesManDays)}</strong>{' '}
              man-days
            </p>
          </div>
          {(searchQuery || dateFrom || dateTo || supplierFilter !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setDateFrom('');
                setDateTo('');
                setSupplierFilter('all');
              }}
              className="text-xs font-semibold text-amber-700 hover:underline"
            >
              Clear Filters
            </button>
          )}
        </div>

        <div className="p-3.5 border-b border-slate-200 bg-white grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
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
              Supplier Company
            </label>
            <select
              value={supplierFilter}
              onChange={(e) => setSupplierFilter(e.target.value)}
              disabled={sourceFilter === 'in-house'}
              className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs font-semibold text-slate-900 disabled:opacity-50"
            >
              <option value="all">All Suppliers ({supplierCompanies.length})</option>
              {supplierCompanies.map((sc) => (
                <option key={sc} value={sc}>
                  {sc}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              Search Employee / Activity
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Name, ID, supplier, activity..."
                className="w-full pl-8 pr-2 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-900"
              />
            </div>
          </div>
        </div>

        {filteredEntries.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">
            No manpower work entries match the active filters.
          </div>
        ) : (
          <div className="overflow-x-auto max-h-[460px] overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[10px] tracking-wider">
                <tr>
                  <th className="px-4 py-2.5 font-bold">Date</th>
                  <th className="px-4 py-2.5 font-bold">Source</th>
                  <th className="px-4 py-2.5 font-bold">Name</th>
                  <th className="px-4 py-2.5 font-bold">ID</th>
                  <th className="px-4 py-2.5 font-bold">Company / Role</th>
                  <th className="px-4 py-2.5 font-bold">Activity Type</th>
                  <th className="px-4 py-2.5 font-bold">Work Details</th>
                  <th className="px-4 py-2.5 font-bold text-right">Man-days</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredEntries.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/80">
                    <td className="px-4 py-2 font-mono font-semibold text-slate-800 whitespace-nowrap">
                      {row.date}
                    </td>
                    <td className="px-4 py-2 whitespace-nowrap">
                      <span
                        className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                          row.employeeType === 'In-House'
                            ? 'bg-sky-50 text-sky-700 border-sky-200'
                            : 'bg-purple-50 text-purple-700 border-purple-200'
                        }`}
                      >
                        {row.source}
                      </span>
                    </td>
                    <td className="px-4 py-2 font-bold text-slate-900 whitespace-nowrap">
                      {row.employeeName}
                    </td>
                    <td className="px-4 py-2 font-mono text-slate-600 whitespace-nowrap">
                      {row.employeeCode}
                    </td>
                    <td className="px-4 py-2 text-slate-700 whitespace-nowrap">
                      {row.supplierOrDesignation}
                    </td>
                    <td className="px-4 py-2 font-medium text-slate-800 whitespace-nowrap">
                      {row.activityType}
                    </td>
                    <td className="px-4 py-2 text-slate-600 max-w-xs truncate" title={row.workDetails}>
                      {row.workDetails || '-'}
                    </td>
                    <td className="px-4 py-2 text-right font-mono font-bold text-slate-900">
                      {fmt(row.manDays)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
