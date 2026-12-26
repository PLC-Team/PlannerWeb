'use client';

import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import useSWR from 'swr';
import { useSearchParams } from 'next/navigation';
import useUser from '@/lib/hooks/useUser';
import {
  getProjectUtilizationWorkspace,
} from '@/app/actions/projectUtilization';
import {
  roundManDays,
  type ProjectCategoryOrUnmapped,
  type ProjectUtilizationSummary,
} from '@/lib/projectUtilization';
import { exportProjectSummaryWorkbook } from '@/lib/projectUtilizationExport';
import { UtilizationProgressBar, formatUtilizationPct } from '@/components/dashboard/utilization/UtilizationBadges';
import { ActualManDayDetailReport } from '@/components/dashboard/project-utilization/ActualManDayDetailReport';
import { ActivityMappingPanel } from '@/components/dashboard/project-utilization/ActivityMappingPanel';
import { ProjectManDayPlanningSection } from '@/components/dashboard/project-utilization/ProjectManDayPlanningSection';
import { ProjectManpowerDetailsPanel } from '@/components/dashboard/project-utilization/ProjectManpowerDetailsPanel';
import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  Calendar,
  ChevronRight,
  ClipboardList,
  Download,
  Folder,
  GitMerge,
  Layers,
  Loader2,
  RefreshCw,
  Search,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';

