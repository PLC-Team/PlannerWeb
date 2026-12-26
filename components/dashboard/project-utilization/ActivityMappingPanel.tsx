'use client';

import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  GitMerge,
  Loader2,
  Lock,
  Save,
  X,
} from 'lucide-react';
import {
  PROJECT_CATEGORIES,
  type DiscoveredActivityInfo,
  type ProjectCategoryOrUnmapped,
} from '@/lib/projectUtilization';
import { saveActivityCategoryMappings } from '@/app/actions/projectUtilization';

export function ActivityMappingPanel({
  discoveredActivities,
  customRules,
  canEdit,
  onClose,
  onSaved,
}: {
  discoveredActivities: DiscoveredActivityInfo[];
  customRules: Record<string, ProjectCategoryOrUnmapped>;
  canEdit: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [draftRules, setDraftRules] = useState<Record<string, ProjectCategoryOrUnmapped>>({});
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    const initial: Record<string, ProjectCategoryOrUnmapped> = { ...customRules };
    for (const act of discoveredActivities) {
      if (!Object.prototype.hasOwnProperty.call(initial, act.normalizedKey)) {
        initial[act.normalizedKey] = act.mappedCategory;
      }
    }
    setDraftRules(initial);
  }, [discoveredActivities, customRules]);

  const unmappedCount = discoveredActivities.filter(
    (a) => (draftRules[a.normalizedKey] || a.mappedCategory) === 'Unmapped' && a.totalDwrCount > 0
  ).length;

  const handleSave = async () => {
    if (!canEdit) return;
    setSaving(true);
    setFeedback(null);
    try {
      const payloadRules: Record<string, string> = {};
      for (const act of discoveredActivities) {
        const chosen = draftRules[act.normalizedKey] || act.mappedCategory;
        if (chosen !== 'Unmapped' || !act.isDefaultMapping) {
          payloadRules[act.normalizedKey] = chosen;
        }
      }
      const res = await saveActivityCategoryMappings({ rules: payloadRules });
      if (!res.success) {
        setFeedback({ type: 'err', text: res.error || 'Failed to save mapping.' });
        return;
      }
      setFeedback({ type: 'ok', text: 'Activity mappings saved. Recalculating utilization...' });
      onSaved();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-2xl shadow-xl w-full max-w-4xl max-h-[88vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
              <GitMerge className="w-4 h-4 text-amber-600" />
              DWR Activity-to-Category Mapping
              {!canEdit && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 text-[10px] font-semibold normal-case">
                  <Lock className="w-3 h-3" /> View Only
                </span>
              )}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Maps WorkSync and Supplier Attendance DWR Activity / Work Types into the 5 Project Man-day categories.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-200 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 flex-1">
          {unmappedCount > 0 && (
            <div className="px-4 py-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                <strong>{unmappedCount}</strong> active DWR activity type
                {unmappedCount === 1 ? '' : 's'} currently flagged as <strong>Unmapped</strong>. Assign categories below to classify them cleanly.
              </span>
            </div>
          )}

          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase tracking-wider text-[11px]">
                  <th className="px-4 py-3 font-bold">Raw Activity / Work Type</th>
                  <th className="px-4 py-3 font-bold">Sources Seen</th>
                  <th className="px-4 py-3 font-bold text-right">DWRs / Man-days</th>
                  <th className="px-4 py-3 font-bold w-64">Mapped Project Category</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {discoveredActivities.map((act) => {
                  const selected = draftRules[act.normalizedKey] || act.mappedCategory;
                  const isUnmapped = selected === 'Unmapped';
                  return (
                    <tr
                      key={act.normalizedKey}
                      className={isUnmapped && act.totalDwrCount > 0 ? 'bg-amber-50/40' : ''}
                    >
                      <td className="px-4 py-2.5 font-bold text-slate-900">
                        {act.activityName}
                      </td>
                      <td className="px-4 py-2.5 text-slate-600">
                        {act.sources.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {act.sources.map((src) => (
                              <span
                                key={src}
                                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                                  src === 'WorkSync DWR'
                                    ? 'bg-sky-50 text-sky-700 border-sky-200'
                                    : 'bg-purple-50 text-purple-700 border-purple-200'
                                }`}
                              >
                                {src === 'WorkSync DWR' ? 'WorkSync' : 'Supplier Portal'}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-[11px] text-slate-400">Master Option (0 logs)</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-slate-700">
                        {act.totalDwrCount} / <strong>{act.totalManDays}</strong>
                      </td>
                      <td className="px-4 py-2.5">
                        {canEdit ? (
                          <select
                            value={selected}
                            onChange={(e) =>
                              setDraftRules((prev) => ({
                                ...prev,
                                [act.normalizedKey]: e.target.value as ProjectCategoryOrUnmapped,
                              }))
                            }
                            className={`w-full px-3 py-1.5 rounded-lg border text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-amber-500 ${
                              isUnmapped
                                ? 'bg-amber-50 border-amber-300 text-amber-900'
                                : 'bg-white border-slate-300 text-slate-900'
                            }`}
                          >
                            <option value="Unmapped">Unmapped (Flag in Report)</option>
                            {PROJECT_CATEGORIES.map((cat) => (
                              <option key={cat} value={cat}>
                                {cat}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span
                            className={`inline-block px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                              isUnmapped
                                ? 'bg-amber-50 border-amber-200 text-amber-800'
                                : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                            }`}
                          >
                            {selected}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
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
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 transition"
          >
            Close
          </button>
          {canEdit && (
            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={saving}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs uppercase tracking-wider shadow-sm transition disabled:opacity-50"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              Save Mappings
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
