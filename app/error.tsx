'use client';
import React from 'react';

export default function RootError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="p-8 text-red-900 bg-red-50 border border-red-200 rounded-xl max-w-2xl mx-auto mt-20 shadow-sm">
      <h2 className="text-2xl font-bold mb-4 text-red-800">A ROOT ERROR occurred!</h2>
      <p className="font-mono text-sm bg-white border border-red-200 text-red-700 p-4 rounded mb-4">
        {error.message || 'Unknown error'}
      </p>
      <pre className="font-mono text-xs text-red-700 whitespace-pre-wrap max-h-[400px] overflow-auto">
        {error.stack}
      </pre>
      <button
        onClick={() => reset()}
        className="mt-4 px-4 py-2 bg-red-600 text-white font-semibold rounded-lg hover:bg-red-700 transition"
      >
        Try again
      </button>
    </div>
  );
}
