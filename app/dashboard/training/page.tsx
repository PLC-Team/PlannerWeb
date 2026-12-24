'use client';

import React, { useState, useEffect, useMemo } from 'react';
import useSWR from 'swr';
import { supabase } from '@/lib/supabase/client';
import useUser from '@/lib/hooks/useUser';
import { 
  BookOpen, Plus, Clock, CheckCircle, Calendar, X,
  Loader2, FileText, User as UserIcon, Save, Search, 
  Filter, AlertCircle, TrendingUp, MoreVertical,
  Paperclip, History, ArrowRight, Users
} from 'lucide-react';
import { TrainingRequest, TrainingRequestStatus, TrainingRequestPriority } from '@/types';
import { getTrainingAttendees, joinTrainingAction, getAllTrainingAttendeeCounts } from '@/app/actions/training';

export default function TrainingDashboardPage() {
  const { user, loading: userLoading } = useUser();
  const isManagerOrAdmin = ['manager', 'admin'].includes(user?.role || '');

  // Main UI States
  const [isNewRequestModalOpen, setIsNewRequestModalOpen] = useState(false);
  const [isPlanModalOpen, setIsPlanModalOpen] = useState(false);
  
  // Drawer States
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [selectedRequest, setSelectedRequest] = useState<(TrainingRequest & { requester?: { name: string }, trainer?: { name: string } }) | null>(null);

  // Form states for New Request / Plan Training
  const [topic, setTopic] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<TrainingRequestPriority>('medium');
  const [remarks, setRemarks] = useState('');
  
  const [planDate, setPlanDate] = useState('');
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [location, setLocation] = useState('');
  const [planTrainer, setPlanTrainer] = useState('');
  
  // Manage Form states (in Drawer)
  const [manageStatus, setManageStatus] = useState<TrainingRequestStatus>('requested');
  const [scheduledDate, setScheduledDate] = useState('');
  const [trainerName, setTrainerName] = useState('');
  const [managerRemarks, setManagerRemarks] = useState('');
  
  // Trainer Fulfilment Form States
  const [trainingDuration, setTrainingDuration] = useState('');
  const [trainingMode, setTrainingMode] = useState<'online'|'offline'>('online');
  const [trainerLocation, setTrainerLocation] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);

  // Filter States
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');

  // Attendees State
  const [attendees, setAttendees] = useState<{ user_id: string, name: string }[]>([]);
  const [isLoadingAttendees, setIsLoadingAttendees] = useState(false);

  // Fetch training requests
  const fetchRequests = async () => {
    if (!user) return [];
    
    let query = supabase
      .from('training_requests')
      .select('*, requester:users!training_requests_requested_by_fkey(name), trainer:users!training_requests_trainer_id_fkey(name)')
      .order('created_at', { ascending: false });

    const { data, error } = await query;
    if (error) {
      console.error('Error fetching training requests:', error);
      return [];
    }

    const attendeeCounts = await getAllTrainingAttendeeCounts();

    return data.map((req: any) => ({
      ...req,
      attendees_count: attendeeCounts[req.id] || 0
    })) as (TrainingRequest & { requester?: { name: string }, trainer?: { name: string }, attendees_count?: number })[];
  };

  const { data: requests, mutate, isValidating } = useSWR(
    user ? `training_requests_${user.id}` : null,
    fetchRequests
  );

  const requestList = requests || [];

  // KPI Calculations
  const pendingCount = requestList.filter(r => ['requested', 'under_review'].includes(r.status)).length;

  const scheduledCount = requestList.filter(r => r.status === 'scheduled').length;
  const completedCount = requestList.filter(r => r.status === 'completed').length;

  // Filtered List for Table
  const filteredRequests = requestList.filter(req => {
    const matchesSearch = req.topic.toLowerCase().includes(searchQuery.toLowerCase()) || 
                         (req.requester?.name || '').toLowerCase().includes(searchQuery.toLowerCase());
    const matchesStatus = statusFilter === 'all' || req.status === statusFilter;
    const matchesPriority = priorityFilter === 'all' || req.priority === priorityFilter;
    return matchesSearch && matchesStatus && matchesPriority;
  });

  const handleOpenNewModal = () => {
    setTopic('');
    setDescription('');
    setPriority('medium');
    setRemarks('');
    setIsNewRequestModalOpen(true);
  };

  const handleOpenDrawer = (req: TrainingRequest & { requester?: { name: string }, trainer?: { name: string } }) => {
    setSelectedRequest(req);
    setManageStatus(req.status);
    setScheduledDate(req.scheduled_date || '');
    setStartTime(req.start_time || '');
    setEndTime(req.end_time || '');
    setTrainerName(req.trainer_name || '');
    setManagerRemarks(req.manager_remarks || '');
    setTrainingDuration(req.training_duration || '');
    setTrainingMode(req.training_mode || 'online');
    setTrainerLocation(req.location || '');
    setAttendees([]);
    fetchAttendees(req.id);
    setIsDrawerOpen(true);
  };

  const fetchAttendees = async (trainingId: string) => {
    setIsLoadingAttendees(true);
    try {
      const attendeesData = await getTrainingAttendees(trainingId);
      setAttendees(attendeesData);
    } catch (err) {
      console.error('Error fetching attendees', err);
    } finally {
      setIsLoadingAttendees(false);
    }
  };

  const handleJoinTraining = async () => {
    if (!user || !selectedRequest) return;
    setIsSubmitting(true);
    try {
      await joinTrainingAction(selectedRequest.id, user.id);
      await fetchAttendees(selectedRequest.id);
    } catch (err: any) {
      alert('Error joining training: ' + err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const submitNewRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setIsSubmitting(true);

    try {
      let managerId = null;
      if (user.role === 'team_member' || user.role === 'team_leader') {
        const { data: hierarchy } = await supabase
          .from('hierarchy')
          .select('manager_id, team_leader_id')
          .or(`team_member_id.eq.${user.id},team_leader_id.eq.${user.id}`)
          .single();
        if (hierarchy) managerId = hierarchy.manager_id;
      }

      const { error } = await supabase
        .from('training_requests')
        .insert({
          topic, description, priority, remarks,
          request_type: 'request',
          requested_by: user.id, manager_id: managerId
        });

      if (error) throw error;

      if (managerId) {
        await supabase.from('notifications').insert({
          user_id: managerId,
          title: 'New Training Request',
          message: `${user.name} has requested training on "${topic}".`
        });
      }

      setIsNewRequestModalOpen(false);
      mutate();
    } catch (err: any) {
      alert('Error submitting request: ' + err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const submitPlanRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setIsSubmitting(true);

    try {
      // 1. Insert the planned session
      const { data: newSession, error } = await supabase
        .from('training_requests')
        .insert({
          topic, description, priority: 'medium', remarks,
          request_type: 'planned',
          status: 'scheduled',
          scheduled_date: planDate,
          start_time: startTime,
          end_time: endTime,
          location,
          trainer_name: planTrainer,
          requested_by: user.id,
          manager_id: null
        })
        .select()
        .single();

      if (error) throw error;

      // 2. Notify all employees
      // Fetch all user IDs
      const { data: allUsers, error: usersError } = await supabase.from('users').select('id');
      if (!usersError && allUsers) {
        const notificationPayloads = allUsers
          .filter((u: any) => u.id !== user.id)
          .map((u: any) => ({
            user_id: u.id,
            title: 'New Training Scheduled',
            message: `${user.name} has scheduled a training: "${topic}" on ${new Date(planDate).toLocaleDateString()}.`
          }));
        
        if (notificationPayloads.length > 0) {
          await supabase.from('notifications').insert(notificationPayloads);
        }
      }

      // Email Mock
      console.log(`[Email Mock] Sent email notifications to all employees for training: ${topic}`);

      setIsPlanModalOpen(false);
      mutate();
    } catch (err: any) {
      alert('Error planning training: ' + err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const takeOwnership = async () => {
    if (!selectedRequest || !user) return;
    setIsSubmitting(true);
    try {
      const { error } = await supabase
        .from('training_requests')
        .update({
          status: 'trainer_assigned',
          trainer_id: user.id
        })
        .eq('id', selectedRequest.id);

      if (error) throw error;

      await supabase.from('notifications').insert({
        user_id: selectedRequest.requested_by,
        title: 'Trainer Assigned',
        message: `${user.name} has volunteered to conduct your requested training: "${selectedRequest.topic}".`
      });

      setIsDrawerOpen(false);
      mutate();
    } catch (err: any) {
      alert('Error taking ownership: ' + err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const submitTrainerSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRequest || !user) return;
    setIsSubmitting(true);
    try {
      const { error } = await supabase
        .from('training_requests')
        .update({
          status: 'scheduled',
          scheduled_date: scheduledDate || null,
          start_time: startTime || null,
          end_time: endTime || null,
          location: trainerLocation || null,
          training_mode: trainingMode,
          training_duration: trainingDuration || null
        })
        .eq('id', selectedRequest.id);

      if (error) throw error;

      // Notify Requestor
      await supabase.from('notifications').insert({
        user_id: selectedRequest.requested_by,
        title: 'Training Scheduled',
        message: `Your training "${selectedRequest.topic}" has been scheduled for ${scheduledDate}.`
      });

      // Notify all employees
      const { data: allUsers } = await supabase.from('users').select('id');
      if (allUsers) {
        const payloads = allUsers
          .filter((u: any) => u.id !== user.id && u.id !== selectedRequest.requested_by)
          .map((u: any) => ({
            user_id: u.id,
            title: 'New Training Scheduled',
            message: `${user.name} scheduled a new session: "${selectedRequest.topic}".`
          }));
        if (payloads.length > 0) {
          await supabase.from('notifications').insert(payloads);
        }
      }

      console.log(`[Email Mock] Sent emails for scheduled training: ${selectedRequest.topic}`);

      setIsDrawerOpen(false);
      mutate();
    } catch (err: any) {
      alert('Error scheduling training: ' + err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleMarkCompleted = async () => {
    if (!selectedRequest || !user) return;
    setIsSubmitting(true);

    try {
      const { error } = await supabase
        .from('training_requests')
        .update({ status: 'completed' })
        .eq('id', selectedRequest.id);

      if (error) throw error;

      await supabase.from('notifications').insert({
        user_id: selectedRequest.requested_by,
        title: 'Training Completed',
        message: `Your training request "${selectedRequest.topic}" has been marked as completed by the trainer.`
      });

      setIsDrawerOpen(false);
      mutate();
    } catch (err: any) {
      alert('Error marking training as completed: ' + err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const submitManageRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRequest || !user) return;
    setIsSubmitting(true);

    try {
      const { error } = await supabase
        .from('training_requests')
        .update({
          status: manageStatus,
          manager_remarks: managerRemarks
        })
        .eq('id', selectedRequest.id);

      if (error) throw error;

      await supabase.from('notifications').insert({
        user_id: selectedRequest.requested_by,
        title: 'Training Request Updated',
        message: `Your request for "${selectedRequest.topic}" was updated to ${manageStatus.replace('_', ' ')}.`
      });

      setIsDrawerOpen(false);
      mutate();
    } catch (err: any) {
      alert('Error updating request: ' + err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  if (userLoading) {
    return <div className="min-h-screen flex items-center justify-center bg-white"><Loader2 className="w-8 h-8 animate-spin text-amber-500" /></div>;
  }

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'requested': return 'bg-amber-50 text-amber-800 border-amber-200';
      case 'under_review': return 'bg-amber-50 text-amber-800 border-amber-200';
      case 'approved': return 'bg-sky-50 text-sky-800 border-sky-200';
      case 'scheduled': return 'bg-purple-50 text-purple-700 border-purple-200';
      case 'completed': return 'bg-emerald-50 text-emerald-700 border-emerald-200';
      case 'rejected': return 'bg-red-50 text-red-700 border-red-200';
      default: return 'bg-slate-100 text-slate-700 border-slate-200';
    }
  };

  const getPriorityColor = (p: string | null) => {
    switch (p) {
      case 'high': return 'bg-red-50 text-red-700 border border-red-200';
      case 'medium': return 'bg-amber-50 text-amber-800 border border-amber-200';
      case 'low': return 'bg-emerald-50 text-emerald-700 border border-emerald-200';
      default: return 'bg-slate-100 text-slate-700';
    }
  };

  return (
    <div className="min-h-screen bg-white p-4 sm:p-6 font-sans text-slate-900 pb-24">
      <div className="max-w-[1400px] mx-auto space-y-6">
        
        {/* Header Section */}
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-white p-6 rounded-2xl shadow-sm border border-slate-200">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-3">
              <div className="p-2 bg-amber-50 border border-amber-200 rounded-xl">
                <BookOpen className="w-6 h-6 text-amber-600" />
              </div>
              Training Requests
            </h1>
            <p className="text-slate-500 mt-1 text-sm">Request, manage and track employee training programs</p>
          </div>
          <div className="flex gap-3">
            <button
              onClick={() => setIsPlanModalOpen(true)}
              className="group flex items-center justify-center gap-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 px-5 py-2.5 rounded-lg text-xs font-semibold transition-all shadow-xs"
            >
              <Calendar className="w-4 h-4 text-amber-600 transition-transform group-hover:scale-110" />
              Plan Training
            </button>
            {!isManagerOrAdmin && (
              <button
                onClick={handleOpenNewModal}
                className="group flex items-center justify-center gap-2 bg-amber-500 hover:bg-amber-400 text-slate-950 px-5 py-2.5 rounded-lg text-xs font-bold transition-all shadow-sm"
              >
                <Plus className="w-4 h-4 transition-transform group-hover:rotate-90" />
                New Request
              </button>
            )}
          </div>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm hover:border-slate-300 transition group">
            <div className="flex justify-between items-start">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">Pending Requests</p>
                <p className="text-3xl font-bold text-slate-900">{pendingCount}</p>
              </div>
              <div className="p-3 bg-amber-50 border border-amber-200 text-amber-600 rounded-xl group-hover:scale-105 transition-transform">
                <Clock className="w-6 h-6" />
              </div>
            </div>
          </div>
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm hover:border-slate-300 transition group">
            <div className="flex justify-between items-start">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">Scheduled Trainings</p>
                <p className="text-3xl font-bold text-slate-900">{scheduledCount}</p>
              </div>
              <div className="p-3 bg-purple-50 border border-purple-200 text-purple-600 rounded-xl group-hover:scale-105 transition-transform">
                <Calendar className="w-6 h-6" />
              </div>
            </div>
          </div>
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm hover:border-slate-300 transition group">
            <div className="flex justify-between items-start">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1">Completed Trainings</p>
                <p className="text-3xl font-bold text-slate-900">{completedCount}</p>
              </div>
              <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-600 rounded-xl group-hover:scale-105 transition-transform">
                <CheckCircle className="w-6 h-6" />
              </div>
            </div>
          </div>
        </div>

        {/* Data Grid Section */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col">
          
          {/* Filters Bar */}
          <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row gap-4 items-center justify-between bg-white">
            <div className="relative w-full sm:max-w-xs">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input 
                type="text" 
                placeholder="Search requests..." 
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-4 py-2 bg-slate-50 border border-slate-300 rounded-lg text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500 focus:border-transparent transition-all"
              />
            </div>
            <div className="flex items-center gap-3 w-full sm:w-auto">
              <select 
                value={statusFilter} 
                onChange={(e) => setStatusFilter(e.target.value)}
                className="bg-slate-50 border border-slate-300 text-slate-800 text-xs font-medium rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-amber-500"
              >
                <option value="all">All Statuses</option>
                <option value="requested">Requested</option>
                <option value="scheduled">Scheduled</option>
                <option value="completed">Completed</option>
              </select>
              <button 
                onClick={() => { setSearchQuery(''); setStatusFilter('all'); }}
                className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg border border-slate-200 transition-colors"
                title="Reset Filters"
              >
                <Filter className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Table */}
          <div className="overflow-x-auto min-h-[300px]">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-700 uppercase tracking-wider">
                  <th className="py-3.5 px-6">ID</th>
                  <th className="py-3.5 px-6">Topic</th>
                  {isManagerOrAdmin && <th className="py-3.5 px-6">Requested By</th>}
                  <th className="py-3.5 px-6">Trainer</th>
                  <th className="py-3.5 px-6">Attendees</th>
                  <th className="py-3.5 px-6">Request Date</th>
                  <th className="py-3.5 px-6">Scheduled Date</th>
                  <th className="py-3.5 px-6">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {isValidating && requestList.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-20 text-center">
                      <Loader2 className="w-6 h-6 animate-spin text-amber-500 mx-auto" />
                    </td>
                  </tr>
                ) : filteredRequests.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-20">
                      <div className="flex flex-col items-center justify-center text-center">
                        <div className="w-16 h-16 bg-slate-100 border border-slate-200 rounded-full flex items-center justify-center mb-4">
                          <BookOpen className="w-8 h-8 text-slate-400" />
                        </div>
                        <h3 className="text-lg font-bold text-slate-900 mb-1">No Training Requests Yet</h3>
                        <p className="text-slate-500 text-sm max-w-sm mb-6">There are currently no requests matching your criteria. Create a new request to get started.</p>
                        {!isManagerOrAdmin && (
                          <div className="flex gap-2 justify-center">
                            <button onClick={handleOpenNewModal} className="text-xs font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-sm px-4 py-2 rounded-lg transition-colors">
                              Request Training
                            </button>
                            <button onClick={() => setIsPlanModalOpen(true)} className="text-xs font-semibold bg-white text-slate-700 border border-slate-300 shadow-xs px-4 py-2 rounded-lg hover:bg-slate-50 transition-colors">
                              Plan Training
                            </button>
                          </div>
                        )}
                      </div>
                    </td>
                  </tr>
                ) : (
                  filteredRequests.map((req) => (
                    <tr 
                      key={req.id} 
                      onClick={() => handleOpenDrawer(req)}
                      className="hover:bg-slate-50/80 cursor-pointer transition-colors group"
                    >
                      <td className="py-3.5 px-6 text-xs text-slate-600 font-mono">
                        <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 font-bold text-slate-800">
                          TR-{req.id.substring(0, 4).toUpperCase()}
                        </span>
                      </td>
                      
                      <td className="py-3.5 px-6">
                        <p className="text-xs font-bold text-slate-900">{req.topic}</p>
                      </td>
                      {isManagerOrAdmin && (
                        <td className="py-3.5 px-6">
                          <div className="flex items-center gap-2">
                            <div className="w-6 h-6 rounded-full bg-amber-50 border border-amber-200 flex items-center justify-center">
                              <span className="text-xs font-bold text-amber-800">
                                {req.requester?.name?.charAt(0) || 'U'}
                              </span>
                            </div>
                            <span className="text-xs font-medium text-slate-700">{req.requester?.name || 'Unknown'}</span>
                          </div>
                        </td>
                      )}
                      <td className="py-3.5 px-6 text-xs font-medium text-slate-800">{req.trainer?.name || req.trainer_name || '-'}</td>
                      <td className="py-3.5 px-6 text-xs font-bold text-emerald-700">
                        {(req.attendees_count || 0) > 0 ? (
                          <div className="flex items-center gap-1.5">
                            <Users className="w-3.5 h-3.5" />
                            {req.attendees_count || 0}
                          </div>
                        ) : '-'}
                      </td>
                      <td className="py-3.5 px-6 text-xs text-slate-600">
                        {new Date(req.created_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
                      </td>
                      <td className="py-3.5 px-6 text-xs text-slate-600">
                        {req.scheduled_date ? new Date(req.scheduled_date).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '-'}
                      </td>
                      <td className="py-3.5 px-6">
                        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${getStatusColor(req.status)} capitalize`}>
                          {req.status.replace('_', ' ')}
                        </span>
                      </td>
                      
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Centered Modal */}
      {isDrawerOpen && selectedRequest && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="absolute inset-0 z-0" onClick={() => setIsDrawerOpen(false)} />
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[90vh] border border-slate-200 relative z-10 animate-fade-in">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <h2 className="text-lg font-bold text-slate-900">Request Details</h2>
              <button onClick={() => setIsDrawerOpen(false)} className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-full transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>
            
            <div className="flex-1 overflow-y-auto p-6 bg-white">
              <div className="bg-slate-50/60 rounded-xl border border-slate-200 p-5 mb-6">
                <div className="flex justify-between items-start mb-4">
                  <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold border ${getStatusColor(selectedRequest.status)} capitalize`}>
                    {selectedRequest.status.replace('_', ' ')}
                  </span>
                  <span className="text-xs text-slate-600 font-mono bg-slate-100 px-2 py-0.5 rounded border border-slate-200">TR-{selectedRequest.id.substring(0,8).toUpperCase()}</span>
                </div>
                <h3 className="text-xl font-bold text-slate-900 mb-2">{selectedRequest.topic}</h3>
                <p className="text-sm text-slate-700 leading-relaxed mb-4">{selectedRequest.description}</p>
                
                <div className="flex flex-col gap-3 text-sm text-slate-600 pt-4 border-t border-slate-200">
                  <div className="flex gap-2">
                    <span className="font-semibold text-slate-700 w-28">Request By:</span>
                    <span className="text-slate-900 font-medium">{selectedRequest.requester?.name || 'Unknown'}</span>
                  </div>
                  <div className="flex gap-2">
                    <span className="font-semibold text-slate-700 w-28">Request Date:</span>
                    <span className="text-slate-900">{new Date(selectedRequest.created_at).toLocaleDateString()}</span>
                  </div>

                  <div className="mt-4 pt-4 border-t border-slate-200">
                    <h4 className="text-slate-900 font-bold mb-3 text-base">Training Detail</h4>
                    <div className="flex flex-col gap-3">
                      <div className="flex gap-2">
                        <span className="font-semibold text-slate-700 w-24">Trainer:</span>
                        <span className="text-slate-900 font-medium">{selectedRequest.trainer?.name || selectedRequest.trainer_name || '-'}</span>
                      </div>
                      <div className="flex gap-2">
                        <span className="font-semibold text-slate-700 w-24">Date:</span>
                        <span className="text-slate-900">{selectedRequest.scheduled_date ? new Date(selectedRequest.scheduled_date).toLocaleDateString() : '-'}</span>
                      </div>
                      <div className="flex gap-2">
                        <span className="font-semibold text-slate-700 w-24">Time:</span>
                        <span className="text-slate-900">
                          {selectedRequest.start_time || '-'} 
                          {selectedRequest.end_time ? ` to ${selectedRequest.end_time}` : ''}
                        </span>
                      </div>
                      <div className="flex gap-2">
                        <span className="font-semibold text-slate-700 w-24">Venue:</span>
                        <span className="text-slate-900">{selectedRequest.location || '-'}</span>
                      </div>
                      <div className="flex gap-2 items-center">
                        <span className="font-semibold text-slate-700 w-24">Attendee:</span>
                        <span className="text-emerald-700 font-bold bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">{attendees.length}</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Team Member: Take Ownership */}
              {!isManagerOrAdmin && selectedRequest.status === 'requested' && selectedRequest.request_type !== 'planned' && (
                <div className="mb-6 bg-amber-50 border border-amber-200 p-4 rounded-xl">
                  <h4 className="text-sm font-bold text-amber-900 mb-2">Volunteer to Train</h4>
                  <p className="text-xs text-amber-800 mb-4">You can take ownership of this requested topic and conduct the training session.</p>
                  <button 
                    onClick={takeOwnership} 
                    disabled={isSubmitting}
                    className="w-full py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-lg font-bold text-xs flex items-center justify-center gap-2 transition-colors shadow-sm"
                  >
                    {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserIcon className="w-4 h-4" />}
                    Take Ownership
                  </button>
                </div>
              )}

              {/* Join Training */}
              {(selectedRequest.status === 'scheduled' || selectedRequest.status === 'completed' || selectedRequest.status === 'in_progress') && !attendees.some(a => a.user_id === user?.id) && (
                <div className="mb-6 bg-sky-50 border border-sky-200 p-4 rounded-xl flex items-center justify-between gap-4">
                  <div>
                    <h4 className="text-sm font-bold text-sky-900 mb-1">Interested in this training?</h4>
                    <p className="text-xs text-sky-700">Join to get updates and be counted as an attendee.</p>
                  </div>
                  <button 
                    onClick={handleJoinTraining} 
                    disabled={isSubmitting}
                    className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-lg font-bold text-xs flex items-center justify-center gap-2 transition-colors shadow-sm shrink-0"
                  >
                    {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                    Join Training
                  </button>
                </div>
              )}

              {/* Attendees List */}
              {(selectedRequest.status === 'scheduled' || selectedRequest.status === 'completed' || selectedRequest.status === 'in_progress') && (
                <div className="mb-6">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3 flex items-center gap-2">
                    <Users className="w-4 h-4" /> Attendees ({attendees.length})
                  </h4>
                  {isLoadingAttendees ? (
                    <div className="p-4 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-amber-500" /></div>
                  ) : attendees.length > 0 ? (
                    <div className="bg-slate-50 rounded-xl border border-slate-200 p-4 flex flex-wrap gap-2">
                      {attendees.map(a => (
                        <span key={a.user_id} className="inline-flex items-center px-3 py-1 rounded-full bg-white text-slate-800 text-xs font-medium border border-slate-200">
                          {a.name}
                          {a.user_id === user?.id && <span className="ml-1 text-amber-700 font-semibold">(You)</span>}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm text-slate-500 italic">No one has joined yet.</p>
                  )}
                </div>
              )}

              {/* Trainer Scheduling Form */}
              {user?.id === selectedRequest.trainer_id && selectedRequest.status !== 'completed' && (
                <div className="mb-6">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">Trainer: Schedule Session</h4>
                  <form onSubmit={submitTrainerSchedule} className="bg-slate-50 rounded-xl border border-slate-200 p-5 space-y-4">
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Date</label>
                        <input type="date" required value={scheduledDate} onChange={(e) => setScheduledDate(e.target.value)} className="w-full bg-white border border-slate-300 text-slate-900 text-sm rounded-lg p-2 focus:ring-2 focus:ring-amber-500 focus:outline-none" />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Duration</label>
                        <input type="text" placeholder="e.g. 1.5 hours" value={trainingDuration} onChange={(e) => setTrainingDuration(e.target.value)} className="w-full bg-white border border-slate-300 text-slate-900 text-sm rounded-lg p-2 focus:ring-2 focus:ring-amber-500 focus:outline-none" />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Start Time</label>
                        <input type="time" required value={startTime} onChange={(e) => setStartTime(e.target.value)} className="w-full bg-white border border-slate-300 text-slate-900 text-sm rounded-lg p-2 focus:ring-2 focus:ring-amber-500 focus:outline-none" />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">End Time</label>
                        <input type="time" required value={endTime} onChange={(e) => setEndTime(e.target.value)} className="w-full bg-white border border-slate-300 text-slate-900 text-sm rounded-lg p-2 focus:ring-2 focus:ring-amber-500 focus:outline-none" />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Mode</label>
                      <select value={trainingMode} onChange={(e) => setTrainingMode(e.target.value as 'online'|'offline')} className="w-full bg-white border border-slate-300 text-slate-900 text-sm rounded-lg p-2 focus:ring-2 focus:ring-amber-500 focus:outline-none">
                        <option value="online">Online</option>
                        <option value="offline">Offline</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">{trainingMode === 'online' ? 'Meeting Link' : 'Location'}</label>
                      <input type="text" required placeholder={trainingMode === 'online' ? 'https://meet.google.com/...' : 'Room 101'} value={trainerLocation} onChange={(e) => setTrainerLocation(e.target.value)} className="w-full bg-white border border-slate-300 text-slate-900 text-sm rounded-lg p-2 focus:ring-2 focus:ring-amber-500 focus:outline-none" />
                    </div>
                    <button type="submit" disabled={isSubmitting} className="w-full py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-lg font-bold text-xs flex items-center justify-center gap-2 transition-colors shadow-sm">
                      {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Calendar className="w-4 h-4" />}
                      Schedule & Notify
                    </button>
                  </form>
                </div>
              )}

              {/* Trainer Action: Mark Complete */}
              {user?.id === selectedRequest.trainer_id && selectedRequest.status === 'scheduled' && (
                <div className="mb-6">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">Complete Training</h4>
                  <div className="bg-emerald-50/70 rounded-xl border border-emerald-200 p-5 text-center">
                    <p className="text-sm text-emerald-900 mb-4">Has this training session been completed successfully?</p>
                    <button 
                      onClick={handleMarkCompleted}
                      disabled={isSubmitting}
                      className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold text-xs flex items-center justify-center gap-2 transition-colors shadow-sm"
                    >
                      {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />}
                      Mark Training as Completed
                    </button>
                  </div>
                </div>
              )}

              {/* Management Form (Only for Manager/Admin) */}
              {isManagerOrAdmin && (
                <div className="mb-6">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">Manager Actions</h4>
                  <form onSubmit={submitManageRequest} className="bg-slate-50 rounded-xl border border-slate-200 p-5 space-y-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Status Override</label>
                      <select 
                        value={manageStatus}
                        onChange={(e) => setManageStatus(e.target.value as any)}
                        className="w-full bg-white border border-slate-300 text-slate-900 text-sm rounded-lg p-2 focus:ring-2 focus:ring-amber-500 focus:outline-none"
                      >
                        <option value="requested">Requested</option>
                        <option value="scheduled">Scheduled</option>
                        <option value="completed">Completed</option>
                        <option value="cancelled">Cancelled</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">Manager Remarks</label>
                      <textarea 
                        value={managerRemarks}
                        onChange={(e) => setManagerRemarks(e.target.value)}
                        className="w-full bg-white border border-slate-300 text-slate-900 text-sm rounded-lg p-2 focus:ring-2 focus:ring-amber-500 focus:outline-none min-h-[80px]"
                        placeholder="Provide internal feedback..."
                      />
                    </div>
                    <button type="submit" disabled={isSubmitting} className="w-full bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs py-2.5 rounded-lg transition-colors flex items-center justify-center gap-2 shadow-sm">
                      {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                      Update Request
                    </button>
                    <button type="button" onClick={async () => {
                      if (confirm('Are you sure you want to delete this request?')) {
                        await supabase.from('training_requests').delete().eq('id', selectedRequest.id);
                        setIsDrawerOpen(false);
                        mutate();
                      }
                    }} className="w-full bg-red-50 text-red-700 border border-red-200 font-bold text-xs py-2.5 rounded-lg hover:bg-red-100 transition-colors mt-2">
                      Delete Request
                    </button>
                  </form>
                </div>
              )}
              {/* View Only Remarks for Employees */}
              {!isManagerOrAdmin && (
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">Scheduling & Remarks</h4>
                  <div className="bg-slate-50 rounded-xl border border-slate-200 p-5 space-y-4 text-sm">
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <p className="text-slate-500 text-xs font-semibold mb-1">Scheduled Date</p>
                        <p className="text-slate-900 font-medium">{selectedRequest.scheduled_date ? new Date(selectedRequest.scheduled_date).toLocaleDateString() : 'Pending'}</p>
                      </div>
                      <div>
                        <p className="text-slate-500 text-xs font-semibold mb-1">Trainer</p>
                        <p className="text-slate-900 font-medium">{selectedRequest.trainer?.name || selectedRequest.trainer_name || 'Unassigned'}</p>
                      </div>
                    </div>
                    <div>
                      <p className="text-slate-500 text-xs font-semibold mb-1">Manager Remarks</p>
                      <div className="bg-white p-3 rounded-lg border border-slate-200 text-slate-700 min-h-[60px]">
                        {selectedRequest.manager_remarks || 'No remarks provided yet.'}
                      </div>
                    </div>
                  </div>
                </div>
              )}

            </div>
          </div>
        </div>
      )}

      {/* New Request Modal */}
      {isNewRequestModalOpen && !isManagerOrAdmin && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden flex flex-col">
            <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">New Training Request</h2>
              <button onClick={() => setIsNewRequestModalOpen(false)} className="text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 p-1.5 rounded-full transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>
            
            <form onSubmit={submitNewRequest} className="p-6 overflow-y-auto space-y-5 bg-white">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Topic *</label>
                <input 
                  type="text" 
                  required
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  className="w-full border-slate-300 rounded-xl p-2.5 border bg-slate-50 text-slate-900 focus:ring-2 focus:ring-amber-500 focus:border-transparent transition-all text-sm"
                  placeholder="e.g. Advanced TypeScript"
                />
              </div>
              
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Description / Purpose *</label>
                <textarea 
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full border-slate-300 rounded-xl p-2.5 border bg-slate-50 text-slate-900 focus:ring-2 focus:ring-amber-500 focus:border-transparent transition-all min-h-[100px] text-sm"
                  placeholder="Why is this training needed?"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Remarks</label>
                <textarea 
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  className="w-full border-slate-300 rounded-xl p-2.5 border bg-slate-50 text-slate-900 focus:ring-2 focus:ring-amber-500 focus:border-transparent transition-all min-h-[80px] text-sm"
                  placeholder="Additional comments..."
                />
              </div>

              <div className="pt-2 flex justify-end gap-3 border-t border-slate-100">
                <button type="button" onClick={() => setIsNewRequestModalOpen(false)} className="px-5 py-2.5 text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-xl text-xs font-semibold transition-colors">
                  Cancel
                </button>
                <button type="submit" disabled={isSubmitting} className="px-5 py-2.5 text-slate-950 bg-amber-500 hover:bg-amber-400 rounded-xl text-xs font-bold flex items-center gap-2 transition-colors shadow-sm">
                  {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                  Submit Request
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* New Plan Training Modal */}
      {isPlanModalOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <Calendar className="w-5 h-5 text-amber-600" />
                Plan a Training Session
              </h2>
              <button onClick={() => setIsPlanModalOpen(false)} className="text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 p-1.5 rounded-full transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>
            
            <form onSubmit={submitPlanRequest} className="p-6 overflow-y-auto space-y-5 bg-white">
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-xs text-amber-900 flex gap-3">
                <CheckCircle className="w-5 h-5 shrink-0 text-amber-600" />
                <p>This will schedule a new training and automatically notify <strong>all employees</strong>. No manager approval is required.</p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Topic *</label>
                <input 
                  type="text" 
                  required
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  className="w-full border-slate-300 rounded-xl p-2.5 border bg-slate-50 text-slate-900 focus:ring-2 focus:ring-amber-500 focus:border-transparent transition-all text-sm"
                  placeholder="e.g. Advanced React Patterns"
                />
              </div>
              
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Description / Agenda *</label>
                <textarea 
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full border-slate-300 rounded-xl p-2.5 border bg-slate-50 text-slate-900 focus:ring-2 focus:ring-amber-500 focus:border-transparent transition-all min-h-[100px] text-sm"
                  placeholder="What will you cover?"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Date *</label>
                  <input 
                    type="date" 
                    required
                    value={planDate}
                    onChange={(e) => setPlanDate(e.target.value)}
                    className="w-full border-slate-300 rounded-xl p-2.5 border bg-slate-50 text-slate-900 focus:ring-2 focus:ring-amber-500 focus:border-transparent transition-all text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Trainer Name *</label>
                  <input 
                    type="text" 
                    required
                    value={planTrainer}
                    onChange={(e) => setPlanTrainer(e.target.value)}
                    className="w-full border-slate-300 rounded-xl p-2.5 border bg-slate-50 text-slate-900 focus:ring-2 focus:ring-amber-500 focus:border-transparent transition-all text-sm"
                    placeholder="Who is leading this?"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Start Time *</label>
                  <input 
                    type="time" 
                    required
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="w-full border-slate-300 rounded-xl p-2.5 border bg-slate-50 text-slate-900 focus:ring-2 focus:ring-amber-500 focus:border-transparent transition-all text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">End Time *</label>
                  <input 
                    type="time" 
                    required
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="w-full border-slate-300 rounded-xl p-2.5 border bg-slate-50 text-slate-900 focus:ring-2 focus:ring-amber-500 focus:border-transparent transition-all text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Location / Meeting Link *</label>
                <input 
                  type="text" 
                  required
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  className="w-full border-slate-300 rounded-xl p-2.5 border bg-slate-50 text-slate-900 focus:ring-2 focus:ring-amber-500 focus:border-transparent transition-all text-sm"
                  placeholder="e.g. Conference Room A or Google Meet URL"
                />
              </div>

              <div className="pt-4 flex justify-end gap-3 border-t border-slate-200">
                <button type="button" onClick={() => setIsPlanModalOpen(false)} className="px-5 py-2.5 text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-xl text-xs font-semibold transition-colors">
                  Cancel
                </button>
                <button type="submit" disabled={isSubmitting} className="px-5 py-2.5 text-slate-950 bg-amber-500 hover:bg-amber-400 rounded-xl text-xs font-bold flex items-center gap-2 transition-colors shadow-sm">
                  {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Calendar className="w-4 h-4" />}
                  Schedule & Notify All
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}
