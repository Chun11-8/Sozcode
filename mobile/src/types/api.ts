export type ItemType = 'text' | 'link' | 'file' | 'video' | 'youtube';
export type MaterialState = 'Info' | 'New' | 'Started' | 'Done';
export type NoticeType = 'alert' | 'warning' | 'info';
export type AttendanceBasis = 'sessions' | 'hours';
export type AttendanceStatus = 'on_track' | 'borderline' | 'at_risk';
export type AbsenceReason = 'Sick' | 'Work' | 'Family' | 'Other';

export interface SafeSettings {
  min_attendance_percent: number;
  attendance_basis: AttendanceBasis;
  video_complete_percent: number;
  allow_mobile_download: boolean;
  youtube_mb_per_minute: number;
}

export interface WatchRange {
  start_sec: number;
  end_sec: number;
}

export interface MaterialItem {
  id: string;
  section_name: string;
  section_order: number;
  item_order: number;
  is_course_wide: boolean;
  item_type: ItemType;
  title: string;
  content: string | null;
  available_from: string | null;
  available_until: string | null;
  size_bytes: number;
  estimated_mb: number;
  is_size_estimate: boolean;
  duration_seconds: number | null;
  countable: boolean;
  downloadable: boolean;
  needs_internet: boolean;
  state: MaterialState;
  completed_at: string | null;
  watched_seconds: number;
  percent_watched: number;
  ranges: WatchRange[];
}

export interface SessionInfo {
  session_id: string;
  session_date: string;
  start_time: string;
  end_time: string;
  start_iso: string;
  end_iso: string;
  hours: number;
  is_online: boolean;
  online_meeting_details: {
    provider?: string;
    join_url?: string;
    meeting_id?: string;
    password?: string;
  } | null;
  attendance_status: 'present' | 'absent' | null;
  display_status: 'Present' | 'Absent' | 'Coming' | 'Not marked yet';
  absence_note: {
    reason: AbsenceReason;
    note: string;
    updated_at: string | null;
  } | null;
}

export interface CatchUpPack {
  session_id: string;
  session_date: string;
  start_time: string;
  end_time: string;
  materials: MaterialItem[];
  downloadable_bytes: number;
  downloadable_mb: number;
  empty_message: string | null;
  absence_note: SessionInfo['absence_note'];
}

export interface StayOnTrack {
  basis: AttendanceBasis;
  min_attendance_percent: number;
  total: number;
  absent: number;
  present: number;
  marked_classes: number;
  total_classes: number;
  needed: number;
  spare: number;
  can_miss: number;
  best_possible_percent: number;
  status: AttendanceStatus;
  headline: string;
  detail: string;
  disclaimer: string;
}

export interface Notice {
  id: string;
  title: string;
  body: string;
  notice_type: NoticeType;
}

export interface CourseRun {
  id: string;
  course_type_code: string;
  course_name: string;
  short_desc?: string;
  venue: string;
  instructor_name: string;
  start_date?: string;
  end_date?: string;
  status?: string;
}

export interface HomeResponse {
  server_now: string;
  server_today: string;
  settings: SafeSettings;
  run: CourseRun | null;
  notices: Notice[];
  stay_on_track: StayOnTrack;
  next_class: SessionInfo | null;
  continue_item: MaterialItem | null;
  summary: {
    materials_done: number;
    materials_total: number;
    classes_attended: number;
    classes_marked: number;
  };
  catch_up_packs: CatchUpPack[];
}

export interface MaterialsResponse {
  server_now: string;
  server_today: string;
  settings: SafeSettings;
  materials: MaterialItem[];
}

export interface ProgressResponse {
  server_now: string;
  server_today: string;
  settings: SafeSettings;
  summary: {
    materials_done: number;
    materials_total: number;
    classes_attended: number;
    classes_marked: number;
  };
  sections: Array<{
    section_name: string;
    section_order: number;
    done: number;
    total: number;
  }>;
  remaining: MaterialItem[];
  sessions: SessionInfo[];
  catch_up_packs: CatchUpPack[];
  stay_on_track: StayOnTrack;
}

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
}
