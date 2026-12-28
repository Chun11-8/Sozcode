-- 001_settings.sql
-- School rules and demo clock settings. Never hardcode these numbers in app or API code.

INSERT INTO public.school_settings (key, value) VALUES
  ('min_attendance_percent', '75'),
  ('attendance_basis',       'sessions'),
  ('video_complete_percent', '90'),
  ('allow_mobile_download',  'true'),
  ('youtube_mb_per_minute',  '5'),
  ('demo_now',               '')
ON CONFLICT (key) DO UPDATE SET
  value      = EXCLUDED.value,
  updated_at = now();
