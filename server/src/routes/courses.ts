import { Router } from 'express';
import { withUser, loadSafeSettings, type DbClient } from '../db.js';
import type { AuthedRequest } from '../auth.js';
import { calculateStayOnTrack } from '../attendance.js';
import {
  tidyMaterialTitle,
  sessionDurationHours,
  sessionEndDate,
  sessionStartDate,
  estimateBytesForItem,
} from '../helpers.js';

interface MaterialRow {
  id: string;
  course_type_code: string;
  course_run_id: string | null;
  section_name: string;
  section_order: number;
  item_name: string;
  item_type: 'text' | 'link' | 'file' | 'video' | 'youtube';
  item_order: number;
  available_from: string | null;
  available_until: string | null;
  file_title: string | null;
  size_bytes: string | null;
  duration_seconds: number | null;
  completed_at: string | null;
  watched_seconds: number | null;
  percent_watched: number | null;
  video_completed_at: string | null;
}

interface SessionRow {
  session_id: string;
  course_run_code: string;
  session_date: string;
  start_time: string;
  end_time: string;
  is_online: boolean;
  online_meeting_details: Record<string, unknown> | null;
  attendance_status: 'present' | 'absent' | null;
  absence_reason: string | null;
  absence_note: string | null;
  absence_updated_at: string | null;
}

async function fetchMaterialsForRun(
  client: DbClient,
  runId: string,
  youtubeMbPerMinute: number
) {
  // BR5 order: section_order, course-wide (NULL) before run-only, then item_order.
  const { rows } = await client.query<MaterialRow>(
    `SELECT
       i.id,
       i.course_type_code,
       i.course_run_id,
       i.section_name,
       i.section_order,
       i.item_name,
       i.item_type,
       i.item_order,
       a.available_from::text,
       a.available_until::text,
       mf.title AS file_title,
       mf.size_bytes::text,
       COALESCE(mf.duration_seconds, vp.duration_seconds) AS duration_seconds,
       rp.completed_at::text,
       vp.watched_seconds,
       vp.percent_watched,
       vp.completed_at::text AS video_completed_at
     FROM public.course_resource_items i
     JOIN public.course_run_resource_activations a
       ON a.resource_item_id = i.id
      AND a.course_run_id = $1
     LEFT JOIN public.material_files mf
       ON mf.resource_item_id = i.id
     LEFT JOIN public.learner_resource_progress rp
       ON rp.resource_item_id = i.id
      AND rp.course_run_id = $1
     LEFT JOIN public.learner_video_progress vp
       ON vp.resource_item_id = i.id
      AND vp.course_run_id = $1
     ORDER BY
       i.section_order ASC,
       (CASE WHEN i.course_run_id IS NULL THEN 0 ELSE 1 END) ASC,
       i.item_order ASC`,
    [runId]
  );

  const rangeRes = await client.query<{
    resource_item_id: string;
    start_sec: number;
    end_sec: number;
  }>(
    `SELECT resource_item_id, start_sec, end_sec
       FROM public.video_watch_ranges
      WHERE course_run_id = $1
      ORDER BY start_sec ASC`,
    [runId]
  );
  const rangesMap = new Map<string, Array<{ start_sec: number; end_sec: number }>>();
  for (const r of rangeRes.rows) {
    const arr = rangesMap.get(r.resource_item_id) ?? [];
    arr.push({ start_sec: r.start_sec, end_sec: r.end_sec });
    rangesMap.set(r.resource_item_id, arr);
  }

  return rows.map((row) => {
    const rawSize = Number(row.size_bytes ?? '0');
    const sizeInfo = estimateBytesForItem(
      row.item_type,
      rawSize,
      row.duration_seconds,
      youtubeMbPerMinute
    );
    const isDone = Boolean(row.completed_at || row.video_completed_at);
    const watched = row.watched_seconds ?? 0;
    const isStarted = !isDone && watched > 0;
    const state = row.item_type === 'text' ? 'Info' : isDone ? 'Done' : isStarted ? 'Started' : 'New';
    const isDownloadable = row.item_type === 'file' || row.item_type === 'video';
    const needsInternet = row.item_type === 'youtube' || row.item_type === 'link';

    return {
      id: row.id,
      section_name: row.section_name,
      section_order: row.section_order,
      item_order: row.item_order,
      is_course_wide: row.course_run_id === null,
      item_type: row.item_type,
      title: tidyMaterialTitle(row.item_type, row.item_name, row.file_title),
      // Only send raw item_name for text instructions, link URLs, and YouTube URLs — never internal file paths (M2).
      content: row.item_type === 'file' || row.item_type === 'video' ? null : row.item_name,
      available_from: row.available_from,
      available_until: row.available_until,
      size_bytes: sizeInfo.size_bytes,
      estimated_mb: sizeInfo.estimated_mb,
      is_size_estimate: sizeInfo.is_estimate,
      duration_seconds: row.duration_seconds,
      countable: row.item_type !== 'text',
      downloadable: isDownloadable,
      needs_internet: needsInternet,
      state,
      completed_at: row.completed_at ?? row.video_completed_at,
      watched_seconds: watched,
      percent_watched: row.percent_watched ?? 0,
      ranges: rangesMap.get(row.id) ?? [],
    };
  });
}

