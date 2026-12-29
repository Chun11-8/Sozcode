# N2 Hub Learner App

Mobile companion app for **N2 Hub** learners on **Edthos TMS**.  
Learners can view course materials by section, read PDFs and watch videos (including offline when saved), track attendance and Stay On Track status, see how much mobile data the app uses, catch up on missed classes, and tell the school why they were absent.

```text
Phone app (Expo / React Native)  --HTTP/HTTPS-->  REST API (Node.js + TS)  --SQL-->  PostgreSQL 14+
  saved files, queue, meter                        auth, rules, signed files          data + RLS (n2hub_api)
```

The mobile app **never** connects to PostgreSQL directly.

---

## Stack

| Layer | Technology |
|---|---|
| Database | Plain PostgreSQL 14+ (no Supabase), Row Level Security on all 18 tables, limited `n2hub_api` role |
| API (`server/`) | Node.js 22+, TypeScript, Express 5, `pg`, `zod`, `argon2`, `helmet`, `cors`, `express-rate-limit` |
| Mobile (`mobile/`) | Expo SDK 58 (React Native 0.88) + TypeScript, Expo Router, Android development build |
| On-device | `expo-sqlite`, `expo-file-system`, `expo-secure-store`, `expo-video`, `@react-native-community/netinfo`, `react-native-pdf`, `react-native-youtube-iframe` |

---

## Quick Setup (Under 15 Minutes)

### 1. Prerequisites
- PostgreSQL 14+ installed and running locally *(left for you to install)*
- Node.js 22+ and npm
- For running the mobile app: Android Studio / emulator (or an Android phone with USB debugging) for an Expo development build

### 2. Install Root & Server Dependencies
```bash
npm ci
npm --prefix server ci
# If npm blocks native install scripts for argon2 on your machine:
# npm --prefix server rebuild argon2
```
*(Installing `server/` first is required before `npm run db:reset`, because `db/seed/seed_accounts.mjs` uses `pg` and `argon2` from `server/node_modules`.)*

