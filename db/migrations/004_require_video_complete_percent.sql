-- Migration 004: Require video_complete_percent in school_settings without a hardcoded fallback (M4).
-- Never edit db/setup.sql; schema/function updates belong in db/migrations/.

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
  IF v_threshold IS NULL OR v_threshold < 1 OR v_threshold > 100 THEN
    RAISE EXCEPTION 'school_settings.video_complete_percent is missing or invalid' USING ERRCODE = '22023';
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

REVOKE ALL ON FUNCTION public.record_watch(text, uuid, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_watch(text, uuid, jsonb) TO n2hub_api;
