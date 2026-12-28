-- 001_tables.sql
-- New tables for N2 Hub Learner App (plain PostgreSQL 14+).
-- Never edit db/setup.sql.

CREATE TABLE app_accounts (
  user_id       uuid PRIMARY KEY,
  email         text NOT NULL UNIQUE CHECK (email = lower(btrim(email))),
  password_hash text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE refresh_tokens (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES app_accounts(user_id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_refresh_tokens_user_id ON refresh_tokens(user_id);

CREATE TABLE school_settings (
  key        text PRIMARY KEY,
  value      text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE material_files (
  resource_item_id uuid PRIMARY KEY REFERENCES course_resource_items(id) ON DELETE CASCADE,
  title            text NOT NULL,
  size_bytes       bigint NOT NULL DEFAULT 0 CHECK (size_bytes >= 0),
  duration_seconds integer CHECK (duration_seconds IS NULL OR duration_seconds > 0)
);

CREATE TABLE session_materials (
  session_id       text NOT NULL REFERENCES session(session_id) ON DELETE CASCADE,
  resource_item_id uuid NOT NULL REFERENCES course_resource_items(id) ON DELETE CASCADE,
  PRIMARY KEY (session_id, resource_item_id)
);

CREATE INDEX idx_session_materials_item ON session_materials(resource_item_id);

CREATE TABLE absence_notes (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL,
  session_id text NOT NULL REFERENCES session(session_id) ON DELETE CASCADE,
  reason     text NOT NULL CHECK (reason IN ('Sick', 'Work', 'Family', 'Other')),
  note       text NOT NULL DEFAULT '' CHECK (char_length(note) <= 300),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, session_id)
);

CREATE INDEX idx_absence_notes_user_id ON absence_notes(user_id);

CREATE TABLE video_watch_ranges (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          uuid NOT NULL,
  course_run_id    text NOT NULL REFERENCES course_run(id) ON DELETE CASCADE,
  resource_item_id uuid NOT NULL REFERENCES course_resource_items(id) ON DELETE CASCADE,
  start_sec        integer NOT NULL CHECK (start_sec >= 0),
  end_sec          integer NOT NULL CHECK (end_sec > start_sec),
  created_at       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_video_watch_ranges_lookup
  ON video_watch_ranges(user_id, course_run_id, resource_item_id);
