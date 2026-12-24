'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase/client';
import useUser from '@/lib/hooks/useUser';
import { getEmailFromEmployeeId } from '@/app/actions/auth';
import { Lock, Mail, Loader2, Sparkles, Shield, User as UserIcon, Cpu, Layers, Terminal } from 'lucide-react';



export default function LoginPage() {
  const { user, session, loading } = useUser();
  const router = useRouter();

  const [employeeId, setEmployeeId] = useState('');
  const [password, setPassword] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Redirect if already logged in and prefetch dashboard for faster login
  useEffect(() => {
    if (!loading && session && user) {
      router.replace(`/dashboard/home`);
    } else if (!loading && !session) {
      // Prefetch the dashboard so that the JS chunks load in the background while user is typing
      router.prefetch('/dashboard/home');
    }
  }, [loading, session, user, router]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!employeeId || !password) {
      setErrorMsg('Please enter both Employee ID and password.');
      return;
    }

    setLoginLoading(true);
    setErrorMsg('');

    try {
      // 1. Look up email by Employee ID
      const { email, error: lookupError } = await getEmailFromEmployeeId(employeeId);
      
      if (lookupError || !email) {
        setErrorMsg(lookupError || 'Employee ID not found.');
        setLoginLoading(false);
        return;
      }

      // 2. Authenticate using the fetched email
      const { error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (error) {
        setErrorMsg(error.message);
        setLoginLoading(false);
      }
      // On success, we keep loginLoading true until the redirect happens automatically via AuthContext
    } catch (err: any) {
      setErrorMsg(err.message || 'An unexpected error occurred.');
      setLoginLoading(false);
    }
  };


  if (loading || (session && user)) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-white text-slate-900 gap-4">
        <Loader2 className="w-10 h-10 text-amber-500 animate-spin" />
        <p className="text-slate-600 text-xs font-semibold uppercase tracking-widest">Initialising Portal...</p>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-white text-slate-900">
      {/* Left Column: WorkSync Brand Showcase */}
      <div className="hidden lg:flex lg:w-1/2 flex-col justify-between p-8 xl:p-12 bg-white border-r border-slate-200 relative overflow-hidden">
        <div className="relative z-10 flex-1 flex flex-col items-center justify-center text-center py-4 px-4">
          <div className="w-20 h-20 rounded-2xl bg-amber-500 flex items-center justify-center shadow-sm shadow-amber-500/20 mb-6">
            <Cpu className="w-10 h-10 text-slate-950" />
          </div>
          <h1 className="text-3xl xl:text-4xl font-extrabold tracking-tight text-slate-900 font-heading">
            WorkSync
          </h1>
          <p className="mt-3 text-base xl:text-lg font-semibold tracking-wide text-slate-600 max-w-md">
            Project Planning, Task Tracking &amp; Daily Work Report Portal
          </p>
        </div>

        <div className="relative z-10 flex items-center justify-between text-xs text-slate-500 border-t border-slate-200 pt-6">
          <span>WorkSync · Operations Planner</span>
          <span>PostgreSQL / Supabase Ready</span>
        </div>
      </div>

      {/* Right Column: Sign In Form */}
      <div className="flex flex-1 flex-col justify-center px-6 py-12 sm:px-12 lg:px-16 overflow-y-auto bg-white">
        <div className="w-full max-w-md mx-auto space-y-8">
          <div>
            <div className="flex lg:hidden items-center justify-center gap-3 mb-6">
              <div className="w-11 h-11 rounded-xl bg-amber-500 flex items-center justify-center shadow-sm shrink-0">
                <Cpu className="w-6 h-6 text-slate-950" />
              </div>
              <div>
                <div className="text-lg font-extrabold text-slate-900 leading-tight">
                  WorkSync
                </div>
                <div className="text-xs font-semibold text-slate-600">
                  Operations Planner
                </div>
              </div>
            </div>

            <h2 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl text-center">
              Sign In
            </h2>
          </div>

          {errorMsg && (
            <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2 animated-fade">
              <Shield className="w-4 h-4 flex-shrink-0 text-red-600" />
              <span>{errorMsg}</span>
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label htmlFor="employeeId" className="block text-xs font-medium text-slate-700 mb-1.5">
                Employee ID
              </label>
              <div className="relative">
                <UserIcon className="absolute left-3.5 top-3 w-4 h-4 text-slate-400" />
                <input
                  id="employeeId"
                  type="text"
                  placeholder="e.g. EMP123"
                  value={employeeId}
                  onChange={(e) => setEmployeeId(e.target.value)}
                  required
                  className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500 focus:border-transparent transition"
                />
              </div>
            </div>

            <div>
              <label htmlFor="password" className="block text-xs font-medium text-slate-700 mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="absolute left-3.5 top-3 w-4 h-4 text-slate-400" />
                <input
                  id="password"
                  type="password"
                  placeholder="Enter password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500 focus:border-transparent transition"
                />
              </div>
              <div className="flex justify-end mt-2">
                <button
                  type="button"
                  onClick={() => router.push('/forgot-password')}
                  className="text-xs font-semibold text-amber-700 hover:text-amber-800 transition-colors"
                >
                  Forgot password?
                </button>
              </div>
            </div>

            <button
              type="submit"
              className="flex items-center justify-center w-full py-2.5 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm shadow-sm transition disabled:opacity-50 disabled:cursor-not-allowed gap-2"
              disabled={loginLoading}
            >
              {loginLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-slate-950" />
                  <span>Authenticating...</span>
                </>
              ) : (
                <span>Sign In</span>
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
