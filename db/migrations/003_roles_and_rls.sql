-- 003_roles_and_rls.sql
-- Create limited API role (n2hub_api), enable Row Level Security on ALL tables (old and new),
-- restrict direct writes, and grant minimal EXECUTE permissions on functions.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'n2hub_api') THEN
    CREATE ROLE n2hub_api
      LOGIN
      NOSUPERUSER
      NOCREATEDB
      NOCREATEROLE
      NOBYPASSRLS;
  END IF;
END;
$$;

-- Password for n2hub_api is set by db/reset.sh from .env (never hardcoded in Git).

-- Remove default public permissions
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC, n2hub_api;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC, n2hub_api;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC, n2hub_api;

GRANT USAGE ON SCHEMA public TO n2hub_api;

-- Enable RLS on ALL existing tables from db/setup.sql
ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.course_type ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.course_run ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.session ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.enrollment ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.course_resource_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.course_run_resource_activations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.learner_resource_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.learner_video_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lms_notices ENABLE ROW LEVEL SECURITY;

-- Enable RLS on ALL new tables from 001_tables.sql
ALTER TABLE public.app_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.refresh_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.school_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.material_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.session_materials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.absence_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.video_watch_ranges ENABLE ROW LEVEL SECURITY;

-- Policies (SELECT only; learners have ZERO direct INSERT/UPDATE/DELETE)
CREATE POLICY students_select_own ON public.students
  FOR SELECT TO n2hub_api
  USING (user_id = public.app_user_id());

CREATE POLICY enrollment_select_own ON public.enrollment
  FOR SELECT TO n2hub_api
  USING (
    EXISTS (
      SELECT 1
        FROM public.students s
       WHERE s.id = enrollment.student_id
         AND s.user_id = public.app_user_id()
    )
  );

CREATE POLICY course_run_select_accessible ON public.course_run
  FOR SELECT TO n2hub_api
  USING (public.can_access_run(id));

CREATE POLICY course_type_select_accessible ON public.course_type
  FOR SELECT TO n2hub_api
  USING (
    EXISTS (
      SELECT 1
        FROM public.course_run r
       WHERE r.course_type_code = course_type.code
         AND public.can_access_run(r.id)
    )
  );

CREATE POLICY session_select_accessible ON public.session
  FOR SELECT TO n2hub_api
  USING (public.can_access_run(course_run_code));

CREATE POLICY attendance_select_own ON public.attendance
  FOR SELECT TO n2hub_api
  USING (
    EXISTS (
      SELECT 1
        FROM public.enrollment e
        JOIN public.students s ON s.id = e.student_id
       WHERE e.id = attendance.registration_id
         AND s.user_id = public.app_user_id()
    )
  );

CREATE POLICY resource_items_select_visible ON public.course_resource_items
  FOR SELECT TO n2hub_api
  USING (
    EXISTS (
      SELECT 1
        FROM public.course_run r
       WHERE r.course_type_code = course_resource_items.course_type_code
         AND (course_resource_items.course_run_id IS NULL OR course_resource_items.course_run_id = r.id)
         AND public.can_see_material(r.id, course_resource_items.id)
    )
  );

CREATE POLICY resource_activations_select_visible ON public.course_run_resource_activations
  FOR SELECT TO n2hub_api
  USING (public.can_see_material(course_run_id, resource_item_id));

CREATE POLICY resource_progress_select_own ON public.learner_resource_progress
  FOR SELECT TO n2hub_api
  USING (
    user_id = public.app_user_id()
    AND public.can_access_run(course_run_id)
  );

CREATE POLICY video_progress_select_own ON public.learner_video_progress
  FOR SELECT TO n2hub_api
  USING (
    user_id = public.app_user_id()
    AND public.can_access_run(course_run_id)
  );