function ProjectUtilizationContent() {
  const { user } = useUser();
  const searchParams = useSearchParams();
  const initialProjectParam = searchParams.get('projectId') || '';

  const [selectedProjectId, setSelectedProjectId] = useState<string>(initialProjectParam);
  const [yearFilter, setYearFilter] = useState<number | 'all'>('all');
  const [projectSearch, setProjectSearch] = useState<string>('');
  const [detailCategoryFilter, setDetailCategoryFilter] = useState<'all' | ProjectCategoryOrUnmapped>('all');
  const [showMappingModal, setShowMappingModal] = useState<boolean>(false);
  const [showPlanEditor, setShowPlanEditor] = useState<boolean>(false);
  const [exportingSummary, setExportingSummary] = useState<boolean>(false);

  const detailSectionRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (initialProjectParam) {
      setSelectedProjectId(initialProjectParam);
    }
  }, [initialProjectParam]);

  const isAuthorized = Boolean(
    user && ['manager', 'team_leader', 'team_member', 'admin'].includes(user.role)
  );

  const {
    data: workspace,
    error: workspaceError,
    isLoading: workspaceLoading,
    mutate: reloadWorkspace,
  } = useSWR(
    user && isAuthorized
      ? ['project-manday-utilization', user.id, yearFilter, selectedProjectId]
      : null,
    () =>
      getProjectUtilizationWorkspace({
        yearFilter,
        projectId: selectedProjectId || undefined,
      }),
    { revalidateOnFocus: false, dedupingInterval: 10000 }
  );

  const allProjects = workspace?.projects || [];
  const availableYears = workspace?.availableYears || [2027, 2026, 2025];
  const selectedDetail = workspace?.selectedProject || null;
  const discoveredActivities = workspace?.discoveredActivities || [];
  const customRules = workspace?.customRules || {};
  const canEditMappings = Boolean(workspace?.canEditMappings);

  const filteredProjects: ProjectUtilizationSummary[] = useMemo(() => {
    const q = projectSearch.trim().toLowerCase();
    return allProjects.filter((p) => {
      if (!q) return true;
      return (
        p.projectCode.toLowerCase().includes(q) ||
        p.projectName.toLowerCase().includes(q) ||
        p.customerName.toLowerCase().includes(q)
      );
    });
  }, [allProjects, projectSearch]);

  const overallTotals = useMemo(() => {
    const planned = roundManDays(filteredProjects.reduce((s, p) => s + p.plannedManDays, 0));
    const actual = roundManDays(filteredProjects.reduce((s, p) => s + p.actualManDays, 0));
    const internal = roundManDays(filteredProjects.reduce((s, p) => s + p.internalManDays, 0));
    const supplier = roundManDays(filteredProjects.reduce((s, p) => s + p.supplierManDays, 0));
    const unmapped = roundManDays(filteredProjects.reduce((s, p) => s + p.unmappedManDays, 0));
    const balance = roundManDays(planned - actual);
    const pct = planned > 0 ? Number(((actual / planned) * 100).toFixed(2)) : null;
    const overUtilizedCount = filteredProjects.filter((p) => p.isOverUtilized).length;
    return { planned, actual, internal, supplier, unmapped, balance, pct, overUtilizedCount };
  }, [filteredProjects]);

  const unmappedActivityTypesCount = useMemo(
    () =>
      discoveredActivities.filter((a) => a.mappedCategory === 'Unmapped' && a.totalDwrCount > 0)
        .length,
    [discoveredActivities]
  );

  const yearLabel = yearFilter === 'all' ? 'All Years' : `Year ${yearFilter}`;

  const handleSelectProject = (projId: string) => {
    setSelectedProjectId(projId);
    setDetailCategoryFilter('all');
    setShowPlanEditor(false);
  };

  const handleCategoryClick = (cat: ProjectCategoryOrUnmapped) => {
    setDetailCategoryFilter(cat);
    setTimeout(() => {
      detailSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const handleExportSummary = async () => {
    setExportingSummary(true);
    try {
      await exportProjectSummaryWorkbook({
        yearLabel,
        projects: filteredProjects,
      });
    } finally {
      setExportingSummary(false);
    }
  };

  if (!user) return null;

  if (!isAuthorized) {
    return (
      <div className="max-w-xl mx-auto mt-16 bg-white border border-red-200 rounded-2xl p-8 text-center shadow-sm">
        <ShieldAlert className="w-10 h-10 text-red-600 mx-auto mb-3" />
        <h2 className="text-lg font-bold text-slate-900">Access Restricted</h2>
        <p className="text-xs text-slate-600 mt-1.5">
          Project Man-day Utilization reports follow your WorkSync project permissions.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5 max-w-7xl mx-auto pb-12 animated-fade">
      {/* Header & Global Controls */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm flex flex-col gap-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div>
            <div className="flex items-center gap-2 text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-1">
              <button
                type="button"
                onClick={() => handleSelectProject('')}
                className="hover:text-amber-700 transition-colors"
              >
                All Projects
              </button>
              {selectedDetail && (
                <>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                  <span className="text-amber-700 font-bold">
                    {selectedDetail.summary.projectCode} — {selectedDetail.summary.projectName}
                  </span>
                </>
              )}
            </div>

            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 font-heading flex items-center gap-2.5 flex-wrap">
              <span className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600 shrink-0">
                <Layers className="w-5 h-5" />
              </span>
              Project Man-day Utilization
              <span className="text-xs font-mono font-bold px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                {yearLabel}
              </span>
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setShowMappingModal(true)}
              disabled={workspaceLoading}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition ${
                unmappedActivityTypesCount > 0
                  ? 'bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100'
                  : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <GitMerge className="w-3.5 h-3.5 text-amber-600" />
              Activity Mapping
              {unmappedActivityTypesCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-amber-500 text-slate-950 font-mono text-[10px]">
                  {unmappedActivityTypesCount} Unmapped
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => void reloadWorkspace()}
              disabled={workspaceLoading}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 transition disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${workspaceLoading ? 'animate-spin' : ''}`} />
              Refresh
            </button>

            {!selectedDetail && (
              <button
                type="button"
                onClick={() => void handleExportSummary()}
                disabled={exportingSummary || workspaceLoading || filteredProjects.length === 0}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs uppercase tracking-wider shadow-sm transition disabled:opacity-50"
              >
                {exportingSummary ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
                Export Summary Excel
              </button>
            )}
          </div>
        </div>

        {/* Filters Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 items-end">
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
              Project Code
            </label>
            <div className="relative">
              <Folder className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                value={selectedProjectId}
                onChange={(e) => handleSelectProject(e.target.value)}
                className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
              >
                <option value="">All Projects ({allProjects.length})</option>
                {allProjects.map((p) => (
                  <option key={p.projectId} value={p.projectId}>
                    {p.projectCode} — {p.projectName}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
              Year
            </label>
            <div className="relative">
              <Calendar className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                value={yearFilter}
                onChange={(e) =>
                  setYearFilter(e.target.value === 'all' ? 'all' : parseInt(e.target.value, 10))
                }
                className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
              >
                <option value="all">All Years (Full Project)</option>
                {availableYears.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
              Search Project
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={projectSearch}
                onChange={(e) => {
                  setProjectSearch(e.target.value);
                  if (selectedProjectId) setSelectedProjectId('');
                }}
                placeholder="Search project code, name or customer..."
                className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>
          </div>
        </div>

        {/* Source Integration Status Strip */}
        {workspace?.sourceStatus && (
          <div className="flex flex-wrap items-center gap-3 text-[11px] pt-1">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border font-semibold ${
                workspace.sourceStatus.inHouseAvailable
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  : 'bg-red-50 border-red-200 text-red-700'
              }`}
            >
              WorkSync DWR: {workspace.sourceStatus.inHouseAvailable ? 'Connected' : 'Unavailable'}
            </span>
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border font-semibold ${
                workspace.sourceStatus.supplierAvailable
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                  : 'bg-red-50 border-red-200 text-red-700'
              }`}
            >
              Supplier Attendance DWR:{' '}
              {workspace.sourceStatus.supplierAvailable ? 'Connected (Approved Only)' : 'Unavailable'}
            </span>
            {workspace.sourceStatus.supplierError && (
              <span className="text-red-600 font-medium">
                {workspace.sourceStatus.supplierError}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Loading / Error */}
      {workspaceLoading ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-16 flex flex-col items-center justify-center gap-3 shadow-sm">
          <Loader2 className="w-9 h-9 text-amber-500 animate-spin" />
          <p className="text-xs font-bold uppercase tracking-widest text-slate-500">
            Consolidating Planned vs Actual Project Man-days...
          </p>
        </div>
      ) : workspaceError || !workspace?.success ? (
        <div className="bg-white border border-red-200 rounded-2xl p-8 text-center shadow-sm">
          <ShieldAlert className="w-8 h-8 text-red-600 mx-auto mb-2" />
          <p className="text-sm font-bold text-slate-900">Unable to Load Project Utilization</p>
          <p className="text-xs text-red-700 mt-1">
            {workspace?.error || workspaceError?.message || 'Unexpected error'}
          </p>
        </div>
      ) : selectedDetail ? (
        /* PROJECT CATEGORY BREAKDOWN + PLANNER + DETAILED DWR REPORT */
        <div className="flex flex-col gap-5">
          {/* Top Project Return & Action Bar */}
          <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 text-xs text-amber-950">
              <button
                type="button"
                onClick={() => handleSelectProject('')}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-amber-300 text-amber-900 font-bold hover:bg-amber-100 transition"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                All Projects
              </button>
              <span className="font-mono font-bold px-2 py-0.5 rounded bg-white border border-amber-200">
                {selectedDetail.summary.projectCode}
              </span>
              <strong>{selectedDetail.summary.projectName}</strong>
              <span className="text-amber-800">({selectedDetail.summary.customerName})</span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {selectedDetail.canEditPlan && (
                <button
                  type="button"
                  onClick={() => setShowPlanEditor((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs shadow-sm transition"
                >
                  <ClipboardList className="w-3.5 h-3.5" />
                  {showPlanEditor
                    ? 'Hide Man-day Planner'
                    : selectedDetail.currentPlan
                    ? 'Edit Planned Man-days'
                    : 'Enter Planned Man-days'}
                </button>
              )}
            </div>
          </div>

          {/* Inline Man-day Plan Editor & Revision History */}
          {showPlanEditor && (
            <ProjectManDayPlanningSection
              projectId={selectedDetail.summary.projectId}
              projectCode={selectedDetail.summary.projectCode}
              projectName={selectedDetail.summary.projectName}
              currentPlan={selectedDetail.currentPlan}
              planHistory={selectedDetail.planHistory}
              canEditPlan={selectedDetail.canEditPlan}
              canToggleTlAuthorization={selectedDetail.canToggleTlAuthorization}
              utilizationSummary={selectedDetail.summary}
              showUtilizationLink={false}
              onSaved={() => void reloadWorkspace()}
            />
          )}

          {/* Project KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-sky-200 rounded-2xl p-4 shadow-sm">
              <span className="text-[11px] font-bold uppercase text-slate-500 block">
                Total Planned Man-days
              </span>
              <span className="text-3xl font-black font-mono text-sky-700 mt-1 block">
                {selectedDetail.summary.plannedManDays}
              </span>
              <span className="text-[11px] text-slate-500 mt-1 block">
                {selectedDetail.currentPlan
                  ? `Revision v${selectedDetail.currentPlan.version} (${selectedDetail.currentPlan.modifiedByName})`
                  : 'No plan entered yet'}
              </span>
            </div>

            <div className="bg-white border border-emerald-200 rounded-2xl p-4 shadow-sm">
              <span className="text-[11px] font-bold uppercase text-slate-500 block">
                Total Actual Man-days
              </span>
              <span className="text-3xl font-black font-mono text-emerald-700 mt-1 block">
                {selectedDetail.summary.actualManDays}
              </span>
              <span className="text-[11px] text-slate-500 mt-1 block">
                Internal: <strong>{selectedDetail.summary.internalManDays}</strong> · Supplier:{' '}
                <strong>{selectedDetail.summary.supplierManDays}</strong>
              </span>
            </div>

            <div
              className={`bg-white border rounded-2xl p-4 shadow-sm ${
                selectedDetail.summary.balanceManDays < 0 ? 'border-red-300 bg-red-50/30' : 'border-amber-200'
              }`}
            >
              <span className="text-[11px] font-bold uppercase text-slate-500 block">
                Balance Man-days
              </span>
              <span
                className={`text-3xl font-black font-mono mt-1 block ${
                  selectedDetail.summary.balanceManDays < 0 ? 'text-red-700' : 'text-amber-700'
                }`}
              >
                {selectedDetail.summary.balanceManDays}
              </span>
              <span className="text-[11px] text-slate-500 mt-1 block">
                {selectedDetail.summary.balanceManDays < 0
                  ? 'Over-utilized (Actual > Planned)'
                  : 'Planned − Actual remaining'}
              </span>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
              <span className="text-[11px] font-bold uppercase text-slate-500 block mb-1.5">
                Overall Project Utilization %
              </span>
              <UtilizationProgressBar pct={selectedDetail.summary.utilizationPct} />
              <span className="text-[11px] text-slate-500 mt-2 block">
                {selectedDetail.summary.unmappedManDays > 0
                  ? `Includes ${selectedDetail.summary.unmappedManDays} unmapped DWR man-days`
                  : 'All active records mapped'}
              </span>
            </div>
          </div>

          {/* Unmapped Alert */}
          {selectedDetail.summary.unmappedManDays > 0 && (
            <div className="px-4 py-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>
                  <strong>{selectedDetail.summary.unmappedManDays}</strong> approved DWR man-days in this project are currently classified as <strong>Unmapped Activities</strong> and included in the project Total Actual Man-days.
                </span>
              </div>
              {canEditMappings && (
                <button
                  type="button"
                  onClick={() => setShowMappingModal(true)}
                  className="px-3 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-[11px]"
                >
                  Map Unmapped Activities
                </button>
              )}
            </div>
          )}

          {/* Category-Wise Table + Chart */}
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
            <div className="xl:col-span-2 bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wider">
                    Category-Wise Planned vs Actual Man-days
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Click any category row below to inspect its employee and supplier DWR consumption details
                  </p>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase tracking-wider text-[11px]">
                      <th className="px-4 py-3 font-bold">Category</th>
                      <th className="px-4 py-3 font-bold text-right">Planned Man-days</th>
                      <th className="px-4 py-3 font-bold text-right">In-house Utilized Manpower</th>
                      <th className="px-4 py-3 font-bold text-right">Supplier Utilized Manpower</th>
                      <th className="px-4 py-3 font-bold text-right">Actual Total</th>
                      <th className="px-4 py-3 font-bold text-right">Balance</th>
                      <th className="px-4 py-3 font-bold min-w-[170px]">Utilization</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {selectedDetail.summary.categories.map((cat) => {
                      const isOver = cat.balanceManDays !== null && cat.balanceManDays < 0;
                      const isSelectedCat = detailCategoryFilter === cat.category;
                      return (
                        <tr
                          key={cat.category}
                          onClick={() => handleCategoryClick(cat.category)}
                          className={`cursor-pointer transition-colors ${
                            isOver
                              ? 'bg-red-50/40 hover:bg-red-50/70'
                              : isSelectedCat
                              ? 'bg-amber-50/60 hover:bg-amber-50'
                              : 'hover:bg-amber-50/40'
                          }`}
                        >
                          <td className="px-4 py-3 font-bold text-slate-900 whitespace-nowrap">
                            <div className="flex items-center gap-2">
                              <span>{cat.category}</span>
                              {isOver && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-red-100 border border-red-300 text-red-800 font-bold">
                                  Over
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-semibold text-slate-800">
                            {cat.plannedManDays}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-semibold text-sky-700">
                            {cat.internalManDays}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-semibold text-amber-700">
                            {cat.supplierManDays}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-bold text-emerald-700">
                            {cat.actualManDays}
                          </td>
                          <td
                            className={`px-4 py-3 text-right font-mono font-bold ${
                              isOver ? 'text-red-700' : 'text-slate-800'
                            }`}
                          >
                            {cat.balanceManDays}
                          </td>
                          <td className="px-4 py-3">
                            <UtilizationProgressBar pct={cat.utilizationPct} compact />
                          </td>
                        </tr>
                      );
                    })}

                    {selectedDetail.summary.unmappedRow && (
                      <tr
                        onClick={() => handleCategoryClick('Unmapped')}
                        className="bg-amber-50/50 hover:bg-amber-50 cursor-pointer transition-colors"
                      >
                        <td className="px-4 py-3 font-bold text-amber-900 whitespace-nowrap">
                          Unmapped Activities
                          <span className="ml-2 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-100 border border-amber-300 text-amber-800">
                            Needs Mapping
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-slate-400">N/A</td>
                        <td className="px-4 py-3 text-right font-mono font-semibold text-sky-700">
                          {selectedDetail.summary.unmappedRow.internalManDays}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold text-amber-700">
                          {selectedDetail.summary.unmappedRow.supplierManDays}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-bold text-amber-800">
                          {selectedDetail.summary.unmappedRow.actualManDays}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-slate-400">-</td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-500">N/A</td>
                      </tr>
                    )}

                    {/* Total Row */}
                    <tr
                      onClick={() => setDetailCategoryFilter('all')}
                      className={`border-t-2 cursor-pointer ${
                        selectedDetail.summary.balanceManDays < 0
                          ? 'bg-red-50/60 border-red-300'
                          : 'bg-slate-100/80 border-slate-300'
                      }`}
                    >
                      <td className="px-4 py-3 font-extrabold text-slate-950 uppercase">Total</td>
                      <td className="px-4 py-3 text-right font-mono font-black text-slate-950">
                        {selectedDetail.summary.plannedManDays}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-black text-sky-800">
                        {selectedDetail.summary.internalManDays}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-black text-amber-800">
                        {selectedDetail.summary.supplierManDays}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-black text-emerald-800">
                        {selectedDetail.summary.actualManDays}
                      </td>
                      <td
                        className={`px-4 py-3 text-right font-mono font-black ${
                          selectedDetail.summary.balanceManDays < 0 ? 'text-red-700' : 'text-slate-950'
                        }`}
                      >
                        {selectedDetail.summary.balanceManDays}
                      </td>
                      <td className="px-4 py-3">
                        <UtilizationProgressBar pct={selectedDetail.summary.utilizationPct} compact />
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* Category Comparison Bar Chart */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm flex flex-col justify-between">
              <div>
                <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2 mb-3">
                  <BarChart3 className="w-4 h-4 text-amber-600" />
                  Planned vs Actual Comparison
                </h3>
                <ResponsiveContainer width="100%" height={290}>
                  <BarChart
                    data={selectedDetail.summary.categories.map((c) => ({
                      name: c.category
                        .replace('Development', 'Dev')
                        .replace('Commissioning', 'Comm.')
                        .replace('Production Support', 'Prod. Sup'),
                      Planned: c.plannedManDays ?? 0,
                      Actual: c.actualManDays,
                    }))}
                    margin={{ top: 10, right: 10, left: -16, bottom: 16 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis
                      dataKey="name"
                      tick={{ fill: '#64748b', fontSize: 10 }}
                      angle={-18}
                      textAnchor="end"
                      height={52}
                    />
                    <YAxis tick={{ fill: '#64748b', fontSize: 11 }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Bar dataKey="Planned" fill="#0284c7" radius={[4, 4, 0, 0]} maxBarSize={26} />
                    <Bar dataKey="Actual" fill="#d97706" radius={[4, 4, 0, 0]} maxBarSize={26} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Section 5: Actual Man-day Detailed Report */}
          <div ref={detailSectionRef}>
            <ActualManDayDetailReport
              yearLabel={yearLabel}
              project={selectedDetail.summary}
              records={selectedDetail.records}
              suppliers={selectedDetail.suppliers}
              categoryFilter={detailCategoryFilter}
              onCategoryFilterChange={setDetailCategoryFilter}
              onClearCategoryFilter={() => setDetailCategoryFilter('all')}
            />
          </div>

          {/* Section 6: WorkSync In-House & Supplier Attendance Portal Manpower Details */}
          <ProjectManpowerDetailsPanel
            projectCode={selectedDetail.summary.projectCode}
            projectName={selectedDetail.summary.projectName}
          />
        </div>
      ) : (
        /* SECTION 6: CONSOLIDATED PROJECT-LEVEL SUMMARY TABLE */
        <div className="flex flex-col gap-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
              <span className="text-[11px] font-bold uppercase text-slate-500 block">
                Visible Projects
              </span>
              <span className="text-3xl font-black font-mono text-slate-900 mt-1 block">
                {filteredProjects.length}
              </span>
              <span className="text-[11px] text-slate-500 mt-1 block">
                {filteredProjects.filter((p) => p.hasPlan).length} With Plan ·{' '}
                {overallTotals.overUtilizedCount} Over-Utilized
              </span>
            </div>

            <div className="bg-white border border-sky-200 rounded-2xl p-4 shadow-sm">
              <span className="text-[11px] font-bold uppercase text-slate-500 block">
                Total Planned Man-days
              </span>
              <span className="text-3xl font-black font-mono text-sky-700 mt-1 block">
                {overallTotals.planned}
              </span>
              <span className="text-[11px] text-slate-500 mt-1 block">Across 5 Project Categories</span>
            </div>

            <div className="bg-white border border-emerald-200 rounded-2xl p-4 shadow-sm">
              <span className="text-[11px] font-bold uppercase text-slate-500 block">
                Total Actual Man-days
              </span>
              <span className="text-3xl font-black font-mono text-emerald-700 mt-1 block">
                {overallTotals.actual}
              </span>
              <span className="text-[11px] text-slate-500 mt-1 block">
                {overallTotals.internal} WorkSync · {overallTotals.supplier} Supplier
              </span>
            </div>

            <div
              className={`bg-white border rounded-2xl p-4 shadow-sm ${
                overallTotals.balance < 0 ? 'border-red-300 bg-red-50/30' : 'border-amber-200'
              }`}
            >
              <span className="text-[11px] font-bold uppercase text-slate-500 block">
                Overall Balance Man-days
              </span>
              <span
                className={`text-3xl font-black font-mono mt-1 block ${
                  overallTotals.balance < 0 ? 'text-red-700' : 'text-amber-700'
                }`}
              >
                {overallTotals.balance}
              </span>
              <span className="text-[11px] text-slate-500 mt-1 block">
                {overallTotals.unmapped > 0
                  ? `${overallTotals.unmapped} Unmapped Man-days`
                  : 'Planned − Actual'}
              </span>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
              <span className="text-[11px] font-bold uppercase text-slate-500 block mb-1.5">
                Overall Utilization %
              </span>
              <UtilizationProgressBar pct={overallTotals.pct} />
              <span className="text-[11px] text-slate-500 mt-2 block">
                {formatUtilizationPct(overallTotals.pct)} Overall ({yearLabel})
              </span>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-amber-600" />
                  Consolidated Project Planned vs Actual Summary ({yearLabel})
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Click any project row to open category-wise utilization, manage its plan, or inspect DWR details
                </p>
              </div>
              <span className="text-xs font-semibold text-slate-600">
                {filteredProjects.length} {filteredProjects.length === 1 ? 'Project' : 'Projects'}
              </span>
            </div>

            {filteredProjects.length === 0 ? (
              <div className="py-12 text-center text-sm text-slate-500">
                No projects match the active search/filter.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase tracking-wider text-[11px]">
                      <th className="px-4 py-3 font-bold">Project Code</th>
                      <th className="px-4 py-3 font-bold">Project Name</th>
                      <th className="px-4 py-3 font-bold text-right">Planned Man-days</th>
                      <th className="px-4 py-3 font-bold text-right">In-house Utilized Manpower</th>
                      <th className="px-4 py-3 font-bold text-right">Supplier Utilized Manpower</th>
                      <th className="px-4 py-3 font-bold text-right">Actual Total</th>
                      <th className="px-4 py-3 font-bold text-right">Balance</th>
                      <th className="px-4 py-3 font-bold min-w-[180px]">Utilization</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredProjects.map((proj) => (
                      <tr
                        key={proj.projectId}
                        onClick={() => handleSelectProject(proj.projectId)}
                        className={`cursor-pointer transition-colors group ${
                          proj.isOverUtilized
                            ? 'bg-red-50/40 hover:bg-red-50/70'
                            : 'hover:bg-amber-50/40'
                        }`}
                      >
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-slate-900 group-hover:text-amber-700">
                              {proj.projectCode}
                            </span>
                            {!proj.hasPlan && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-500 font-semibold">
                                No Plan
                              </span>
                            )}
                            {proj.isOverUtilized && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-red-100 border border-red-300 text-red-800 font-bold">
                                Over-Utilized
                              </span>
                            )}
                            <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-amber-600" />
                          </div>
                        </td>
                        <td className="px-4 py-3 font-medium text-slate-800">
                          <div>{proj.projectName}</div>
                          <div className="text-[10px] text-slate-500">
                            {proj.customerName} · {proj.status}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold text-slate-800">
                          {proj.plannedManDays}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold text-sky-700">
                          {proj.internalManDays}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold text-amber-700">
                          {proj.supplierManDays}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-bold text-emerald-700">
                          {proj.actualManDays}
                        </td>
                        <td
                          className={`px-4 py-3 text-right font-mono font-bold ${
                            proj.balanceManDays < 0 ? 'text-red-700' : 'text-slate-800'
                          }`}
                        >
                          {proj.balanceManDays}
                        </td>
                        <td className="px-4 py-3">
                          <UtilizationProgressBar pct={proj.utilizationPct} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Activity Mapping Modal */}
      {showMappingModal && (
        <ActivityMappingPanel
          discoveredActivities={discoveredActivities}
          customRules={customRules}
          canEdit={canEditMappings}
          onClose={() => setShowMappingModal(false)}
          onSaved={() => {
            setShowMappingModal(false);
            void reloadWorkspace();
          }}
        />
      )}
    </div>
  );
}

export default function ProjectUtilizationPage() {
  return (
    <Suspense
      fallback={
        <div className="max-w-7xl mx-auto p-16 flex flex-col items-center justify-center gap-3">
          <Loader2 className="w-8 h-8 text-amber-500 animate-spin" />
          <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Loading Project Man-day Utilization...
          </span>
        </div>
      }
    >
      <ProjectUtilizationContent />
    </Suspense>
  );
}
