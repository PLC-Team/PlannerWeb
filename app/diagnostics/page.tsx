'use client';

import React, { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase/client';
import useUser from '@/lib/hooks/useUser';
import { Loader2, ShieldAlert, CheckCircle, Database, RefreshCw } from 'lucide-react';

export default function DiagnosticsPage() {
  const { user, session, loading } = useUser();
  const [profileError, setProfileError] = useState<any>(null);
  const [pmData, setPmData] = useState<any>(null);
  const [pmError, setPmError] = useState<any>(null);
  const [projectsData, setProjectsData] = useState<any>(null);
  const [projectsError, setProjectsError] = useState<any>(null);
  const [isRunning, setIsRunning] = useState(false);

  const runDiagnostics = async () => {
    if (!session?.user) return;
    setIsRunning(true);
    setProfileError(null);
    setPmData(null);
    setPmError(null);
    setProjectsData(null);
    setProjectsError(null);

    try {
      console.log('Running client-side database diagnostics...');

      // 1. Check project_members query
      const { data: pm, error: pmErr } = await supabase
        .from('project_members')
        .select('*')
        .eq('team_member_id', session.user.id);
      
      if (pmErr) {
        setPmError(pmErr);
      } else {
        setPmData(pm);
        
        if (pm && pm.length > 0) {
          const projectIds = pm.map((r: any) => r.project_id);
          
          // 2. Check projects query
          const { data: projs, error: projErr } = await supabase
            .from('projects')
            .select('*')
            .in('id', projectIds);
          
          if (projErr) {
            setProjectsError(projErr);
          } else {
            setProjectsData(projs);
          }
        } else {
          // Try fetching all projects to see if they can read anything
          const { data: allProjs, error: allProjErr } = await supabase
            .from('projects')
            .select('id, project_name, project_code');
          
          if (allProjErr) {
            setProjectsError(allProjErr);
          } else {
            setProjectsData({ note: 'No member records found, but read all projects returned:', data: allProjs });
          }
        }
      }
    } catch (err: any) {
      setProfileError(err.message || err);
    } finally {
      setIsRunning(false);
    }
  };

  useEffect(() => {
    if (session?.user) {
      runDiagnostics();
    }
  }, [session]);

  if (loading) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center text-slate-900">
        <Loader2 className="w-8 h-8 animate-spin text-amber-500" />
      </div>
    );
  }

  if (user?.role !== 'admin') {
    return (
      <div className="min-h-screen bg-white flex flex-col items-center justify-center text-red-700 p-8 text-center gap-4">
        <ShieldAlert className="w-12 h-12 text-red-600" />
        <h2 className="text-xl font-bold text-slate-900">Access Denied</h2>
        <p className="text-sm text-slate-600">This page contains sensitive system data and is restricted to Administrators.</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white text-slate-900 p-8 flex flex-col gap-6 max-w-6xl mx-auto">
      <div className="flex justify-between items-center border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 flex items-center gap-2">
            <Database className="w-6 h-6 text-amber-600" />
            Supabase RLS Diagnostics
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Debug row-level security policies and authentication states directly from the client.
          </p>
        </div>
        <button
          onClick={runDiagnostics}
          disabled={isRunning}
          className="px-4 py-2 text-xs font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-lg shadow-sm flex items-center gap-1.5 transition disabled:opacity-50"
        >
          {isRunning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
          Run Diagnostics
        </button>
      </div>

      {/* 1. Session State */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-col gap-3">
        <h3 className="text-sm font-bold text-slate-900 font-heading">1. Auth Session & Profile</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 flex flex-col gap-1.5">
            <span className="text-[10px] text-slate-500 font-bold uppercase">SUPABASE AUTH USER</span>
            {session?.user ? (
              <>
                <div><span className="text-slate-500">UID:</span> <code className="text-slate-800 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200">{session.user.id}</code></div>
                <div><span className="text-slate-500">Email:</span> <strong className="text-slate-900">{session.user.email}</strong></div>
              </>
            ) : (
              <span className="text-red-600 font-medium">No active session found. Please log in first.</span>
            )}
          </div>

          <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 flex flex-col gap-1.5">
            <span className="text-[10px] text-slate-500 font-bold uppercase">PUBLIC PROFILE (PUBLIC.USERS)</span>
            {user ? (
              <>
                <div><span className="text-slate-500">Name:</span> <strong className="text-slate-900">{user.name}</strong></div>
                <div><span className="text-slate-500">Role:</span> <code className="text-amber-800 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded font-semibold">{user.role}</code></div>
                <div><span className="text-slate-500">Designation:</span> <span className="text-slate-800 font-medium">{user.designation || 'None'}</span></div>
              </>
            ) : (
              <span className="text-amber-700 font-medium">Profile record is null or missing in public.users.</span>
            )}
          </div>
        </div>
      </div>

      {/* 2. project_members query result */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-col gap-3">
        <h3 className="text-sm font-bold text-slate-900 font-heading">2. Project Members Table Query</h3>
        {pmError ? (
          <div className="bg-red-50 border border-red-200 text-red-700 text-xs p-3 rounded-lg flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 flex-shrink-0" />
            <div>
              <strong>Query Failed:</strong> {pmError.message || JSON.stringify(pmError)}
            </div>
          </div>
        ) : pmData ? (
          <div className="text-xs">
            <p className="text-emerald-700 flex items-center gap-1 font-semibold mb-2">
              <CheckCircle className="w-4 h-4" />
              Fetched {pmData.length} mapping records.
            </p>
            <pre className="bg-slate-50 p-3 rounded-lg border border-slate-200 overflow-x-auto text-[10px] text-slate-800 font-mono">
              {JSON.stringify(pmData, null, 2)}
            </pre>
          </div>
        ) : (
          <p className="text-xs text-slate-500">Waiting for query to run...</p>
        )}
      </div>

      {/* 3. projects query result */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-col gap-3">
        <h3 className="text-sm font-bold text-slate-900 font-heading">3. Projects Table Query</h3>
        {projectsError ? (
          <div className="bg-red-50 border border-red-200 text-red-700 text-xs p-3 rounded-lg flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 flex-shrink-0" />
            <div>
              <strong>Query Failed (RLS Policy block?):</strong> {projectsError.message || JSON.stringify(projectsError)}
            </div>
          </div>
        ) : projectsData ? (
          <div className="text-xs">
            <p className="text-emerald-700 flex items-center gap-1 font-semibold mb-2">
              <CheckCircle className="w-4 h-4" />
              Query returned successfully.
            </p>
            <pre className="bg-slate-50 p-3 rounded-lg border border-slate-200 overflow-x-auto text-[10px] text-slate-800 font-mono">
              {JSON.stringify(projectsData, null, 2)}
            </pre>
          </div>
        ) : (
          <p className="text-xs text-slate-500">Waiting for query to run...</p>
        )}
      </div>
      
      {profileError && (
        <div className="bg-red-50 border border-red-200 text-red-700 text-xs p-3 rounded-lg">
          <strong>Unexpected Error:</strong> {profileError}
        </div>
      )}
    </div>
  );
}
