'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase/client';
import useUser from '@/lib/hooks/useUser';
import { Loader2 } from 'lucide-react';

export default function RootPage() {
  const { user, session, loading } = useUser();
  const router = useRouter();

  useEffect(() => {
    if (!loading) {
      if (session && user) {
        router.replace(`/dashboard/home`);
      } else {
        router.replace('/login');
      }
    }
    
    // Auto-fallback: if we're stuck here for more than 4 seconds, force to login
    const failsafe = setTimeout(() => {
      router.replace('/login');
    }, 4000);

    return () => clearTimeout(failsafe);
  }, [loading, session, user, router]);

  return (
    <div className="flex flex-col items-center justify-center min-h-screen bg-white text-slate-900 gap-4">
      <Loader2 className="w-10 h-10 text-amber-500 animate-spin" />
      <p className="text-slate-600 font-medium text-sm mb-4">Redirecting you to the system...</p>
      
      <a 
        href="/login"
        onClick={() => {
          try {
            localStorage.clear();
            sessionStorage.clear();
          } catch(e) {}
        }}
        className="text-xs text-red-700 hover:text-red-800 bg-red-50 hover:bg-red-100 mt-8 border border-red-200 px-3 py-1.5 rounded-lg font-medium transition"
      >
        Stuck? Click here to force reset
      </a>
    </div>
  );
}
