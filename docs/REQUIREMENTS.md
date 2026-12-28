# N2 Hub Learner App: Detailed User Requirements
Priority: **M** = must have, **S** = should have, **C** = could have (only if time allows).

## 1. Background and goals
N2 Hub is a training school in Singapore that runs on Edthos TMS. The app (iPhone and Android) reads the
same database and writes a few things back. It does not replace Edthos.

Goals:
1. A learner can find today's class and material in under 3 taps.
2. A learner can study a saved PDF or video with no internet.
3. A learner knows how much mobile data the app uses.
4. A learner knows early if attendance is at risk.
5. No learner can ever read another learner's records.

## 1A. How the system fits together
```
Phone app (Expo)  --HTTPS-->  API (Node.js)  --SQL-->  PostgreSQL
  saved files, queue            login, rules, files      data + Row Level Security
```
The app never talks to the database. For local testing HTTP on the same Wi-Fi is allowed.
In production it must be HTTPS.

## 2. Users
| Person | Situation | Needs |
|---|---|---|
| Aung (Ongoing) | Has read the handbook, watched 70% of a video | Continue where he stopped |
| Su Su (Ongoing) | Missed the first class | Know the risk, catch up |
| Ravi (Withdrawal) | No longer in the run | A clear, kind empty screen, no course data |

Many learners read limited English, use phones only, and pay for mobile data.

## 3. Scope
In: shared login, materials, progress tracker, data saver, Stay On Track (own feature), notices.
Out: quizzes and quiz scores, Burmese, AI assistant, admin screens, payments, certificates, push messages.

## 4. User stories
| ID | As a learner I want to... | So that... | Priority |
|---|---|---|---|
| US1 | sign in with my school account | I do not need a new one | M |
| US2 | see materials by section | I find things like in class | M |
| US3 | read PDFs and watch videos inside the app | I do not switch apps | M |
| US4 | see what I finished and what is left | I know what to do next | M |
| US5 | have downloads wait for Wi-Fi | I save money | M |
| US6 | open saved files offline | I can study anywhere | M |
| US7 | see my data use this month | I can control it | M |
| US8 | know how many classes I can miss | I do not lose my certificate | M |
| US9 | get the materials for a class I missed | I can catch up | M |
| US10 | tell the school why I was absent | staff can help me | S |
| US11 | set a monthly data budget | I get a warning | C |

## 5. Business rules (enforced on the server)
- BR1 A learner reads only their own student, enrolment, attendance, progress and absence records.
- BR2 A run is accessible only if the learner's enrolment status is Ongoing or Completed.
- BR3 A material belongs to a run if course_type_code matches and course_run_id is empty or equals the run.
- BR4 It is visible only if an activation row exists for run + material, is_active is true, and
  app_today() is from available_from to available_until, both days included. Empty = no limit.
- BR5 Order: section_order; course-wide items before run-only items; then item_order.
- BR6 text items are instructions: shown, never counted.
- BR7 attendance.registration_id holds the enrolment ID.
- BR8 A notice shows only if is_published, app_now() is within starts_at to expires_at, and it targets an
  accessible run or that run's course.
- BR9 Progress = completed visible countable items / visible countable items. None = "Nothing yet".
- BR10 Attendance so far = present / (present + absent). Unmarked is never treated as absent.
- BR11 A class is "Coming" until its end time (Singapore), then "Not marked yet" until a record exists.

## 6. Functional requirements
### 6.1 Login and session
- L1 (M) Email and password, checked by the API. Accounts are in a new table app_accounts whose user_id
  equals students.user_id. It stands in for the Edthos login. In production, use the Edthos login itself.
- L2 (M) Wrong details: "Email or password is not correct. Ask the school for help." Do not say which one.
- L3 (M) Stay signed in. A short access token (about 15 minutes) and a longer refresh token, both in
  secure storage. The database stores only a hash of the refresh token. Sign out cancels it.
- L4 (M) Sign out removes that learner's cache, saved files and unsent items. If progress is unsent,
  warn first: "Some progress is not sent yet."
- L5 (M) If a learner has more than one accessible run, show a course list. One run: open it directly.

