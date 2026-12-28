-- 002_demo_data.sql
-- Demo metadata, session-material links, and Aung's existing video watch range (V6).
-- Note: R3's YouTube URL is intentionally left as defined in db/setup.sql (no replacement link supplied yet).

-- Titles, file sizes (bytes matching server/storage/WSE101/), and durations (seconds).
INSERT INTO public.material_files (resource_item_id, title, size_bytes, duration_seconds) VALUES
  ('40000000-0000-0000-0000-000000000002', 'Course Handbook (PDF)',      1244, NULL),
  ('40000000-0000-0000-0000-000000000003', 'Spotting Hazards at Work',      0,  600),
  ('40000000-0000-0000-0000-000000000004', 'Hazard Checklist (PDF)',      743, NULL),
  ('40000000-0000-0000-0000-000000000005', 'Fire Drill Walkthrough',     2200,  120)
ON CONFLICT (resource_item_id) DO UPDATE SET
  title            = EXCLUDED.title,
  size_bytes       = EXCLUDED.size_bytes,
  duration_seconds = EXCLUDED.duration_seconds;

-- Demo class links: S1: R1, R2. S2: R3, R4 (R4 stays hidden). S3: R5, R6. S4: none.
INSERT INTO public.session_materials (session_id, resource_item_id) VALUES
  ('S1', '40000000-0000-0000-0000-000000000001'),
  ('S1', '40000000-0000-0000-0000-000000000002'),
  ('S2', '40000000-0000-0000-0000-000000000003'),
  ('S2', '40000000-0000-0000-0000-000000000004'),
  ('S3', '40000000-0000-0000-0000-000000000005'),
  ('S3', '40000000-0000-0000-0000-000000000006')
ON CONFLICT (session_id, resource_item_id) DO NOTHING;

-- V6: Seed 0-420 s range for Aung's existing R3 record (420 / 600 = 70%, assumed watched from start).
INSERT INTO public.video_watch_ranges (
  id, user_id, course_run_id, resource_item_id, start_sec, end_sec
)
SELECT
  '90000000-0000-0000-0000-000000000001',
  '20000000-0000-0000-0000-000000000001',
  'WSE101-2701',
  '40000000-0000-0000-0000-000000000003',
  0,
  420
WHERE NOT EXISTS (
  SELECT 1
    FROM public.video_watch_ranges
   WHERE user_id = '20000000-0000-0000-0000-000000000001'
     AND course_run_id = 'WSE101-2701'
     AND resource_item_id = '40000000-0000-0000-0000-000000000003'
);
