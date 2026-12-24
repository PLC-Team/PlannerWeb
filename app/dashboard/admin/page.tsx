'use client';

import React, { useState, useEffect, useMemo } from 'react';
import useSWR from 'swr';
import { createPortal } from 'react-dom';
import { useSearchParams, useRouter } from 'next/navigation';
import { supabase, supabaseSignUpClient } from '@/lib/supabase/client';
import useUser from '@/lib/hooks/useUser';
import { User, Hierarchy, ActivityLog, UserRole } from '@/types';
import { 
  Users, GitMerge, Database, Plus, Trash2, Edit2, 
  Search, Shield, CheckCircle, AlertCircle, Loader2,
  Lock, Mail, Star, RefreshCw, X, Key
} from 'lucide-react';
import { registerUserAction, deleteUserAction, resetUserPasswordAction } from '@/app/actions/admin';

export default function AdminDashboard() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { user: currentAdmin } = useUser();
  const currentTab = searchParams.get('tab') || 'users';

  // State Lists
  const [users, setUsers] = useState<User[]>([]);
  const [hierarchy, setHierarchy] = useState<Hierarchy[]>([]);
  const [logs, setLogs] = useState<ActivityLog[]>([]);

  // Loaders
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [loadingHierarchy, setLoadingHierarchy] = useState(false);
  const [loadingLogs, setLoadingLogs] = useState(false);

  // Forms - Create User
  const [newUserForm, setNewUserForm] = useState({
    employee_id: '',
    name: '',
    email: '',
    password: '',
    role: 'team_member' as UserRole,
    designation: '',
  });
  const [userFormError, setUserFormError] = useState('');
  const [userFormSuccess, setUserFormSuccess] = useState('');
  const [creatingUser, setCreatingUser] = useState(false);
  const [showRegisterModal, setShowRegisterModal] = useState(false);

  // Edit User State
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [editForm, setEditForm] = useState({ name: '', designation: '', role: 'team_member' as UserRole });
  const [updatingUser, setUpdatingUser] = useState(false);

  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);

  // Delete User State
  const [deleteConfirmUser, setDeleteConfirmUser] = useState<User | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  // Reset Password State
  const [resetPasswordUser, setResetPasswordUser] = useState<User | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [resettingPassword, setResettingPassword] = useState(false);
  const [resetPasswordError, setResetPasswordError] = useState('');
  const [resetPasswordSuccess, setResetPasswordSuccess] = useState('');

  // Forms - Create Hierarchy Mapping
  const [newHierarchyForm, setNewHierarchyForm] = useState({
    manager_id: '',
    team_leader_id: '',
    team_member_id: '',
  });
  const [hierarchyError, setHierarchyError] = useState('');
  const [hierarchySuccess, setHierarchySuccess] = useState('');
  const [creatingHierarchy, setCreatingHierarchy] = useState(false);
  const [showConfigModal, setShowConfigModal] = useState(false);

  // Filters
  const [searchUserQuery, setSearchUserQuery] = useState('');

  // Helper to compile hierarchical tree
  const getHierarchyTree = () => {
    const managers = users.filter(u => u.role === 'manager');
    const tls = users.filter(u => u.role === 'team_leader');
    const tms = users.filter(u => u.role === 'team_member');

    return managers.map(mgr => {
      const managerLinks = hierarchy.filter(h => h.manager_id === mgr.id);
      const uniqueTLIds = Array.from(new Set(managerLinks.map(l => l.team_leader_id)));
      
      const tlNodes = uniqueTLIds.map(tlId => {
        const tlUser = tls.find(u => u.id === tlId);
        const tmLinks = managerLinks.filter(l => l.team_leader_id === tlId && l.team_member_id);
        const tmUsers = tmLinks
          .map(l => tms.find(u => u.id === l.team_member_id))
          .filter((u): u is User => !!u);
        
        return {
          id: tlId,
          name: tlUser?.name || 'Unknown Team Leader',
          designation: tlUser?.designation || 'Team Leader',
          members: tmUsers.map(tm => ({
            id: tm.id,
            name: tm.name,
            designation: tm.designation || 'Team Member',
            linkId: tmLinks.find(l => l.team_member_id === tm.id)?.id
          })),
          linkId: managerLinks.find(l => l.team_leader_id === tlId && !l.team_member_id)?.id
        };
      });

      return {
        id: mgr.id,
        name: mgr.name,
        designation: mgr.designation || 'Operations Manager',
        teamLeaders: tlNodes
      };
    });
  };

  // Fetch Data Functions
  const fetchUsers = async () => {
    if (currentAdmin?.role !== 'admin') return null;
    const { data, error } = await supabase
      .from('users')
      .select('*')
      .order('employee_id', { ascending: true });
    if (error) throw error;
    return data || [];
  };

  const fetchHierarchy = async () => {
    if (currentAdmin?.role !== 'admin') return null;
    const { data, error } = await supabase
      .from('hierarchy')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) throw error;
    return data || [];
  };

  const fetchLogs = async () => {
    if (currentAdmin?.role !== 'admin') return null;
    const { data, error } = await supabase
      .from('activity_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(50);
    if (error) throw error;
    return data || [];
  };

  const { data: usersData, mutate: reloadUsers, error: usersError } = useSWR(currentAdmin?.role === 'admin' ? `admin-users-${currentAdmin.id}` : null, fetchUsers, { revalidateOnFocus: false, dedupingInterval: 10000 });
  const { data: hierarchyData, mutate: reloadHierarchy, error: hierarchyFetchError } = useSWR(currentAdmin?.role === 'admin' ? `admin-hierarchy-${currentAdmin.id}` : null, fetchHierarchy, { revalidateOnFocus: false, dedupingInterval: 10000 });
  const { data: logsData, mutate: reloadLogs, error: logsError } = useSWR(currentAdmin?.role === 'admin' ? `admin-logs-${currentAdmin.id}` : null, fetchLogs, { revalidateOnFocus: false, dedupingInterval: 10000 });

  useEffect(() => {
    if (usersData) { setUsers(usersData); setLoadingUsers(false); }
    if (usersError) setLoadingUsers(false);
  }, [usersData, usersError]);

  useEffect(() => {
    if (hierarchyData) { setHierarchy(hierarchyData); setLoadingHierarchy(false); }
    if (hierarchyFetchError) setLoadingHierarchy(false);
  }, [hierarchyData, hierarchyFetchError]);

  useEffect(() => {
    if (logsData) { setLogs(logsData); setLoadingLogs(false); }
    if (logsError) setLoadingLogs(false);
  }, [logsData, logsError]);

  // Log activity helper
  const logActivity = async (action: string, details: any) => {
    if (!currentAdmin) return;
    try {
      await supabase.from('activity_logs').insert({
        user_id: currentAdmin.id,
        action,
        details,
      });
      reloadLogs();
    } catch (err) {
      console.error('Error writing audit log:', err);
    }
  };

  // Register user handler
  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setUserFormError('');
    setUserFormSuccess('');
    setCreatingUser(true);

    const { employee_id, name, email, password, role, designation } = newUserForm;

    if (!employee_id || !name || !email || !password || !role) {
      setUserFormError('Please fill in Employee ID, name, email, password, and role.');
      setCreatingUser(false);
      return;
    }

    try {
      const res = await registerUserAction({
        employee_id,
        name,
        email,
        password,
        role,
        designation
      });

      if (!res || !res.success) {
        throw new Error(res?.error || "Failed to register user. The server encountered an unexpected error.");
      }

      setUserFormSuccess(`User ${name} has been successfully registered!`);
      setNewUserForm({ employee_id: '', name: '', email: '', password: '', role: 'team_member', designation: '' });
      
      // Log activity
      await logActivity('User Registered', { name, email, role, designation });
      
      // Refetch
      reloadUsers();
      setTimeout(() => {
        setShowRegisterModal(false);
        setUserFormSuccess('');
      }, 1500);
    } catch (err: any) {
      setUserFormError(err.message || 'Error registering user.');
    } finally {
      setCreatingUser(false);
    }
  };

  // Edit user action handlers
  const startEditUser = (user: User) => {
    setEditingUser(user);
    setEditForm({
      name: user.name,
      designation: user.designation || '',
      role: user.role,
    });
  };

  const handleUpdateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setUpdatingUser(true);

    try {
      const { error } = await supabase
        .from('users')
        .update({
          name: editForm.name,
          designation: editForm.designation,
          role: editForm.role,
        })
        .eq('id', editingUser.id);

      if (error) throw error;

      await logActivity('User Profile Updated', { 
        user_id: editingUser.id, 
        old: { name: editingUser.name, role: editingUser.role, designation: editingUser.designation },
        new: editForm 
      });

      setEditingUser(null);
      reloadUsers();
    } catch (err: any) {
      alert(err.message || 'Error updating user.');
    } finally {
      setUpdatingUser(false);
    }
  };

  const handleDeleteUser = async () => {
    if (!deleteConfirmUser) return;
    setDeleting(true);
    setDeleteError('');

    try {
      const res = await deleteUserAction(deleteConfirmUser.id);
      
      if (!res.success) {
        throw new Error(res.error || 'Failed to delete user.');
      }

      await logActivity('User Deleted', { 
        deleted_id: deleteConfirmUser.id, 
        name: deleteConfirmUser.name,
        email: deleteConfirmUser.email,
        role: deleteConfirmUser.role
      });

      setDeleteConfirmUser(null);
      reloadUsers();
      reloadHierarchy();
    } catch (err: any) {
      setDeleteError(err.message || 'Error deleting user.');
    } finally {
      setDeleting(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetPasswordUser || !newPassword) return;
    setResettingPassword(true);
    setResetPasswordError('');
    setResetPasswordSuccess('');
    
    try {
      const res = await resetUserPasswordAction(resetPasswordUser.id, newPassword);
      if (!res.success) throw new Error(res.error);
      
      setResetPasswordSuccess('Password reset successfully!');
      await logActivity('User Password Reset', { targetUser: resetPasswordUser.name });
      setTimeout(() => {
        setResetPasswordUser(null);
        setNewPassword('');
        setResetPasswordSuccess('');
      }, 1500);
    } catch (err: any) {
      setResetPasswordError(err.message || 'Error resetting password.');
    } finally {
      setResettingPassword(false);
    }
  };

  // Hierarchy Handlers
  const handleCreateHierarchy = async (e: React.FormEvent) => {
    e.preventDefault();
    setHierarchyError('');
    setHierarchySuccess('');
    setCreatingHierarchy(true);

    const { manager_id, team_leader_id, team_member_id } = newHierarchyForm;

    if (!manager_id || !team_leader_id) {
      setHierarchyError('Manager and Team Leader are required mapping values.');
      setCreatingHierarchy(false);
      return;
    }

    try {
      // Validate mapping roles
      const mgr = users.find(u => u.id === manager_id);
      const tl = users.find(u => u.id === team_leader_id);
      const tm = team_member_id ? users.find(u => u.id === team_member_id) : null;

      if (mgr?.role !== 'manager') throw new Error('Selected Manager does not possess manager role.');
      if (tl?.role !== 'team_leader') throw new Error('Selected Team Leader does not possess team_leader role.');
      if (tm && tm.role !== 'team_member') throw new Error('Selected Team Member does not possess team_member role.');

      const { error } = await supabase
        .from('hierarchy')
        .insert({
          manager_id,
          team_leader_id,
          team_member_id: team_member_id || null
        });

      if (error) throw error;

      setHierarchySuccess('Organizational hierarchy link saved successfully.');
      setNewHierarchyForm({ manager_id: '', team_leader_id: '', team_member_id: '' });
      
      await logActivity('Hierarchy Map Added', { 
        manager: mgr.name, 
        team_leader: tl.name, 
        team_member: tm ? tm.name : 'All Members' 
      });

      reloadHierarchy();
      setTimeout(() => {
        setShowConfigModal(false);
        setHierarchySuccess('');
      }, 1500);
    } catch (err: any) {
      setHierarchyError(err.message || 'Error creating hierarchy link.');
    } finally {
      setCreatingHierarchy(false);
    }
  };

  const handleDeleteHierarchy = async (id: string) => {
    if (!confirm('Remove this organizational mapping relation?')) return;
    try {
      const { error } = await supabase
        .from('hierarchy')
        .delete()
        .eq('id', id);

      if (error) throw error;

      await logActivity('Hierarchy Map Deleted', { mapping_id: id });
      reloadHierarchy();
    } catch (err: any) {
      alert(err.message || 'Error removing hierarchy link.');
    }
  };

  // Get name by ID helpers
  const getUserName = (id: string | null) => {
    if (!id) return '-';
    return users.find(u => u.id === id)?.name || 'Unknown User';
  };

  const getRoleBadge = (roleStr: UserRole) => {
    switch (roleStr) {
      case 'admin': return <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase bg-purple-50 text-purple-700 border border-purple-200">Admin</span>;
      case 'manager': return <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase bg-blue-50 text-blue-700 border border-blue-200">Manager</span>;
      case 'team_leader': return <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase bg-amber-50 text-amber-800 border border-amber-200">Team Leader</span>;
      case 'team_member': return <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase bg-emerald-50 text-emerald-700 border border-emerald-200">Team Member</span>;
    }
  };

  // Filter users list
  const filteredUsers = users.filter(u => 
    u.name.toLowerCase().includes(searchUserQuery.toLowerCase()) || 
    u.email.toLowerCase().includes(searchUserQuery.toLowerCase()) ||
    (u.designation || '').toLowerCase().includes(searchUserQuery.toLowerCase())
  );

  const getInitials = (name: string) => {
    if (!name) return 'U';
    const parts = name.trim().split(/\s+/);
    if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  };

  return (
    <div className="flex flex-col gap-6 animated-fade">
      {/* Intro header */}
      <div className="flex justify-between items-center border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 font-heading">
            System Administration Portal
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Configure platform profiles, establish report mappings, and review audit logs.
          </p>
        </div>
      </div>

      {/* Tabs Viewport */}
      {currentTab === 'users' && (
        <div className="flex flex-col gap-6 animated-fade">
          {/* User management table (full width) */}
          <div className="bg-white border border-slate-200 shadow-sm p-6 rounded-2xl flex flex-col gap-4 w-full">
            <div className="flex flex-wrap justify-between items-center gap-3 border-b border-slate-200 pb-4 mb-2">
              <h2 className="text-lg font-bold font-heading text-slate-900 flex items-center gap-2">
                <Users className="w-5 h-5 text-amber-600" />
                Active Profiles
              </h2>
              <div className="flex items-center gap-3">
                {/* Search */}
                <div className="relative w-64">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Filter users..."
                    value={searchUserQuery}
                    onChange={(e) => setSearchUserQuery(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-lg pl-9 pr-3 py-2 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500 focus:border-transparent transition"
                  />
                </div>
                {/* Register Button */}
                <button
                  onClick={() => setShowRegisterModal(true)}
                  className="bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold rounded-lg shadow-sm flex items-center gap-1.5 px-4 py-2 transition"
                >
                  <Plus className="w-4 h-4" />
                  Register Profile
                </button>
              </div>
            </div>

            {loadingUsers ? (
              <div className="flex py-12 justify-center"><Loader2 className="w-8 h-8 text-amber-500 animate-spin" /></div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-semibold">
                      <th className="py-3.5 px-4">EMP ID</th>
                      <th className="py-3.5 px-4">NAME</th>
                      <th className="py-3.5 px-4">EMAIL</th>
                      <th className="py-3.5 px-4">ROLE</th>
                      <th className="py-3.5 px-4">DESIGNATION</th>
                      <th className="py-3.5 px-4 text-right">ACTIONS</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-700">
                    {filteredUsers.map(u => (
                      <tr key={u.id} className="hover:bg-slate-50/80 transition">
                        <td className="py-3.5 px-4 font-mono text-xs text-slate-600">
                          {u.employee_id ? (
                            <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-800 font-bold">
                              {u.employee_id}
                            </span>
                          ) : '-'}
                        </td>
                        <td className="py-3.5 px-4 font-bold text-slate-900">{u.name}</td>
                        <td className="py-3.5 px-4 text-slate-600">{u.email}</td>
                        <td className="py-3.5 px-4">{getRoleBadge(u.role)}</td>
                        <td className="py-3.5 px-4 font-medium text-slate-700">{u.designation || '-'}</td>
                        <td className="py-3.5 px-4 text-right flex justify-end gap-1.5">
                          <button
                            onClick={() => startEditUser(u)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition"
                            title="Edit Profile"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => { setResetPasswordUser(u); setNewPassword(''); setResetPasswordError(''); setResetPasswordSuccess(''); }}
                            className="p-1.5 rounded-lg text-amber-600 hover:text-amber-800 hover:bg-amber-50 transition"
                            title="Reset Password"
                          >
                            <Key className="w-4 h-4" />
                          </button>
                          {currentAdmin?.id !== u.id && (
                            <button
                              onClick={() => { setDeleteConfirmUser(u); setDeleteError(''); }}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition"
                              title="Delete User"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                    {filteredUsers.length === 0 && (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-slate-500">No users found.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Add User Modal */}
          {mounted && showRegisterModal && createPortal(
            <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[100] flex items-center justify-center p-4">
              <div className="bg-white border border-slate-200 shadow-2xl rounded-2xl flex flex-col w-full md:w-[60vw] max-w-3xl max-h-[90vh] overflow-hidden">
                {/* Header (Fixed) */}
                <div className="flex-shrink-0 p-5 border-b border-slate-200 bg-slate-50 relative flex justify-between items-center">
                  <h2 className="text-lg font-bold font-heading text-slate-900 flex items-center gap-2">
                    <Plus className="w-5 h-5 text-amber-600" />
                    Register Profile
                  </h2>
                  <button
                    onClick={() => {
                      setShowRegisterModal(false);
                      setUserFormError('');
                      setUserFormSuccess('');
                    }}
                    className="text-slate-400 hover:text-slate-700 transition-colors"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {/* Body (Scrollable) */}
                <div className="p-5 overflow-y-auto flex-1 custom-scrollbar">
                  {userFormError && (
                    <div className="bg-red-50 border border-red-200 text-red-700 text-xs px-3 py-2 rounded-lg flex items-center gap-2 mb-4">
                      <AlertCircle className="w-4 h-4 flex-shrink-0" />
                      <span>{userFormError}</span>
                    </div>
                  )}
                  {userFormSuccess && (
                    <div className="bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs px-3 py-2 rounded-lg flex items-center gap-2 mb-4">
                      <CheckCircle className="w-4 h-4 flex-shrink-0" />
                      <span>{userFormSuccess}</span>
                    </div>
                  )}

                  <form id="registerUserForm" onSubmit={handleCreateUser} className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                    {/* Row 1 */}
                    <div className="form-group">
                      <label>EMPLOYEE ID</label>
                      <input
                        type="text"
                        placeholder="e.g. EMP-001"
                        value={newUserForm.employee_id}
                        onChange={(e) => setNewUserForm({ ...newUserForm, employee_id: e.target.value })}
                        required
                      />
                    </div>
                    <div className="form-group">
                      <label>NAME</label>
                      <input
                        type="text"
                        placeholder="Full Name"
                        value={newUserForm.name}
                        onChange={(e) => setNewUserForm({ ...newUserForm, name: e.target.value })}
                        required
                      />
                    </div>

                    {/* Row 2 */}
                    <div className="form-group">
                      <label>EMAIL ADDRESS</label>
                      <div className="relative">
                        <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                        <input
                          type="email"
                          placeholder="email@company.com"
                          value={newUserForm.email}
                          onChange={(e) => setNewUserForm({ ...newUserForm, email: e.target.value })}
                          className="pl-9"
                          required
                        />
                      </div>
                    </div>
                    <div className="form-group">
                      <label>ROLE</label>
                      <select
                        value={newUserForm.role}
                        onChange={(e) => setNewUserForm({ ...newUserForm, role: e.target.value as UserRole })}
                        required
                      >
                        <option value="admin">Admin</option>
                        <option value="manager">Manager</option>
                        <option value="team_leader">Team Leader</option>
                        <option value="team_member">Team Member</option>
                      </select>
                    </div>

                    {/* Row 3 */}
                    <div className="form-group">
                      <label>PASSWORD</label>
                      <div className="relative">
                        <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                        <input
                          type="password"
                          placeholder="••••••••"
                          value={newUserForm.password}
                          onChange={(e) => setNewUserForm({ ...newUserForm, password: e.target.value })}
                          className="pl-9"
                          required
                        />
                      </div>
                    </div>
                    <div className="form-group">
                      <label>DEPARTMENT / DESIGNATION</label>
                      <input
                        type="text"
                        placeholder="e.g. Engineering"
                        value={newUserForm.designation}
                        onChange={(e) => setNewUserForm({ ...newUserForm, designation: e.target.value })}
                      />
                    </div>
                  </form>
                </div>

                {/* Footer (Fixed) */}
                <div className="flex-shrink-0 p-5 border-t border-slate-200 flex justify-end gap-3 bg-slate-50">
                  <button
                    type="button"
                    onClick={() => {
                      setShowRegisterModal(false);
                      setUserFormError('');
                      setUserFormSuccess('');
                    }}
                    className="btn-secondary px-6 text-xs font-semibold"
                  >
                    Cancel
                  </button>
                  <button
                    form="registerUserForm"
                    type="submit"
                    className="btn-primary px-6 text-xs font-bold"
                    disabled={creatingUser}
                  >
                    {creatingUser ? (
                      <span className="flex items-center gap-2">
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Saving...
                      </span>
                    ) : (
                      'Save Profile'
                    )}
                  </button>
                </div>
              </div>
            </div>,
            document.body
          )}

          {/* Edit User Modal */}
          {mounted && editingUser && createPortal(
            <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[100] md:pl-[280px] flex items-center justify-center p-4">
              <div className="bg-white border border-slate-200 shadow-2xl p-6 rounded-2xl flex flex-col gap-4 max-w-md w-full relative max-h-[90vh] overflow-y-auto">
                {/* Close Button */}
                <button
                  onClick={() => setEditingUser(null)}
                  className="absolute top-4 right-4 text-slate-400 hover:text-slate-700 transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>

                <h2 className="text-base font-bold font-heading text-slate-900 flex items-center gap-2 border-b border-slate-100 pb-3">
                  <Edit2 className="w-5 h-5 text-amber-600" />
                  Edit Profile
                </h2>

                <form onSubmit={handleUpdateUser} className="flex flex-col gap-4 text-xs">
                  <div className="form-group mb-0">
                    <label>NAME</label>
                    <input
                      type="text"
                      value={editForm.name}
                      onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                      required
                    />
                  </div>
                  <div className="form-group mb-0">
                    <label>ROLE</label>
                    <select
                      value={editForm.role}
                      onChange={(e) => setEditForm({ ...editForm, role: e.target.value as UserRole })}
                      required
                    >
                      <option value="admin">Admin</option>
                      <option value="manager">Manager</option>
                      <option value="team_leader">Team Leader</option>
                      <option value="team_member">Team Member</option>
                    </select>
                  </div>
                  <div className="form-group mb-0">
                    <label>DESIGNATION</label>
                    <input
                      type="text"
                      value={editForm.designation}
                      onChange={(e) => setEditForm({ ...editForm, designation: e.target.value })}
                    />
                  </div>
                  <div className="flex gap-2 mt-2">
                    <button
                      type="submit"
                      disabled={updatingUser}
                      className="btn-primary flex-1 font-bold text-xs"
                    >
                      {updatingUser ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Save Changes'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingUser(null)}
                      className="btn-secondary flex-1 text-xs font-semibold"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              </div>
            </div>,
            document.body
          )}
        </div>
      )}

      {currentTab === 'hierarchy' && (
        <div className="flex flex-col gap-6 animated-fade">
          {/* Hierarchy listings tree */}
          <div className="bg-white border border-slate-200 shadow-sm p-6 rounded-2xl flex flex-col gap-4 w-full">
            <div className="flex justify-between items-center border-b border-slate-200 pb-4 mb-2">
              <h2 className="text-lg font-bold font-heading text-slate-900 flex items-center gap-2">
                <GitMerge className="w-5 h-5 text-amber-600" />
                Organizational Tree Flow
              </h2>
              <button
                onClick={() => setShowConfigModal(true)}
                className="bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold rounded-lg shadow-sm flex items-center gap-1.5 px-4 py-2 transition"
              >
                <Plus className="w-4 h-4" />
                Configure Link
              </button>
            </div>

            {loadingHierarchy ? (
              <div className="flex py-12 justify-center"><Loader2 className="w-8 h-8 text-amber-500 animate-spin" /></div>
            ) : (
              <div className="flex flex-col gap-6 max-h-[700px] overflow-y-auto scroll-container p-2">
                {getHierarchyTree().map(mgr => (
                  <div key={mgr.id} className="w-full flex flex-col gap-4 p-6 rounded-xl relative border border-slate-200 bg-slate-50/60 overflow-x-auto scroll-container">
                    
                    {/* Header for this manager block */}
                    <div className="flex items-center justify-between border-b border-slate-200 pb-2 mb-2">
                      <div className="flex items-center gap-2">
                        <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
                        <span className="text-[10px] font-bold text-slate-600 uppercase tracking-wider">
                          Reporting Structure under {mgr.name}
                        </span>
                      </div>
                    </div>

                    {/* Top-Down Org Chart Flow */}
                    <div className="flex flex-col items-center pt-6 pb-12 w-full min-w-max">
                      
                      {/* Level 1: Manager Node */}
                      <div className="relative flex flex-col items-center z-10">
                        <div className="flex flex-col items-center bg-white border border-blue-200 rounded-xl w-56 shadow-sm group relative overflow-hidden transition-all duration-200 hover:border-blue-300">
                          <div className="w-full h-24 bg-blue-50/50 flex items-center justify-center border-b border-blue-100 relative">
                             <div className="w-14 h-14 rounded-full bg-blue-600 border-2 border-blue-200 flex items-center justify-center text-white text-lg font-bold shadow-sm relative z-10">
                                {getInitials(mgr.name)}
                             </div>
                          </div>
                          <div className="p-3 text-center flex flex-col items-center bg-white w-full relative z-10">
                            <span className="text-[11px] font-bold text-slate-900 uppercase tracking-wider leading-tight">{mgr.name}</span>
                            <span className="text-[9px] text-blue-700 font-semibold block mt-1 tracking-widest uppercase">{mgr.designation}</span>
                            <span className="text-[10px] text-slate-500 block mt-1.5 font-medium">
                              Reportees: {mgr.teamLeaders.reduce((acc, tl) => acc + 1 + tl.members.length, 0)}
                            </span>
                          </div>
                        </div>

                        {mgr.teamLeaders.length > 0 && (
                          <div className="w-px h-8 bg-slate-300" />
                        )}
                      </div>

                      {/* Level 2: Team Leaders Row */}
                      {mgr.teamLeaders.length > 0 && (
                        <div className="flex justify-center relative w-full">
                          {mgr.teamLeaders.map((tl, tlIdx, tlArr) => (
                            <div key={tl.id} className="relative flex flex-col items-center px-4">
                              
                              <div className={`absolute top-0 right-1/2 w-1/2 h-px bg-slate-300 ${tlIdx === 0 ? 'hidden' : ''}`} />
                              <div className={`absolute top-0 left-1/2 w-1/2 h-px bg-slate-300 ${tlIdx === tlArr.length - 1 ? 'hidden' : ''}`} />
                              
                              <div className="w-px h-8 bg-slate-300" />
                              
                              <div className="relative flex flex-col items-center bg-white border border-amber-200 rounded-xl w-48 shadow-sm group transition-all duration-200 hover:border-amber-300">
                                <div className="w-full h-20 bg-amber-50/60 flex items-center justify-center border-b border-amber-100 relative">
                                   <div className="w-12 h-12 rounded-full bg-amber-500 border-2 border-amber-200 flex items-center justify-center text-slate-950 text-base font-bold shadow-sm relative z-10">
                                      {getInitials(tl.name)}
                                   </div>
                                </div>
                                <div className="p-2.5 text-center flex flex-col items-center bg-white w-full relative z-10">
                                  <span className="text-[10px] font-bold text-slate-900 uppercase tracking-wider leading-tight">{tl.name}</span>
                                  <span className="text-[8px] text-amber-800 font-semibold block mt-1 tracking-widest uppercase">{tl.designation}</span>
                                  <span className="text-[9px] text-slate-500 block mt-1.5 font-medium">
                                    Reportees: {tl.members.length}
                                  </span>
                                  {tl.linkId && (
                                    <button
                                      onClick={() => handleDeleteHierarchy(tl.linkId!)}
                                      className="absolute top-1.5 right-1.5 opacity-0 group-hover:opacity-100 text-slate-400 hover:text-red-600 bg-red-50 border border-red-200 p-1 rounded transition-all z-20"
                                      title="Remove Team Leader Link"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                    </button>
                                  )}
                                </div>
                              </div>

                              {tl.members.length > 0 && (
                                <div className="w-px h-8 bg-slate-300" />
                              )}

                              {/* Level 3: Team Members List-Style Box */}
                              {tl.members.length > 0 && (
                                <div className="flex flex-col items-center relative w-full mt-0">
                                  <div className="w-px h-6 bg-slate-300" />
                                  <div className="w-full max-w-[220px] bg-white border border-emerald-200 rounded-xl shadow-sm overflow-hidden group transition-all hover:border-emerald-300">
                                    <div className="bg-emerald-50 border-b border-emerald-200 p-2.5 flex items-center justify-center gap-2 relative">
                                      <Users className="w-3.5 h-3.5 text-emerald-700 relative z-10" />
                                      <span className="text-[10px] font-bold text-emerald-900 uppercase tracking-wider relative z-10">Team Members</span>
                                      <span className="bg-emerald-100 text-emerald-800 border border-emerald-200 text-[9px] px-1.5 py-0.5 rounded font-bold relative z-10">{tl.members.length}</span>
                                    </div>
                                    <div className="flex flex-col divide-y divide-slate-100 max-h-[250px] overflow-y-auto">
                                      {tl.members.map((tm) => (
                                        <div key={tm.id} className="p-2.5 flex items-center justify-between hover:bg-slate-50 transition-colors relative group/item">
                                          <div className="flex items-center gap-2.5 min-w-0 pr-4">
                                            <div className="w-6 h-6 rounded-full bg-emerald-100 border border-emerald-200 flex items-center justify-center text-emerald-800 text-[9px] font-bold flex-shrink-0">
                                              {getInitials(tm.name)}
                                            </div>
                                            <div className="flex flex-col min-w-0">
                                              <span className="text-[10px] font-bold text-slate-900 truncate leading-tight block">{tm.name}</span>
                                              <span className="text-[8px] text-emerald-700 uppercase truncate block mt-0.5 tracking-wide font-semibold">{tm.designation || 'Member'}</span>
                                            </div>
                                          </div>
                                          {tm.linkId && (
                                            <button
                                              onClick={() => handleDeleteHierarchy(tm.linkId!)}
                                              className="opacity-0 group-hover/item:opacity-100 text-slate-400 hover:text-red-600 p-1 rounded transition-all absolute right-2 bg-red-50 border border-red-200"
                                              title="Remove Member Link"
                                            >
                                              <Trash2 className="w-3 h-3" />
                                            </button>
                                          )}
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
                {hierarchy.length === 0 && (
                  <p className="py-8 text-center text-slate-500 text-xs italic">No organizational mappings defined yet.</p>
                )}
              </div>
            )}
          </div>

          {/* Add Hierarchy mapping Modal */}
          {showConfigModal && (
            <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[100] md:pl-[280px] flex items-center justify-center p-4">
              <div className="bg-white border border-slate-200 shadow-2xl p-6 rounded-2xl flex flex-col gap-4 max-w-md w-full relative max-h-[90vh] overflow-y-auto">
                {/* Close Button */}
                <button
                  onClick={() => {
                    setShowConfigModal(false);
                    setHierarchyError('');
                    setHierarchySuccess('');
                  }}
                  className="absolute top-4 right-4 text-slate-400 hover:text-slate-700 transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>

                <h2 className="text-base font-bold font-heading text-slate-900 flex items-center gap-2 border-b border-slate-100 pb-3">
                  <Plus className="w-5 h-5 text-amber-600" />
                  Configure Link
                </h2>

                {hierarchyError && (
                  <div className="bg-red-50 border border-red-200 text-red-700 text-xs px-3 py-2 rounded-lg flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 flex-shrink-0" />
                    <span>{hierarchyError}</span>
                  </div>
                )}
                {hierarchySuccess && (
                  <div className="bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs px-3 py-2 rounded-lg flex items-center gap-2">
                    <CheckCircle className="w-4 h-4 flex-shrink-0" />
                    <span>{hierarchySuccess}</span>
                  </div>
                )}

                <form onSubmit={handleCreateHierarchy} className="flex flex-col gap-3.5 text-xs">
                  <div className="form-group mb-0">
                    <label>MANAGER</label>
                    <select
                      value={newHierarchyForm.manager_id}
                      onChange={(e) => setNewHierarchyForm({ ...newHierarchyForm, manager_id: e.target.value })}
                      required
                    >
                      <option value="">Select Manager</option>
                      {users.filter(u => u.role === 'manager').map(u => (
                        <option key={u.id} value={u.id}>{u.name} ({u.designation || 'Manager'})</option>
                      ))}
                    </select>
                  </div>

                  <div className="form-group mb-0">
                    <label>TEAM LEADER</label>
                    <select
                      value={newHierarchyForm.team_leader_id}
                      onChange={(e) => setNewHierarchyForm({ ...newHierarchyForm, team_leader_id: e.target.value })}
                      required
                    >
                      <option value="">Select Team Leader</option>
                      {users.filter(u => u.role === 'team_leader').map(u => (
                        <option key={u.id} value={u.id}>{u.name} ({u.designation || 'Leader'})</option>
                      ))}
                    </select>
                  </div>

                  <div className="form-group mb-0">
                    <label>TEAM MEMBER (OPTIONAL)</label>
                    <select
                      value={newHierarchyForm.team_member_id}
                      onChange={(e) => setNewHierarchyForm({ ...newHierarchyForm, team_member_id: e.target.value })}
                    >
                      <option value="">Select Team Member (For TM-TL Mapping)</option>
                      {users
                        .filter(u => u.role === 'team_member' && !hierarchy.some(h => h.team_member_id === u.id))
                        .map(u => (
                          <option key={u.id} value={u.id}>{u.name} ({u.designation || 'Member'})</option>
                        ))}
                    </select>
                    <p className="text-[10px] text-slate-500 leading-tight mt-1.5">
                      Select a team member to link them under the Team Leader. Leave blank to register the Team Leader under the Manager only.
                    </p>
                  </div>

                  <button
                    type="submit"
                    className="btn-primary w-full mt-2 font-bold text-xs"
                    disabled={creatingHierarchy}
                  >
                    {creatingHierarchy ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Linking...
                      </>
                    ) : (
                      'Link Mappings'
                    )}
                  </button>
                </form>
              </div>
            </div>
          )}
        </div>
      )}

      {currentTab === 'logs' && (
        <div className="bg-white border border-slate-200 shadow-sm p-6 rounded-2xl flex flex-col gap-4">
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <h2 className="text-lg font-bold font-heading text-slate-900 flex items-center gap-2">
              <Database className="w-5 h-5 text-amber-600" />
              Platform Activity Log
            </h2>
            <button
              onClick={() => reloadLogs()}
              className="bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 rounded-lg px-3 py-1.5 text-xs font-semibold flex items-center gap-1.5 shadow-xs transition"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh Logs
            </button>
          </div>

          {loadingLogs ? (
            <div className="flex py-12 justify-center"><Loader2 className="w-8 h-8 text-amber-500 animate-spin" /></div>
          ) : (
            <div className="overflow-x-auto max-h-[500px] scroll-container rounded-xl border border-slate-200">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-700 font-semibold sticky top-0 bg-slate-50 z-10">
                    <th className="py-3 px-4">TIMESTAMP</th>
                    <th className="py-3 px-4">ACTOR</th>
                    <th className="py-3 px-4">ACTION</th>
                    <th className="py-3 px-4">AUDIT DETAILS</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {logs.map(l => (
                    <tr key={l.id} className="hover:bg-slate-50/80 transition align-top">
                      <td className="py-3 px-4 text-slate-500 font-mono text-[10px] whitespace-nowrap">
                        {new Date(l.created_at).toLocaleString()}
                      </td>
                      <td className="py-3 px-4 font-bold text-slate-900 whitespace-nowrap">
                        {getUserName(l.user_id)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200 uppercase">
                          {l.action}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-600 leading-normal max-w-sm overflow-hidden text-ellipsis">
                        {typeof l.details === 'object' ? JSON.stringify(l.details) : l.details}
                      </td>
                    </tr>
                  ))}
                  {logs.length === 0 && (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-slate-500">No activity logs recorded.</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
      {/* ── DELETE CONFIRMATION MODAL ── */}
      {mounted && deleteConfirmUser && createPortal(
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[300] flex items-center justify-center p-4 animate-fadeIn md:pl-[280px]">
          <div className="bg-white border border-slate-200 shadow-2xl w-full max-w-sm p-6 rounded-2xl flex flex-col gap-5">
            
            {/* Icon + Title */}
            <div className="flex flex-col items-center text-center gap-3">
              <div className="w-14 h-14 rounded-full bg-red-50 border border-red-200 flex items-center justify-center">
                <Trash2 className="w-6 h-6 text-red-600" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-900 font-heading">Delete User Account</h3>
                <p className="text-xs text-slate-500 mt-1">This action is permanent and cannot be undone.</p>
              </div>
            </div>

            {/* User Details */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-col gap-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">Name</span>
                <span className="text-slate-900 font-semibold">{deleteConfirmUser.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Email</span>
                <span className="text-slate-700">{deleteConfirmUser.email}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Role</span>
                <span className="text-slate-900 font-semibold capitalize">{deleteConfirmUser.role.replace('_', ' ')}</span>
              </div>
              {deleteConfirmUser.designation && (
                <div className="flex justify-between">
                  <span className="text-slate-500">Designation</span>
                  <span className="text-slate-700">{deleteConfirmUser.designation}</span>
                </div>
              )}
            </div>

            {/* Warning */}
            <div className="bg-red-50 border border-red-200 rounded-lg px-3 py-2.5 text-xs text-red-700 flex items-start gap-2">
              <AlertCircle className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />
              <span>Deleting this user will remove their login access, profile, and all hierarchy mappings associated with them.</span>
            </div>

            {/* Error */}
            {deleteError && (
              <div className="bg-red-50 border border-red-200 text-red-700 text-xs px-3 py-2 rounded-lg">
                {deleteError}
              </div>
            )}

            {/* Actions */}
            <div className="flex gap-3">
              <button
                onClick={handleDeleteUser}
                disabled={deleting}
                className="flex-1 flex items-center justify-center gap-2 bg-red-600 hover:bg-red-700 text-white font-bold text-xs py-2.5 px-4 rounded-lg transition disabled:opacity-50"
              >
                {deleting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                {deleting ? 'Deleting...' : 'Yes, Delete'}
              </button>
              <button
                onClick={() => { setDeleteConfirmUser(null); setDeleteError(''); }}
                disabled={deleting}
                className="flex-1 btn-secondary font-semibold text-xs"
              >
                Cancel
              </button>
            </div>

          </div>
        </div>,
        document.body
      )}

      {/* Reset Password Modal */}
      {mounted && resetPasswordUser && createPortal(
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[200] flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 shadow-2xl rounded-2xl w-full max-w-sm p-6 flex flex-col gap-4 animate-fadeIn">
            
            <div className="flex items-center gap-3 border-b border-slate-100 pb-3">
              <div className="w-8 h-8 rounded-full bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600">
                <Key className="w-4 h-4" />
              </div>
              <h2 className="text-sm font-bold text-slate-900 tracking-wide">Reset Password</h2>
            </div>

            <div className="text-xs text-slate-600">
              Set a new password for <span className="font-semibold text-slate-900">{resetPasswordUser.name}</span>.
            </div>

            <form onSubmit={handleResetPassword} className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <label className="text-[10px] text-slate-600 font-bold uppercase tracking-wider">New Password</label>
                <input 
                  type="text" 
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="bg-slate-50 border border-slate-300 text-slate-900 text-xs rounded-lg focus:ring-2 focus:ring-amber-500 focus:border-transparent block w-full p-2.5 outline-none transition-shadow"
                  placeholder="Enter new password"
                />
              </div>

              {resetPasswordError && (
                <div className="bg-red-50 border border-red-200 text-red-700 text-xs px-3 py-2 rounded-lg">
                  {resetPasswordError}
                </div>
              )}

              {resetPasswordSuccess && (
                <div className="bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs px-3 py-2 rounded-lg flex items-center gap-2">
                  <CheckCircle className="w-3.5 h-3.5" />
                  {resetPasswordSuccess}
                </div>
              )}

              <div className="flex gap-3 mt-2">
                <button
                  type="submit"
                  disabled={resettingPassword}
                  className="flex-1 flex items-center justify-center gap-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs py-2.5 px-4 rounded-lg shadow-sm transition disabled:opacity-50"
                >
                  {resettingPassword ? <Loader2 className="w-4 h-4 animate-spin" /> : <Key className="w-4 h-4" />}
                  {resettingPassword ? 'Saving...' : 'Reset Password'}
                </button>
                <button
                  type="button"
                  onClick={() => { setResetPasswordUser(null); setNewPassword(''); setResetPasswordError(''); setResetPasswordSuccess(''); }}
                  disabled={resettingPassword}
                  className="flex-1 btn-secondary font-semibold text-xs"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

    </div>
  );
}