### 6.2 Materials
- M1 (M) Group by section. Each row: type icon, title, size or length, state (New, Started, Done) and
  a "Saved" mark.
- M2 (M) item_name is a path, URL or text, so titles come from material_files.title. If empty, use a tidy
  file name. Never show a raw path.
- M3 (M) text: show on the page.
- M4 (M) file (PDF): open in the app, remember the last page, "Mark as done" button.
- M5 (M) video: in-app player. youtube: embedded player. Resume from the last position.
- M6 (M) link: in-app browser, "Needs internet" label, "Mark as done" button.
- M7 (M) A missing or broken file shows "This file cannot open. Tell your school." The app must not crash.
- M8 (M) Materials that are closed or turned off do not appear at all.

### 6.3 Video progress
- V1 (M) Record the time ranges actually played, for example 0-120 and 300-360.
- V2 (M) Merge overlapping ranges. Replays do not count twice. Skipped parts do not count.
- V3 (M) percent_watched = floor(unique seconds / duration x 100), never above 100.
- V4 (M) At video_complete_percent (default 90) set completed_at and add the completion row.
  Later setting changes do not remove a completion.
- V5 (M) Save every 15 seconds, on pause and on leaving the screen.
- V6 (M) The demo seed creates a 0-420 range for Aung's existing record (assumption: watched from the start).

### 6.4 Progress tracker
- P1 (M) Two summaries: "Materials done: x of y" and "Classes attended: x of y". No quiz scores.
- P2 (M) Progress by section, and a list of what is left. Tap an item to open it.
- P3 (M) Class list with date, time and Present, Absent, Not marked yet, or Coming.
- P4 (M) New materials that open later increase the total. Show "New materials are open" so a lower
  percentage is not confusing.

### 6.5 Offline and sending progress
- O1 (M) Show cached data first, then refresh. Show "Last updated <time>".
- O2 (M) Offline actions go into a queue on the phone, each with a unique ID.
- O3 (M) Send on reconnect and on app open. Sending twice must not double count.
- O4 (M) Progress never goes backwards. Ranges from two phones are merged.
- O5 (M) If the server refuses an item (access ended), drop it and tell the learner simply.
- O6 (M) Offline, a saved item past its closing date is listed as locked: "This item is closed."

### 6.6 Data saver
- D1 (M) "Download on Wi-Fi only" is on by default.
- D2 (M) Treat a phone hotspot marked as metered like mobile data, where the phone reports it.
- D3 (M) Download states: Not saved, Waiting for Wi-Fi, Saving %, Saved, Failed (Try again).
- D4 (M) On mobile data: "Download now (uses about X MB)" only if school setting allow_mobile_download is on.
  If Wi-Fi drops during a download, pause it.
- D5 (M) Waiting downloads start when the app is open on Wi-Fi. Background download is C.
- D6 (M) Before streaming on mobile data, ask: "This video uses about X MB. Play?"
- D7 (M) YouTube cannot be saved. Label it "Needs internet". Show "about" for its data size.
- D8 (M) Downloads screen: saved items, size of each, total, delete one, delete all.
- D9 (M) Meter for this month: mobile and Wi-Fi, split into Videos, Files, YouTube (estimate), App data.
  Label: "This app only. Numbers are close, not exact." Month follows Singapore time.
- D10 (C) Monthly budget with warnings at 80% and 100%.
- D11 (M) When online, delete saved files the learner can no longer see.

### 6.7 Stay On Track
- S1 (M) Settings: min_attendance_percent (default 75), attendance_basis (sessions or hours).
- S2 (M) Total T = all planned classes (or hours). Absent A = classes marked absent (or their hours).
  Needed R = min percent x T. Spare = T - A - R.
- S3 (M) Spare below 0: "Talk to the school". Classes you can still miss = 0: "Do not miss any more classes".
  Otherwise: "On track".
- S4 (M) Sessions basis: can miss = floor(spare). Hours basis: count how many remaining classes fit in the
  spare hours, longest first, so the answer is on the safe side.
