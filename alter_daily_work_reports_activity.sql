-- Add Activity Type column to daily_work_reports for project-code submissions
ALTER TABLE public.daily_work_reports
ADD COLUMN IF NOT EXISTS activity_type text;

-- Refresh PostgREST schema cache
NOTIFY pgrst, 'reload schema';