async function fetchSessionsForRun(client: DbClient, runId: string, nowIso: string) {
  const { rows } = await client.query<SessionRow>(
    `SELECT
       s.session_id,
       s.course_run_code,
       s.session_date::text,
       s.start_time::text,
       s.end_time::text,
       s.is_online,
       s.online_meeting_details,
       att.attendance_status,
       an.reason AS absence_reason,
       an.note AS absence_note,
       an.updated_at::text AS absence_updated_at
     FROM public.session s
     LEFT JOIN LATERAL (
       SELECT a.attendance_status
         FROM public.attendance a
        WHERE a.session_id = s.session_id
        ORDER BY a.created_at DESC NULLS LAST, a.id DESC
        LIMIT 1
     ) att ON true
     LEFT JOIN public.absence_notes an
       ON an.session_id = s.session_id
     WHERE s.course_run_code = $1
     ORDER BY s.session_date ASC, s.start_time ASC`,
    [runId]
  );

  const now = new Date(nowIso);

  return rows.map((row) => {
    const start = sessionStartDate(row.session_date, row.start_time);
    const end = sessionEndDate(row.session_date, row.end_time);
    const hours = sessionDurationHours(row.start_time, row.end_time);
    let display_status: 'Present' | 'Absent' | 'Coming' | 'Not marked yet';
    if (row.attendance_status === 'present') {
      display_status = 'Present';
    } else if (row.attendance_status === 'absent') {
      display_status = 'Absent';
    } else if (now.getTime() <= end.getTime()) {
      display_status = 'Coming';
    } else {
      display_status = 'Not marked yet';
    }

    return {
      session_id: row.session_id,
      session_date: row.session_date,
      start_time: row.start_time.slice(0, 5),
      end_time: row.end_time.slice(0, 5),
      start_iso: start.toISOString(),
      end_iso: end.toISOString(),
      hours,
      is_online: row.is_online,
      // SEC8: only returned for learners who passed can_access_run RLS. Never logged.
      online_meeting_details: row.is_online ? row.online_meeting_details : null,
      attendance_status: row.attendance_status,
      display_status,
      absence_note: row.absence_reason
        ? {
            reason: row.absence_reason,
            note: row.absence_note ?? '',
            updated_at: row.absence_updated_at,
          }
        : null,
    };
  });
}

async function fetchCatchUpPacks(
  client: DbClient,
  sessions: Awaited<ReturnType<typeof fetchSessionsForRun>>,
  materials: Awaited<ReturnType<typeof fetchMaterialsForRun>>
) {
  const absentIds = sessions.filter((s) => s.attendance_status === 'absent').map((s) => s.session_id);
  if (absentIds.length === 0) return [];

  const { rows } = await client.query<{ session_id: string; resource_item_id: string }>(
    `SELECT session_id, resource_item_id
       FROM public.session_materials
      WHERE session_id = ANY($1::text[])`,
    [absentIds]
  );
  const byId = new Map(materials.map((m) => [m.id, m]));

  return sessions
    .filter((s) => s.attendance_status === 'absent')
    .map((ses) => {
      const linked = rows
        .filter((r) => r.session_id === ses.session_id)
        .map((r) => byId.get(r.resource_item_id))
        .filter((m): m is NonNullable<typeof m> => Boolean(m));
      const totalBytes = linked.reduce((acc, m) => acc + (m.downloadable ? m.size_bytes : 0), 0);
      const totalMb = Math.round((totalBytes / (1024 * 1024)) * 100) / 100;
      return {
        session_id: ses.session_id,
        session_date: ses.session_date,
        start_time: ses.start_time,
        end_time: ses.end_time,
        materials: linked,
        downloadable_bytes: totalBytes,
        downloadable_mb: totalMb,
        empty_message: linked.length === 0 ? 'Ask your trainer what you missed.' : null,
        absence_note: ses.absence_note,
      };
    });
}

