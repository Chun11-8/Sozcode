export type AttendanceStatus = 'on_track' | 'borderline' | 'at_risk';

export interface SessionForCalc {
  session_id: string;
  hours: number;
  attendance_status: 'present' | 'absent' | null;
}

export interface StayOnTrackResult {
  basis: 'sessions' | 'hours';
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

export function calculateStayOnTrack(
  sessions: SessionForCalc[],
  minAttendancePercent: number,
  basis: 'sessions' | 'hours'
): StayOnTrackResult {
  const totalClasses = sessions.length;
  const presentClasses = sessions.filter((s) => s.attendance_status === 'present').length;
  const absentClasses = sessions.filter((s) => s.attendance_status === 'absent').length;
  const markedClasses = presentClasses + absentClasses;

  const weight = (s: SessionForCalc) => (basis === 'hours' ? s.hours : 1);
  const total = sessions.reduce((acc, s) => acc + weight(s), 0);
  const absent = sessions
    .filter((s) => s.attendance_status === 'absent')
    .reduce((acc, s) => acc + weight(s), 0);
  const remainingWeights = sessions
    .filter((s) => s.attendance_status === null)
    .map((s) => weight(s));

  const needed = (minAttendancePercent / 100) * total;
  const spare = Number((total - absent - needed).toFixed(4));
  const bestPossiblePercent =
    total > 0 ? Math.floor(((total - absent) / total) * 100) : 100;

  let canMiss = 0;
  let status: AttendanceStatus;
  let headline: string;
  let detail: string;

  if (total === 0) {
    status = 'on_track';
    headline = 'Nothing yet';
    detail = 'No classes are planned yet.';
  } else if (spare < -1e-9) {
    canMiss = 0;
    status = 'at_risk';
    headline = 'Talk to the school';
    detail = `Talk to the school. If you attend all other classes, you will have ${bestPossiblePercent}%. The school rule is ${minAttendancePercent}%.`;
  } else {
    if (basis === 'sessions') {
      canMiss = Math.max(0, Math.floor(spare + 1e-9));
    } else {
      // Safe-side count: longest remaining classes first (S4, T6).
      const sorted = [...remainingWeights].sort((a, b) => b - a);
      let left = spare;
      for (const h of sorted) {
        if (left + 1e-9 >= h) {
          left -= h;
          canMiss += 1;
        } else {
          break;
        }
      }
    }

    if (canMiss === 0) {
      status = 'borderline';
      headline = 'Do not miss any more classes';
      detail = 'You can miss 0 more classes.';
    } else {
      status = 'on_track';
      headline = 'On track';
      detail =
        canMiss === 1
          ? 'You can miss 1 more class.'
          : `You can miss ${canMiss} more classes.`;
    }
  }

  return {
    basis,
    min_attendance_percent: minAttendancePercent,
    total,
    absent,
    present: presentClasses,
    marked_classes: markedClasses,
    total_classes: totalClasses,
    needed: Number(needed.toFixed(4)),
    spare,
    can_miss: canMiss,
    best_possible_percent: bestPossiblePercent,
    status,
    headline,
    detail,
    disclaimer: 'Ask your school if you are not sure.',
  };
}