### 3. Configure Environment Variables
```bash
cp .env.example .env
```
Edit `.env` and replace every `CHANGE_ME` value:
- `DATABASE_ADMIN_URL` — PostgreSQL owner/admin connection (used only by `db/reset.sh`, seeds, and DB tests)
- `N2HUB_API_DB_PASSWORD` — strong password for the limited `n2hub_api` role
- `DATABASE_URL` — must use the `n2hub_api` role with the same password
- `SEED_DEFAULT_PASSWORD` — password (8+ chars) assigned to the three demo logins when seeding
- `ACCESS_TOKEN_SECRET` & `FILE_URL_SECRET` — generate random secrets with `openssl rand -hex 32`
- `PUBLIC_API_BASE_URL` — base URL used for signed file/video links (`http://10.0.2.2:3000` for Android emulator, or `http://<PC_LAN_IP>:3000` for a physical phone; **do not leave as `localhost`** or devices cannot open PDFs/videos)
- `EXPO_PUBLIC_API_BASE_URL` — API URL reachable from the phone/emulator (`http://10.0.2.2:3000` for Android emulator, or your PC's LAN IP for a physical phone). Also copy `EXPO_PUBLIC_API_BASE_URL` into `mobile/.env` so Expo picks it up when running inside `mobile/`.

> **Never commit `.env` or put database URLs/secrets in the mobile app.**

### 4. Create & Reset the Database (One Command)
> **Windows note:** `npm run db:reset` runs `db/reset.sh`, which requires Git Bash and `psql` on `PATH` (or run the SQL files in order via pgAdmin).

Create the empty database once:
```bash
createdb n2hub
```
Then run:
```bash
npm run db:reset
```
`db/reset.sh` runs in order:
1. Drops and recreates the `public` schema
2. Runs `db/setup.sql` *(never edited)*
3. Runs `db/migrations/001_tables.sql`, `002_functions.sql`, `003_roles_and_rls.sql`, `004_require_video_complete_percent.sql`
4. Sets the password for `n2hub_api` from `.env`
5. Runs `db/seed/001_settings.sql` and `002_demo_data.sql`
6. Runs `db/seed/seed_accounts.mjs` to create the 3 argon2id-hashed logins

### 5. Start the REST API
```bash
npm --prefix server run dev
```
Check `http://localhost:3000/health` -> `{ "ok": true }`.

### 6. Build & Run the Android Development Build
```bash
npm --prefix mobile ci
cd mobile
npx expo run:android
```
*(Expo Go cannot run `react-native-pdf` or custom native modules; use an Expo development build.)*

---

## Test Logins (Created by `db/seed/seed_accounts.mjs`)

All three demo accounts use `SEED_DEFAULT_PASSWORD` from `.env.example` (`N2HubDemo2027!` — **demo-only, local testing only**, or optional per-user overrides `SEED_AUNG_PASSWORD`, `SEED_SUSU_PASSWORD`, `SEED_RAVI_PASSWORD`).

| Learner | Email | Demo Password | Enrolment Status | Scenario |
|---|---|---|---|---|
| Aung Min Thu | `aung.min@example.com` | `N2HubDemo2027!` | Ongoing | Read handbook (R2), watched 70% of R3 (420/600 s), present at S1 |
| Su Su Hlaing | `susu.h@example.com` | `N2HubDemo2027!` | Ongoing | Absent at S1 — sees Stay On Track risk + Catch-Up Pack + absence note |
| Ravi Kumar | `ravi.k@example.com` | `N2HubDemo2027!` | Withdrawal | Empty "no active course" screen, blocked from all data and files |

### Switching the Demo Clock (`demo_now`)
Connect as your PostgreSQL admin/owner user:
```sql
-- T1 / T3: 11 Jan 2027 14:00 SGT
UPDATE public.school_settings SET value = '2027-01-11 14:00+08' WHERE key = 'demo_now';

-- T2 / T8: 18 Jan 2027 10:00 SGT (R5, R6 open; safety shoes notice visible)
UPDATE public.school_settings SET value = '2027-01-18 10:00+08' WHERE key = 'demo_now';

-- Switch attendance rule to hours basis (T4 / T6)
UPDATE public.school_settings SET value = 'hours' WHERE key = 'attendance_basis';

-- Reset back to real time and sessions basis
UPDATE public.school_settings SET value = '' WHERE key = 'demo_now';
UPDATE public.school_settings SET value = 'sessions' WHERE key = 'attendance_basis';
```

---

## Running Automated Tests

```bash
# Unit tests (no database needed)
npm run test:server
npm run test:mobile
npm run typecheck

# PostgreSQL RLS & business-rule tests (runs as limited n2hub_api role; requires PostgreSQL)
npm run test:db

# API integration tests (requires running PostgreSQL + seeded DB)
RUN_INTEGRATION_TESTS=1 npm --prefix server test
```

> **Before a live demo**, run `npm run db:reset` so demo accounts start in a clean seeded state.

---

## Status: Done vs. Not Done

### Done
- **Database (`db/`)**: Migrations, `n2hub_api` role (non-owner, non-superuser, `NOBYPASSRLS`), RLS on all 18 tables, `app_user_id()`, `app_now()`, `app_today()`, `can_access_run()`, `can_see_material()`, `complete_material()`, `record_watch()` (server duration only, merges ranges), `save_absence_note()`, auth token functions, seed scripts, `db/reset.sh`, and `db/tests/security.test.mjs` covering T1–T14 + T18.
- **API (`server/`)**: Auth (`/auth/login`, `/auth/refresh` with rotation, `/auth/logout`), rate limiting, `withUser` transaction helper, `/me/runs`, `/runs/:run/home`, `/materials`, `/progress`, `/complete`, `/watch` (no client duration), `/file-url`, `/files/:token` (5-min HMAC + DB access re-check + path traversal protection + HTTP `Range` support), `PUT /sessions/:session/absence-note`, unit tests (T3–T6, T19, SEC5), and integration test suite.
- **Mobile (`mobile/`)**: Login + SecureStore + multi-run picker (`L1–L5`), design system (`#0F6E6E` teal, light/dark WCAG AA tokens, 48 dp+ targets, 16 sp+ body text, icon+word, single `src/strings.ts`), Home, Course, Progress, Downloads, Me, Material Viewer (text, PDF with last page, link, `expo-video`, embedded YouTube), Catch-Up Pack + `"Tell the school why"` (`S1–S8`, `N1`), `expo-sqlite` cache, idempotent queue, Wi-Fi/metered download rules, locked closed items offline (`O6`), Singapore-month data meter (`D9`), sign-out wipe (`L4`/`T17`), and unit tests.
- **Storage (`server/storage/WSE101/`)**: Multi-page PDFs (`handbook.pdf`, `hazard-checklist.pdf`) and a playable 10 s MP4 video (`fire-drill.mp4`) outside any public web folder.
- **Verified against PostgreSQL 18**: `npm run test:db` (12/12 RLS & business-rule tests), `RUN_INTEGRATION_TESTS=1 npm --prefix server test` (19/19 server unit + API integration tests), `npm run test:mobile` (13/13), and `npm run typecheck` all pass.

### Not Done / Deferred (Per `docs/DECISIONS.md`)
- **D5** Background downloads while the app is closed *(waiting downloads start when the app is open on Wi-Fi)*
- **D10** Monthly mobile-data budget alerts (80% / 100%)
- **N2** Mark notice as read on the phone
- **iOS**: **Not tested** (Android development build is the target)
- **Physical device / cellular / offline / media playback verification**: Login, Home, Course, Progress, Downloads, and Me were rendered on the `Medium_Tablet_API_35` Android emulator (`1.3x` font scale); live PDF/video/YouTube playback, offline queue sync, and cellular Wi-Fi-only rules have not yet been tested end-to-end on a physical Android phone.
- **Sample YouTube URL (R3)**: Updated in `db/seed/002_demo_data.sql` to `https://www.youtube.com/watch?v=F5dvwDoN1lk` (duration kept at 600 s in `material_files` for the 70% acceptance seed).

---

## Assumptions & Security Notes

- **Watch time honesty (SEC9)**: Video watch progress is reported from the player position on the learner's phone, so it **cannot be fully proven** against a modified client. The server mitigates common cheating by taking video length from `material_files` (never from the phone), rejecting negative or out-of-bounds ranges, merging overlapping ranges in SQL inside an advisory lock, and only awarding completion once the database threshold (`video_complete_percent`) is reached.
- **Attendance hours basis**: Uses the **15 hours** of planned sessions (`S1` 4h + `S2` 3h + `S3` 4h + `S4` 4h) rather than the `16` hours metadata in `course_type.course_duration`. Confirm with the client before production rollout.
- **One school per database**: `school_settings` is global rather than scoped per school/tenant, assuming one school per database instance.
- **RLS on existing tables**: `db/migrations/003_roles_and_rls.sql` enables Row Level Security on all 11 existing `db/setup.sql` tables (in addition to the 7 new tables) and grants the `n2hub_api` role `SELECT`-only access with no `BYPASSRLS`, so even if an API query omits a `WHERE` filter, PostgreSQL enforces learner isolation at the row level.
- **School rules**: All thresholds (`75%`, `sessions`/`hours`, `90%`, `allow_mobile_download`, `youtube_mb_per_minute`) live in `public.school_settings` — never hardcoded in app or API logic.
- **Course & closing dates**: `db/setup.sql` has no separate assignment due-date columns, so the app displays course start/end dates (`course_run.start_date`–`end_date`) and material closing dates (`available_until`).
- **Data meter**: Counts bytes downloaded/sent **by this app only** (`App data` tracks API response body length). Numbers are close estimates, not exact carrier billing.
- **Meeting details (SEC8)**: Returned only to learners who pass `can_access_run` RLS and never written to server logs.
- **Production HTTPS**: Local HTTP is for development on the same Wi-Fi only; production **must** use HTTPS.
- **Production auth**: `app_accounts` stands in for Edthos TMS login; in production, integrate directly with Edthos authentication.

---

## Repo Structure

```text
db/
  setup.sql              # Unchanged base schema + sample data (NEVER edit)
  migrations/            # 001_tables.sql, 002_functions.sql, 003_roles_and_rls.sql
  seed/                  # 001_settings.sql, 002_demo_data.sql, seed_accounts.mjs
  reset.sh               # One-command reset
  tests/                 # security.test.mjs (runs as n2hub_api)
server/
  src/                   # Express 5 API (auth, courses, materials, files, sessions)
  storage/WSE101/        # Private file storage outside public web folders
  tests/                 # core.test.ts + api.integration.test.ts
mobile/
  app/                   # Expo Router screens (login, courses, tabs, material, catchup)
  src/                   # context, lib (api, db, sync, downloads, meter, videoRanges), theme, strings
  tests/                 # logic.test.ts
docs/                    # REQUIREMENTS.md, DECISIONS.md, PROMPTS.md, RESEARCH.md, SETUP_SQL.md
```
