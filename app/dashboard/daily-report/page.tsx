'use client';

import React, { useState, useEffect, useMemo } from 'react';
import useSWR from 'swr';
import { supabase } from '@/lib/supabase/client';
import useUser from '@/lib/hooks/useUser';
import { getAllProjectCodes, getPlcActivityTypes } from '@/app/actions/projects';
import { getDwrServerTimeIst, saveDailyWorkReport } from '@/app/actions/dailyReports';
import {
  extractActivityAndDetails,
  formatYmd,
  GENERAL_NO_DETAILS_OPTIONS,
  GENERAL_NO_TIME_OPTIONS,
  getDwrMonthClosedMessage,
  getDwrMonthDeadlineLabel,
  getDwrNextMonthStartLabel,
  isCalendarMonthClosed,
  isDwrMonthClosed,
  isProjectCodeSelection,
  validateDwrSubmissionWindow,
} from '@/lib/dwrCutoff';
import { getIstNowParts } from '@/lib/utilization';
import { 
  ChevronLeft, 
  ChevronRight, 
  Calendar as CalendarIcon, 
  Clock, 
  Save, 
  X,
  Loader2,
  CheckCircle,
  FileText,
  Download,
  Users,
  Wrench,
  Lock,
  CalendarClock
} from 'lucide-react';

const getMidnightDate = (dateVal: Date | string) => {
  const d = new Date(dateVal);
  if (typeof dateVal === 'string' && dateVal.length === 10) {
    const [y, m, day] = dateVal.split('-');
    return new Date(parseInt(y, 10), parseInt(m, 10) - 1, parseInt(day, 10), 0, 0, 0, 0);
  }
  d.setHours(0,0,0,0);
  return d;
}

const dayDiff = (date1: Date | string, date2: Date | string) => {
  const d1 = getMidnightDate(date1);
  const d2 = getMidnightDate(date2);
  return Math.floor((d1.getTime() - d2.getTime()) / (1000 * 60 * 60 * 24));
};

interface DailyReport {
  id: string;
  user_id: string;
  report_date: string;
  project_code: string;
  activity_type?: string | null;
  time_in: string;
  time_out: string;
  work_details: string;
  created_at: string;
}

