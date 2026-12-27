'use client';

import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import useSWR, { useSWRConfig } from 'swr';
import { useSearchParams } from 'next/navigation';
import useUser from '@/lib/hooks/useUser';
import {
  getProjectUtilizationWorkspace,
} from '@/app/actions/projectUtilization';
import {
  applyPlanRevisionToSummary,
  roundManDays,
  type ProjectCategoryOrUnmapped,
  type ProjectManDayPlanRevision,
  type ProjectUtilizationSummary,
} from '@/lib/projectUtilization';
import { exportProjectSummaryWorkbook } from '@/lib/projectUtilizationExport';
import { UtilizationProgressBar } from '@/components/dashboard/utilization/UtilizationBadges';
import { ActualManDayDetailReport } from '@/components/dashboard/project-utilization/ActualManDayDetailReport';
import { ActivityMappingPanel } from '@/components/dashboard/project-utilization/ActivityMappingPanel';
import { ProjectManDayPlanningSection } from '@/components/dashboard/project-utilization/ProjectManDayPlanningSection';
import { ProjectManpowerDetailsPanel } from '@/components/dashboard/project-utilization/ProjectManpowerDetailsPanel';
import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  Calendar,
  ClipboardList,
  Download,
  GitMerge,
  Layers,
  Loader2,
  RefreshCw,
  Search,
  ShieldAlert,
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
  const { mutate: globalMutate } = useSWRConfig();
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
    isValidating: workspaceValidating,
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
    const plannedInHouse = roundManDays(filteredProjects.reduce((s, p) => s + p.plannedInHouse, 0));
    const plannedSupplier = roundManDays(filteredProjects.reduce((s, p) => s + p.plannedSupplier, 0));
    const planned = roundManDays(filteredProjects.reduce((s, p) => s + p.plannedManDays, 0));
    const actual = roundManDays(filteredProjects.reduce((s, p) => s + p.actualManDays, 0));
    const internal = roundManDays(filteredProjects.reduce((s, p) => s + p.internalManDays, 0));
    const supplier = roundManDays(filteredProjects.reduce((s, p) => s + p.supplierManDays, 0));
    const unmapped = roundManDays(filteredProjects.reduce((s, p) => s + p.unmappedManDays, 0));
    const balance = roundManDays(planned - actual);
    const pct = planned > 0 ? Number(((actual / planned) * 100).toFixed(2)) : null;
    const overUtilizedCount = filteredProjects.filter((p) => p.isOverUtilized).length;
    return {
      plannedInHouse,
      plannedSupplier,
      planned,
      actual,
      internal,
      supplier,
      unmapped,
      balance,
      pct,
      overUtilizedCount,
    };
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

  const handlePlanSaved = (revision?: ProjectManDayPlanRevision) => {
    if (!revision) {
      void reloadWorkspace();
      return;
    }

    const patchWorkspace = (prev?: typeof workspace) => {
      if (!prev?.success) return prev;
      const updatedProjects = (prev.projects || []).map((p) =>
        p.projectId === revision.projectId ? applyPlanRevisionToSummary(p, revision) : p
      );
      const updatedSelected =
        prev.selectedProject && prev.selectedProject.summary.projectId === revision.projectId
          ? {
              ...prev.selectedProject,
              summary: applyPlanRevisionToSummary(prev.selectedProject.summary, revision),
              currentPlan: revision,
              planHistory: [revision, ...(prev.selectedProject.planHistory || [])],
            }
          : prev.selectedProject;

      return {
        ...prev,
        projects: updatedProjects,
        selectedProject: updatedSelected,
      };
    };

    void reloadWorkspace(patchWorkspace, { revalidate: false });
    if (user && selectedProjectId) {
      void globalMutate(
        ['project-manday-utilization', user.id, yearFilter, ''],
        patchWorkspace,
        { revalidate: false }
      );
    }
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
              <div className="relative">
                <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <select
                  value={yearFilter}
                  onChange={(e) =>
                    setYearFilter(e.target.value === 'all' ? 'all' : parseInt(e.target.value, 10))
                  }
                  className="pl-8 pr-2.5 py-1.5 bg-white border border-amber-300 rounded-lg text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                >
                  <option value="all">All Years</option>
                  {availableYears.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={() => setShowMappingModal(true)}
                disabled={workspaceLoading}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-white border border-amber-300 text-amber-900 hover:bg-amber-100 transition"
              >
                <GitMerge className="w-3.5 h-3.5 text-amber-600" />
                Activity Mapping
                {unmappedActivityTypesCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-amber-500 text-slate-950 font-mono text-[10px]">
                    {unmappedActivityTypesCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => void reloadWorkspace()}
                disabled={workspaceLoading || workspaceValidating}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-white border border-amber-300 text-slate-700 hover:bg-amber-100 transition disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${workspaceLoading || workspaceValidating ? 'animate-spin' : ''}`} />
              </button>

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
              onSaved={handlePlanSaved}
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
              <span className="text-[11px] text-slate-600 font-semibold mt-0.5 block">
                In-house: {selectedDetail.summary.plannedInHouse} · Supplier: {selectedDetail.summary.plannedSupplier}
              </span>
              <span className="text-[11px] text-slate-500 mt-0.5 block">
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
                <table className="w-full text-center border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase tracking-wider text-[11px]">
                      <th className="px-4 py-3 font-bold text-center">Category</th>
                      <th className="px-4 py-3 font-bold text-center">Planned Man-days(Inhouse)</th>
                      <th className="px-4 py-3 font-bold text-center">Planned Man-days(Supplier)</th>
                      <th className="px-4 py-3 font-bold text-center">Total Planned</th>
                      <th className="px-4 py-3 font-bold text-center">In-house Utilized Manpower</th>
                      <th className="px-4 py-3 font-bold text-center">Supplier Utilized Manpower</th>
                      <th className="px-4 py-3 font-bold text-center">Actual Total</th>
                      <th className="px-4 py-3 font-bold text-center">Balance</th>
                      <th className="px-4 py-3 font-bold text-center min-w-[170px]">Utilization</th>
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
                          <td className="px-4 py-3 font-bold text-slate-900 whitespace-nowrap text-center">
                            <div className="flex items-center justify-center gap-2">
                              <span>{cat.category}</span>
                              {isOver && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-red-100 border border-red-300 text-red-800 font-bold">
                                  Over
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-center font-mono font-semibold text-sky-700">
                            {cat.plannedInHouse}
                          </td>
                          <td className="px-4 py-3 text-center font-mono font-semibold text-amber-700">
                            {cat.plannedSupplier}
                          </td>
                          <td className="px-4 py-3 text-center font-mono font-bold text-slate-900">
                            {cat.plannedManDays}
                          </td>
                          <td className="px-4 py-3 text-center font-mono font-semibold text-sky-700">
                            {cat.internalManDays}
                          </td>
                          <td className="px-4 py-3 text-center font-mono font-semibold text-amber-700">
                            {cat.supplierManDays}
                          </td>
                          <td className="px-4 py-3 text-center font-mono font-bold text-emerald-700">
                            {cat.actualManDays}
                          </td>
                          <td
                            className={`px-4 py-3 text-center font-mono font-bold ${
                              isOver ? 'text-red-700' : 'text-slate-800'
                            }`}
                          >
                            {cat.balanceManDays}
                          </td>
                          <td className="px-4 py-3 text-center">
                            <div className="flex justify-center">
                              <UtilizationProgressBar pct={cat.utilizationPct} compact />
                            </div>
                          </td>
                        </tr>
                      );
                    })}

                    {selectedDetail.summary.unmappedRow && (
                      <tr
                        onClick={() => handleCategoryClick('Unmapped')}
                        className="bg-amber-50/50 hover:bg-amber-50 cursor-pointer transition-colors"
                      >
                        <td className="px-4 py-3 font-bold text-amber-900 whitespace-nowrap text-center">
                          Unmapped Activities
                          <span className="ml-2 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-100 border border-amber-300 text-amber-800">
                            Needs Mapping
                          </span>
                        </td>
                        <td className="px-4 py-3 text-center font-mono text-slate-400">N/A</td>
                        <td className="px-4 py-3 text-center font-mono text-slate-400">N/A</td>
                        <td className="px-4 py-3 text-center font-mono text-slate-400">N/A</td>
                        <td className="px-4 py-3 text-center font-mono font-semibold text-sky-700">
                          {selectedDetail.summary.unmappedRow.internalManDays}
                        </td>
                        <td className="px-4 py-3 text-center font-mono font-semibold text-amber-700">
                          {selectedDetail.summary.unmappedRow.supplierManDays}
                        </td>
                        <td className="px-4 py-3 text-center font-mono font-bold text-amber-800">
                          {selectedDetail.summary.unmappedRow.actualManDays}
                        </td>
                        <td className="px-4 py-3 text-center font-mono text-slate-400">-</td>
                        <td className="px-4 py-3 text-center font-mono text-xs text-slate-500">N/A</td>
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
                      <td className="px-4 py-3 text-center font-extrabold text-slate-950 uppercase">Total</td>
                      <td className="px-4 py-3 text-center font-mono font-black text-sky-800">
                        {selectedDetail.summary.plannedInHouse}
                      </td>
                      <td className="px-4 py-3 text-center font-mono font-black text-amber-800">
                        {selectedDetail.summary.plannedSupplier}
                      </td>
                      <td className="px-4 py-3 text-center font-mono font-black text-slate-950">
                        {selectedDetail.summary.plannedManDays}
                      </td>
                      <td className="px-4 py-3 text-center font-mono font-black text-sky-800">
                        {selectedDetail.summary.internalManDays}
                      </td>
                      <td className="px-4 py-3 text-center font-mono font-black text-amber-800">
                        {selectedDetail.summary.supplierManDays}
                      </td>
                      <td className="px-4 py-3 text-center font-mono font-black text-emerald-800">
                        {selectedDetail.summary.actualManDays}
                      </td>
                      <td
                        className={`px-4 py-3 text-center font-mono font-black ${
                          selectedDetail.summary.balanceManDays < 0 ? 'text-red-700' : 'text-slate-950'
                        }`}
                      >
                        {selectedDetail.summary.balanceManDays}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <div className="flex justify-center">
                          <UtilizationProgressBar pct={selectedDetail.summary.utilizationPct} compact />
                        </div>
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
        /* PROJECT MAN-DAY UTILIZATION — TABLE-ONLY VIEW */
        <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="w-8 h-8 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600 shrink-0">
                <Layers className="w-4 h-4" />
              </span>
              <h1 className="text-sm sm:text-base font-extrabold text-slate-900 uppercase tracking-wider">
                Project Man-day Utilization
              </h1>
              <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                {yearLabel}
              </span>
              <span className="text-xs font-semibold text-slate-500">
                ({filteredProjects.length} {filteredProjects.length === 1 ? 'Project' : 'Projects'})
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={projectSearch}
                  onChange={(e) => setProjectSearch(e.target.value)}
                  placeholder="Search project..."
                  className="pl-8 pr-3 py-1.5 w-44 sm:w-52 bg-white border border-slate-300 rounded-lg text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div className="relative">
                <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <select
                  value={yearFilter}
                  onChange={(e) =>
                    setYearFilter(e.target.value === 'all' ? 'all' : parseInt(e.target.value, 10))
                  }
                  className="pl-8 pr-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                >
                  <option value="all">All Years</option>
                  {availableYears.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={() => void handleExportSummary()}
                disabled={exportingSummary || workspaceLoading || filteredProjects.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs shadow-sm transition disabled:opacity-50"
              >
                {exportingSummary ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                Export Excel
              </button>

              <button
                type="button"
                onClick={() => void reloadWorkspace()}
                disabled={workspaceLoading || workspaceValidating}
                title="Refresh"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 transition disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${workspaceLoading || workspaceValidating ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {workspace?.sourceStatus?.supplierError && (
            <div className="px-5 py-2 bg-red-50 border-b border-red-200 text-[11px] text-red-700 font-medium">
              Supplier Attendance Portal: {workspace.sourceStatus.supplierError}
            </div>
          )}

          {filteredProjects.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500">
              No projects match the active search/filter.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-center border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase tracking-wider text-[11px]">
                    <th className="px-4 py-3 font-bold text-left whitespace-nowrap">Project Code</th>
                    <th className="px-4 py-3 font-bold text-left">Project Name</th>
                    <th className="px-4 py-3 font-bold text-center">Planned Man-days(Inhouse)</th>
                    <th className="px-4 py-3 font-bold text-center">Planned Man-days(Supplier)</th>
                    <th className="px-4 py-3 font-bold text-center">Total Planned Man-days</th>
                    <th className="px-4 py-3 font-bold text-center">Utilized Man-days(Inhouse)</th>
                    <th className="px-4 py-3 font-bold text-center">Utilized Man-days(Supplier)</th>
                    <th className="px-4 py-3 font-bold text-center">Total Utilized Man-days</th>
                    <th className="px-4 py-3 font-bold text-center">Balance</th>
                    <th className="px-4 py-3 font-bold text-center min-w-[180px]">Utilization</th>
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
                      <td className="px-4 py-3 text-left whitespace-nowrap">
                        <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-800 font-bold group-hover:border-amber-300 group-hover:bg-amber-50 group-hover:text-amber-800 transition-colors">
                          {proj.projectCode}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-left font-bold text-slate-900 group-hover:text-amber-700">
                        {proj.projectName}
                      </td>
                      <td className="px-4 py-3 text-center font-mono font-semibold text-sky-700">
                        {proj.plannedInHouse}
                      </td>
                      <td className="px-4 py-3 text-center font-mono font-semibold text-amber-700">
                        {proj.plannedSupplier}
                      </td>
                      <td className="px-4 py-3 text-center font-mono font-bold text-slate-900">
                        {proj.plannedManDays}
                      </td>
                      <td className="px-4 py-3 text-center font-mono font-semibold text-sky-700">
                        {proj.internalManDays}
                      </td>
                      <td className="px-4 py-3 text-center font-mono font-semibold text-amber-700">
                        {proj.supplierManDays}
                      </td>
                      <td className="px-4 py-3 text-center font-mono font-bold text-emerald-700">
                        {proj.actualManDays}
                      </td>
                      <td
                        className={`px-4 py-3 text-center font-mono font-bold ${
                          proj.balanceManDays < 0 ? 'text-red-700' : 'text-slate-800'
                        }`}
                      >
                        {proj.balanceManDays}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <div className="flex flex-col items-center justify-center gap-1">
                          <UtilizationProgressBar pct={proj.utilizationPct} />
                          {proj.isOverUtilized && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-red-100 border border-red-300 text-red-800 font-bold leading-none">
                              Over-Utilized
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}

                  {/* Totals Summary Row */}
                  <tr
                    className={`border-t-2 ${
                      overallTotals.balance < 0
                        ? 'bg-red-50/50 border-red-300'
                        : 'bg-slate-100/80 border-slate-300'
                    }`}
                  >
                    <td
                      colSpan={2}
                      className="px-4 py-3 text-left font-extrabold text-slate-950 uppercase tracking-wide"
                    >
                      Total
                    </td>
                    <td className="px-4 py-3 text-center font-mono font-black text-sky-800">
                      {overallTotals.plannedInHouse}
                    </td>
                    <td className="px-4 py-3 text-center font-mono font-black text-amber-800">
                      {overallTotals.plannedSupplier}
                    </td>
                    <td className="px-4 py-3 text-center font-mono font-black text-slate-950">
                      {overallTotals.planned}
                    </td>
                    <td className="px-4 py-3 text-center font-mono font-black text-sky-800">
                      {overallTotals.internal}
                    </td>
                    <td className="px-4 py-3 text-center font-mono font-black text-amber-800">
                      {overallTotals.supplier}
                    </td>
                    <td className="px-4 py-3 text-center font-mono font-black text-emerald-800">
                      {overallTotals.actual}
                    </td>
                    <td
                      className={`px-4 py-3 text-center font-mono font-black ${
                        overallTotals.balance < 0 ? 'text-red-700' : 'text-slate-950'
                      }`}
                    >
                      {overallTotals.balance}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <div className="flex justify-center">
                        <UtilizationProgressBar pct={overallTotals.pct} />
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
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