export function createCoursesRouter(): Router {
  const router = Router();

  // GET /me/runs
  router.get('/me/runs', async (req: AuthedRequest, res) => {
    const userId = req.user!.sub;
    const data = await withUser(userId, async (client) => {
      const { rows } = await client.query<{
        id: string;
        course_type_code: string;
        course_name: string;
        short_desc: string;
        course_duration: string;
        start_date: string;
        end_date: string;
        venue: string;
        instructor_name: string;
        status: string;
      }>(
        `SELECT
           r.id,
           r.course_type_code,
           ct.name AS course_name,
           ct.short_desc,
           ct.course_duration::text,
           r.start_date::text,
           r.end_date::text,
           r.venue,
           r.instructor_name,
           e.status
         FROM public.course_run r
         JOIN public.course_type ct ON ct.code = r.course_type_code
         JOIN public.enrollment e ON e.course_run_code = r.id
         ORDER BY r.start_date DESC`
      );
      return rows;
    });
    res.json({ runs: data });
  });

  // GET /runs/:run/home
  router.get('/runs/:run/home', async (req: AuthedRequest, res) => {
    const userId = req.user!.sub;
    const runId = String(req.params.run);

    const payload = await withUser(userId, async (client) => {
      const access = await client.query<{ ok: boolean }>('SELECT public.can_access_run($1) AS ok', [runId]);
      if (!access.rows[0]?.ok) return null;

      const clock = await client.query<{ now: string; today: string }>(
        'SELECT public.app_now()::text AS now, public.app_today()::text AS today'
      );
      const serverNow = clock.rows[0].now;
      const serverToday = clock.rows[0].today;
      const settings = await loadSafeSettings(client);

      const runRes = await client.query<{
        id: string;
        course_type_code: string;
        course_name: string;
        venue: string;
        instructor_name: string;
        start_date: string;
        end_date: string;
      }>(
        `SELECT r.id, r.course_type_code, ct.name AS course_name, r.venue, r.instructor_name,
                r.start_date::text, r.end_date::text
           FROM public.course_run r
           JOIN public.course_type ct ON ct.code = r.course_type_code
          WHERE r.id = $1`,
        [runId]
      );

      // N1: alert -> warning -> info
      const noticesRes = await client.query<{
        id: string;
        title: string;
        body: string;
        notice_type: 'alert' | 'warning' | 'info';
      }>(
        `SELECT id, title, body, notice_type
           FROM public.lms_notices
          ORDER BY
            CASE notice_type WHEN 'alert' THEN 0 WHEN 'warning' THEN 1 ELSE 2 END ASC,
            starts_at DESC NULLS LAST`
      );

      const materials = await fetchMaterialsForRun(client, runId, settings.youtube_mb_per_minute);
      const sessions = await fetchSessionsForRun(client, runId, serverNow);
      const catchUpPacks = await fetchCatchUpPacks(client, sessions, materials);

      const stayOnTrack = calculateStayOnTrack(
        sessions.map((s) => ({
          session_id: s.session_id,
          hours: s.hours,
          attendance_status: s.attendance_status,
        })),
        settings.min_attendance_percent,
        settings.attendance_basis
      );

      const countable = materials.filter((m) => m.countable);
      const doneCount = countable.filter((m) => m.state === 'Done').length;
      const continueItem =
        countable.find((m) => m.state === 'Started') ??
        countable.find((m) => m.state === 'New') ??
        null;

      const nextClass = sessions.find((s) => s.display_status === 'Coming') ?? null;

      return {
        server_now: serverNow,
        server_today: serverToday,
        settings,
        run: runRes.rows[0] ?? null,
        notices: noticesRes.rows,
        stay_on_track: stayOnTrack,
        next_class: nextClass,
        continue_item: continueItem,
        summary: {
          materials_done: doneCount,
          materials_total: countable.length,
          classes_attended: stayOnTrack.present,
          classes_marked: stayOnTrack.marked_classes,
        },
        catch_up_packs: catchUpPacks,
      };
    });

    if (!payload) {
      res.status(403).json({ error: 'You do not have access to this course.' });
      return;
    }
    res.json(payload);
  });

  // GET /runs/:run/materials
  router.get('/runs/:run/materials', async (req: AuthedRequest, res) => {
    const userId = req.user!.sub;
    const runId = String(req.params.run);

    const payload = await withUser(userId, async (client) => {
      const access = await client.query<{ ok: boolean }>('SELECT public.can_access_run($1) AS ok', [runId]);
      if (!access.rows[0]?.ok) return null;

      const clock = await client.query<{ now: string; today: string }>(
        'SELECT public.app_now()::text AS now, public.app_today()::text AS today'
      );
      const settings = await loadSafeSettings(client);
      const materials = await fetchMaterialsForRun(client, runId, settings.youtube_mb_per_minute);

      return {
        server_now: clock.rows[0].now,
        server_today: clock.rows[0].today,
        settings,
        materials,
      };
    });

    if (!payload) {
      res.status(403).json({ error: 'You do not have access to this course.' });
      return;
    }
    res.json(payload);
  });

  // GET /runs/:run/progress
  router.get('/runs/:run/progress', async (req: AuthedRequest, res) => {
    const userId = req.user!.sub;
    const runId = String(req.params.run);

    const payload = await withUser(userId, async (client) => {
      const access = await client.query<{ ok: boolean }>('SELECT public.can_access_run($1) AS ok', [runId]);
      if (!access.rows[0]?.ok) return null;

      const clock = await client.query<{ now: string; today: string }>(
        'SELECT public.app_now()::text AS now, public.app_today()::text AS today'
      );
      const serverNow = clock.rows[0].now;
      const serverToday = clock.rows[0].today;
      const settings = await loadSafeSettings(client);
      const materials = await fetchMaterialsForRun(client, runId, settings.youtube_mb_per_minute);
      const sessions = await fetchSessionsForRun(client, runId, serverNow);
      const catchUpPacks = await fetchCatchUpPacks(client, sessions, materials);

      const countable = materials.filter((m) => m.countable);
      const doneCount = countable.filter((m) => m.state === 'Done').length;
      const remaining = countable.filter((m) => m.state !== 'Done');

      // Group countable items by section
      const sectionMap = new Map<
        string,
        { section_name: string; section_order: number; done: number; total: number }
      >();
      for (const item of countable) {
        const cur = sectionMap.get(item.section_name) ?? {
          section_name: item.section_name,
          section_order: item.section_order,
          done: 0,
          total: 0,
        };
        cur.total += 1;
        if (item.state === 'Done') cur.done += 1;
        sectionMap.set(item.section_name, cur);
      }

      const stayOnTrack = calculateStayOnTrack(
        sessions.map((s) => ({
          session_id: s.session_id,
          hours: s.hours,
          attendance_status: s.attendance_status,
        })),
        settings.min_attendance_percent,
        settings.attendance_basis
      );

      return {
        server_now: serverNow,
        server_today: serverToday,
        settings,
        summary: {
          materials_done: doneCount,
          materials_total: countable.length,
          classes_attended: stayOnTrack.present,
          classes_marked: stayOnTrack.marked_classes,
        },
        sections: Array.from(sectionMap.values()).sort((a, b) => a.section_order - b.section_order),
        remaining,
        sessions,
        catch_up_packs: catchUpPacks,
        stay_on_track: stayOnTrack,
      };
    });

    if (!payload) {
      res.status(403).json({ error: 'You do not have access to this course.' });
      return;
    }
    res.json(payload);
  });

  return router;
}