export default function DailyWorkReportPage() {
  const { user, loading: userLoading } = useUser();
  const [currentDate, setCurrentDate] = useState(new Date());
  const [reports, setReports] = useState<DailyReport[]>([]);
  const [loading, setLoading] = useState(true);
  
  // Data for form
  const [assignedProjects, setAssignedProjects] = useState<string[]>([]);
  const [activityTypes, setActivityTypes] = useState<string[]>([]);
  
  // TL Monitoring State
  const [teamMembers, setTeamMembers] = useState<{id: string, name: string, employee_id?: string}[]>([]);
  const [viewedUserId, setViewedUserId] = useState<string>('');
  const [viewedUserName, setViewedUserName] = useState<string>('');

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  
  // CSV Modal State
  const [isCsvModalOpen, setIsCsvModalOpen] = useState(false);
  const [csvStart, setCsvStart] = useState('');
  const [csvEnd, setCsvEnd] = useState('');
  const [csvExportScope, setCsvExportScope] = useState<'selected' | 'all'>('all');
  const [exportFormat, setExportFormat] = useState<'csv' | 'excel'>('excel');
  const [isExporting, setIsExporting] = useState(false);
  
  // Form State
  const [formData, setFormData] = useState({
    id: '', // Empty if new
    projectCode: '',
    activityType: '',
    timeIn: '09:00',
    timeOut: '17:00',
    workDetails: ''
  });

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();

  // Initialize viewedUserId
  useEffect(() => {
    if (user && !viewedUserId) {
      setViewedUserId(user.id);
      setViewedUserName(user.name);
    }
  }, [user?.id, user?.name, viewedUserId]);

  // Load user dependencies (Projects & Team Members)
  useEffect(() => {
    if (!user) return;

    const fetchDependencies = async () => {
      try {
        if (user.role === 'manager') {
          // Fetch all Team Leaders and Team Members under this manager
          const { data: hierarchy } = await supabase
            .from('hierarchy')
            .select(`
              team_leader_id,
              team_member_id,
              leader:users!hierarchy_team_leader_id_fkey(name, employee_id),
              member:users!hierarchy_team_member_id_fkey(name, employee_id)
            `)
            .eq('manager_id', user.id);
            
          if (hierarchy) {
            const members = hierarchy.flatMap((h: any) => {
              const res = [];
              if (h.team_leader_id) res.push({ id: h.team_leader_id, name: (h.leader as any)?.name || 'Unknown TL', employee_id: (h.leader as any)?.employee_id });
              if (h.team_member_id) res.push({ id: h.team_member_id, name: (h.member as any)?.name || 'Unknown Member', employee_id: (h.member as any)?.employee_id });
              return res;
            });
            const uniqueMembers = Array.from(new Map(members.map((item: any) => [item.id, item])).values()) as {id: string, name: string, employee_id?: string}[];
            uniqueMembers.sort((a, b) => a.name.localeCompare(b.name));
            setTeamMembers(uniqueMembers);
          }
        } else if (user.role === 'team_leader') {
          // Fetch Team Members
          const { data: hierarchy } = await supabase
            .from('hierarchy')
            .select('team_member_id, users!hierarchy_team_member_id_fkey(name, employee_id)')
            .eq('team_leader_id', user.id);
            
          if (hierarchy) {
            const members = hierarchy
              .filter((h: any) => h.team_member_id)
              .map((h: any) => ({
                id: h.team_member_id,
                name: (h.users as any)?.name || 'Unknown',
                employee_id: (h.users as any)?.employee_id
              }));
            // Deduplicate if needed
            const uniqueMembers = Array.from(new Map(members.map((item: any) => [item.id, item])).values()) as {id: string, name: string}[];
            uniqueMembers.sort((a, b) => a.name.localeCompare(b.name));
            setTeamMembers(uniqueMembers);
          }
        }

        // Fetch All Projects & PLC Activity Types globally via Server Actions
        const [projRes, actRes] = await Promise.all([
          getAllProjectCodes(),
          getPlcActivityTypes(),
        ]);
        if (projRes.success && projRes.codes) {
          setAssignedProjects(projRes.codes);
        }
        if (actRes.activityTypes) {
          setActivityTypes(actRes.activityTypes);
        }
      } catch (err) {
        console.error("Error fetching dependencies:", err);
      }
    };

    fetchDependencies();
  }, [user?.id, user?.role, user?.name]);

  // Load Reports for current month based on viewedUserId
  const fetchReports = async () => {
    if (!viewedUserId) return null;
    const m = String(month + 1).padStart(2, '0');
    const lastDay = new Date(year, month + 1, 0).getDate();
    const startOfMonth = `${year}-${m}-01`;
    const endOfMonth = `${year}-${m}-${String(lastDay).padStart(2, '0')}`;

    const { data, error } = await supabase
      .from('daily_work_reports')
      .select('*')
      .eq('user_id', viewedUserId)
      .gte('report_date', startOfMonth)
      .lte('report_date', endOfMonth);

    if (error) throw error;
    return data || [];
  };

  const { data: reportsData, mutate: reloadReports, error: reportsError } = useSWR(viewedUserId ? `daily-reports-${viewedUserId}-${year}-${month}` : null, fetchReports, {
    revalidateOnFocus: false,
    dedupingInterval: 10000
  });

  useEffect(() => {
    if (reportsData) {
      setReports(reportsData);
      setLoading(false);
    } else if (reportsError) {
      console.error("Error fetching reports:", reportsError);
      setLoading(false);
    }
  }, [reportsData, reportsError]);

  const { data: serverClock, mutate: reloadServerClock } = useSWR(
    'dwr-server-clock',
    getDwrServerTimeIst,
    { revalidateOnFocus: true, refreshInterval: 60000 }
  );
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    if (serverClock?.nowMs) {
      setClockOffsetMs(serverClock.nowMs - Date.now());
    }
  }, [serverClock?.nowMs]);

  useEffect(() => {
    const timer = setInterval(() => setNowTick(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  const getEffectiveNow = () => new Date(Date.now() + clockOffsetMs);
  const effectiveNow = useMemo(() => new Date(nowTick + clockOffsetMs), [nowTick, clockOffsetMs]);
  const istNow = useMemo(() => getIstNowParts(effectiveNow), [effectiveNow]);

  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstDayOfMonth = new Date(year, month, 1).getDay();
  const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

  const isCurrentMonth = istNow.year === year && istNow.month === month + 1;
  const isViewedFutureMonth =
    year > istNow.year || (year === istNow.year && month + 1 > istNow.month);
  const isViewedMonthClosed = isCalendarMonthClosed(year, month, effectiveNow);
  const monthDeadlineLabel = getDwrMonthDeadlineLabel(year, month + 1);
  const nextMonthOpenLabel = getDwrNextMonthStartLabel(year, month + 1);
  const elapsedDays = isCurrentMonth
    ? istNow.day
    : isViewedFutureMonth
    ? 0
    : daysInMonth;

  const stats = useMemo(() => {
    let onTime = 0;
    let delayed = 0;
    let leave = 0;
    let holidays = 0;
    let weekOffs = 0;
    let pending = 0;
    
    for (let day = 1; day <= elapsedDays; day++) {
      const dateStr = formatYmd(year, month + 1, day);
      const report = reports.find(r => r.report_date === dateStr);
      
      if (report) {
        if (report.project_code === 'Leave') leave++;
        else if (report.project_code === 'Holiday') holidays++;
        else if (report.project_code === 'Week-Off') weekOffs++;
        else {
           if (dayDiff(report.created_at, report.report_date) > 2) {
             delayed++;
           } else {
             onTime++;
           }
        }
      } else {
        // Missing report
        if (dayDiff(istNow.todayStr, dateStr) > 2) {
          delayed++;
        } else {
          pending++;
        }
      }
    }
    return { onTime, delayed, pending, leave, holidays, weekOffs };
  }, [reports, elapsedDays, year, month, istNow.todayStr]);

  const prevMonth = () => setCurrentDate(new Date(year, month - 1, 1));
  const nextMonth = () => setCurrentDate(new Date(year, month + 1, 1));

  const isReadOnly = viewedUserId !== user?.id;

  const handleDayClick = (day: number) => {
    const clickedDate = new Date(year, month, day);
    const liveNow = getEffectiveNow();
    const liveIst = getIstNowParts(liveNow);
    const dateStr = formatYmd(year, month + 1, day);

    // Don't allow future dates
    if (dateStr > liveIst.todayStr) {
      alert("You cannot interact with future dates.");
      return;
    }

    const existingReport = reports.find(r => r.report_date === dateStr);
    const dateMonthLocked = isDwrMonthClosed(dateStr, liveNow);

    if (isReadOnly && !existingReport) {
      // Prevent TL/Manager from opening an empty modal for a team member
      return;
    }

    if (!isReadOnly && dateMonthLocked && !existingReport) {
      // Enforce month-end cutoff: prevent filling pending DWRs once month-end has passed
      alert(getDwrMonthClosedMessage(dateStr));
      return;
    }

    if (
      !isReadOnly &&
      !dateMonthLocked &&
      dateStr === liveIst.todayStr &&
      liveIst.hour < 17
    ) {
      alert("You cannot submit or fill the work report for the current day before 5:00 PM.");
      return;
    }

    setSelectedDate(clickedDate);
    setErrorMsg('');

    if (existingReport) {
      const parsed = extractActivityAndDetails(existingReport);
      setFormData({
        id: existingReport.id,
        projectCode: existingReport.project_code,
        activityType: parsed.activityType,
        timeIn: existingReport.time_in.substring(0, 5),
        timeOut: existingReport.time_out.substring(0, 5),
        workDetails: parsed.workDetails
      });
    } else {
      setFormData({
        id: '',
        projectCode: '',
        activityType: '',
        timeIn: '09:00',
        timeOut: '17:00',
        workDetails: ''
      });
    }
    
    setIsModalOpen(true);
  };

  const handleSave = async () => {
    if (!user || !selectedDate || isReadOnly) return;

    const dateStr = formatYmd(
      selectedDate.getFullYear(),
      selectedDate.getMonth() + 1,
      selectedDate.getDate()
    );
    const windowCheck = validateDwrSubmissionWindow(dateStr, getEffectiveNow());
    if (!windowCheck.allowed) {
      setErrorMsg(windowCheck.message);
      return;
    }

    const isTimeExempt = GENERAL_NO_TIME_OPTIONS.includes(formData.projectCode as (typeof GENERAL_NO_TIME_OPTIONS)[number]);
    const isWorkDetailsExempt = GENERAL_NO_DETAILS_OPTIONS.includes(formData.projectCode as (typeof GENERAL_NO_DETAILS_OPTIONS)[number]);
    const isProjectCode = isProjectCodeSelection(formData.projectCode);

    if (!formData.projectCode || 
        (!isTimeExempt && (!formData.timeIn || !formData.timeOut)) || 
        (isProjectCode && !formData.activityType.trim()) ||
        (!isWorkDetailsExempt && !formData.workDetails.trim())) {
      setErrorMsg('All applicable fields are mandatory.');
      return;
    }

    setIsSaving(true);
    setErrorMsg('');

    try {
      const res = await saveDailyWorkReport({
        id: formData.id || undefined,
        reportDate: dateStr,
        projectCode: formData.projectCode,
        activityType: isProjectCode ? formData.activityType.trim() : '',
        timeIn: formData.timeIn,
        timeOut: formData.timeOut,
        workDetails: formData.workDetails,
      });

      if (res.serverNowMs) {
        setClockOffsetMs(res.serverNowMs - Date.now());
      }

      if (!res.success || !res.report) {
        setErrorMsg(res.error || 'An error occurred while saving the report.');
        void reloadServerClock();
        return;
      }

      const saved = res.report;
      if (formData.id) {
        setReports(prev => prev.map(r => r.id === formData.id ? saved : r));
      } else {
        setReports(prev => [...prev, saved]);
      }

      setIsModalOpen(false);
    } catch (err: any) {
      console.error(err);
      setErrorMsg(err.message || 'An error occurred while saving the report.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleExportReport = async () => {
    if (!csvStart || !csvEnd || !viewedUserId) return;
    setIsExporting(true);
    try {
      const XLSX: any = await import('xlsx');

      // 1. Determine Scope (Users)
      let targetUsers: {id: string, name: string, employee_id?: string}[] = [];
      if (csvExportScope === 'all') {
        if (user) targetUsers = [{ id: user.id, name: user.name, employee_id: user.employee_id || undefined }];
        teamMembers.forEach(tm => {
          if (!targetUsers.find(u => u.id === tm.id)) {
            targetUsers.push({ id: tm.id, name: tm.name, employee_id: tm.employee_id || undefined });
          }
        });
      } else {
        if (viewedUserId === user?.id && user) {
          targetUsers = [{ id: user.id, name: user.name, employee_id: user.employee_id || undefined }];
        } else {
          const member = teamMembers.find(m => m.id === viewedUserId);
          if (member) targetUsers = [{ id: member.id, name: member.name, employee_id: member.employee_id || undefined }];
        }
      }

      // 2. Generate Date Range
      const startDate = new Date(csvStart);
      const endDate = new Date(csvEnd);
      const dateList: string[] = [];
      let d = new Date(startDate);
      while (d <= endDate) {
        dateList.push(d.toISOString().split('T')[0]);
        d.setDate(d.getDate() + 1);
      }

      // 3. Fetch Submitted Data
      const userIds = targetUsers.map(u => u.id);
      const { data: dbData, error } = await supabase
        .from('daily_work_reports')
        .select('*')
        .gte('report_date', csvStart)
        .lte('report_date', csvEnd)
        .in('user_id', userIds);

      if (error) throw error;

      // 4. Construct Cartesian Matrix
      let exportRows: any[] = [];
      let submittedCount = 0;
      let notSubmittedCount = 0;

      targetUsers.forEach(u => {
        dateList.forEach(dateStr => {
          const submittedReport = dbData?.find((r: any) => r.user_id === u.id && r.report_date === dateStr);
          
          if (submittedReport) {
            submittedCount++;
            let status = 'Submitted';
            const parsedExport = extractActivityAndDetails(submittedReport);
            exportRows.push({
              "Employee ID": u.employee_id || '',
              "Employee Name": u.name,
              "Date": dateStr,
              "Project Code": submittedReport.project_code,
              "Activity Type": parsedExport.activityType || '',
              "Time In": submittedReport.time_in ? submittedReport.time_in.substring(0, 5) : '',
              "Time Out": submittedReport.time_out ? submittedReport.time_out.substring(0, 5) : '',
              "Work Details": parsedExport.workDetails || '',
              "Report Status": status
            });
          } else {
            notSubmittedCount++;
            exportRows.push({
              "Employee ID": u.employee_id || '',
              "Employee Name": u.name,
              "Date": dateStr,
              "Project Code": "",
              "Activity Type": "",
              "Time In": "",
              "Time Out": "",
              "Work Details": "",
              "Report Status": "Not Submitted"
            });
          }
        });
      });

      // 5. Sort by Employee ID (Ascending), then Date (Ascending)
      exportRows.sort((a, b) => {
        const idA = String(a["Employee ID"] || '');
        const idB = String(b["Employee ID"] || '');
        
        // Push missing Employee IDs to the bottom
        if (idA && !idB) return -1;
        if (!idA && idB) return 1;

        // Alphanumeric sort
        const idCompare = idA.localeCompare(idB, undefined, { numeric: true, sensitivity: 'base' });
        if (idCompare !== 0) return idCompare;
        
        const dateA = new Date(a["Date"]).getTime();
        const dateB = new Date(b["Date"]).getTime();
        return dateA - dateB;
      });

      // Add summary statistics at the end
      exportRows.push({}); 
      exportRows.push({ "Employee ID": "Summary Statistics" });
      exportRows.push({ "Employee ID": "Total Submitted", "Employee Name": submittedCount.toString() });
      exportRows.push({ "Employee ID": "Total Not Submitted", "Employee Name": notSubmittedCount.toString() });
      exportRows.push({ "Employee ID": "Total Records", "Employee Name": (submittedCount + notSubmittedCount).toString() });

      const fileName = csvExportScope === 'all' 
        ? `Work_Report_All_Team_${csvStart}_to_${csvEnd}`
        : `Work_Report_${viewedUserName}_${csvStart}_to_${csvEnd}`;

      if (exportFormat === 'excel') {
        const worksheet = XLSX.utils.json_to_sheet(exportRows);
        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, worksheet, "Daily Reports");
        XLSX.writeFile(workbook, `${fileName}.xlsx`);
      } else {
        const worksheet = XLSX.utils.json_to_sheet(exportRows);
        const csvOutput = XLSX.utils.sheet_to_csv(worksheet);
        
        const blob = new Blob([csvOutput], { type: 'text/csv;charset=utf-8;' });
        const link = document.createElement("a");
        const url = URL.createObjectURL(blob);
        link.setAttribute("href", url);
        link.setAttribute("download", `${fileName}.csv`);
        link.style.visibility = 'hidden';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      }

      setIsCsvModalOpen(false);
    } catch (err) {
      console.error(err);
      alert("Failed to export Report");
    } finally {
      setIsExporting(false);
    }
  };

  if (userLoading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-amber-500" />
      </div>
    );
  }

  if (user?.role !== 'team_leader' && user?.role !== 'team_member' && user?.role !== 'manager') {
    return (
      <div className="p-8 text-center text-slate-600 bg-slate-50 border border-slate-200 rounded-xl">
        You do not have permission to view this module.
      </div>
    );
  }

  // Generate calendar grid
  const calendarCells = [];
  // Empty slots for start of month
  for (let i = 0; i < firstDayOfMonth; i++) {
    calendarCells.push(<div key={`empty-${i}`} className="min-h-0 border border-slate-200 bg-slate-50 rounded-lg opacity-60" />);
  }
  // Actual days
  for (let day = 1; day <= daysInMonth; day++) {
    const dateStr = formatYmd(year, month + 1, day);
    const existingReport = reports.find(r => r.report_date === dateStr);
    const hasReport = !!existingReport;
    const isToday = istNow.todayStr === dateStr;
    const isFuture = dateStr > istNow.todayStr;
    const isMonthLocked = !isFuture && isDwrMonthClosed(dateStr, effectiveNow);

    const canInteract = !isFuture && (hasReport || (!isReadOnly && !isMonthLocked));

    let isDelayed = false;
    if (hasReport && existingReport) {
      if (!['Leave', 'Holiday', 'Week-Off'].includes(existingReport.project_code)) {
        isDelayed = dayDiff(existingReport.created_at, existingReport.report_date) > 2;
      }
    } else if (!isFuture) {
      isDelayed = dayDiff(istNow.todayStr, dateStr) > 2;
    }

    let cardStyle = '';
    let statusIcon = null;
    
    if (hasReport && existingReport) {
      if (existingReport.project_code === 'Leave') {
        cardStyle = 'border-l-4 border-l-blue-500 bg-blue-50/70 border border-blue-200';
      } else if (existingReport.project_code === 'Holiday') {
        cardStyle = 'border-l-4 border-l-purple-500 bg-purple-50/70 border border-purple-200';
      } else if (existingReport.project_code === 'Week-Off') {
        cardStyle = 'border-l-4 border-l-slate-400 bg-slate-100 border border-slate-200 opacity-75';
      } else if (existingReport.project_code === 'Idle') {
        cardStyle = 'border-l-4 border-l-amber-500 bg-amber-50/70 border border-amber-200';
      } else if (existingReport.project_code === 'Training') {
        cardStyle = 'border-l-4 border-l-teal-500 bg-teal-50/70 border border-teal-200';
        statusIcon = isDelayed
          ? <span title="Delayed"><CheckCircle className="w-3.5 h-3.5 text-red-600" /></span>
          : <span title="On Time"><CheckCircle className="w-3.5 h-3.5 text-teal-600" /></span>;
      } else {
        if (isDelayed) {
          cardStyle = 'border-l-4 border-l-red-500 bg-red-50/70 border border-red-200';
          statusIcon = <span title="Delayed"><CheckCircle className="w-3.5 h-3.5 text-red-600" /></span>;
        } else {
          cardStyle = 'border-l-4 border-l-emerald-500 bg-emerald-50/70 border border-emerald-200';
          statusIcon = <span title="On Time"><CheckCircle className="w-3.5 h-3.5 text-emerald-600" /></span>;
        }
      }
    } else if (!isFuture && !isToday) {
      // Missing report
      if (isDelayed) {
        cardStyle = 'border-l-4 border-l-red-500 bg-red-50/50 border border-red-200';
      } else {
        cardStyle = 'border-l-4 border-l-amber-500 bg-amber-50/50 border border-amber-200';
      }
    } else {
      cardStyle = isToday ? 'bg-amber-50 border-2 border-amber-400' : 'bg-white border border-slate-200';
    }

    calendarCells.push(
      <div 
        key={`day-${day}`} 
        onClick={() => canInteract && handleDayClick(day)}
        title={isMonthLocked ? (hasReport ? 'Month closed (read-only)' : 'Month closed — DWR submission restricted') : undefined}
        className={`rounded flex flex-col md:rounded-lg p-0.5 sm:p-1 md:p-2.5 transition-all duration-200 relative group overflow-hidden h-full min-h-[50px] md:min-h-[80px]
          ${!canInteract ? 'opacity-65 cursor-not-allowed' : 'cursor-pointer hover:bg-slate-50 hover:shadow-xs'}
          ${cardStyle}
        `}
      >
        <div className="flex flex-col md:flex-row justify-center md:justify-between items-center md:items-start mb-0.5 md:mb-1 w-full">
          <span className={`text-[10px] sm:text-[11px] md:text-[13px] font-bold ${isToday ? 'text-amber-700' : 'text-slate-800'}`}>
            {String(day).padStart(2, '0')}
          </span>
          <div className="hidden md:flex items-center gap-1">
            {isMonthLocked && hasReport && (
              <span title="Month closed (read-only)"><Lock className="w-3 h-3 text-slate-400" /></span>
            )}
            {statusIcon}
          </div>
        </div>
        
        {hasReport && existingReport ? (
          <div className="flex flex-col gap-0 md:gap-1 mt-auto items-center md:items-start text-center md:text-left w-full h-full justify-end md:justify-start pb-0.5 md:pb-0">
            <div className="text-[8px] md:text-[11px] font-bold text-slate-900 truncate w-full px-0.5" title={existingReport.project_code}>{existingReport.project_code}</div>
            {!['Leave', 'Holiday', 'Week-Off', 'Idle'].includes(existingReport.project_code) && (
              <div className="text-[7px] md:text-[10px] font-medium text-slate-600 truncate w-full leading-tight hidden sm:block px-0.5">
                <span className="md:hidden block">{existingReport.time_in.substring(0, 5)}</span>
                <span className="hidden md:inline">{existingReport.time_in.substring(0, 5)} - {existingReport.time_out.substring(0, 5)}</span>
              </div>
            )}
          </div>
        ) : !isFuture && !isReadOnly ? (
          isMonthLocked ? (
            <div className="text-[10px] text-slate-500 font-semibold mt-auto hidden md:flex items-center gap-1">
              <Lock className="w-3 h-3" /> Locked
            </div>
          ) : (
            <div className="text-[10px] text-amber-700 font-bold mt-auto opacity-0 group-hover:opacity-100 transition-opacity hidden md:flex items-center gap-1">
              + Add
            </div>
          )
        ) : null}
      </div>
    );
  }

  return (
    <div className="w-full max-w-none px-2 sm:px-4 mx-auto flex flex-col min-h-[calc(100vh-80px)] h-auto md:h-[calc(100vh-80px)] gap-2 md:gap-4 pb-4 overflow-x-hidden">
      {/* Enterprise Compact Header */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-3 md:gap-4 bg-white p-3 md:p-4 rounded-xl border border-slate-200 shadow-sm w-full">
        <div className="flex flex-wrap items-center gap-2 md:gap-4 w-full md:w-auto flex-1">
          <h1 className="text-lg md:text-xl font-bold text-slate-900 flex items-center gap-1.5 md:gap-2 tracking-tight whitespace-nowrap">
            <CalendarIcon className="w-4 h-4 md:w-5 md:h-5 text-amber-600" />
            <span className="hidden sm:inline">Daily Work Report</span>
            <span className="sm:hidden">Work Report</span>
          </h1>
          {['team_leader', 'manager'].includes(user?.role || '') && (
            <div className="flex items-center gap-1.5 border-l border-slate-200 pl-2 md:pl-4 ml-1 md:ml-2">
              <Users className="w-3.5 h-3.5 text-slate-500" />
              <select
                value={viewedUserId}
                onChange={(e) => {
                  setViewedUserId(e.target.value);
                  if (e.target.value === user.id) {
                    setViewedUserName(user.name);
                  } else {
                    const member = teamMembers.find(m => m.id === e.target.value);
                    if (member) setViewedUserName(member.name);
                  }
                }}
                className="bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1 text-xs md:text-sm text-slate-800 font-medium focus:outline-none focus:ring-2 focus:ring-amber-500 cursor-pointer max-w-[140px] sm:max-w-[180px] truncate"
              >
                <option value={user.id} className="bg-white text-slate-900">Myself</option>
                {teamMembers.length > 0 && <optgroup label="My Team" className="bg-white text-slate-900">
                  {teamMembers.map(member => (
                    <option key={member.id} value={member.id}>{member.name}</option>
                  ))}
                </optgroup>}
              </select>
            </div>
          )}
        </div>

        <div className="hidden lg:flex items-center gap-5 text-xs font-bold border-x border-slate-200 px-6 uppercase tracking-wider">
          <div className="flex items-center gap-2" title="On Time"><div className="w-2.5 h-2.5 rounded-full bg-emerald-500"></div><span className="text-slate-700">{stats.onTime}</span></div>
          <div className="flex items-center gap-2" title="Delayed"><div className="w-2.5 h-2.5 rounded-full bg-red-500"></div><span className="text-slate-700">{stats.delayed}</span></div>
          <div className="flex items-center gap-2" title="Pending"><div className="w-2.5 h-2.5 rounded-full bg-amber-500"></div><span className="text-slate-700">{stats.pending}</span></div>
          <div className="flex items-center gap-2" title="Leave/Holiday"><div className="w-2.5 h-2.5 rounded-full bg-blue-500"></div><span className="text-slate-700">{stats.leave + stats.holidays + stats.weekOffs}</span></div>
        </div>
        
        <div className="flex items-center justify-between md:justify-end gap-2 md:gap-4 w-full md:w-auto md:flex-1">
          <div className="flex items-center gap-1 md:gap-2">
            <button onClick={prevMonth} className="p-2 md:p-1.5 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg text-slate-700 transition-colors flex-shrink-0">
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="w-24 md:w-28 text-center font-bold text-slate-900 text-xs md:text-sm whitespace-nowrap">
              {monthNames[month]} {year}
            </span>
            <button onClick={nextMonth} className="p-2 md:p-1.5 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg text-slate-700 transition-colors flex-shrink-0">
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
          <button 
            onClick={() => {
              const y = year;
              const m = String(month + 1).padStart(2, '0');
              const d = new Date(y, month + 1, 0).getDate();
              setCsvStart(`${y}-${m}-01`);
              setCsvEnd(`${y}-${m}-${d}`);
              setIsCsvModalOpen(true);
            }}
            className="flex items-center gap-1.5 bg-white hover:bg-slate-50 border border-slate-300 px-3 py-1.5 rounded-lg text-[10px] md:text-xs font-semibold text-slate-700 shadow-xs transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Export</span>
          </button>
        </div>
      </div>

      {/* Month Submission Cutoff Banner */}
      {isViewedMonthClosed ? (
        <div className="bg-red-50 border border-red-200 text-red-800 px-3.5 py-2 rounded-xl text-xs font-medium flex items-center gap-2 shadow-xs">
          <Lock className="w-4 h-4 text-red-600 flex-shrink-0" />
          <span>
            <strong>Submission &amp; Editing Closed for {monthNames[month]} {year}:</strong> Reports could only be submitted or modified until <strong>{monthDeadlineLabel}</strong> (locked from {nextMonthOpenLabel} onwards for all users). Existing entries remain read-only.
          </span>
        </div>
      ) : !isReadOnly && !isViewedFutureMonth ? (
        <div className="bg-amber-50/70 border border-amber-200 text-amber-900 px-3.5 py-2 rounded-xl text-xs font-medium flex items-center gap-2 shadow-xs">
          <CalendarClock className="w-4 h-4 text-amber-600 flex-shrink-0" />
          <span>
            <strong>Submission Deadline ({monthNames[month]} {year}):</strong> Fill or update DWRs on or before <strong>{monthDeadlineLabel}</strong>. Submissions and modifications automatically lock from {nextMonthOpenLabel} onwards.
          </span>
        </div>
      ) : null}

      {/* Calendar Grid */}
      <div className="bg-white border border-slate-200 shadow-sm rounded-lg md:rounded-2xl p-2 md:p-4 flex flex-col flex-1 min-h-[400px] md:min-h-0 overflow-y-auto overflow-x-hidden w-full max-w-full">
        {loading ? (
          <div className="flex-1 flex items-center justify-center">
            <Loader2 className="w-10 h-10 animate-spin text-amber-500" />
          </div>
        ) : (
          <>
            <div className="grid grid-cols-7 gap-0.5 sm:gap-1 md:gap-2 mb-1 md:mb-2 flex-shrink-0 w-full">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(day => (
                <div key={day} className="text-center text-[9px] sm:text-[10px] md:text-xs font-bold text-slate-500 uppercase tracking-wider truncate">
                  <span className="hidden sm:inline">{day}</span>
                  <span className="sm:hidden">{day.substring(0, 1)}</span>
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 auto-rows-[minmax(min-content,1fr)] gap-0.5 sm:gap-1 md:gap-2 flex-1 min-h-0 w-full">
              {calendarCells}
            </div>
          </>
        )}
      </div>

      {/* Daily Report Modal Form */}
      {isModalOpen && selectedDate && (() => {
        const selectedDateStr = formatYmd(
          selectedDate.getFullYear(),
          selectedDate.getMonth() + 1,
          selectedDate.getDate()
        );
        const isSelectedDateLocked = isDwrMonthClosed(selectedDateStr, effectiveNow);
        const isModalReadOnly = isReadOnly || isSelectedDateLocked;

        return (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-2xl shadow-2xl flex flex-col max-h-[90vh] animate-in zoom-in-95 duration-200 overflow-hidden">
            
            {/* Modal Header */}
            <div className="flex justify-between items-center p-6 border-b border-slate-200 bg-slate-50">
              <div>
                <h3 className="text-xl font-bold text-slate-900 flex items-center gap-2">
                  <FileText className="w-5 h-5 text-amber-600" />
                  {isModalReadOnly ? 'View Work Report' : formData.id ? 'Edit Work Report' : 'Submit Work Report'}
                </h3>
                <p className="text-sm text-slate-500 mt-1">
                  For {selectedDate.toLocaleDateString('en-GB').replace(/\//g, ':')}
                </p>
              </div>
              <button 
                onClick={() => setIsModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 p-2 hover:bg-slate-200/70 rounded-xl transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 overflow-y-auto space-y-5 custom-scrollbar">

              {isSelectedDateLocked && (
                <div className="bg-red-50 border border-red-200 text-red-800 px-4 py-3 rounded-xl text-xs font-medium flex items-start gap-2.5">
                  <Lock className="w-4 h-4 text-red-600 flex-shrink-0 mt-0.5" />
                  <span>{getDwrMonthClosedMessage(selectedDateStr)}</span>
                </div>
              )}
              
              {errorMsg && (
                <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-xl text-sm flex items-center gap-2">
                  <AlertCircleIcon className="w-4 h-4 flex-shrink-0" />
                  {errorMsg}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {/* Name */}
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 uppercase tracking-wider">Employee Name</label>
                  <input 
                    type="text" 
                    value={viewedUserName} 
                    disabled 
                    className="w-full bg-slate-100 border border-slate-200 text-slate-700 px-4 py-2.5 rounded-xl text-sm cursor-not-allowed"
                  />
                </div>

                {/* Project Code */}
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 uppercase tracking-wider">Project Code {(!isModalReadOnly) && <span className="text-red-500">*</span>}</label>
                  <select 
                    value={formData.projectCode}
                    onChange={(e) => {
                      const nextCode = e.target.value;
                      setFormData((prev) => ({
                        ...prev,
                        projectCode: nextCode,
                        activityType: isProjectCodeSelection(nextCode) ? prev.activityType : '',
                      }));
                    }}
                    disabled={isModalReadOnly}
                    className={`w-full bg-slate-50 border border-slate-300 text-slate-900 px-4 py-2.5 rounded-xl text-sm outline-none transition-all ${isModalReadOnly ? 'opacity-70 cursor-not-allowed' : 'focus:ring-2 focus:ring-amber-500 focus:border-transparent'}`}
                  >
                    <option value="" disabled>Select a Project</option>
                    <optgroup label="General Options">
                      <option value="Leave">Leave</option>
                      <option value="Holiday">Holiday</option>
                      <option value="Week-Off">Week-Off</option>
                      <option value="Idle">Idle</option>
                      <option value="Training">Training</option>
                    </optgroup>
                    <optgroup label="Active Projects">
                      {assignedProjects.map(code => (
                        <option key={code} value={code}>{code}</option>
                      ))}
                    </optgroup>
                  </select>
                </div>
              </div>

              {!GENERAL_NO_TIME_OPTIONS.includes(formData.projectCode as (typeof GENERAL_NO_TIME_OPTIONS)[number]) && (
                <div className="grid grid-cols-2 gap-5">
                  {/* Time In */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-slate-500" /> Time In {(!isModalReadOnly) && <span className="text-red-500">*</span>}
                    </label>
                    <input 
                      type="time" 
                      value={formData.timeIn}
                      onChange={(e) => setFormData({...formData, timeIn: e.target.value})}
                      disabled={isModalReadOnly}
                      className={`w-full bg-slate-50 border border-slate-300 text-slate-900 px-4 py-2.5 rounded-xl text-sm outline-none transition-all ${isModalReadOnly ? 'opacity-70 cursor-not-allowed' : 'focus:ring-2 focus:ring-amber-500 focus:border-transparent'}`}
                    />
                  </div>

                  {/* Time Out */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-slate-500" /> Time Out {(!isModalReadOnly) && <span className="text-red-500">*</span>}
                    </label>
                    <input 
                      type="time" 
                      value={formData.timeOut}
                      onChange={(e) => setFormData({...formData, timeOut: e.target.value})}
                      disabled={isModalReadOnly}
                      className={`w-full bg-slate-50 border border-slate-300 text-slate-900 px-4 py-2.5 rounded-xl text-sm outline-none transition-all ${isModalReadOnly ? 'opacity-70 cursor-not-allowed' : 'focus:ring-2 focus:ring-amber-500 focus:border-transparent'}`}
                    />
                  </div>
                </div>
              )}

              {/* Activity Type (for Project Code entries) */}
              {isProjectCodeSelection(formData.projectCode) && (
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                    <Wrench className="w-3.5 h-3.5 text-slate-500" /> Activity Type {(!isModalReadOnly) && <span className="text-red-500">*</span>}
                  </label>
                  <select
                    value={formData.activityType}
                    onChange={(e) => setFormData({ ...formData, activityType: e.target.value })}
                    disabled={isModalReadOnly}
                    className={`w-full bg-slate-50 border border-slate-300 text-slate-900 px-4 py-2.5 rounded-xl text-sm outline-none transition-all ${isModalReadOnly ? 'opacity-70 cursor-not-allowed' : 'focus:ring-2 focus:ring-amber-500 focus:border-transparent'}`}
                  >
                    <option value="">-- Select Activity Type --</option>
                    {activityTypes.map((typeName) => (
                      <option key={typeName} value={typeName}>{typeName}</option>
                    ))}
                    {formData.activityType && !activityTypes.includes(formData.activityType) && (
                      <option value={formData.activityType}>{formData.activityType}</option>
                    )}
                  </select>
                </div>
              )}

              {/* Work Details */}
              {!GENERAL_NO_DETAILS_OPTIONS.includes(formData.projectCode as (typeof GENERAL_NO_DETAILS_OPTIONS)[number]) && (
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 uppercase tracking-wider">Work Details {(!isModalReadOnly) && <span className="text-red-500">*</span>}</label>
                  <textarea 
                    value={formData.workDetails}
                    onChange={(e) => setFormData({...formData, workDetails: e.target.value})}
                    rows={5}
                    disabled={isModalReadOnly}
                    placeholder="Enter a detailed description of the work performed today..."
                    className={`w-full bg-slate-50 border border-slate-300 text-slate-900 placeholder-slate-400 px-4 py-3 rounded-xl text-sm outline-none resize-none custom-scrollbar transition-all ${isModalReadOnly ? 'opacity-70 cursor-not-allowed' : 'focus:ring-2 focus:ring-amber-500 focus:border-transparent'}`}
                  ></textarea>
                </div>
              )}

            </div>

            {/* Modal Footer */}
            <div className="p-6 border-t border-slate-200 bg-slate-50 rounded-b-2xl flex justify-end gap-3">
              <button 
                onClick={() => setIsModalOpen(false)}
                disabled={isSaving}
                className="px-5 py-2.5 rounded-xl text-sm font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 transition-colors disabled:opacity-50"
              >
                {isModalReadOnly ? 'Close' : 'Cancel'}
              </button>
              {!isModalReadOnly && (
                <button 
                  onClick={handleSave}
                  disabled={isSaving}
                  className="px-6 py-2.5 rounded-xl text-sm font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 transition-all shadow-sm flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed active:scale-95"
                >
                  {isSaving ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Save className="w-4 h-4" />
                  )}
                  {isSaving ? 'Saving...' : formData.id ? 'Update Report' : 'Submit Report'}
                </button>
              )}
            </div>

          </div>
        </div>
        );
      })()}

      {/* Export Modal */}
      {isCsvModalOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-sm shadow-2xl flex flex-col animate-in zoom-in-95 duration-200 overflow-hidden">
            <div className="p-6 border-b border-slate-200 bg-slate-50">
              <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <Download className="w-5 h-5 text-amber-600" />
                Export Report
              </h3>
            </div>
            
            <div className="p-6 space-y-4">
              {['manager', 'team_leader'].includes(user?.role || '') && (
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 uppercase tracking-wider">Export Scope</label>
                  <select
                    value={csvExportScope}
                    onChange={(e) => setCsvExportScope(e.target.value as 'selected' | 'all')}
                    className="w-full bg-slate-50 border border-slate-300 text-slate-900 px-4 py-2.5 rounded-xl text-sm outline-none focus:ring-2 focus:ring-amber-500"
                  >
                    <option value="all">All Team Members</option>
                    <option value="selected">Currently Selected Member ({viewedUserName})</option>
                  </select>
                </div>
              )}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 uppercase tracking-wider">Start Date</label>
                <input 
                  type="date" 
                  value={csvStart}
                  onChange={(e) => setCsvStart(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 text-slate-900 px-4 py-2.5 rounded-xl text-sm outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 uppercase tracking-wider">End Date</label>
                <input 
                  type="date" 
                  value={csvEnd}
                  onChange={(e) => setCsvEnd(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 text-slate-900 px-4 py-2.5 rounded-xl text-sm outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 uppercase tracking-wider">Export Format</label>
                <select
                  value={exportFormat}
                  onChange={(e) => setExportFormat(e.target.value as 'csv' | 'excel')}
                  className="w-full bg-slate-50 border border-slate-300 text-slate-900 px-4 py-2.5 rounded-xl text-sm outline-none focus:ring-2 focus:ring-amber-500"
                >
                  <option value="excel">Excel (.xlsx)</option>
                  <option value="csv">CSV (.csv)</option>
                </select>
              </div>
            </div>

            <div className="p-6 border-t border-slate-200 bg-slate-50 rounded-b-2xl flex justify-end gap-3">
              <button 
                onClick={() => setIsCsvModalOpen(false)}
                className="px-4 py-2 rounded-xl text-sm font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 transition-colors"
              >
                Cancel
              </button>
              <button 
                onClick={handleExportReport}
                disabled={isExporting || !csvStart || !csvEnd}
                className="px-4 py-2 rounded-xl text-sm font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 transition-all shadow-sm flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isExporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                Download Report
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}

// Missing inline icon components used above
function PlusIcon(props: any) {
  return (
    <svg {...props} xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 12h14"/><path d="M12 5v14"/>
    </svg>
  )
}

function AlertCircleIcon(props: any) {
  return (
    <svg {...props} xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="10"/><line x1="12" x2="12" y1="8" y2="12"/><line x1="12" x2="12.01" y1="16" y2="16"/>
    </svg>
  )
}
