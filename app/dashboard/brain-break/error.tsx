'use client';
import React from 'react';

export default function ErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="p-8 bg-white border border-red-200 rounded-2xl shadow-sm max-w-2xl mx-auto mt-20">
      <h2 className="text-2xl font-bold text-slate-900 mb-4">An error occurred!</h2>
      <p className="font-mono text-sm bg-red-50 border border-red-200 text-red-700 p-4 rounded-xl mb-4">
        {error.message || 'Unknown error'}
      </p>
      <pre className="font-mono text-xs text-slate-600 bg-slate-50 border border-slate-200 p-4 rounded-xl whitespace-pre-wrap max-h-[400px] overflow-auto">
        {error.stack}
      </pre>
      <button
        onClick={() => reset()}
        className="mt-4 px-5 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-xl shadow-sm transition-colors"
      >
        Try again
      </button>
    </div>
  );
}