- S5 (M) Next class card: date, time, room. Online: "Join class" button, meeting ID and password.
- S6 (M) Catch-up pack for each absent class: linked materials that are visible now, total MB, one
  "Save for later" button that follows the Wi-Fi rule. No links: "Ask your trainer what you missed."
- S7 (S) "Tell the school why": Sick, Work, Family, Other, plus note (max 300 characters). One per class,
  can be edited. Never changes attendance. Say "Saved for your school", not "Sent to your trainer".
- S8 (M) Never promise a certificate or funding. Add "Ask your school if you are not sure."

### 6.8 Notices
- N1 (M) Banner on Home. Order: alert, warning, info. Each with icon and word.
- N2 (C) Mark as read on this phone.

## 7. Screens
Tabs: Home, Course, Progress, Downloads, Me.

Home
```
[!] Warning: Bring safety shoes
Workplace Safety Essentials
[status icon] Do not miss any more classes
  You can miss 0 more classes        [Catch up]
Next class: Wed 13 Jan, 7:00 pm, Online
Continue learning: Handbook          [Open]
Materials 0 of 2     Classes 0 of 1
```
Course: section headers, then material rows. Waiting items show "Waiting for Wi-Fi".
Viewer: title, content, one bottom button (Mark as done or Save to phone).
Progress: two summaries, what is left, class list.
Downloads: Wi-Fi only switch, waiting list, saved list, total size.
Me: name, data meter, budget, light/dark, sign out.

| Screen state | Message and action |
|---|---|
| Loading | Placeholder rows |
| No course (Ravi) | "You have no active course. Ask your school." |
| Offline, has cache | "No internet. Showing saved information." |
| Offline, no cache | "Connect to the internet once to load your course." [Try again] |
| Error | "Something went wrong." [Try again] |

## 8. UI rules
- Simple English, sentences under about 12 words. Avoid "sync", "cache", "enrolment".
- Touch targets 48 dp or more. Body text 16 sp or more. Follow the phone's text size.
- Icon plus word, never colour alone. WCAG AA contrast. Screen reader labels on buttons.
- Colours: teal #0F6E6E (main), white and #F6F8F8 (backgrounds), #1A1F1F (text),
  amber #8A5A00 (warning), red #B3261E (alert). Dark mode needs its own tested values.
- One main button per screen. 8 dp spacing grid. Rounded cards.
- All text in one strings file. Allow 40% longer text for a later Burmese version.

## 9. Data design
Folders: db/setup.sql (never edit), db/migrations/, db/seed/, server/, mobile/.

| New table | Main columns | What a learner may do |
|---|---|---|
| app_accounts | user_id, email, password_hash | Nothing directly. Login function only |
| refresh_tokens | user_id, token_hash, expires_at, revoked_at | Nothing directly. Login functions only |
| school_settings | key, value | Read safe keys only |
| material_files | resource_item_id, title, size_bytes, duration_seconds | Read if material visible |
| session_materials | session_id, resource_item_id | Read if run accessible and material visible |
| absence_notes | user_id, session_id, reason, note, updated_at | Read own. Write through a function |
| video_watch_ranges | user_id, course_run_id, resource_item_id, start_sec, end_sec | Read own. Write through a function |

Settings: min_attendance_percent=75, attendance_basis=sessions, video_complete_percent=90,
allow_mobile_download=true, youtube_mb_per_minute=5, demo_now=empty.

Demo class links (seed): S1: R1, R2. S2: R3, R4 (R4 stays hidden). S3: R5, R6. S4: none.

Database functions:
| Function | Does |
|---|---|
| app_user_id() | The learner ID the API set for this transaction. Empty = no rows |
| app_now(), app_today() | demo_now if set, else real time. Today in Asia/Singapore |
| can_access_run(run) | BR2 |
| can_see_material(run, item) | BR3 and BR4 |
| complete_material(run, item) | PDF and link only. Checks access. Safe to repeat |
| record_watch(run, item, ranges) | Video and YouTube. Validates, merges, completes |
| save_absence_note(session, reason, note) | Only for the learner's own absent class |