-- BR8: Published, within [starts_at, expires_at], targeting an accessible run or its course type.
CREATE POLICY notices_select_visible ON public.lms_notices
  FOR SELECT TO n2hub_api
  USING (
    is_published = true
    AND (starts_at IS NULL OR public.app_now() >= starts_at)
    AND (expires_at IS NULL OR public.app_now() <= expires_at)
    AND (
      (course_run_id IS NOT NULL AND public.can_access_run(course_run_id))
      OR (
        course_type_code IS NOT NULL
        AND EXISTS (
          SELECT 1
            FROM public.course_run r
           WHERE r.course_type_code = lms_notices.course_type_code
             AND public.can_access_run(r.id)
        )
      )
    )
  );

-- Safe settings keys only; demo_now is never exposed directly.
CREATE POLICY school_settings_select_safe ON public.school_settings
  FOR SELECT TO n2hub_api
  USING (
    key IN (
      'min_attendance_percent',
      'attendance_basis',
      'video_complete_percent',
      'allow_mobile_download',
      'youtube_mb_per_minute'
    )
  );

CREATE POLICY material_files_select_visible ON public.material_files
  FOR SELECT TO n2hub_api
  USING (public.can_see_material_any_run(resource_item_id));

CREATE POLICY session_materials_select_visible ON public.session_materials
  FOR SELECT TO n2hub_api
  USING (
    EXISTS (
      SELECT 1
        FROM public.session s
       WHERE s.session_id = session_materials.session_id
         AND public.can_see_material(s.course_run_code, session_materials.resource_item_id)
    )
  );

CREATE POLICY absence_notes_select_own ON public.absence_notes
  FOR SELECT TO n2hub_api
  USING (user_id = public.app_user_id());

CREATE POLICY video_watch_ranges_select_own ON public.video_watch_ranges
  FOR SELECT TO n2hub_api
  USING (
    user_id = public.app_user_id()
    AND public.can_access_run(course_run_id)
  );

-- NOTE: app_accounts and refresh_tokens have RLS enabled and NO policies for n2hub_api.

-- Grant SELECT only on readable tables (no grants on app_accounts or refresh_tokens).
GRANT SELECT ON
  public.students,
  public.course_type,
  public.course_run,
  public.session,
  public.enrollment,
  public.attendance,
  public.course_resource_items,
  public.course_run_resource_activations,
  public.learner_resource_progress,
  public.learner_video_progress,
  public.lms_notices,
  public.school_settings,
  public.material_files,
  public.session_materials,
  public.absence_notes,
  public.video_watch_ranges
TO n2hub_api;

-- Grant EXECUTE only on approved functions to n2hub_api (revoked from PUBLIC above).
GRANT EXECUTE ON FUNCTION public.app_user_id() TO n2hub_api;
GRANT EXECUTE ON FUNCTION public.app_now() TO n2hub_api;
GRANT EXECUTE ON FUNCTION public.app_today() TO n2hub_api;
GRANT EXECUTE ON FUNCTION public.can_access_run(text) TO n2hub_api;
GRANT EXECUTE ON FUNCTION public.can_see_material(text, uuid) TO n2hub_api;
GRANT EXECUTE ON FUNCTION public.can_see_material_any_run(uuid) TO n2hub_api;
GRANT EXECUTE ON FUNCTION public.complete_material(text, uuid) TO n2hub_api;
GRANT EXECUTE ON FUNCTION public.record_watch(text, uuid, jsonb) TO n2hub_api;
GRANT EXECUTE ON FUNCTION public.save_absence_note(text, text, text) TO n2hub_api;
GRANT EXECUTE ON FUNCTION public.auth_get_account_by_email(text) TO n2hub_api;
GRANT EXECUTE ON FUNCTION public.auth_store_refresh_token(uuid, text, timestamptz) TO n2hub_api;
GRANT EXECUTE ON FUNCTION public.auth_consume_refresh_token(text, text, timestamptz) TO n2hub_api;
GRANT EXECUTE ON FUNCTION public.auth_revoke_refresh_token(text) TO n2hub_api;
