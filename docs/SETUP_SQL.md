# setup.sql
Confidential: keep in a private repository. Run once in an **empty** database:
`createdb n2hub` then `psql -v ON_ERROR_STOP=1 -d n2hub -f db/setup.sql`

```sql
-- N2 Hub Learner App take-home: simplified Edthos TMS schema + sample data
-- Run in an EMPTY PostgreSQL 14+ database.
-- Table and column names match Edthos. Many columns are left out.
-- All people, dates and links are made up.

CREATE TABLE students (
   id          uuid PRIMARY KEY,
   user_id     uuid,             -- the learner's login account
   full_name   text,
   email       text,
   phone       text,
   nationality text
);

CREATE TABLE course_type (
   code            text PRIMARY KEY,
   name            text,
   short_desc      text,
   course_duration numeric           -- hours
);

CREATE TABLE course_run (
   id               text PRIMARY KEY,
   course_type_code text REFERENCES course_type(code),
   start_date       date,
   end_date         date,
   venue            text,
   language_code    text,
   instructor_name text
);

CREATE TABLE session (
   session_id             text PRIMARY KEY,
   course_run_code        text NOT NULL REFERENCES course_run(id),
   session_date           date NOT NULL,
   start_time             time NOT NULL,
   end_time               time NOT NULL,
   is_online              boolean DEFAULT false,
   online_meeting_details jsonb      -- {"provider","join_url","meeting_id","password"}
);

CREATE TABLE enrollment (
   id               uuid PRIMARY KEY,
   student_id       uuid REFERENCES students(id),
   course_run_code text REFERENCES course_run(id),
   status           text NOT NULL DEFAULT 'Ongoing'
      CHECK (status IN ('Ongoing','Completed','Withdrawal','Deferred','No Show','Archived')),
   enrolled_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE attendance (
   id                bigint PRIMARY KEY,
   registration_id   uuid REFERENCES enrollment(id), -- same ID as enrollment.id
   session_id        text REFERENCES session(session_id),
   attendance_status text DEFAULT 'present',          -- 'present' or 'absent'
   created_at        timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE course_resource_items (
   id               uuid PRIMARY KEY,
   course_type_code text NOT NULL REFERENCES course_type(code),
   course_run_id    text REFERENCES course_run(id),   -- NULL = for every run of the course
   section_name     text NOT NULL,
   section_order    integer NOT NULL DEFAULT 0,
   item_name        text NOT NULL,                    -- the text, URL or file path
   item_type        text NOT NULL CHECK (item_type IN ('text','link','file','video','youtube')),
   item_order       integer NOT NULL DEFAULT 0
);

CREATE TABLE course_run_resource_activations (
   id               uuid PRIMARY KEY,
   course_run_id    text NOT NULL REFERENCES course_run(id),
   resource_item_id uuid NOT NULL REFERENCES course_resource_items(id),
   is_active        boolean NOT NULL DEFAULT true,
   available_from   date,    -- NULL = open now
   available_until date      -- NULL = never closes
);

CREATE TABLE learner_resource_progress (
   id               uuid PRIMARY KEY,
   user_id          uuid NOT NULL,
   course_run_id    text NOT NULL REFERENCES course_run(id),
   resource_item_id uuid NOT NULL REFERENCES course_resource_items(id),
   completed_at     timestamptz NOT NULL DEFAULT now(),
   UNIQUE (user_id, course_run_id, resource_item_id)
);

CREATE TABLE learner_video_progress (
   id               uuid PRIMARY KEY,
   user_id          uuid NOT NULL,
   course_run_id    text NOT NULL REFERENCES course_run(id),
   resource_item_id uuid NOT NULL REFERENCES course_resource_items(id),
   duration_seconds integer,
   watched_seconds integer NOT NULL DEFAULT 0,
   percent_watched smallint NOT NULL DEFAULT 0,
   completed_at     timestamptz,
   UNIQUE (user_id, course_run_id, resource_item_id)
);

CREATE TABLE lms_notices (
   id               uuid PRIMARY KEY,
   title            text NOT NULL,
   body             text NOT NULL,
   notice_type      text NOT NULL DEFAULT 'info' CHECK (notice_type IN ('info','warning','alert')),
   course_type_code text REFERENCES course_type(code), -- set ONE of these two
   course_run_id    text REFERENCES course_run(id),
   is_published     boolean NOT NULL DEFAULT false,
   starts_at        timestamptz,
   expires_at       timestamptz
);

INSERT INTO course_type VALUES
  ('WSE101', 'Workplace Safety Essentials',
   'Spot hazards, prevent accidents and act in an emergency.', 16);

INSERT INTO course_run VALUES
  ('WSE101-2701', 'WSE101', '2027-01-11', '2027-01-22', 'N2 Hub Training Centre, Room 2', 'en',
   'Daniel Tan');

INSERT INTO session VALUES
  ('S1', 'WSE101-2701', '2027-01-11', '09:00', '13:00', false, NULL),
  ('S2', 'WSE101-2701', '2027-01-13', '19:00', '22:00', true,
   '{"provider":"Zoom","join_url":"https://zoom.us/j/111222333","meeting_id":"111 222 333"}'),
  ('S3', 'WSE101-2701', '2027-01-18', '09:00', '13:00', false, NULL),
  ('S4', 'WSE101-2701', '2027-01-22', '09:00', '13:00', false, NULL);

-- students: id = 1...0001 ; user_id (login) = 2...0001
INSERT INTO students VALUES
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001',
   'Aung Min Thu', 'aung.min@example.com', '+65 8000 0001', 'Myanmar'),
  ('10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000002',
   'Su Su Hlaing', 'susu.h@example.com', '+65 8000 0002', 'Myanmar'),
  ('10000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000003', 'Ravi Kumar',
   'ravi.k@example.com', '+65 8000 0003', 'India');

-- enrollment: id = 3...000N
INSERT INTO enrollment VALUES
  ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001',
   'WSE101-2701', 'Ongoing', '2027-01-04'),
  ('30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000002',
   'WSE101-2701', 'Ongoing', '2027-01-05'),
  ('30000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003',
   'WSE101-2701', 'Withdrawal', '2027-01-05');

INSERT INTO attendance VALUES
  (1, '30000000-0000-0000-0000-000000000001', 'S1', 'present', '2027-01-11 09:05+08'),
  (2, '30000000-0000-0000-0000-000000000002', 'S1', 'absent', '2027-01-11 13:00+08');

-- resources: id = 4...000N
INSERT INTO course_resource_items VALUES
  ('40000000-0000-0000-0000-000000000001', 'WSE101', NULL, '1. Getting started', 1,
   'Welcome! Read the handbook before class 1.', 'text', 1),
  ('40000000-0000-0000-0000-000000000002', 'WSE101', NULL, '1. Getting started', 1,
   'files/WSE101/handbook.pdf', 'file', 2),
  ('40000000-0000-0000-0000-000000000003', 'WSE101', NULL, '2. Hazards at work', 2,
   'https://www.youtube.com/watch?v=abc123', 'youtube', 1),
  ('40000000-0000-0000-0000-000000000004', 'WSE101', NULL, '2. Hazards at work', 2,
   'files/WSE101/hazard-checklist.pdf', 'file', 2),
  ('40000000-0000-0000-0000-000000000005', 'WSE101', NULL, '3. Fire safety', 3,
   'files/WSE101/fire-drill.mp4', 'video', 1),
  ('40000000-0000-0000-0000-000000000006', 'WSE101', 'WSE101-2701', '3. Fire safety', 3,
   'https://www.scdf.gov.sg', 'link', 2);

INSERT INTO course_run_resource_activations VALUES
  ('50000000-0000-0000-0000-000000000001', 'WSE101-2701',
   '40000000-0000-0000-0000-000000000001', true, NULL, NULL),
  ('50000000-0000-0000-0000-000000000002', 'WSE101-2701',
   '40000000-0000-0000-0000-000000000002', true, NULL, NULL),
  ('50000000-0000-0000-0000-000000000003', 'WSE101-2701',
   '40000000-0000-0000-0000-000000000003', true, NULL, NULL),
  ('50000000-0000-0000-0000-000000000004', 'WSE101-2701',
   '40000000-0000-0000-0000-000000000004', false, NULL, NULL),
  ('50000000-0000-0000-0000-000000000005', 'WSE101-2701',
   '40000000-0000-0000-0000-000000000005', true, '2027-01-18', NULL),
  ('50000000-0000-0000-0000-000000000006', 'WSE101-2701',
   '40000000-0000-0000-0000-000000000006', true, '2027-01-18', NULL);

INSERT INTO learner_resource_progress VALUES
  ('60000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001',
   'WSE101-2701', '40000000-0000-0000-0000-000000000002', '2027-01-10 21:00+08');

INSERT INTO learner_video_progress VALUES
  ('70000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001',
   'WSE101-2701', '40000000-0000-0000-0000-000000000003', 600, 420, 70, NULL);

INSERT INTO lms_notices VALUES
  ('80000000-0000-0000-0000-000000000001', 'Bring safety shoes',
   'Please wear safety shoes for the class on 18 Jan.', 'warning', NULL, 'WSE101-2701', true,
   '2027-01-12 00:00+08', '2027-01-18 23:59+08'),
  ('80000000-0000-0000-0000-000000000002', 'New fire video',
   'A new fire drill video opens on 18 Jan.', 'info', 'WSE101', NULL, false, NULL, NULL);
```