API endpoints:
| Endpoint | Purpose |
|---|---|
| POST /auth/login, /auth/refresh, /auth/logout | Session |
| GET /me/runs | Accessible runs |
| GET /runs/:run/home, /materials, /progress | Screen data |
| POST /runs/:run/materials/:item/complete | Mark as done |
| POST /runs/:run/materials/:item/watch | Send watched ranges |
| GET /runs/:run/materials/:item/file-url | Short-lived file link |
| PUT /sessions/:session/absence-note | Tell the school why |

## 10. Security
- SEC1 Two database roles. The owner runs setup and migrations. The API uses n2hub_api: not an owner,
  not a superuser, no BYPASSRLS. (Owners and superusers can skip Row Level Security.)
- SEC2 For each request: verify the token, begin a transaction, run
  set_config('app.user_id', <id from token>, true), query, commit. The ID never comes from the request body.
- SEC3 RLS on all tables, old and new. Learners have no direct insert, update or delete.
- SEC4 SECURITY DEFINER functions: fixed search_path, check app_user_id(), EXECUTE revoked from PUBLIC
  and granted only to n2hub_api.
- SEC5 Files are outside the public web folder. The file link is signed, expires in 5 minutes, and access
  is checked again when it is used. Support range requests so video can seek. Block path tricks (../).
- SEC6 Passwords hashed with argon2 or bcrypt. Limit repeated login attempts.
- SEC7 Parameterised queries only. No secrets in Git or in the app.
- SEC8 Meeting passwords only for learners with access. Never log passwords or tokens.
- SEC9 Reject impossible watch ranges. Note in README: watch time is reported by the phone.

## 11. Quality targets
- Home shows cached data in under 2 seconds on a mid-range Android phone.
- A normal refresh stays small: fetch only needed columns.
- No crash offline, with a slow network, or with a broken file.
- README lets a new person run the app in under 15 minutes.

## 12. Acceptance tests
| ID | Case | Expected |
|---|---|---|
| T1 | Aung, 11 Jan 14:00 | Materials 1 of 2. Attendance 1 of 1. R4, R5, R6 hidden |
| T2 | Aung, 18 Jan | Materials 1 of 4. R5, R6 visible. YouTube 70%, not done |
| T3 | Su Su, 11 Jan 14:00 | Materials 0 of 2. Attendance 0 of 1. Can miss 0 more |
| T4 | Su Su, basis hours | Best possible 73% (11 of 15 h). "Talk to the school" |
| T5 | Aung, 11 Jan, sessions | "On track", can miss 1 |
| T6 | Aung, 11 Jan, hours | Spare 3.75 h, longest remaining 4 h: can miss 0 |
| T7 | Ravi | No course, materials, classes or notices |
| T8 | Safety shoes notice | Hidden 11 Jan, shown 12-18 Jan, hidden 19 Jan |
| T9 | Unpublished notice | Never shown |
| T10 | Su Su calls API for Aung's rows, or writes as Aung | Nothing returned, refused |
| T11 | Ravi requests a course file directly | Refused |
| T12 | Play 0-60 twice on a 100 s video | 60% |
| T13 | Skip to the last 10 s | Only the played seconds count |
| T14 | Send the same offline item twice | Counted once |
| T15 | Airplane mode | Saved PDF and video open. Progress sends later |
| T16 | Mobile data, Wi-Fi only on | Download shows "Waiting for Wi-Fi" |
| T17 | Sign out, sign in as another learner | No files or data from the first learner |
| T18 | Query as n2hub_api with no app.user_id | No learner rows |
| T19 | Use an expired or changed file link | Refused |

## 13. Demo script (20 minutes)
1. Set demo_now to 11 Jan. Sign in as Su Su: risk status and catch-up pack.
2. Sign in as Aung: continue video, save a PDF, airplane mode, reconnect.
3. Show Wi-Fi waiting and the data meter.
4. Set demo_now to 18 Jan: new fire materials appear.
5. Sign in as Ravi, then run the security test.

## 14. Assumptions and open questions
Assumptions: one school per database; class hours are used for the hours basis; setup.sql has no due
dates, so show class dates and material closing dates.
Ask the client: attendance rule and basis; 16 h course against 15 h of classes; video completion percent.
