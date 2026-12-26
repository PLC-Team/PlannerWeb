'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  History,
  Loader2,
  Lock,
  Save,
  ShieldCheck,
} from 'lucide-react';
import Link from 'next/link';
import {
  computePlanTotal,
  computeProjectUtilizationPct,
  type ProjectManDayPlanRevision,
  type ProjectUtilizationSummary,
} from '@/lib/projectUtilization';
import { UtilizationProgressBar } from '@/components/dashboard/utilization/UtilizationBadges';
import { saveProjectManDayPlan } from '@/app/actions/projectUtilization';

export function ProjectManDayPlanningSection({
  projectId,
  projectCode,
  projectName,
  currentPlan,
  planHistory,
  canEditPlan,
  canToggleTlAuthorization,
  utilizationSummary,
  showUtilizationLink = true,
  onSaved,
}: {
  projectId: string;
  projectCode: string;
  projectName: string;
  currentPlan: ProjectManDayPlanRevision | null;
  planHistory: ProjectManDayPlanRevision[];
  canEditPlan: boolean;
  canToggleTlAuthorization: boolean;
  utilizationSummary?: ProjectUtilizationSummary | null;
  showUtilizationLink?: boolean;
  onSaved: (revision?: ProjectManDayPlanRevision) => void;
}) {
  const [offlineDev, setOfflineDev] = useState<string>('0');
  const [virtualComm, setVirtualComm] = useState<string>('0');
  const [inHouseComm, setInHouseComm] = useState<string>('0');
  const [onsiteComm, setOnsiteComm] = useState<string>('0');
  const [prodSupport, setProdSupport] = useState<string>('0');
  const [allowTlEdit, setAllowTlEdit] = useState<boolean>(false);
  const [changeNote, setChangeNote] = useState<string>('');
  const [saving, setSaving] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [showHistory, setShowHistory] = useState<boolean>(false);

  useEffect(() => {
    setOfflineDev(String(currentPlan?.offlineDevelopment ?? 0));
    setVirtualComm(String(currentPlan?.virtualCommissioning ?? 0));
    setInHouseComm(String(currentPlan?.inHouseCommissioning ?? 0));
    setOnsiteComm(String(currentPlan?.onsiteCommissioning ?? 0));
    setProdSupport(String(currentPlan?.productionSupport ?? 0));
    setAllowTlEdit(Boolean(currentPlan?.allowAssignedTlEdit));
    setChangeNote('');
    setFeedback(null);
  }, [currentPlan, projectId]);

  const toNum = (v: string) => {
    const n = parseFloat(v);
    return Number.isFinite(n) && n >= 0 ? n : 0;
  };

  const calculatedTotal = useMemo(
    () =>
      computePlanTotal({
        offlineDevelopment: toNum(offlineDev),
        virtualCommissioning: toNum(virtualComm),
        inHouseCommissioning: toNum(inHouseComm),
        onsiteCommissioning: toNum(onsiteComm),
        productionSupport: toNum(prodSupport),
      }),
    [offlineDev, virtualComm, inHouseComm, onsiteComm, prodSupport]
  );

  const categoryStatsByName = useMemo(() => {
    const map = new Map<string, { actual: number; internal: number; supplier: number }>();
    for (const c of utilizationSummary?.categories || []) {
      map.set(c.category, {
        actual: c.actualManDays,
        internal: c.internalManDays,
        supplier: c.supplierManDays,
      });
    }
    return map;
  }, [utilizationSummary]);

  const categoryRows = [
    { sr: 1, label: 'Offline Development', value: offlineDev, onChange: setOfflineDev },
    { sr: 2, label: 'Virtual Commissioning', value: virtualComm, onChange: setVirtualComm },
    { sr: 3, label: 'In-house Commissioning', value: inHouseComm, onChange: setInHouseComm },
    { sr: 4, label: 'Onsite Commissioning', value: onsiteComm, onChange: setOnsiteComm },
    { sr: 5, label: 'Production Support', value: prodSupport, onChange: setProdSupport },
  ].map((item) => {
    const stats = categoryStatsByName.get(item.label);
    return {
      ...item,
      internal: stats?.internal ?? 0,
      supplier: stats?.supplier ?? 0,
      actual: stats?.actual ?? 0,
    };
  });

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditPlan) return;
    setSaving(true);
    setFeedback(null);
    try {
      const res = await saveProjectManDayPlan({
        projectId,
        offlineDevelopment: toNum(offlineDev),
        virtualCommissioning: toNum(virtualComm),
        inHouseCommissioning: toNum(inHouseComm),
        onsiteCommissioning: toNum(onsiteComm),
        productionSupport: toNum(prodSupport),
        allowAssignedTlEdit: canToggleTlAuthorization ? allowTlEdit : undefined,
        changeNote,
      });
      if (!res.success) {
        setFeedback({ type: 'err', text: res.error || 'Failed to save plan.' });
        return;
      }
      setFeedback({
        type: 'ok',
        text: `Saved Revision v${res.revision?.version || 1} for ${projectCode} (Total: ${res.revision?.total} man-days).`,
      });
      setChangeNote('');
      setShowHistory(true);
      onSaved(res.revision);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Plan Entry Card */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
              <ClipboardList className="w-4 h-4 text-amber-600" />
              Project Man-day Planning — {projectCode}
              {currentPlan && (
                <span className="font-mono text-[11px] px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800">
                  Rev v{currentPlan.version}
                </span>
              )}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {projectName} · Planned / Required Man-days by Activity Category (Total calculates automatically)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!canEditPlan && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 text-slate-600 text-xs font-semibold">
                <Lock className="w-3.5 h-3.5" />
                View Only
              </span>
            )}
            {showUtilizationLink && (
              <Link
                href={`/dashboard/project-utilization?projectId=${projectId}`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-slate-300 hover:border-amber-300 hover:bg-amber-50 text-xs font-bold text-slate-800 transition"
              >
                View Utilization Comparison
                <ExternalLink className="w-3.5 h-3.5 text-amber-600" />
              </Link>
            )}
          </div>
        </div>

        <form onSubmit={handleSave} className="p-5 space-y-4">
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase tracking-wider text-[11px]">
                  <th className="px-3.5 py-3 font-bold w-16">Sr. No.</th>
                  <th className="px-3.5 py-3 font-bold">Category</th>
                  <th className="px-3.5 py-3 font-bold text-right w-36">Planned Man-days</th>
                  {utilizationSummary && (
                    <>
                      <th className="px-3.5 py-3 font-bold text-right w-32">In-house Utilized Manpower</th>
                      <th className="px-3.5 py-3 font-bold text-right w-32">Supplier Utilized Manpower</th>
                      <th className="px-3.5 py-3 font-bold text-right w-28">Actual Total</th>
                      <th className="px-3.5 py-3 font-bold text-right w-24">Balance</th>
                      <th className="px-3.5 py-3 font-bold min-w-[160px]">Utilization</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {categoryRows.map((row) => {
                  const plannedVal = toNum(row.value);
                  const actualVal = row.actual ?? 0;
                  const balanceVal = Number((plannedVal - actualVal).toFixed(2));
                  const utilPct = computeProjectUtilizationPct(actualVal, plannedVal);
                  const isOver = Boolean(utilizationSummary && balanceVal < 0);
                  return (
                    <tr
                      key={row.sr}
                      className={isOver ? 'bg-red-50/40 hover:bg-red-50/70' : 'hover:bg-slate-50/70'}
                    >
                      <td className="px-3.5 py-2.5 font-mono font-semibold text-slate-500">
                        {row.sr}
                      </td>
                      <td className="px-3.5 py-2.5 font-bold text-slate-800 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <span>{row.label}</span>
                          {isOver && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-red-100 border border-red-300 text-red-800 font-bold">
                              Over
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3.5 py-2.5 text-right">
                        {canEditPlan ? (
                          <input
                            type="number"
                            step="0.5"
                            min="0"
                            value={row.value}
                            onChange={(e) => row.onChange(e.target.value)}
                            disabled={saving}
                            className="w-28 px-2.5 py-1.5 text-right font-mono font-bold text-slate-900 bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500 focus:bg-white"
                          />
                        ) : (
                          <span className="font-mono font-bold text-slate-900">
                            {plannedVal}
                          </span>
                        )}
                      </td>
                      {utilizationSummary && (
                        <>
                          <td className="px-3.5 py-2.5 text-right font-mono font-semibold text-sky-700">
                            {row.internal}
                          </td>
                          <td className="px-3.5 py-2.5 text-right font-mono font-semibold text-amber-700">
                            {row.supplier}
                          </td>
                          <td className="px-3.5 py-2.5 text-right font-mono font-bold text-emerald-700">
                            {actualVal}
                          </td>
                          <td
                            className={`px-3.5 py-2.5 text-right font-mono font-bold ${
                              balanceVal < 0 ? 'text-red-700' : 'text-slate-800'
                            }`}
                          >
                            {balanceVal}
                          </td>
                          <td className="px-3.5 py-2.5">
                            <UtilizationProgressBar pct={utilPct} compact />
                          </td>
                        </>
                      )}
                    </tr>
                  );
                })}

                {utilizationSummary?.unmappedRow && (
                  <tr className="bg-amber-50/40 text-amber-900">
                    <td className="px-3.5 py-2.5 font-mono font-semibold text-amber-700">—</td>
                    <td className="px-3.5 py-2.5 font-bold whitespace-nowrap">
                      <span>Unmapped Activities</span>
                      <span className="ml-2 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-100 border border-amber-300 text-amber-800">
                        Needs Mapping
                      </span>
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-mono text-slate-400">N/A</td>
                    <td className="px-3.5 py-2.5 text-right font-mono font-semibold text-sky-700">
                      {utilizationSummary.unmappedRow.internalManDays}
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-mono font-semibold text-amber-700">
                      {utilizationSummary.unmappedRow.supplierManDays}
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-mono font-bold text-amber-800">
                      {utilizationSummary.unmappedRow.actualManDays}
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-mono text-slate-400">-</td>
                    <td className="px-3.5 py-2.5 font-mono text-xs text-slate-500">N/A</td>
                  </tr>
                )}

                {/* Auto-calculated read-only Total row */}
                {(() => {
                  const totalInternal = utilizationSummary?.internalManDays ?? 0;
                  const totalSupplier = utilizationSummary?.supplierManDays ?? 0;
                  const totalActual = utilizationSummary?.actualManDays ?? 0;
                  const totalBalance = Number((calculatedTotal - totalActual).toFixed(2));
                  const totalUtilPct = computeProjectUtilizationPct(totalActual, calculatedTotal);
                  return (
                    <tr className="bg-amber-50/60 border-t-2 border-amber-200">
                      <td className="px-3.5 py-3 font-mono font-bold text-amber-800">6</td>
                      <td className="px-3.5 py-3 font-extrabold text-slate-900 uppercase tracking-wide whitespace-nowrap">
                        Total
                        <span className="ml-2 text-[10px] font-semibold text-amber-700 normal-case">
                          (Auto-calculated, Read-Only)
                        </span>
                      </td>
                      <td className="px-3.5 py-3 text-right">
                        <span className="inline-block w-28 px-2.5 py-1.5 text-right font-mono font-black text-slate-950 bg-amber-100 border border-amber-300 rounded-lg select-none">
                          {calculatedTotal}
                        </span>
                      </td>
                      {utilizationSummary && (
                        <>
                          <td className="px-3.5 py-3 text-right font-mono font-black text-sky-800">
                            {totalInternal}
                          </td>
                          <td className="px-3.5 py-3 text-right font-mono font-black text-amber-800">
                            {totalSupplier}
                          </td>
                          <td className="px-3.5 py-3 text-right font-mono font-black text-emerald-800">
                            {totalActual}
                          </td>
                          <td
                            className={`px-3.5 py-3 text-right font-mono font-black ${
                              totalBalance < 0 ? 'text-red-700' : 'text-slate-950'
                            }`}
                          >
                            {totalBalance}
                          </td>
                          <td className="px-3.5 py-3">
                            <UtilizationProgressBar pct={totalUtilPct} compact />
                          </td>
                        </>
                      )}
                    </tr>
                  );
                })()}
              </tbody>
            </table>
          </div>

          {canEditPlan && (
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pt-1">
              <div className="flex-1 space-y-3">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-600 mb-1">
                    Plan Note / Revision Reason
                  </label>
                  <input
                    type="text"
                    value={changeNote}
                    onChange={(e) => setChangeNote(e.target.value)}
                    placeholder="e.g., Initial budget estimate, Additional onsite commissioning request..."
                    disabled={saving}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                </div>

                {canToggleTlAuthorization && (
                  <label className="inline-flex items-center gap-2 text-xs text-slate-700 font-medium cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={allowTlEdit}
                      onChange={(e) => setAllowTlEdit(e.target.checked)}
                      disabled={saving}
                      className="rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                    />
                    <ShieldCheck className="w-4 h-4 text-amber-600" />
                    Authorize assigned Project Manager (Team Leader) to edit this project plan
                  </label>
                )}
              </div>

              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs uppercase tracking-wider shadow-sm transition disabled:opacity-50 shrink-0"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                {currentPlan ? 'Save Plan Revision' : 'Save Man-day Plan'}
              </button>
            </div>
          )}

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
      </div>

      {/* Modification History Card */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
        <button
          type="button"
          onClick={() => setShowHistory((v) => !v)}
          className="w-full px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-left"
        >
          <span className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2">
            <History className="w-4 h-4 text-amber-600" />
            Plan Revision &amp; Modification History ({planHistory.length})
          </span>
          <span className="text-xs font-semibold text-amber-700">
            {showHistory ? 'Hide History' : 'Show History'}
          </span>
        </button>

        {showHistory &&
          (planHistory.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              No previous plan revisions recorded yet for {projectCode}.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase tracking-wider text-[11px]">
                    <th className="px-4 py-2.5 font-bold">Rev</th>
                    <th className="px-4 py-2.5 font-bold">Modified Date</th>
                    <th className="px-4 py-2.5 font-bold">Modified By</th>
                    <th className="px-4 py-2.5 font-bold text-right">Offline Dev</th>
                    <th className="px-4 py-2.5 font-bold text-right">Virtual Comm.</th>
                    <th className="px-4 py-2.5 font-bold text-right">In-house Comm.</th>
                    <th className="px-4 py-2.5 font-bold text-right">Onsite Comm.</th>
                    <th className="px-4 py-2.5 font-bold text-right">Prod. Support</th>
                    <th className="px-4 py-2.5 font-bold text-right">Total</th>
                    <th className="px-4 py-2.5 font-bold">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {planHistory.map((rev, idx) => (
                    <tr key={rev.id} className={idx === 0 ? 'bg-amber-50/30' : ''}>
                      <td className="px-4 py-2.5 font-mono font-bold text-slate-800 whitespace-nowrap">
                        v{rev.version}
                        {idx === 0 && (
                          <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 font-bold">
                            Active
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-slate-600 whitespace-nowrap">
                        {new Date(rev.modifiedAt).toLocaleString('en-IN', {
                          dateStyle: 'medium',
                          timeStyle: 'short',
                        })}
                      </td>
                      <td className="px-4 py-2.5 font-semibold text-slate-800 whitespace-nowrap">
                        {rev.modifiedByName}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono">{rev.offlineDevelopment}</td>
                      <td className="px-4 py-2.5 text-right font-mono">{rev.virtualCommissioning}</td>
                      <td className="px-4 py-2.5 text-right font-mono">{rev.inHouseCommissioning}</td>
                      <td className="px-4 py-2.5 text-right font-mono">{rev.onsiteCommissioning}</td>
                      <td className="px-4 py-2.5 text-right font-mono">{rev.productionSupport}</td>
                      <td className="px-4 py-2.5 text-right font-mono font-bold text-slate-900">
                        {rev.total}
                      </td>
                      <td className="px-4 py-2.5 text-slate-600 max-w-xs truncate" title={rev.changeNote}>
                        {rev.changeNote || '-'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
      </div>
    </div>
  );
}
