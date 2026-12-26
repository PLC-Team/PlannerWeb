'use client';

import React from 'react';
import type { UtilizationStatus } from '@/lib/utilization';

export function formatUtilizationPct(pct: number | null): string {
  if (pct === null || Number.isNaN(pct)) return 'N/A';
  return `${pct.toFixed(2)}%`;
}

export function getUtilizationTone(pct: number | null): {
  text: string;
  bar: string;
  pill: string;
  label: string;
} {
  if (pct === null) {
    return {
      text: 'text-slate-600',
      bar: 'bg-slate-300',
      pill: 'bg-slate-100 text-slate-600 border-slate-200',
      label: 'N/A',
    };
  }
  if (pct >= 80) {
    return {
      text: 'text-emerald-700',
      bar: 'bg-emerald-500',
      pill: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      label: 'High',
    };
  }
  if (pct >= 60) {
    return {
      text: 'text-amber-700',
      bar: 'bg-amber-500',
      pill: 'bg-amber-50 text-amber-800 border-amber-200',
      label: 'Medium',
    };
  }
  return {
    text: 'text-red-700',
    bar: 'bg-red-500',
    pill: 'bg-red-50 text-red-700 border-red-200',
    label: 'Low',
  };
}

export function getDayStatusPillClass(status: UtilizationStatus): string {
  switch (status) {
    case 'Productive':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    case 'Idle':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'Leave':
      return 'bg-sky-50 text-sky-700 border-sky-200';
    case 'Excess Leave':
      return 'bg-rose-50 text-rose-800 border-rose-300';
    case 'Holiday':
      return 'bg-purple-50 text-purple-700 border-purple-200';
    case 'Excess Holiday':
      return 'bg-orange-50 text-orange-800 border-orange-300';
    case 'Training':
      return 'bg-teal-50 text-teal-700 border-teal-200';
    case 'DWR Missing':
      return 'bg-red-50 text-red-700 border-red-200';
    case 'DWR Pending':
      return 'bg-orange-50 text-orange-700 border-orange-200';
    case 'DWR Rejected':
      return 'bg-rose-50 text-rose-700 border-rose-200';
    case 'Week-Off':
    default:
      return 'bg-slate-100 text-slate-600 border-slate-200';
  }
}

export function UtilizationProgressBar({
  pct,
  compact = false,
}: {
  pct: number | null;
  compact?: boolean;
}) {
  const tone = getUtilizationTone(pct);
  const clampedWidth = pct === null ? 0 : Math.min(100, Math.max(0, pct));

  return (
    <div className={`flex items-center gap-2.5 ${compact ? 'min-w-[120px]' : 'min-w-[150px]'}`}>
      <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden border border-slate-200/80">
        <div
          className={`h-full rounded-full transition-all duration-300 ${tone.bar}`}
          style={{ width: `${clampedWidth}%` }}
        />
      </div>
      <span
        className={`text-xs font-bold font-mono px-2 py-0.5 rounded-full border shrink-0 ${tone.pill}`}
      >
        {formatUtilizationPct(pct)}
      </span>
    </div>
  );
}

export function SummaryKpiCard({
  label,
  value,
  subtitle,
  icon,
  tone = 'amber',
  progressPct,
}: {
  label: string;
  value: string | number;
  subtitle?: string;
  icon: React.ReactNode;
  tone?: 'amber' | 'sky' | 'emerald' | 'slate' | 'red' | 'utilization';
  progressPct?: number | null;
}) {
  let cardBorder = 'border-slate-200 hover:border-slate-300';
  let valueColor = 'text-slate-900';
  let iconWrap = 'bg-amber-50 text-amber-600 border-amber-200';

  if (tone === 'sky') {
    cardBorder = 'border-sky-200 hover:border-sky-300';
    valueColor = 'text-sky-700';
    iconWrap = 'bg-sky-50 text-sky-600 border-sky-200';
  } else if (tone === 'emerald') {
    cardBorder = 'border-emerald-200 hover:border-emerald-300';
    valueColor = 'text-emerald-700';
    iconWrap = 'bg-emerald-50 text-emerald-600 border-emerald-200';
  } else if (tone === 'amber') {
    cardBorder = 'border-amber-200 hover:border-amber-300';
    valueColor = 'text-amber-700';
    iconWrap = 'bg-amber-50 text-amber-600 border-amber-200';
  } else if (tone === 'red') {
    cardBorder = 'border-red-200 hover:border-red-300';
    valueColor = 'text-red-700';
    iconWrap = 'bg-red-50 text-red-600 border-red-200';
  } else if (tone === 'utilization') {
    const utilTone = getUtilizationTone(progressPct ?? null);
    valueColor = utilTone.text;
    iconWrap = utilTone.pill;
    cardBorder = 'border-slate-200 hover:border-slate-300';
  }

  return (
    <div
      className={`bg-white border ${cardBorder} p-4 rounded-2xl shadow-sm flex flex-col justify-between gap-2 transition-all`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <span className="text-[11px] font-bold tracking-wider uppercase text-slate-500 block">
            {label}
          </span>
          <span className={`text-2xl sm:text-3xl font-black font-mono tracking-tight mt-1 block ${valueColor}`}>
            {value}
          </span>
        </div>
        <div className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${iconWrap}`}>
          {icon}
        </div>
      </div>

      {typeof progressPct !== 'undefined' ? (
        <div className="mt-1">
          <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden border border-slate-200/80">
            <div
              className={`h-full rounded-full transition-all duration-300 ${getUtilizationTone(progressPct).bar}`}
              style={{ width: `${progressPct === null ? 0 : Math.min(100, Math.max(0, progressPct))}%` }}
            />
          </div>
          {subtitle && <span className="text-[11px] text-slate-500 mt-1.5 block">{subtitle}</span>}
        </div>
      ) : (
        subtitle && <span className="text-[11px] text-slate-500 block">{subtitle}</span>
      )}
    </div>
  );
}
