-- Enforce DWR submission & modification restriction after the calendar month-end date
-- Applies to all users irrespective of role or access level (IST / Asia/Kolkata calendar date).

CREATE OR REPLACE FUNCTION public.is_dwr_date_within_submission_month(target_date date)
RETURNS boolean
LANGUAGE sql
STABLE
AS $$
  SELECT target_date IS NOT NULL
    AND (now() AT TIME ZONE 'Asia/Kolkata')::date
      <= ((date_trunc('month', target_date) + interval '1 month') - interval '1 day')::date;
$$;

CREATE OR REPLACE FUNCTION public.enforce_dwr_month_end_cutoff()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    IF NOT public.is_dwr_date_within_submission_month(OLD.report_date) THEN
      RAISE EXCEPTION 'DWR modification restricted: reports for % can no longer be modified after the last calendar day of that month.', to_char(OLD.report_date, 'FMMonth YYYY')
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    IF NOT public.is_dwr_date_within_submission_month(NEW.report_date) THEN
      RAISE EXCEPTION 'DWR submission restricted: reports for % could only be submitted on or before the last calendar day of that month.', to_char(NEW.report_date, 'FMMonth YYYY')
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_dwr_month_end_cutoff ON public.daily_work_reports;
CREATE TRIGGER trg_enforce_dwr_month_end_cutoff
  BEFORE INSERT OR UPDATE OR DELETE ON public.daily_work_reports
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_dwr_month_end_cutoff();

-- Strengthen RLS INSERT/UPDATE policies with the same month-end condition
DROP POLICY IF EXISTS "Users can insert own reports" ON public.daily_work_reports;
CREATE POLICY "Users can insert own reports"
  ON public.daily_work_reports
  FOR INSERT
  WITH CHECK (
    auth.uid() = user_id
    AND public.is_dwr_date_within_submission_month(report_date)
  );

DROP POLICY IF EXISTS "Users can update own reports" ON public.daily_work_reports;
CREATE POLICY "Users can update own reports"
  ON public.daily_work_reports
  FOR UPDATE
  USING (
    auth.uid() = user_id
    AND public.is_dwr_date_within_submission_month(report_date)
  )
  WITH CHECK (
    auth.uid() = user_id
    AND public.is_dwr_date_within_submission_month(report_date)
  );
