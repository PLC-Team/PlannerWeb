'use client';

import React, { useState, useEffect } from 'react';
import useSWR from 'swr';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { supabase } from '@/lib/supabase/client';
import useUser from '@/lib/hooks/useUser';
import { usePathname, useRouter } from 'next/navigation';
import { Project, Task } from '@/types';
import { 
  Folder, Users, AlertTriangle, CheckCircle, 
  ArrowRight, Loader2, Sparkles, Layers, Plus, Trash2, Calendar
} from 'lucide-react';

export default function TeamLeaderDashboard() {
  const { user } = useUser();
  const searchParams = useSearchParams();
  const searchVal = searchParams.get('search') || '';
  const [projects, setProjects] = useState<Project[]>([]);
  const [allTasks, setAllTasks] = useState<Task[]>([]);
  const [allStages, setAllStages] = useState<any[]>([]);
  const [issuesCount, setIssuesCount] = useState<Record<string, number>>({});
  const [pendingReviews, setPendingReviews] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [projectFilter, setProjectFilter] = useState<'running' | 'completed'>('running');
  const [navigatingToProject, setNavigatingToProject] = useState<string | null>(null);
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    setNavigatingToProject(null);
  }, [pathname]);

  const handleProjectNavigation = (e: React.MouseEvent, id: string) => {
    e.preventDefault();
    setNavigatingToProject(id);
    setTimeout(() => {
      router.push(`/projects/${id}`);
    }, 50);
  };

  const fetchTLDashboardData = async () => {
    if (!user) return null;

    const { data: projData, error: projErr } = await supabase
      .from('projects')
      .select('*')
      .eq('assigned_team_leader_id', user.id)
      .order('project_code', { ascending: true });
    
    if (projErr) throw projErr;
    const projs = projData || [];
    
    let tasksData: any[] = [];
    let stagesData: any[] = [];
    const issMap: Record<string, number> = {};
    const revMap: Record<string, number> = {};

    if (projs.length > 0) {
      const projectIds = projs.map((p: any) => p.id);

      const { data: tasks, error: taskErr } = await supabase
        .from('tasks')
        .select('id, project_id, status')
        .in('project_id', projectIds);
      if (taskErr) throw taskErr;
      tasksData = tasks || [];

      const { data: stages, error: stagesError } = await supabase
        .from('project_stages')
        .select('project_id, stage_name, status')
        .in('project_id', projectIds);
      if (stagesError) throw stagesError;
      stagesData = stages || [];

      const { data: issuesData, error: issErr } = await supabase
        .from('issues')
        .select('project_id')
        .in('project_id', projectIds)
        .eq('status', 'open');
      if (issErr) throw issErr;

      (issuesData || []).forEach((iss: any) => {
        issMap[iss.project_id] = (issMap[iss.project_id] || 0) + 1;
      });

      const { data: reviewTasks, error: revErr } = await supabase
        .from('tasks')
        .select('project_id')
        .in('project_id', projectIds)
        .eq('status', 'completed_by_member');
      if (revErr) throw revErr;

      (reviewTasks || []).forEach((t: any) => {
        revMap[t.project_id] = (revMap[t.project_id] || 0) + 1;
      });
    }

    return { projs, tasksData, stagesData, issMap, revMap };
  };

  const { data: dashData, mutate: reloadDash, error: dashError } = useSWR(user ? `tl-dash-${user.id}` : null, fetchTLDashboardData, {
    revalidateOnFocus: false,
    dedupingInterval: 10000
  });

  useEffect(() => {
    if (dashData) {
      setProjects(dashData.projs);
      setAllTasks(dashData.tasksData);
      setAllStages(dashData.stagesData);
      setIssuesCount(dashData.issMap);
      setPendingReviews(dashData.revMap);
      setLoading(false);
    } else if (dashError) {
      console.error('Error fetching TL dashboard data:', dashError);
      setLoading(false);
    }
  }, [dashData, dashError]);

  const getProjectProgress = (projId: string) => {
    const projTasks = allTasks.filter(t => t.project_id === projId);
    const projStages = allStages.filter(s => s.project_id === projId);
    
    let totalMetrics = 0;
    let sumProgress = 0;
    
    if (projTasks.length > 0) {
      const closed = projTasks.filter(t => t.status === 'closed' || t.status === 'approved_by_manager').length;
      sumProgress += (closed / projTasks.length) * 100;
      totalMetrics++;
    }
    
    if (projStages.length > 0) {
      const validStages = projStages.filter(s => s.stage_name !== 'Project Kickoff Meeting');
      if (validStages.length > 0) {
        const completed = validStages.filter(s => s.status === 'completed').length;
        sumProgress += (completed / validStages.length) * 100;
        totalMetrics++;
      }
    }
    
    if (totalMetrics === 0) return 0;
    return Math.round(sumProgress / totalMetrics);
  };

  if (loading) {
    return (
      <div className="flex py-24 justify-center items-center">
        <Loader2 className="w-10 h-10 text-[var(--primary)] animate-spin" />
      </div>
    );
  }

  const filteredProjects = projects.filter(p => 
    p.project_name.toLowerCase().includes(searchVal.toLowerCase()) ||
    p.project_code.toLowerCase().includes(searchVal.toLowerCase())
  );

  const runningProjects = filteredProjects.filter(p => p.status !== 'completed');
  const completedProjects = filteredProjects.filter(p => p.status === 'completed');
  const visibleProjects = projectFilter === 'running' ? runningProjects : completedProjects;

  const runningCount = projects.filter(p => p.status !== 'completed').length;
  const completedCount = projects.filter(p => p.status === 'completed').length;

  return (
    <>
      <div className="flex flex-col gap-6 animated-fade relative">
        {/* Intro Header Section */}
        <div className="flex justify-between items-start border-b border-slate-200 pb-5 z-10 relative">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 font-heading">
              Projects Overview
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              Manage assigned projects, team progress, and pending reviews
            </p>
          </div>
        </div>

        {/* KPI Summary section */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-2 z-10 relative">
          {/* Card 1: Total */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 hover:border-slate-300 transition-all duration-200 relative overflow-hidden group shadow-sm">
            <div className="flex justify-between items-start">
              <div>
                <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider block">Total Projects</span>
                <span className="text-3xl font-bold text-slate-900 font-heading mt-1.5 block">{projects.length}</span>
              </div>
              <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600">
                <Folder className="w-5 h-5" />
              </div>
            </div>
            <div className="mt-3 flex items-center justify-between text-[11px] text-slate-500">
              <span className="flex items-center gap-1"><Sparkles className="w-3 h-3 text-amber-600" /> System Active</span>
              <svg className="w-14 h-5 text-amber-500 overflow-visible" viewBox="0 0 50 20">
                <path d="M0,15 Q10,5 20,12 T40,4 T50,8" fill="none" stroke="currentColor" strokeWidth="2" />
              </svg>
            </div>
          </div>

          {/* Card 2: Active */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 hover:border-slate-300 transition-all duration-200 relative overflow-hidden group shadow-sm">
            <div className="flex justify-between items-start">
              <div>
                <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider block">Active Projects</span>
                <span className="text-3xl font-bold text-slate-900 font-heading mt-1.5 block">{runningCount}</span>
              </div>
              <div className="w-10 h-10 rounded-xl bg-sky-50 border border-sky-200 flex items-center justify-center text-sky-600">
                <Sparkles className="w-5 h-5" />
              </div>
            </div>
            <div className="mt-3 flex items-center justify-between text-[11px] text-slate-500">
              <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-ping" /> In Production</span>
              <svg className="w-14 h-5 text-sky-600 overflow-visible" viewBox="0 0 50 20">
                <path d="M0,10 Q10,18 20,8 T40,16 T50,4" fill="none" stroke="currentColor" strokeWidth="2" />
              </svg>
            </div>
          </div>

          {/* Card 3: Completed */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 hover:border-slate-300 transition-all duration-200 relative overflow-hidden group shadow-sm">
            <div className="flex justify-between items-start">
              <div>
                <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider block">Completed Projects</span>
                <span className="text-3xl font-bold text-slate-900 font-heading mt-1.5 block">{completedCount}</span>
              </div>
              <div className="w-10 h-10 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600">
                <CheckCircle className="w-5 h-5" />
              </div>
            </div>
            <div className="mt-3 flex items-center justify-between text-[11px] text-slate-500">
              <span className="flex items-center gap-1">100% Finalized</span>
              <svg className="w-14 h-5 text-emerald-600 overflow-visible" viewBox="0 0 50 20">
                <path d="M0,18 Q15,10 30,15 T50,2" fill="none" stroke="currentColor" strokeWidth="2" />
              </svg>
            </div>
          </div>
        </div>

        {/* Projects Filter Tabs */}
        <div className="flex items-center gap-2 border-b border-slate-200 pb-3 z-10 relative">
          <button
            onClick={() => setProjectFilter('running')}
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition ${
              projectFilter === 'running'
                ? 'bg-amber-50 text-amber-900 border border-amber-300 font-bold'
                : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Layers className="w-4 h-4" />
            Active Projects ({runningCount})
          </button>
          <button
            onClick={() => setProjectFilter('completed')}
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition ${
              projectFilter === 'completed'
                ? 'bg-emerald-50 text-emerald-800 border border-emerald-300 font-bold'
                : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
            }`}
          >
            <CheckCircle className="w-4 h-4" />
            Completed Projects ({completedCount})
          </button>
        </div>

        {/* Visible projects rendering */}
        {visibleProjects.length === 0 ? (
          <div className="bg-slate-50 border border-slate-200 p-12 rounded-2xl flex flex-col items-center justify-center text-center gap-4 z-10 relative">
            <Folder className="w-12 h-12 text-slate-400" />
            <div>
              <h3 className="text-slate-900 font-semibold">
                {projectFilter === 'running' ? 'No active projects' : 'No completed projects'}
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                {searchVal ? 'No projects match your search query.' : 'No projects found in this tab.'}
              </p>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-3 z-10 relative">
            {visibleProjects.map((proj) => {
              const openIssues = issuesCount[proj.id] || 0;
              const openReviews = pendingReviews[proj.id] || 0;
              const progress = getProjectProgress(proj.id);
              const isCompleted = proj.status === 'completed';
              const isCritical = openIssues > 0;
              
              let statusBorderClass = 'border-l-4 border-l-amber-500 hover:border-slate-300';
              if (isCompleted) {
                statusBorderClass = 'border-l-4 border-l-emerald-500 hover:border-slate-300';
              } else if (isCritical) {
                statusBorderClass = 'border-l-4 border-l-red-500 hover:border-slate-300';
              }

              return (
                <div 
                  key={proj.id}
                  className={`relative bg-white border border-slate-200 p-4 rounded-2xl shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4 transition-all duration-200 hover:bg-slate-50/50 group ${statusBorderClass}`}
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2.5 mb-1.5">
                      <span className="font-mono text-[11px] font-bold text-slate-800 uppercase bg-slate-100 border border-slate-200 px-2 py-0.5 rounded">
                        {proj.project_code}
                      </span>
                      <span className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border ${
                        isCompleted 
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : isCritical
                          ? 'bg-red-50 text-red-700 border-red-200 animate-pulse'
                          : 'bg-sky-50 text-sky-800 border-sky-200'
                      }`}>
                        {proj.status}
                      </span>
                    </div>

                    <h3 className="font-bold text-sm text-slate-900 truncate font-heading leading-snug group-hover:text-amber-700 transition-colors duration-200" title={proj.project_name}>
                      {proj.project_name}
                    </h3>
                    
                    <div className="flex items-center gap-4 mt-2">
                      <span className="text-[11px] text-slate-500">
                        Client: <strong className="text-slate-800 font-semibold">{proj.customer_name}</strong>
                      </span>
                    </div>
                  </div>

                  <div className="w-full md:w-64 flex flex-col gap-2 shrink-0 my-2 md:my-0 md:px-4 md:border-l md:border-slate-200">
                    <div className="w-full flex flex-col gap-1.5">
                      <div className="flex justify-between items-center text-[10px] text-slate-500 font-bold uppercase tracking-wider">
                        <span>Progress</span>
                        <span className="text-slate-900 font-mono">{progress}%</span>
                      </div>
                      <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden border border-slate-200">
                        <div 
                          className={`h-full ${isCompleted ? 'bg-emerald-500' : 'bg-amber-500'} rounded-full transition-all duration-500`}
                          style={{ width: `${progress}%` }}
                        />
                      </div>
                    </div>
                    
                    <div className="flex gap-4 mt-1">
                      <div className="flex items-center gap-1.5" title="Open Issues">
                        <AlertTriangle className={`w-3.5 h-3.5 ${openIssues > 0 ? 'text-red-600 animate-pulse' : 'text-slate-400'}`} />
                        <span className={`text-[11px] font-bold ${openIssues > 0 ? 'text-red-700' : 'text-slate-500'}`}>
                          {openIssues}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5" title="Pending Reviews">
                        <CheckCircle className={`w-3.5 h-3.5 ${openReviews > 0 ? 'text-purple-600 animate-pulse' : 'text-slate-400'}`} />
                        <span className={`text-[11px] font-bold ${openReviews > 0 ? 'text-purple-700' : 'text-slate-500'}`}>
                          {openReviews}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 md:pl-4 md:border-l md:border-slate-200 border-t border-slate-200 md:border-t-0 pt-3 md:pt-0">
                    <button
                      onClick={(e) => handleProjectNavigation(e, proj.id)}
                      className="text-xs font-bold uppercase tracking-wider px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-sm flex items-center gap-1.5 group transition-all duration-200 w-full md:w-auto justify-center"
                    >
                      {navigatingToProject === proj.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <>
                          Details
                          <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform duration-200" />
                        </>
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
      {/* --- FULL SCREEN NAVIGATION LOADER --- */}
      {navigatingToProject && (
        <div className="fixed inset-0 bg-white/90 backdrop-blur-sm z-[9999] flex flex-col items-center justify-center animate-fadeIn">
          <Loader2 className="w-12 h-12 text-amber-500 animate-spin relative z-10" />
          <p className="text-slate-900 mt-4 font-bold text-sm tracking-widest uppercase">
            Opening Project Workspace...
          </p>
          <p className="text-slate-500 mt-1 text-xs">
            Loading workspace data
          </p>
        </div>
      )}
    </>
  );
}
