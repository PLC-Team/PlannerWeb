'use client';

import React, { useState, useEffect } from 'react';
import useSWR from 'swr';
import { supabase } from '@/lib/supabase/client';
import useUser from '@/lib/hooks/useUser';
import { User } from '@/types';
import { 
  Users, Loader2, ArrowRightLeft, UserMinus, UserPlus, 
  Clock, CheckCircle, AlertTriangle, ArrowLeftRight
} from 'lucide-react';

export default function MyTeamPage() {
  const { user } = useUser();
  const [loading, setLoading] = useState(true);
  
  // Data states
  const [teamLeaders, setTeamLeaders] = useState<User[]>([]);
  const [permanentMembers, setPermanentMembers] = useState<any[]>([]);
  const [transferredIn, setTransferredIn] = useState<any[]>([]);
  const [transferredOut, setTransferredOut] = useState<any[]>([]);
  const [transferHistory, setTransferHistory] = useState<any[]>([]);
  
  // Modal states
  const [isTransferModalOpen, setIsTransferModalOpen] = useState(false);
  const [selectedMember, setSelectedMember] = useState<string>('');
  const [destinationTL, setDestinationTL] = useState<string>('');
  const [transferRemarks, setTransferRemarks] = useState('');
  const [actionLoading, setActionLoading] = useState(false);

  const fetchData = async () => {
    if (!user) return null;
    
    // 1. Fetch other TLs for dropdown
    const { data: tlData } = await supabase
      .from('users')
      .select('id, name')
      .eq('role', 'team_leader')
      .neq('id', user.id);
    const tls = tlData || [];

    // 2. Fetch my hierarchy members
    const { data: hierarchyData } = await supabase
      .from('hierarchy')
      .select('team_member_id, member:users!hierarchy_team_member_id_fkey(name, designation, employee_id)')
      .eq('team_leader_id', user.id);
    const hierarchyArr = hierarchyData || [];

    // 3. Fetch active transfers (where I am involved)
    const { data: activeTransfersData } = await supabase
      .from('team_transfers')
      .select('*, member:users!team_transfers_team_member_id_fkey(name), original:users!team_transfers_original_tl_id_fkey(name), dest:users!team_transfers_destination_tl_id_fkey(name)')
      .eq('status', 'active')
      .or(`original_tl_id.eq.${user.id},destination_tl_id.eq.${user.id}`);
    const activeTransfersArr = activeTransfersData || [];

    const tIn = activeTransfersArr.filter((t: any) => t.destination_tl_id === user.id);
    const tOut = activeTransfersArr.filter((t: any) => t.original_tl_id === user.id);

    const tInMemberIds = tIn.map((t: any) => t.team_member_id);
    const perm = hierarchyArr.filter((h: any) => !tInMemberIds.includes(h.team_member_id));
    
    const permWithStatus = perm.map((p: any) => {
      const outTransfer = tOut.find((t: any) => t.team_member_id === p.team_member_id);
      return {
        ...p,
        isTransferredOut: !!outTransfer,
        transferDetails: outTransfer
      };
    });

    // 5. Fetch Transfer History (all transfers)
    const { data: historyData } = await supabase
      .from('team_transfers')
      .select('*, member:users!team_transfers_team_member_id_fkey(name), original:users!team_transfers_original_tl_id_fkey(name), dest:users!team_transfers_destination_tl_id_fkey(name)')
      .or(`original_tl_id.eq.${user.id},destination_tl_id.eq.${user.id}`)
      .order('transfer_date', { ascending: false });
      
    const historyArr = historyData || [];

    return { tls, tIn, tOut, permWithStatus, historyArr };
  };

  const { data: teamData, mutate: reloadTeam, error: teamError } = useSWR(user ? `my-team-${user.id}` : null, fetchData, {
    revalidateOnFocus: false,
    dedupingInterval: 10000
  });

  useEffect(() => {
    if (teamData) {
      setTeamLeaders(teamData.tls);
      setTransferredIn(teamData.tIn);
      setTransferredOut(teamData.tOut);
      setPermanentMembers(teamData.permWithStatus);
      setTransferHistory(teamData.historyArr);
      setLoading(false);
    } else if (teamError) {
      console.error('Error fetching team data:', teamError);
      setLoading(false);
    }
  }, [teamData, teamError]);

  const handleTransferOut = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMember || !destinationTL || !user) return;
    
    setActionLoading(true);
    try {
      // 1. Get my manager ID so we can insert the temporary hierarchy row for the destination TL
      // Wait, the destination TL has their own manager. We need to find the destination TL's manager.
      const { data: destTLHierarchy } = await supabase
        .from('hierarchy')
        .select('manager_id')
        .eq('team_leader_id', destinationTL)
        .limit(1);
        
      const destManagerId = destTLHierarchy?.[0]?.manager_id || null;
      if (!destManagerId) throw new Error("Could not find manager for destination Team Leader.");

      // 2. Insert into team_transfers
      const { error: transferErr } = await supabase
        .from('team_transfers')
        .insert({
          team_member_id: selectedMember,
          original_tl_id: user.id,
          destination_tl_id: destinationTL,
          remarks: transferRemarks,
          status: 'active'
        });
      if (transferErr) throw transferErr;

      // 3. Insert temporary hierarchy row for destination TL
      const { error: hierErr } = await supabase
        .from('hierarchy')
        .insert({
          manager_id: destManagerId,
          team_leader_id: destinationTL,
          team_member_id: selectedMember
        });
      if (hierErr) throw hierErr;

      setIsTransferModalOpen(false);
      setSelectedMember('');
      setDestinationTL('');
      setTransferRemarks('');
      await reloadTeam();
      alert('Team member transferred successfully.');
    } catch (err: any) {
      alert(err.message || 'Error transferring member.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleReturnMember = async (transfer: any) => {
    if (!confirm(`Are you sure you want to return ${transfer.member?.name} to their original Team Leader?`)) return;
    setActionLoading(true);
    try {
      // Validation: Check if there are open tasks assigned by me to this member
      const { data: openTasks } = await supabase
        .from('tasks')
        .select('id')
        .eq('assigned_to', transfer.team_member_id)
        .eq('assigned_by', user?.id)
        .neq('status', 'closed')
        .neq('status', 'approved_by_manager');
        
      if (openTasks && openTasks.length > 0) {
        alert("Employee has pending assignments and cannot be transferred back until all assigned work is completed.");
        setActionLoading(false);
        return;
      }

      // Also check if they are in any project members for projects assigned to me
      // Wait, typically TL assigns tasks. If tasks are cleared, we are good.
      // Proceed with return:
      // 1. Update transfer status
      const { error: updateErr } = await supabase
        .from('team_transfers')
        .update({ status: 'returned', return_date: new Date().toISOString() })
        .eq('id', transfer.id);
      if (updateErr) throw updateErr;

      // 2. Delete temporary hierarchy row
      const { error: delErr } = await supabase
        .from('hierarchy')
        .delete()
        .eq('team_leader_id', user?.id)
        .eq('team_member_id', transfer.team_member_id);
      if (delErr) throw delErr;

      await reloadTeam();
      alert('Team member returned successfully.');
    } catch (err: any) {
      alert(err.message || 'Error returning member.');
    } finally {
      setActionLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex py-24 justify-center items-center">
        <Loader2 className="w-10 h-10 text-[var(--primary)] animate-spin" />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-8 animated-fade relative">
      <div className="flex justify-between items-start border-b border-slate-200 pb-5 z-10 relative">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 font-heading flex items-center gap-3">
            <Users className="w-7 h-7 text-amber-600" />
            My Team Management
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Manage your permanent team members and temporary transfers.
          </p>
        </div>
        <button
          onClick={() => setIsTransferModalOpen(true)}
          className="bg-amber-500 hover:bg-amber-400 text-slate-950 px-4 py-2 rounded-lg text-xs font-bold uppercase tracking-wider flex items-center gap-2 transition-colors shadow-sm"
        >
          <ArrowRightLeft className="w-4 h-4" />
          Transfer Member Out
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 z-10 relative">
        
        {/* Left Column: Permanent Members */}
        <div className="flex flex-col gap-4">
          <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
            <CheckCircle className="w-4 h-4 text-emerald-600" />
            Permanent Team Members ({permanentMembers.length})
          </h2>
          
          <div className="flex flex-col gap-3">
            {permanentMembers.length === 0 ? (
              <div className="bg-slate-50 border border-slate-200 p-6 rounded-xl text-center text-sm text-slate-500">No permanent team members assigned.</div>
            ) : (
              permanentMembers.map(perm => (
                <div key={perm.team_member_id} className={`bg-white border border-slate-200 shadow-sm p-4 rounded-xl flex justify-between items-center border-l-4 ${perm.isTransferredOut ? 'border-l-amber-500 opacity-80' : 'border-l-emerald-500'}`}>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">{perm.member?.name || 'Unknown'}</h3>
                    <div className="flex items-center gap-3 mt-1">
                      <span className="text-[11px] text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded border border-slate-200 font-mono">{perm.member?.employee_id || 'No ID'}</span>
                      {perm.isTransferredOut && (
                        <span className="text-[10px] font-bold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded flex items-center gap-1">
                          <UserMinus className="w-3 h-3" /> Transferred to {perm.transferDetails?.dest?.name}
                        </span>
                      )}
                    </div>
                  </div>
                  <div>
                    {/* Status Badge */}
                    {!perm.isTransferredOut && (
                      <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-full">
                        Active
                      </span>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Right Column: Transferred In & Out */}
        <div className="flex flex-col gap-6">
          
          {/* Transferred In */}
          <div className="flex flex-col gap-4">
            <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-purple-600" />
              Transferred In (Temporary) ({transferredIn.length})
            </h2>
            <div className="flex flex-col gap-3">
              {transferredIn.length === 0 ? (
                <div className="bg-slate-50 border border-slate-200 p-6 rounded-xl text-center text-sm text-slate-500">No temporary members currently transferred to you.</div>
              ) : (
                transferredIn.map(tIn => (
                  <div key={tIn.id} className="bg-white border border-slate-200 shadow-sm p-4 rounded-xl flex flex-col gap-3 border-l-4 border-l-amber-500 relative overflow-hidden group">
                    <div className="absolute top-0 right-0 p-2 opacity-5 text-slate-400"><UserPlus className="w-16 h-16" /></div>
                    <div className="flex justify-between items-start relative z-10">
                      <div>
                        <h3 className="text-sm font-bold text-slate-900">{tIn.member?.name || 'Unknown'}</h3>
                        <p className="text-[11px] text-slate-500 mt-1">
                          From: <strong className="text-slate-800">{tIn.original?.name}</strong> • Date: {new Date(tIn.transfer_date).toLocaleDateString('en-GB').replace(/\//g, ':')}
                        </p>
                        {tIn.remarks && (
                          <p className="text-[11px] text-slate-700 mt-2 bg-slate-50 border border-slate-200 p-2 rounded-lg italic">&ldquo;{tIn.remarks}&rdquo;</p>
                        )}
                      </div>
                      <button
                        onClick={() => handleReturnMember(tIn)}
                        disabled={actionLoading}
                        className="bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1"
                        title="Return to original Team Leader"
                      >
                        <ArrowLeftRight className="w-3 h-3" />
                        Return
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

        </div>
      </div>

      {/* Transfer History */}
      <div className="flex flex-col gap-4 mt-4 z-10 relative">
        <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
          <Clock className="w-4 h-4 text-amber-600" />
          Transfer History
        </h2>
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-700">
              <thead className="text-[10px] uppercase text-slate-700 bg-slate-50 border-b border-slate-200 font-semibold">
                <tr>
                  <th className="px-4 py-3">Employee</th>
                  <th className="px-4 py-3">From TL</th>
                  <th className="px-4 py-3">To TL</th>
                  <th className="px-4 py-3">Transfer Date</th>
                  <th className="px-4 py-3">Return Date</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {transferHistory.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-500">No transfer history found.</td>
                  </tr>
                ) : (
                  transferHistory.map(hist => (
                    <tr key={hist.id} className="hover:bg-slate-50/80 transition">
                      <td className="px-4 py-3 font-semibold text-slate-900">{hist.member?.name}</td>
                      <td className="px-4 py-3 text-slate-700">{hist.original?.name}</td>
                      <td className="px-4 py-3 text-slate-700">{hist.dest?.name}</td>
                      <td className="px-4 py-3 text-slate-600">{new Date(hist.transfer_date).toLocaleDateString('en-GB').replace(/\//g, ':')}</td>
                      <td className="px-4 py-3 text-slate-600">{hist.return_date ? new Date(hist.return_date).toLocaleDateString('en-GB').replace(/\//g, ':') : '-'}</td>
                      <td className="px-4 py-3">
                        {hist.status === 'active' ? (
                          <span className="text-[10px] font-bold text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded-full">Active</span>
                        ) : (
                          <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">Returned</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Transfer Modal */}
      {isTransferModalOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[100] flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-md overflow-hidden shadow-2xl">
            <div className="p-5 border-b border-slate-200 flex justify-between items-center bg-slate-50">
              <h2 className="text-base font-bold text-slate-900 font-heading">Transfer Team Member</h2>
              <button onClick={() => setIsTransferModalOpen(false)} className="text-slate-400 hover:text-slate-700 text-lg leading-none">&times;</button>
            </div>
            <form onSubmit={handleTransferOut} className="p-5 flex flex-col gap-4">
              
              <div className="bg-amber-50 border border-amber-200 p-3 rounded-lg flex gap-3 text-xs text-amber-900">
                <AlertTriangle className="w-5 h-5 flex-shrink-0 text-amber-600" />
                <p>Transferring a member gives the destination TL temporary assignment rights. You will retain primary ownership.</p>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-[11px] font-bold text-slate-700 uppercase tracking-wider">Select Member</label>
                <select 
                  required
                  value={selectedMember}
                  onChange={e => setSelectedMember(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                >
                  <option value="">-- Choose Member --</option>
                  {permanentMembers.filter(p => !p.isTransferredOut).map(perm => {
                    const memberData = perm.member || perm.users; // Fallback in case of alias issue
                    if (!memberData) return null;
                    return (
                      <option key={perm.team_member_id} value={perm.team_member_id}>
                        {memberData.name} ({memberData.employee_id || 'No ID'})
                      </option>
                    );
                  })}
                </select>
                {permanentMembers.filter(p => !p.isTransferredOut).length === 0 && (
                  <p className="text-xs text-red-600 mt-1">No available permanent members to transfer.</p>
                )}
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-[11px] font-bold text-slate-700 uppercase tracking-wider">Destination Team Leader</label>
                <select 
                  required
                  value={destinationTL}
                  onChange={e => setDestinationTL(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                >
                  <option value="">-- Choose TL --</option>
                  {teamLeaders.map((tl: any) => (
                    <option key={tl.id} value={tl.id}>{tl.name}</option>
                  ))}
                </select>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-[11px] font-bold text-slate-700 uppercase tracking-wider">Remarks (Optional)</label>
                <textarea 
                  value={transferRemarks}
                  onChange={e => setTransferRemarks(e.target.value)}
                  rows={3}
                  placeholder="Reason for transfer, e.g., Workload balancing for Project X"
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500 resize-none"
                />
              </div>

              <div className="flex justify-end gap-3 mt-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsTransferModalOpen(false)}
                  className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={actionLoading || !selectedMember || !destinationTL}
                  className="bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 px-5 py-2 rounded-lg text-xs font-bold transition shadow-sm flex items-center gap-2"
                >
                  {actionLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                  Confirm Transfer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
