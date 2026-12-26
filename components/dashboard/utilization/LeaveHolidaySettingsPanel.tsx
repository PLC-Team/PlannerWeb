'use client';

import React, { useEffect, useState } from 'react';
import {
  CalendarCheck,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Loader2,
  Lock,
  Plus,
  Save,
  Settings,
  X,
} from 'lucide-react';
import type { AnnualUtilizationSettings } from '@/lib/utilization';
import {
  getAnnualUtilizationSettings,
  saveAnnualUtilizationSettings,
} from '@/app/actions/utilization';

export function LeaveHolidaySettingsPanel({
  year,
  viewerRole,
  settings,
  yearOptions,
  onSaved,
}: {
  year: number;
  viewerRole: 'manager' | 'team_leader' | 'admin';
  settings: AnnualUtilizationSettings;
  yearOptions: number[];
  onSaved: (savedYear: number) => void;
}) {
  const canEdit = viewerRole === 'manager' || viewerRole === 'admin';
  const [expanded, setExpanded] = useState(false);

  const [configYear, setConfigYear] = useState<number>(year);
  const [leaveAllowance, setLeaveAllowance] = useState<number>(settings.annualLeaveAllowance);
  const [holidayAllowance, setHolidayAllowance] = useState<number>(settings.annualHolidayAllowance);
  const [holidayDates, setHolidayDates] = useState<string[]>(settings.companyHolidayDates || []);
  const [newHolidayDate, setNewHolidayDate] = useState<string>('');
  const [loadingYear, setLoadingYear] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Sync local form state when parent filter year or loaded settings change
  useEffect(() => {
    setConfigYear(year);
    setLeaveAllowance(settings.annualLeaveAllowance);
    setHolidayAllowance(settings.annualHolidayAllowance);
    setHolidayDates(settings.companyHolidayDates || []);
    setFeedback(null);
  }, [year, settings]);

  const selectableYears = Array.from(new Set([...yearOptions, year + 1])).sort((a, b) => b - a);

  const handleConfigYearChange = async (nextYear: number) => {
    setConfigYear(nextYear);
    setFeedback(null);
    setNewHolidayDate('');
    setLoadingYear(true);
    try {
      const res = await getAnnualUtilizationSettings(nextYear);
      if (res.success && res.settings) {
        setLeaveAllowance(res.settings.annualLeaveAllowance);
        setHolidayAllowance(res.settings.annualHolidayAllowance);
        setHolidayDates(res.settings.companyHolidayDates || []);
      }
    } finally {
      setLoadingYear(false);
    }
  };

  const handleAddHolidayDate = () => {
    if (!canEdit || !newHolidayDate) return;
    const clean = newHolidayDate.trim().slice(0, 10);
    if (!clean.startsWith(`${configYear}-`)) {
      setFeedback({ type: 'err', text: `Holiday date must belong to year ${configYear}.` });
      return;
    }
    if (holidayDates.includes(clean)) {
      setNewHolidayDate('');
      return;
    }
    setHolidayDates((prev) => [...prev, clean].sort());
    setNewHolidayDate('');
    setFeedback(null);
  };

  const handleRemoveHolidayDate = (dateToRemove: string) => {
    if (!canEdit) return;
    setHolidayDates((prev) => prev.filter((d) => d !== dateToRemove));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    setSaving(true);
    setFeedback(null);
    try {
      const res = await saveAnnualUtilizationSettings({
        year: configYear,
        annualLeaveAllowance: leaveAllowance,
        annualHolidayAllowance: holidayAllowance,
        companyHolidayDates: holidayDates,
      });
      if (!res.success) {
        setFeedback({ type: 'err', text: res.error || 'Failed to save settings.' });
        return;
      }
      setFeedback({
        type: 'ok',
        text: `Saved ${configYear} settings: ${res.settings?.annualLeaveAllowance} Leave Days & ${res.settings?.annualHolidayAllowance} Holiday Days.`,
      });
      onSaved(configYear);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
      {/* Compact Policy & Allowance Strip (Visible to Manager & Team Leader) */}
      <div className="px-5 py-3.5 bg-slate-50/80 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
          <div className="flex items-center gap-2 font-bold text-slate-900 uppercase tracking-wider">
            <CalendarCheck className="w-4 h-4 text-amber-600 shrink-0" />
            <span>Leave &amp; Holiday Settings ({year})</span>
            {!canEdit && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-200/80 text-slate-700 normal-case tracking-normal">
                <Lock className="w-3 h-3" />
                View Only
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-700 font-medium">
              Annual Leave Allowance:{' '}
              <strong className="font-mono text-sky-700">{settings.annualLeaveAllowance} Days</strong>
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-700 font-medium">
              Annual Holiday Allowance:{' '}
              <strong className="font-mono text-purple-700">
                {settings.annualHolidayAllowance} Days
              </strong>
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-700 font-medium">
              Weekly Off:{' '}
              <strong className="text-slate-900">Every Sunday + Any 2 Saturdays/mo</strong>
            </span>
            {(settings.companyHolidayDates?.length || 0) > 0 && (
              <span className="px-2.5 py-1 rounded-lg bg-purple-50 border border-purple-200 text-purple-800 font-medium">
                {settings.companyHolidayDates.length} Company Holiday Date
                {settings.companyHolidayDates.length === 1 ? '' : 's'}
              </span>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-slate-800 bg-white border border-slate-300 hover:bg-amber-50 hover:border-amber-300 transition shrink-0"
        >
          <Settings className="w-3.5 h-3.5 text-amber-600" />
          {canEdit
            ? expanded
              ? 'Hide Settings'
              : 'Configure Settings'
            : expanded
            ? 'Hide Rules'
            : 'View Allowance Details'}
          {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
      </div>

      {/* Expandable Form (Manager Editable) / Details View (Team Leader Read-Only) */}
      {expanded && (
        <div className="p-5 border-t border-slate-200 bg-white space-y-4">
          {canEdit ? (
            <form onSubmit={handleSave} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                    Year
                  </label>
                  <select
                    value={configYear}
                    onChange={(e) => void handleConfigYearChange(parseInt(e.target.value, 10))}
                    disabled={loadingYear || saving}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  >
                    {selectableYears.map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                    Annual Leave Allowance (Days)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={365}
                    value={leaveAllowance}
                    onChange={(e) => setLeaveAllowance(Math.max(0, parseInt(e.target.value || '0', 10)))}
                    disabled={loadingYear || saving}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                    Annual Holiday Allowance (Days)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={365}
                    value={holidayAllowance}
                    onChange={(e) =>
                      setHolidayAllowance(Math.max(0, parseInt(e.target.value || '0', 10)))
                    }
                    disabled={loadingYear || saving}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>
              </div>

              {/* Optional Declared Company Holiday Dates */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-700 block">
                      Actual Company Holiday Dates ({configYear}) — Optional
                    </span>
                    <span className="text-[11px] text-slate-500">
                      Only actual holiday dates up to the annual allowance are excluded; overlapping weekly offs are never double-counted. Holiday DWR entries are also honored automatically.
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="date"
                      value={newHolidayDate}
                      min={`${configYear}-01-01`}
                      max={`${configYear}-12-31`}
                      onChange={(e) => setNewHolidayDate(e.target.value)}
                      className="px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                    <button
                      type="button"
                      onClick={handleAddHolidayDate}
                      disabled={!newHolidayDate}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold disabled:opacity-40 transition"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add Holiday
                    </button>
                  </div>
                </div>

                {holidayDates.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {holidayDates.map((d) => (
                      <span
                        key={d}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-purple-50 border border-purple-200 text-purple-800 font-mono text-[11px] font-semibold"
                      >
                        {d}
                        <button
                          type="button"
                          onClick={() => handleRemoveHolidayDate(d)}
                          className="text-purple-500 hover:text-purple-900"
                          title="Remove holiday date"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="text-xs text-slate-500 space-y-0.5">
                  <p>
                    • First <strong>{leaveAllowance}</strong> approved leaves/year are excluded from eligible working days; excess leaves count as eligible days with <strong>0 productive days</strong>.
                  </p>
                  <p>
                    • Applies uniformly to all employees and Team Leaders for <strong>{configYear}</strong>.
                  </p>
                </div>

                <button
                  type="submit"
                  disabled={saving || loadingYear}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs uppercase tracking-wider shadow-sm transition disabled:opacity-50"
                >
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                  Save {configYear} Settings
                </button>
              </div>

              {feedback && (
                <div
                  className={`px-3.5 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2 border ${
                    feedback.type === 'ok'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-red-50 border-red-200 text-red-700'
                  }`}
                >
                  {feedback.type === 'ok' && <CheckCircle2 className="w-4 h-4 shrink-0" />}
                  <span>{feedback.text}</span>
                </div>
              )}
            </form>
          ) : (
            <div className="space-y-2.5 text-xs text-slate-700">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
                  <span className="text-[11px] font-bold uppercase text-slate-500 block">
                    Active Year
                  </span>
                  <span className="text-lg font-black font-mono text-slate-900">{year}</span>
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
                  <span className="text-[11px] font-bold uppercase text-slate-500 block">
                    Annual Leave Allowance
                  </span>
                  <span className="text-lg font-black font-mono text-sky-700">
                    {settings.annualLeaveAllowance} Days
                  </span>
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
                  <span className="text-[11px] font-bold uppercase text-slate-500 block">
                    Annual Holiday Allowance
                  </span>
                  <span className="text-lg font-black font-mono text-purple-700">
                    {settings.annualHolidayAllowance} Days
                  </span>
                </div>
              </div>
              <p className="text-slate-600">
                Weekly Off Policy: All Sundays and any 2 Saturdays per month are excluded automatically. Approved leaves up to the annual allowance, actual company holidays within the allowance, and training days are excluded from eligible working days; additional leaves beyond allowance count as absence with 0 productive days. (Configured by Manager)
              </p>
              {settings.companyHolidayDates?.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-semibold text-slate-700 mr-1">Declared Holidays:</span>
                  {settings.companyHolidayDates.map((d) => (
                    <span
                      key={d}
                      className="px-2 py-0.5 rounded-full bg-purple-50 border border-purple-200 text-purple-800 font-mono text-[11px]"
                    >
                      {d}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
