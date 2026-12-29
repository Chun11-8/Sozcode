-- 002_functions.sql
-- Database helper, business-rule, progress, absence-note, and auth functions.
-- Every SECURITY DEFINER function sets a fixed search_path and validates caller inputs.

-- Current learner ID set per transaction by the API via set_config('app.user_id', ..., true).
-- Returns NULL if unset, blank, or malformed (RLS returns 0 learner rows).
CREATE OR REPLACE FUNCTION public.app_user_id()
RETURNS uuid
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_raw text;
BEGIN
  v_raw := NULLIF(btrim(current_setting('app.user_id', true)), '');
  IF v_raw IS NULL THEN
    RETURN NULL;
  END IF;
  RETURN v_raw::uuid;
EXCEPTION
  WHEN invalid_text_representation THEN
    RETURN NULL;
END;
$$;

-- Current time (uses school_settings.demo_now if set, otherwise real clock).
CREATE OR REPLACE FUNCTION public.app_now()
RETURNS timestamptz
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_demo text;
BEGIN
  SELECT NULLIF(btrim(value), '')
    INTO v_demo
    FROM public.school_settings
   WHERE key = 'demo_now';

  IF v_demo IS NOT NULL THEN
    RETURN v_demo::timestamptz;
  END IF;
  RETURN now();
END;
$$;

-- Current calendar date in Singapore time (Asia/Singapore).
CREATE OR REPLACE FUNCTION public.app_today()
RETURNS date
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT (public.app_now() AT TIME ZONE 'Asia/Singapore')::date;
$$;

