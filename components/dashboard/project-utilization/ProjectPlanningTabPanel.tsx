'use client';

import React, { useEffect, useRef } from 'react';
import useSWR from 'swr';
import { ClipboardList, Loader2, ShieldAlert, Users } from 'lucide-react';
import { getProjectManDayPlanningData } from '@/app/actions/projectUtilization';
import {
  applyPlanRevisionToSummary,
  type ProjectManDayPlanRevision,
} from '@/lib/projectUtilization';
import { ProjectManDayPlanningSection } from './ProjectManDayPlanningSection';
import {
  ProjectManpowerDetailsPanel,
  type ManpowerSourceFilter,
} from './ProjectManpowerDetailsPanel';

export function ProjectPlanningTabPanel({
  projectId,
  initialSourceFilter = 'all',
  scrollToManpower = false,
}: {
  projectId: string;
  initialSourceFilter?: ManpowerSourceFilter;
  scrollToManpower?: boolean;
}) {
  const planningRef = useRef<HTMLDivElement>(null);
  const manpowerRef = useRef<HTMLDivElement>(null);

  const { data, error, isLoading, mutate } = useSWR(
    projectId ? ['single-project-manday-plan', projectId] : null,
    () => getProjectManDayPlanningData(projectId),
    { revalidateOnFocus: false, dedupingInterval: 10000 }
  );

  useEffect(() => {
    if (!isLoading && data?.success && scrollToManpower) {
      setTimeout(() => {
        manpowerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 80);
    }
  }, [isLoading, data?.success, scrollToManpower, initialSourceFilter]);

  if (isLoading) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-12 flex flex-col items-center justify-center gap-3 shadow-sm mt-4">
        <Loader2 className="w-8 h-8 text-amber-500 animate-spin" />
        <p className="text-xs font-bold uppercase tracking-widest text-slate-500">
          Loading Man-day Planning &amp; Manpower Details...
        </p>
      </div>
    );
  }

  if (error || !data?.success || !data.project) {
    return (
      <div className="bg-white border border-red-200 rounded-2xl p-8 text-center shadow-sm mt-4">
        <ShieldAlert className="w-8 h-8 text-red-600 mx-auto mb-2" />
        <p className="text-sm font-bold text-slate-900">Unable to Load Manpower &amp; Planning</p>
        <p className="text-xs text-red-700 mt-1">
          {data?.error || error?.message || 'Unexpected error'}
        </p>
      </div>
    );
  }

  return (
    <div className="mt-4 flex flex-col gap-6">
      {/* Quick Jump Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-xl px-4 py-2.5 shadow-sm">
        <span className="text-xs font-bold text-slate-700 uppercase tracking-wider">
          {data.project.project_code} — Combined Planning &amp; Manpower View
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => planningRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-100 hover:bg-amber-50 hover:text-amber-800 border border-slate-200 text-xs font-semibold text-slate-700 transition"
          >
            <ClipboardList className="w-3.5 h-3.5 text-amber-600" />
            Man-day Planning
          </button>
          <button
            type="button"
            onClick={() => manpowerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-100 hover:bg-sky-50 hover:text-sky-800 border border-slate-200 text-xs font-semibold text-slate-700 transition"
          >
            <Users className="w-3.5 h-3.5 text-sky-600" />
            WorkSync &amp; Supplier Manpower Details
          </button>
        </div>
      </div>

      {/* Part 1: Project Man-day Planning & Category Planned vs Actual */}
      <div ref={planningRef}>
        <ProjectManDayPlanningSection
          projectId={data.project.id}
          projectCode={data.project.project_code}
          projectName={data.project.project_name}
          currentPlan={data.currentPlan || null}
          planHistory={data.planHistory || []}
          canEditPlan={Boolean(data.canEditPlan)}
          canToggleTlAuthorization={Boolean(data.canToggleTlAuthorization)}
          utilizationSummary={data.utilizationSummary}
          showUtilizationLink
          onSaved={(revision?: ProjectManDayPlanRevision) => {
            if (revision) {
              void mutate(
                (prev) => {
                  if (!prev?.success) return prev;
                  return {
                    ...prev,
                    currentPlan: revision,
                    planHistory: [revision, ...(prev.planHistory || [])],
                    utilizationSummary: prev.utilizationSummary
                      ? applyPlanRevisionToSummary(prev.utilizationSummary, revision)
                      : prev.utilizationSummary,
                  };
                },
                { revalidate: false }
              );
            } else {
              void mutate();
            }
          }}
        />
      </div>

      {/* Part 2: Detailed In-House (WorkSync) & Supplier (Supplier Attendance Portal) Manpower */}
      <div ref={manpowerRef} className="pt-2 border-t border-slate-200">
        <ProjectManpowerDetailsPanel
          projectCode={data.project.project_code}
          projectName={data.project.project_name}
          initialSourceFilter={initialSourceFilter}
        />
      </div>
    </div>
  );
}
