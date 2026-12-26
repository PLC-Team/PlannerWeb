'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import useUser from '@/lib/hooks/useUser';
import { supabase } from '@/lib/supabase/client';

const formatDisplayName = (name: string | null) => {
  if (!name) return '';
  const parts = name.trim().split(/\s+/);
  if (parts.length <= 2) return name;
  return `${parts[0]} ${parts[parts.length - 1]}`;
};

import { 
  Users, 
  GitMerge, 
  Database, 
  Folder, 
  LogOut, 
  Sparkles, 
  User as UserIcon,
  ChevronLeft,
  ChevronRight,
  Key,
  Home,
  CheckSquare,
  BookOpen,
  UserCheck,
  ExternalLink,
  BarChart3,
  Layers
} from 'lucide-react';

interface MenuLink {
  name: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  external?: boolean;
}

interface SidebarProps {
  isMobileMenuOpen?: boolean;
  setIsMobileMenuOpen?: (open: boolean) => void;
}

export default function Sidebar({ isMobileMenuOpen = false, setIsMobileMenuOpen }: SidebarProps) {
  const { user, signOut } = useUser();
  const pathname = usePathname();
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [trainingBadgeCount, setTrainingBadgeCount] = useState(0);

  // Fetch and subscribe to training notifications
  useEffect(() => {
    if (!user) return;

    const fetchCount = async () => {
      const { count, error } = await supabase
        .from('notifications')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', user.id)
        .eq('is_read', false)
        .ilike('title', '%Training%');
      
      if (!error) {
        setTrainingBadgeCount(count || 0);
      }
    };

    fetchCount();

    const channel = supabase
      .channel('training_notifications_sidebar')
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'notifications',
        filter: `user_id=eq.${user.id}`,
      }, fetchCount)
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user]);

  // Sync state with body class and local storage
  useEffect(() => {
    const savedCollapseState = localStorage.getItem('sidebar-collapsed') === 'true';
    setIsCollapsed(savedCollapseState);
    if (savedCollapseState) {
      document.body.classList.add('sidebar-collapsed');
    } else {
      document.body.classList.remove('sidebar-collapsed');
    }
  }, []);

  // Close mobile menu on route change
  useEffect(() => {
    if (setIsMobileMenuOpen) setIsMobileMenuOpen(false);
  }, [pathname, setIsMobileMenuOpen]);

  if (!user) return null;

  const role = user.role;

  const toggleCollapse = () => {
    const nextState = !isCollapsed;
    setIsCollapsed(nextState);
    localStorage.setItem('sidebar-collapsed', String(nextState));
    if (nextState) {
      document.body.classList.add('sidebar-collapsed');
    } else {
      document.body.classList.remove('sidebar-collapsed');
    }
  };

  const getMenuLinks = (): MenuLink[] => {
    switch (role) {
      case 'admin':
        return [
          { name: 'User Management', href: '/dashboard/admin?tab=users', icon: Users },
          { name: 'Hierarchy Management', href: '/dashboard/admin?tab=hierarchy', icon: GitMerge },
          { name: 'System Activity Log', href: '/dashboard/admin?tab=logs', icon: Database },
          { name: 'Project Man-day Utilization', href: '/dashboard/project-utilization', icon: Layers },
          { name: 'Training', href: '/dashboard/training', icon: BookOpen },
        ];

      case 'manager':
      case 'team_leader':
      case 'team_member':
        return [
          { name: 'Home', href: '/dashboard/home', icon: Home },
          ...(role === 'manager' || role === 'team_leader' ? [{ name: 'Tasks', href: '/tasks-dashboard', icon: CheckSquare }] : []),
          { name: 'Projects', href: `/dashboard/${role.replace('_', '-')}`, icon: Folder },
          ...(role === 'team_leader' ? [{ name: 'My Team', href: '/dashboard/my-team', icon: Users }] : []),
          { name: 'Reporting Hierarchy', href: '/dashboard/hierarchy', icon: GitMerge },
          { name: 'Daily Work Report', href: '/dashboard/daily-report', icon: Sparkles },
          ...(role === 'manager' || role === 'team_leader'
            ? [
                { name: 'Team Utilization', href: '/dashboard/team-utilization', icon: BarChart3 },
                { name: 'Project Man-day Utilization', href: '/dashboard/project-utilization', icon: Layers },
              ]
            : []),
          { name: 'Training', href: '/dashboard/training', icon: BookOpen },
          ...(role === 'manager' || role === 'team_leader'
            ? [{ name: 'Supplier Attendance', href: 'https://supplier-attendance-chi.vercel.app/login', icon: UserCheck, external: true }]
            : []),
        ];
      default:
        return [];
    }
  };


  const links = getMenuLinks();

  const getRoleColorClass = (roleStr: string) => {
    switch (roleStr) {
      case 'admin': return 'bg-purple-50 text-purple-700 border border-purple-200';
      case 'manager': return 'bg-blue-50 text-blue-700 border border-blue-200';
      case 'team_leader': return 'bg-amber-50 text-amber-800 border border-amber-200';
      case 'team_member': return 'bg-emerald-50 text-emerald-700 border border-emerald-200';
      default: return 'bg-white text-slate-700 border border-slate-200';
    }
  };

  const formatRole = (roleStr: string) => {
    return roleStr.replace('_', ' ').toUpperCase();
  };

  return (
    <>
      {/* Mobile Backdrop Overlay */}
      {isMobileMenuOpen && (
        <div 
          className="lg:hidden fixed inset-0 bg-black/40 backdrop-blur-sm z-[45]"
          onClick={() => setIsMobileMenuOpen && setIsMobileMenuOpen(false)}
        />
      )}

      {/* Sidebar Container */}
      <aside className={`sidebar flex flex-col justify-between h-screen fixed left-0 top-0 z-50 p-6 bg-white text-slate-800 border-r border-slate-200 transition-transform duration-300 ${isCollapsed ? 'w-[80px]' : 'w-[280px]'} ${isMobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}>
        <div>
          {/* Brand Logo & Collapse Toggle */}
          <div className={`flex items-center gap-3 mb-6 pb-4 border-b border-slate-200 ${isCollapsed ? 'flex-col justify-center' : 'justify-between'}`}>
            <div className="flex items-center gap-3 min-w-0">
              <img
                src="/faith-logo.png"
                alt="Faith Automation Logo"
                className={`${isCollapsed ? 'h-9 w-auto' : 'h-10 w-auto'} object-contain shrink-0`}
              />
              {!isCollapsed && (
                <div className="overflow-hidden leading-tight">
                  <h1 className="font-extrabold text-sm tracking-tight text-slate-900 font-heading truncate">
                    Faith Automation
                  </h1>
                  <p className="text-[11px] text-slate-600 font-semibold truncate">
                    Operations Planner
                  </p>
                </div>
              )}
            </div>
            <button
              onClick={toggleCollapse}
              className="text-slate-500 hover:text-slate-900 p-1.5 hover:bg-slate-100 rounded-lg transition flex-shrink-0"
              title={isCollapsed ? 'Expand Sidebar' : 'Collapse Sidebar'}
            >
              {isCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
            </button>
          </div>

          {/* User profile details */}
          {!isCollapsed && (
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center gap-2.5 mb-5 relative overflow-hidden">
              {/* Online indicator dot */}
              <div className="absolute top-2.5 right-2.5 w-2 h-2 rounded-full bg-emerald-500" title="System Online" />
              <div className="w-9 h-9 rounded-lg bg-slate-200 border border-slate-300/60 flex items-center justify-center font-bold text-slate-700 uppercase text-xs shrink-0">
                {formatDisplayName(user.name).split(' ').map(n => n[0]).join('')}
              </div>
              <div className="min-w-0 flex-1">
                <h4 className="text-sm font-semibold text-slate-900 truncate leading-tight">
                  {formatDisplayName(user.name)}
                </h4>
                <span className={`inline-block text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full mt-1 ${getRoleColorClass(user.role)}`}>
                  {formatRole(user.role)}
                </span>
              </div>
            </div>
          )}

          {/* Menu Navigation */}
          <nav className="flex flex-col gap-1">
            {!isCollapsed && (
              <span className="text-[10px] text-slate-400 font-semibold tracking-wider uppercase mb-2 px-3">
                Navigation Menu
              </span>
            )}
            <ul className="space-y-1">
              {links.map((link) => {
                const Icon = link.icon;
                const isActive = !link.external && (pathname === link.href || pathname.startsWith(link.href.split('?')[0]));
                const itemClassName = `nav-item flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] transition-colors duration-100 group ${
                  isActive
                    ? 'active bg-amber-500 text-slate-950 font-semibold shadow-sm shadow-amber-500/20'
                    : 'font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                } ${isCollapsed ? 'justify-center' : ''}`;
                const content = (
                  <>
                    <Icon className={`w-4 h-4 transition-transform duration-200 flex-shrink-0 ${isActive ? 'text-slate-950' : 'text-slate-400 group-hover:text-slate-700'}`} />
                    {!isCollapsed && (
                      <span className="flex-1 flex items-center justify-between">
                        {link.name}
                        {link.name === 'Training' && trainingBadgeCount > 0 && (
                          <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ml-2 ${isActive ? 'bg-slate-950 text-amber-400' : 'bg-amber-500 text-slate-950'}`}>
                            {trainingBadgeCount}
                          </span>
                        )}
                        {link.external && (
                          <ExternalLink className="w-3.5 h-3.5 text-slate-400 group-hover:text-amber-600 flex-shrink-0 ml-2" />
                        )}
                      </span>
                    )}
                  </>
                );

                return (
                  <li key={link.name}>
                    {link.external ? (
                      <a
                        href={link.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => setIsMobileMenuOpen?.(false)}
                        className={itemClassName}
                        title={isCollapsed ? link.name : ''}
                      >
                        {content}
                      </a>
                    ) : (
                      <Link
                        href={link.href}
                        className={itemClassName}
                        title={isCollapsed ? link.name : ''}
                      >
                        {content}
                      </Link>
                    )}
                  </li>
                );
              })}
            </ul>
          </nav>
        </div>

        {/* Sidebar Footer / Logout */}
        <div className="border-t border-slate-200 pt-4 flex flex-col gap-2 bg-white">
          <Link
            href="/update-password"
            className={`flex items-center gap-3 px-4 py-2.5 rounded-lg text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-amber-50 hover:text-amber-800 border border-slate-200 hover:border-amber-200 transition w-full text-left ${isCollapsed ? 'justify-center px-2' : ''}`}
            title={isCollapsed ? 'Change Password' : ''}
          >
            <Key className="w-4 h-4 flex-shrink-0" />
            {!isCollapsed && <span>Change Password</span>}
          </Link>
          <button
            onClick={signOut}
            className={`flex items-center gap-3 px-4 py-2.5 rounded-lg text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-red-50 hover:text-red-700 border border-slate-200 hover:border-red-200 transition w-full text-left ${isCollapsed ? 'justify-center px-2' : ''}`}
            title={isCollapsed ? 'Sign Out' : ''}
          >
            <LogOut className="w-4 h-4 flex-shrink-0" />
            {!isCollapsed && <span>Sign Out</span>}
          </button>
        </div>
      </aside>
    </>
  );
}
