// Turns database rows (snake_case) into the JSON the client receives (camelCase).

export const toUser = (r) => ({
  id: r.id,
  username: r.username,
  dailyGoalMinutes: r.daily_goal_minutes,
  email: r.email ?? null,
  focusMode: r.focus_mode,
  focusPauseSeconds: r.focus_pause_seconds,
  avatar: { icon: r.avatar_icon ?? null, color: r.avatar_color ?? "c0" },
  themeMode: r.theme_mode ?? "system",
  themeAccent: r.theme_accent ?? "tutok",
});

export const toSubject = (r) => ({
  id: r.id,
  name: r.name,
  color: r.color,
});

export const toSession = (r) =>
  r && {
    id: r.id,
    subjectId: r.subject_id,
    subjectName: r.subject_name,
    subjectColor: r.subject_color,
    startedAt: r.started_at.toISOString(),
    endedAt: r.ended_at.toISOString(),
    durationMs: r.duration_ms,
    leaves: r.leaves,
    awayMs: r.away_ms,
  };

export const toTimer = (r) =>
  r && {
    subjectId: r.subject_id,
    subjectName: r.subject_name,
    subjectColor: r.subject_color,
    sessionStart: r.session_start.toISOString(),
    runningSince: r.running_since ? r.running_since.toISOString() : null,
    accumulatedMs: r.accumulated_ms,
    leaves: r.leaves,
    awayMs: r.away_ms,
  };
