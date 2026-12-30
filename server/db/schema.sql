-- Tutok database schema. Safe to run more than once.

create table if not exists users (
  id serial primary key,
  username text not null,
  password_hash text not null,
  daily_goal_minutes integer not null default 240
    check (daily_goal_minutes between 30 and 960),
  created_at timestamptz not null default now()
);
-- Usernames are unique regardless of upper/lower case.
create unique index if not exists users_username_lower_idx on users (lower(username));

create table if not exists subjects (
  id serial primary key,
  user_id integer not null references users(id) on delete cascade,
  name text not null,
  -- A palette key ('c0'..'c7') or a custom hex color like '#1a2b3c'.
  color text not null default 'c0',
  created_at timestamptz not null default now()
);
create unique index if not exists subjects_user_name_idx on subjects (user_id, lower(name));

-- Finished study sessions. The subject's name and color are copied in, so
-- renaming or deleting a subject never changes history.
create table if not exists sessions (
  id serial primary key,
  user_id integer not null references users(id) on delete cascade,
  subject_id integer references subjects(id) on delete set null,
  subject_name text not null,
  subject_color text,
  started_at timestamptz not null,
  ended_at timestamptz not null,
  duration_ms integer not null check (duration_ms >= 0)
);
create index if not exists sessions_user_started_idx on sessions (user_id, started_at);
create index if not exists sessions_subject_idx on sessions (subject_id);

-- The one session a user currently has open (running or paused).
-- Elapsed time = accumulated_ms + (now - running_since), so it never depends on a browser staying open.
create table if not exists timers (
  user_id integer primary key references users(id) on delete cascade,
  subject_id integer references subjects(id) on delete set null,
  subject_name text not null,
  subject_color text,
  session_start timestamptz not null,
  running_since timestamptz,
  accumulated_ms integer not null default 0
);

-- v0.3: friends and study groups.

-- One row per friend request. The pair (A, B) can only exist once, whichever side asked first.
create table if not exists friendships (
  id serial primary key,
  requester_id integer not null references users(id) on delete cascade,
  addressee_id integer not null references users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  check (requester_id <> addressee_id)
);
create unique index if not exists friendships_pair_idx
  on friendships (least(requester_id, addressee_id), greatest(requester_id, addressee_id));
create index if not exists friendships_addressee_idx on friendships (addressee_id);

create table if not exists study_groups (
  id serial primary key,
  name text not null,
  owner_id integer not null references users(id) on delete cascade,
  -- Members share this code so friends can join.
  invite_code text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists group_members (
  group_id integer not null references study_groups(id) on delete cascade,
  user_id integer not null references users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index if not exists group_members_user_idx on group_members (user_id);

-- v0.5: optional email (used only for password reset) and one-time reset links.
alter table users add column if not exists email text;
create unique index if not exists users_email_lower_idx on users (lower(email)) where email is not null;

-- Only a hash of each reset token is stored, so a copy of the database can't be used to reset accounts.
create table if not exists password_resets (
  id serial primary key,
  user_id integer not null references users(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists password_resets_user_idx on password_resets (user_id);

-- v0.6: push notifications while the app is closed. One row per browser or phone that opted in.
create table if not exists push_subscriptions (
  id serial primary key,
  user_id integer not null references users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  -- The device's time zone, so "today" for the daily goal matches what the person sees.
  tz text not null default 'UTC',
  created_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user_idx on push_subscriptions (user_id);

-- Remembers that today's goal notification was already sent, so it is sent once per day.
create table if not exists push_goal_sent (
  user_id integer not null references users(id) on delete cascade,
  day date not null,
  primary key (user_id, day)
);

-- v0.7: focus mode. It counts how often you leave Tutok while the timer runs, and can pause the timer for you.
alter table users add column if not exists focus_mode boolean not null default false;
alter table users add column if not exists focus_pause_seconds integer not null default 30
  check (focus_pause_seconds between 0 and 600);
-- left_at is set while the browser tab is hidden or unfocused during a running timer.
alter table timers add column if not exists left_at timestamptz;
alter table timers add column if not exists leaves integer not null default 0;
alter table timers add column if not exists away_ms integer not null default 0;
alter table sessions add column if not exists leaves integer not null default 0;
alter table sessions add column if not exists away_ms integer not null default 0;

-- v0.9: profile avatar and theme. A null avatar_icon means "show initials".
alter table users add column if not exists avatar_icon text;
alter table users add column if not exists avatar_color text not null default 'c0';
alter table users add column if not exists theme_mode text not null default 'system';
alter table users add column if not exists theme_accent text not null default 'tutok';

-- v0.10: planner. A task belongs to one day (a plain date, no time zone) and can have a subject and a start time.
create table if not exists tasks (
  id serial primary key,
  user_id integer not null references users(id) on delete cascade,
  day date not null,
  title text not null check (char_length(title) between 1 and 120),
  subject_id integer references subjects(id) on delete set null,
  start_time time,
  done boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists tasks_user_day on tasks (user_id, day);

-- v0.11: notifications (the bell). actor is who did it; group_name is kept as it was when it happened.
create table if not exists notifications (
  id serial primary key,
  user_id integer not null references users(id) on delete cascade,
  type text not null check (type in ('friend_request', 'friend_accepted', 'group_joined')),
  actor_id integer references users(id) on delete cascade,
  group_id integer references study_groups(id) on delete set null,
  group_name text,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index if not exists notifications_user on notifications (user_id, id desc);

-- v0.12: feedback board. People post ideas, bugs and other notes and vote on each other's.
create table if not exists feedback (
  id serial primary key,
  user_id integer not null references users(id) on delete cascade,
  category text not null default 'idea' check (category in ('idea', 'bug', 'other')),
  body text not null check (char_length(body) between 3 and 500),
  status text not null default 'open' check (status in ('open', 'planned', 'done', 'declined')),
  hidden boolean not null default false,
  created_at timestamptz not null default now()
);
create table if not exists feedback_votes (
  feedback_id integer not null references feedback(id) on delete cascade,
  user_id integer not null references users(id) on delete cascade,
  primary key (feedback_id, user_id)
);
create index if not exists feedback_created on feedback (created_at desc);

-- v0.13: the study plant. Each person has at most one living plant. When it is replaced, ended_at is set.
create table if not exists plants (
  id serial primary key,
  user_id integer not null references users(id) on delete cascade,
  kind text not null default 'flower' check (kind in ('flower', 'bonsai', 'cactus', 'sunflower', 'fern')),
  name text not null default 'Sprout' check (char_length(name) between 1 and 30),
  planted_at timestamptz not null default now(),
  ended_at timestamptz
);
create unique index if not exists plants_one_current on plants (user_id) where ended_at is null;