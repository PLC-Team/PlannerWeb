'use client';

import React from 'react';
import useSWR from 'swr';
import { Loader2, ShieldAlert } from 'lucide-react';
import { getProjectManDayPlanningData } from '@/app/actions/projectUtilization';
import { ProjectManDayPlanningSection } from './ProjectManDayPlanningSection';

export function ProjectPlanningTabPanel({ projectId }: { projectId: string }) {
  const { data, error, isLoading, mutate } = useSWR(
    projectId ? ['single-project-manday-plan', projectId] : null,
    () => getProjectManDayPlanningData(projectId),
    { revalidateOnFocus: false, dedupingInterval: 10000 }
  );

  if (isLoading) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-12 flex flex-col items-center justify-center gap-3 shadow-sm mt-4">
        <Loader2 className="w-8 h-8 text-amber-500 animate-spin" />
        <p className="text-xs font-bold uppercase tracking-widest text-slate-500">
          Loading Project Man-day Planning...
        </p>
      </div>
    );
  }

  if (error || !data?.success || !data.project) {
    return (
      <div className="bg-white border border-red-200 rounded-2xl p-8 text-center shadow-sm mt-4">
        <ShieldAlert className="w-8 h-8 text-red-600 mx-auto mb-2" />
        <p className="text-sm font-bold text-slate-900">Unable to Load Project Planning</p>
        <p className="text-xs text-red-700 mt-1">
          {data?.error || error?.message || 'Unexpected error'}
        </p>
      </div>
    );
  }

  return (
    <div className="mt-4">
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
        onSaved={() => void mutate()}
      />
    </div>
  );
}