-- BR2: A run is accessible only if the learner's enrolment status is Ongoing or Completed.
CREATE OR REPLACE FUNCTION public.can_access_run(p_run_id text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT public.app_user_id() IS NOT NULL
     AND EXISTS (
       SELECT 1
         FROM public.enrollment e
         JOIN public.students s ON s.id = e.student_id
        WHERE s.user_id = public.app_user_id()
          AND e.course_run_code = p_run_id
          AND e.status IN ('Ongoing', 'Completed')
     );
$$;

-- BR3 + BR4: Material belongs to run (type matches, run NULL or equal) and is active within date window.
CREATE OR REPLACE FUNCTION public.can_see_material(p_run_id text, p_item_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT public.can_access_run(p_run_id)
     AND EXISTS (
       SELECT 1
         FROM public.course_resource_items i
         JOIN public.course_run r
           ON r.id = p_run_id
         JOIN public.course_run_resource_activations a
           ON a.course_run_id = p_run_id
          AND a.resource_item_id = i.id
        WHERE i.id = p_item_id
          AND i.course_type_code = r.course_type_code
          AND (i.course_run_id IS NULL OR i.course_run_id = p_run_id)
          AND a.is_active = true
          AND (a.available_from IS NULL OR public.app_today() >= a.available_from)
          AND (a.available_until IS NULL OR public.app_today() <= a.available_until)
     );
$$;

-- Helper for material_files RLS: visible in at least one accessible run.
CREATE OR REPLACE FUNCTION public.can_see_material_any_run(p_item_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT public.app_user_id() IS NOT NULL
     AND EXISTS (
       SELECT 1
         FROM public.course_run_resource_activations a
        WHERE a.resource_item_id = p_item_id
          AND public.can_see_material(a.course_run_id, p_item_id)
     );
$$;

-- Mark a PDF (file) or link material as completed. Safe to repeat (idempotent).
CREATE OR REPLACE FUNCTION public.complete_material(p_run_id text, p_item_id uuid)
RETURNS TABLE (completed_at timestamptz, already_completed boolean)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_uid       uuid;
  v_item_type text;
  v_done_at   timestamptz;
BEGIN
  v_uid := public.app_user_id();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not signed in' USING ERRCODE = '28000';
  END IF;

  IF NOT public.can_see_material(p_run_id, p_item_id) THEN
    RAISE EXCEPTION 'Material not accessible' USING ERRCODE = '42501';
  END IF;

  SELECT item_type
    INTO v_item_type
    FROM public.course_resource_items
   WHERE id = p_item_id;

  IF v_item_type NOT IN ('file', 'link') THEN
    RAISE EXCEPTION 'Only file and link materials can be marked done' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.learner_resource_progress (
    id, user_id, course_run_id, resource_item_id, completed_at
  )
  VALUES (
    gen_random_uuid(), v_uid, p_run_id, p_item_id, public.app_now()
  )
  ON CONFLICT (user_id, course_run_id, resource_item_id) DO NOTHING
  RETURNING learner_resource_progress.completed_at INTO v_done_at;

  IF v_done_at IS NOT NULL THEN
    RETURN QUERY SELECT v_done_at, false;
    RETURN;
  END IF;

  SELECT p.completed_at
    INTO v_done_at
    FROM public.learner_resource_progress p
   WHERE p.user_id = v_uid
     AND p.course_run_id = p_run_id
     AND p.resource_item_id = p_item_id;

  RETURN QUERY SELECT v_done_at, true;
END;
$$;

-- Record watched second ranges for video or YouTube items.
-- Server reads duration from material_files (never trusts duration from the phone).
CREATE OR REPLACE FUNCTION public.record_watch(
  p_run_id  text,
  p_item_id uuid,
  p_ranges  jsonb
)
RETURNS TABLE (
  watched_seconds  integer,
  duration_seconds integer,
  percent_watched  smallint,
  completed_at     timestamptz
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_uid        uuid;
  v_item_type  text;
  v_duration   integer;
  v_threshold  integer;
  v_elem       jsonb;
  v_start_num  numeric;
  v_end_num    numeric;
  v_start_sec  integer;
  v_end_sec    integer;
  v_watched    integer;
  v_percent    smallint;
  v_existing   timestamptz;
  v_done_at    timestamptz;
  v_now        timestamptz;
BEGIN
  v_uid := public.app_user_id();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not signed in' USING ERRCODE = '28000';
  END IF;

  IF NOT public.can_see_material(p_run_id, p_item_id) THEN
    RAISE EXCEPTION 'Material not accessible' USING ERRCODE = '42501';
  END IF;

  SELECT item_type
    INTO v_item_type
    FROM public.course_resource_items
   WHERE id = p_item_id;

  IF v_item_type NOT IN ('video', 'youtube') THEN
    RAISE EXCEPTION 'Only video and YouTube materials accept watch ranges' USING ERRCODE = '22023';
  END IF;

  -- Duration comes from server metadata (fallback to existing progress row if metadata missing).
  SELECT mf.duration_seconds
    INTO v_duration
    FROM public.material_files mf
   WHERE mf.resource_item_id = p_item_id;

  IF v_duration IS NULL THEN
    SELECT lvp.duration_seconds
      INTO v_duration
      FROM public.learner_video_progress lvp
     WHERE lvp.user_id = v_uid
       AND lvp.course_run_id = p_run_id
       AND lvp.resource_item_id = p_item_id;
  END IF;

  IF v_duration IS NULL OR v_duration <= 0 THEN
    RAISE EXCEPTION 'Video length is not configured' USING ERRCODE = '22023';
  END IF;

  IF p_ranges IS NULL OR jsonb_typeof(p_ranges) <> 'array' THEN
    RAISE EXCEPTION 'Watch ranges must be a JSON array' USING ERRCODE = '22023';
  END IF;

  IF jsonb_array_length(p_ranges) > 500 THEN
    RAISE EXCEPTION 'Too many watch ranges in one request' USING ERRCODE = '22023';
  END IF;

  -- Serialize concurrent updates from multiple devices for the same learner + video.
  PERFORM pg_advisory_xact_lock(
    hashtext(v_uid::text || ':' || p_run_id || ':' || p_item_id::text)
  );

  -- Validate every incoming range before storing anything.
  FOR v_elem IN SELECT * FROM jsonb_array_elements(p_ranges) LOOP
    IF jsonb_typeof(v_elem) <> 'object'
       OR jsonb_typeof(v_elem -> 'start_sec') <> 'number'
       OR jsonb_typeof(v_elem -> 'end_sec') <> 'number' THEN
      RAISE EXCEPTION 'Each range must have numeric start_sec and end_sec' USING ERRCODE = '22023';
    END IF;

    v_start_num := (v_elem ->> 'start_sec')::numeric;
    v_end_num   := (v_elem ->> 'end_sec')::numeric;

    IF v_start_num <> trunc(v_start_num) OR v_end_num <> trunc(v_end_num) THEN
      RAISE EXCEPTION 'Range values must be whole seconds' USING ERRCODE = '22023';
    END IF;

    IF v_start_num < 0 OR v_end_num <= v_start_num OR v_end_num > v_duration THEN
      RAISE EXCEPTION 'Watch range out of bounds' USING ERRCODE = '22023';
    END IF;

    v_start_sec := v_start_num::integer;
    v_end_sec   := v_end_num::integer;

    INSERT INTO public.video_watch_ranges (
      id, user_id, course_run_id, resource_item_id, start_sec, end_sec
    )
    VALUES (
      gen_random_uuid(), v_uid, p_run_id, p_item_id, v_start_sec, v_end_sec
    );
  END LOOP;

  -- Merge all overlapping and adjacent ranges into minimal disjoint intervals.
  CREATE TEMP TABLE IF NOT EXISTS _n2hub_merged_ranges (
    start_sec integer NOT NULL,
    end_sec   integer NOT NULL
  ) ON COMMIT DROP;
  TRUNCATE TABLE _n2hub_merged_ranges;

  INSERT INTO _n2hub_merged_ranges (start_sec, end_sec)
  WITH ordered AS (
    SELECT r.start_sec,
           r.end_sec,
           MAX(r.end_sec) OVER (
             ORDER BY r.start_sec, r.end_sec
             ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
           ) AS prev_max_end
      FROM public.video_watch_ranges r
     WHERE r.user_id = v_uid
       AND r.course_run_id = p_run_id
       AND r.resource_item_id = p_item_id
  ),
  grouped AS (
    SELECT o.start_sec,
           o.end_sec,
           SUM(
             CASE WHEN o.prev_max_end IS NULL OR o.start_sec > o.prev_max_end THEN 1 ELSE 0 END
           ) OVER (ORDER BY o.start_sec, o.end_sec) AS grp
      FROM ordered o
  )
  SELECT MIN(g.start_sec), MAX(g.end_sec)
    FROM grouped g
   GROUP BY g.grp
   ORDER BY MIN(g.start_sec);

  DELETE FROM public.video_watch_ranges r
   WHERE r.user_id = v_uid
     AND r.course_run_id = p_run_id
     AND r.resource_item_id = p_item_id;

  INSERT INTO public.video_watch_ranges (
    id, user_id, course_run_id, resource_item_id, start_sec, end_sec
  )
  SELECT gen_random_uuid(), v_uid, p_run_id, p_item_id, m.start_sec, m.end_sec
    FROM _n2hub_merged_ranges m;

  SELECT COALESCE(SUM(m.end_sec - m.start_sec), 0)::integer
    INTO v_watched
    FROM _n2hub_merged_ranges m;

  v_watched := LEAST(v_watched, v_duration);
  v_percent := LEAST(100, floor((v_watched::numeric / v_duration::numeric) * 100)::integer)::smallint;

  SELECT NULLIF(btrim(value), '')::integer
    INTO v_threshold
    FROM public.school_settings
   WHERE key = 'video_complete_percent';
  IF v_threshold IS NULL THEN
    RAISE EXCEPTION 'Missing required school_settings key: video_complete_percent';
  END IF;

  SELECT lvp.completed_at
    INTO v_existing
    FROM public.learner_video_progress lvp
   WHERE lvp.user_id = v_uid
     AND lvp.course_run_id = p_run_id
     AND lvp.resource_item_id = p_item_id;

  v_now := public.app_now();
  v_done_at := COALESCE(
    v_existing,
    CASE WHEN v_percent >= v_threshold THEN v_now ELSE NULL END
  );

  INSERT INTO public.learner_video_progress (
    id, user_id, course_run_id, resource_item_id,
    duration_seconds, watched_seconds, percent_watched, completed_at
  )
  VALUES (
    gen_random_uuid(), v_uid, p_run_id, p_item_id,
    v_duration, v_watched, v_percent, v_done_at
  )
  ON CONFLICT (user_id, course_run_id, resource_item_id) DO UPDATE SET
    duration_seconds = EXCLUDED.duration_seconds,
    watched_seconds  = GREATEST(learner_video_progress.watched_seconds, EXCLUDED.watched_seconds),
    percent_watched  = GREATEST(learner_video_progress.percent_watched, EXCLUDED.percent_watched),
    completed_at     = COALESCE(learner_video_progress.completed_at, EXCLUDED.completed_at);

  -- Never lose completion once reached (V4, O4).
  SELECT lvp.watched_seconds, lvp.percent_watched, lvp.completed_at
    INTO v_watched, v_percent, v_done_at
    FROM public.learner_video_progress lvp
   WHERE lvp.user_id = v_uid
     AND lvp.course_run_id = p_run_id
     AND lvp.resource_item_id = p_item_id;

  IF v_done_at IS NOT NULL THEN
    INSERT INTO public.learner_resource_progress (
      id, user_id, course_run_id, resource_item_id, completed_at
    )
    VALUES (
      gen_random_uuid(), v_uid, p_run_id, p_item_id, v_done_at
    )
    ON CONFLICT (user_id, course_run_id, resource_item_id) DO NOTHING;
  END IF;

  RETURN QUERY SELECT v_watched, v_duration, v_percent, v_done_at;
END;
$$;

-- S7: Save/update a learner's absence note for their own absent class. Never changes attendance.
CREATE OR REPLACE FUNCTION public.save_absence_note(
  p_session_id text,
  p_reason     text,
  p_note       text
)
RETURNS public.absence_notes
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_uid   uuid;
  v_clean text;
  v_row   public.absence_notes;
BEGIN
  v_uid := public.app_user_id();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not signed in' USING ERRCODE = '28000';
  END IF;

  IF p_reason NOT IN ('Sick', 'Work', 'Family', 'Other') THEN
    RAISE EXCEPTION 'Invalid absence reason' USING ERRCODE = '22023';
  END IF;

  v_clean := btrim(COALESCE(p_note, ''));
  IF char_length(v_clean) > 300 THEN
    RAISE EXCEPTION 'Note must be 300 characters or fewer' USING ERRCODE = '22023';
  END IF;

  -- Must belong to caller's accessible run and be marked absent for caller.
  IF NOT EXISTS (
    SELECT 1
      FROM public.session ses
      JOIN public.enrollment e
        ON e.course_run_code = ses.course_run_code
       AND e.status IN ('Ongoing', 'Completed')
      JOIN public.students s
        ON s.id = e.student_id
       AND s.user_id = v_uid
      JOIN LATERAL (
        SELECT a.attendance_status
          FROM public.attendance a
         WHERE a.registration_id = e.id
           AND a.session_id = ses.session_id
         ORDER BY a.created_at DESC NULLS LAST, a.id DESC
         LIMIT 1
      ) att
        ON lower(att.attendance_status) = 'absent'
     WHERE ses.session_id = p_session_id
  ) THEN
    RAISE EXCEPTION 'You can only add a note for your own absent class' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.absence_notes (id, user_id, session_id, reason, note, updated_at)
  VALUES (gen_random_uuid(), v_uid, p_session_id, p_reason, v_clean, public.app_now())
  ON CONFLICT (user_id, session_id) DO UPDATE SET
    reason     = EXCLUDED.reason,
    note       = EXCLUDED.note,
    updated_at = EXCLUDED.updated_at
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

-- Auth helper functions: app_accounts and refresh_tokens are inaccessible directly to n2hub_api.
CREATE OR REPLACE FUNCTION public.auth_get_account_by_email(p_email text)
RETURNS TABLE (
  user_id       uuid,
  email         text,
  password_hash text,
  full_name     text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT a.user_id, a.email, a.password_hash, s.full_name
    FROM public.app_accounts a
    LEFT JOIN public.students s ON s.user_id = a.user_id
   WHERE a.email = lower(btrim(p_email))
   LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.auth_store_refresh_token(
  p_user_id    uuid,
  p_token_hash text,
  p_expires_at timestamptz
)
RETURNS void
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  INSERT INTO public.refresh_tokens (id, user_id, token_hash, expires_at)
  VALUES (gen_random_uuid(), p_user_id, p_token_hash, p_expires_at);
$$;

CREATE OR REPLACE FUNCTION public.auth_consume_refresh_token(
  p_old_hash       text,
  p_new_hash       text,
  p_new_expires_at timestamptz
)
RETURNS TABLE (
  user_id   uuid,
  email     text,
  full_name text
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_uid uuid;
BEGIN
  UPDATE public.refresh_tokens
     SET revoked_at = now()
   WHERE token_hash = p_old_hash
     AND revoked_at IS NULL
     AND expires_at > now()
  RETURNING refresh_tokens.user_id INTO v_uid;

  IF v_uid IS NULL THEN
    RETURN;
  END IF;

  INSERT INTO public.refresh_tokens (id, user_id, token_hash, expires_at)
  VALUES (gen_random_uuid(), v_uid, p_new_hash, p_new_expires_at);

  RETURN QUERY
  SELECT a.user_id, a.email, s.full_name
    FROM public.app_accounts a
    LEFT JOIN public.students s ON s.user_id = a.user_id
   WHERE a.user_id = v_uid
   LIMIT 1;
END;
$$;

CREATE OR REPLACE FUNCTION public.auth_revoke_refresh_token(p_token_hash text)
RETURNS void
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  UPDATE public.refresh_tokens
     SET revoked_at = now()
   WHERE token_hash = p_token_hash
     AND revoked_at IS NULL;
$$;
