'use client';

import React from 'react';
import Sidebar from '@/components/layout/Sidebar';
import Topbar from '@/components/layout/Topbar';
import useUser from '@/lib/hooks/useUser';
import { Loader2 } from 'lucide-react';

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, loading, fetchError } = useUser() as any;
  const [isMobileMenuOpen, setIsMobileMenuOpen] = React.useState(false);

  if (loading || fetchError) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-white text-slate-900 gap-4">
        {fetchError ? (
          <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 font-mono text-sm max-w-xl text-center">
            <h3 className="font-bold mb-2">Failed to load profile</h3>
            <p>{fetchError}</p>
          </div>
        ) : (
          <>
            <Loader2 className="w-10 h-10 text-amber-500 animate-spin" />
            <p className="text-slate-600 font-medium text-sm">Loading your profile...</p>
          </>
        )}
      </div>
    );
  }

  if (!user) return null; // Let AuthContext handle redirect

  return (
    <div className="app-layout min-h-screen bg-white flex text-slate-900">
      {/* Sidebar Navigation */}
      <Sidebar isMobileMenuOpen={isMobileMenuOpen} setIsMobileMenuOpen={setIsMobileMenuOpen} />

      {/* Main Content Viewport */}
      <div className="main-content flex-1 min-h-screen flex flex-col relative w-full bg-white transition-all duration-300">
        {/* Topbar Actions */}
        <Topbar isMobileMenuOpen={isMobileMenuOpen} setIsMobileMenuOpen={setIsMobileMenuOpen} />

        {/* Dynamic Panel Viewport */}
        <main className="flex-1 mt-20 p-4 md:p-8 overflow-y-auto w-full max-w-[100vw] overflow-x-hidden bg-white">
          {children}
        </main>
      </div>
    </div>
  );
}
