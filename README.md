# Tutok

A study timer for students. Pick a subject, press start, and Tutok keeps track of your focused time, your daily goal and how long you spend on each subject. Add friends, join study groups and see who is studying right now. Your data lives in an account, so it follows you across devices.

*Tutok* is Filipino for "focused". The app is inspired by Korean study-timer apps such as Yeolpumta, but it is an independent project with its own name and design, and it is not affiliated with them.

## Features

- Start, pause, resume and finish study sessions
- Subjects you create yourself, each with its own color (8 presets or any custom color)
- A daily goal with a progress bar
- Today's total, number of sessions and longest session
- Time per subject, and a log of today's sessions
- Accounts with secure login (passwords are hashed, sessions use httpOnly cookies)
- Friends: send a request by username, accept or decline, remove
- Leaderboards for today and this week among you and your friends, with a live "studying now" status
- Study groups: create one, share the invite code, and compete inside the group
- The timer keeps running on the server, so closing the tab, locking your phone or switching devices never loses time
- Stats tab: a study streak (a day counts at 10 minutes or more), a chart of the last 7, 30 or 90 days with your goal line, totals, best day, and time per subject, with a table view of the same numbers
- Password reset by email: add an optional email to your account, and get a one-time link that lasts 1 hour if you forget your password
- Focus mode (optional): Tutok notices when you leave the tab or window while the timer runs, counts it, adds up the time away, and can pause your timer after a limit you choose (15 seconds to 5 minutes). Your session log and Stats show how often you left
- Rename subjects (your history follows the new name) and get a new invite code for a group if the old one leaks
- Installable app (PWA): add it to your home screen, and it opens offline with a clear "can't reach Tutok" screen
- Optional notification when you reach your daily goal. With push set up on the server it arrives even when the app is closed; otherwise only while Tutok is open
- Light and dark mode that follow your device

## Tech stack

| Part | Tools |
| --- | --- |
| Client | React 18, Vite |
| Server | Node.js 20+, Express 5, `pg`, zod, bcryptjs, jsonwebtoken, helmet, nodemailer, web-push |
| Database | PostgreSQL 16 |
| Tests | Node's built-in test runner and supertest |

## Getting started

You need Node.js 20 or newer and a PostgreSQL database. The easiest way to get PostgreSQL is Docker.

```bash
# 1. Install dependencies for the client and the server
npm install

# 2. Create your settings file, then open .env and set JWT_SECRET
cp .env.example .env

# 3. Start PostgreSQL (skip this if you already have one and edited DATABASE_URL)
docker compose up -d

# 4. Create the tables
npm run db:migrate

# 5. Run the app
npm run dev
```

Open http://localhost:5173, create an account and start studying. In development the Vite server (port 5173) forwards `/api` requests to the Express server (port 4000).

### Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Runs the server and the client with live reload |
| `npm run db:migrate` | Creates or updates the database tables (safe to run again) |
| `npm test` | Runs the server tests (needs the test database, see below) |
| `npm run build` | Builds the client into `client/dist` |
| `npm start` | Starts the server (in production it also serves `client/dist`) |

### Running the tests

The tests use a real PostgreSQL database and **wipe its tables**, so give them their own empty database:

```bash
docker compose exec db createdb -U tutok tutok_test
npm test
```

To use a different database, set `TEST_DATABASE_URL`.

## How it works

The browser never counts seconds. When you press start, the server saves the time. Whenever the screen updates, it works out the elapsed time as:

```
elapsed = accumulated + (now - runningSince)
```

Pausing moves the running stretch into `accumulated` and clears `runningSince`. Because only timestamps are stored, the time stays correct when the tab sleeps, the page reloads or you open Tutok on another device. The server sends its own clock with every timer response, so a device with a wrong clock still shows the right time.

Finished sessions keep a copy of the subject's name and color. Renaming or recoloring a subject updates that copy, so your history shows the new name and color. Deleting a subject keeps its past sessions as they were.

Statistics are worked out on the server in your time zone. Only finished sessions count, and a session counts on the day it started. The streak is not broken until today ends, so you still have time to study today.

## Project structure

```
tutok/
├── client/                 React app (Vite)
│   └── src/
│       ├── components/     Shell (tabs), Dashboard, SubjectPicker, GoalSection, Stats, SessionLog,
│       │                   AccountPage, ResetForm, FocusSection, StatsPage, BarChart, NotifyToggle, FriendsPage, GroupsPage, Leaderboard, AuthForm
│       ├── notify.js       in-page goal notification
│       ├── push.js         push subscription helpers
│       ├── focus.js        focus mode: leave and return detection
│       ├── api.js          fetch wrapper for the API
│       ├── hooks.js        leaderboard loading and refreshing
│       ├── colors.js       subject color palette helpers
│       └── styles.css      all styles, with light and dark tokens
│   └── public/             manifest, service worker, icons
├── server/
│   ├── db/schema.sql       tables: users, subjects, sessions, timers, friendships, study_groups, group_members
│   ├── scripts/migrate.js  applies schema.sql
│   ├── src/
│   │   ├── routes/         auth, me, subjects, timer, sessions, friends, groups, stats, push
│   │   ├── lib/            validation helpers, leaderboard ranking, mailer, push, goal notifier, focus
│   │   ├── middleware/     login check
│   │   └── app.js          builds the Express app
│   └── test/               API tests (accounts, timer, friends, groups, leaderboards, stats, password reset, push, focus mode)
├── Dockerfile, render.yaml  deployment (see docs/DEPLOY.md)
├── docs/DEPLOY.md          step-by-step deployment guide
├── prototype/              the original single-file version (v0.1)
├── docker-compose.yml      local PostgreSQL
└── .env.example            settings template
```

## API

All routes except register, login and health need a login cookie. Errors look like `{ "error": "message" }`.

| Method | Route | Purpose |
| --- | --- | --- |
| POST | `/api/auth/register` | Create an account `{ username, password, email? }` |
| POST | `/api/auth/login` | Log in |
| POST | `/api/auth/logout` | Log out |
| GET / PATCH | `/api/me` | Read the profile / change `dailyGoalMinutes`, `focusMode`, `focusPauseSeconds` |
| PUT | `/api/me/email` | Set or remove your recovery email `{ email, password }` (needs your password) |
| GET | `/api/auth/options` | Whether password reset is available on this server |
| POST | `/api/auth/forgot` | Email a reset link `{ email }` (always answers the same way) |
| POST | `/api/auth/reset` | Choose a new password with a link's token `{ token, password }` |
| GET / POST | `/api/subjects` | List / create `{ name, color }` |
| PATCH / DELETE | `/api/subjects/:id` | Rename or recolor (also updates your history) / delete |
| GET | `/api/timer` | The open session, or `null` |
| POST | `/api/timer/start` | Start `{ subjectId }`, or resume a paused session |
| POST | `/api/timer/pause` | Pause |
| POST | `/api/timer/finish` | End the session and save it (with its leaves and time away) |
| POST | `/api/timer/leave` | Focus mode: report that you left Tutok while the timer runs |
| POST | `/api/timer/return` | Focus mode: report that you are back; counts the leave and may pause the timer |
| GET | `/api/sessions?from=&to=` | Sessions that started in an ISO date-time range |
| DELETE | `/api/sessions/:id` | Remove a session |
| GET | `/api/stats?days=&tz=` | Daily totals, time per subject, totals and streak for the last 1 to 366 days |
| GET | `/api/push/options` | Whether push is set up, and the public key |
| POST | `/api/push/subscribe` | Register this device `{ subscription, tz }` |
| POST | `/api/push/unsubscribe` | Remove this device `{ endpoint }` |
| POST | `/api/push/test` | Send a test notification to this device `{ endpoint }` |
| GET | `/api/friends` | Your friends, requests for you and requests you sent |
| POST | `/api/friends/requests` | Send a request `{ username }` (accepts it if they already asked you) |
| POST | `/api/friends/requests/:id/accept` | Accept a request |
| DELETE | `/api/friends/requests/:id` | Decline or cancel a request |
| DELETE | `/api/friends/:userId` | Remove a friend |
| GET | `/api/friends/leaderboard?from=&to=` | Ranking of you and your friends |
| GET / POST | `/api/groups` | Your groups / create `{ name }` |
| POST | `/api/groups/join` | Join with an invite code `{ code }` |
| GET | `/api/groups/:id` | Group details, invite code and members (members only) |
| GET | `/api/groups/:id/leaderboard?from=&to=` | Ranking of the group's members |
| POST | `/api/groups/:id/invite-code` | Replace the invite code; the old one stops working (owner) |
| POST | `/api/groups/:id/leave` | Leave a group (owners delete it instead) |
| DELETE | `/api/groups/:id` | Delete a group (owner) |
| DELETE | `/api/groups/:id/members/:userId` | Remove a member (owner) |

## Friends, groups and privacy

- Friend requests need to be accepted, so no one can see your status just by knowing your username.
- Friends and group members can see three things about you: your total study time for the period, whether you are studying or on a break right now, and your username. Your subjects, session times and goal stay private.
- "Today" and "This week" use the time zone of the person looking at the leaderboard. The week starts on Monday.
- Leaderboards refresh every 30 seconds while the page is open.
- Anyone who has a group's invite code can join it. Members can see the code, and the owner can remove members.

## Deploying

Tutok ships with a `Dockerfile` and a `render.yaml` blueprint, and `docs/DEPLOY.md` walks through hosting it step by step (Render, plain Docker, or a server without Docker), including every environment variable and backups.

In short: set `NODE_ENV=production`, a long random `JWT_SECRET` and `DATABASE_URL` (add `DATABASE_SSL=true` if your host requires it, and `TRUST_PROXY=1` behind a proxy), run `npm run db:migrate`, then `npm start`. Express serves the API and the built client from one port. Use HTTPS: the login cookie is `Secure` in production, and the app can only be installed over HTTPS.

## Focus mode

A website cannot lock you into a tab: browsers never allow that. Focus mode does what a page can do honestly.

- Turn it on under the daily goal on the Timer tab. It is off by default and is saved to your account.
- While the timer runs, Tutok notices when the tab is hidden or the window loses focus. Trips shorter than 3 seconds are ignored.
- Each trip counts as one "leave" and its length is added to your time away. You see a short message when you return, a running count under the timer, a note on each session in your log, and totals on the Stats tab.
- Optionally the timer pauses after you have been away for 15 seconds to 5 minutes. The server does this, so it works even if you close the browser or your phone sleeps. The pause is dated to the moment the limit ran out, so being away never earns extra study time. Time inside the limit still counts as studying.
- While a focus session runs, the browser asks before you close or reload the tab.
- What it cannot do: block other apps or tabs, detect what you did while away, or notice a second window next to this one if Tutok keeps focus. Phone browsers may freeze a page in the background; the server still pauses the timer correctly, but exact leave counts depend on the browser reporting the change.
- Only you see your leaves and time away. Friends and groups still see only your total time and status, but a paused timer shows as "paused" for them.

## Install and notifications

- On Android and desktop Chrome or Edge, use the **Install app** button in Tutok or the browser menu. On iPhone, open Tutok in Safari and choose Share, then Add to Home Screen.
- The goal notification is opt-in on the Timer tab and is saved per device. If the server has push keys (see `docs/DEPLOY.md`), the server sends it the moment your running timer crosses your goal, even when the app is closed, once a day. Without keys, it only appears while Tutok is open.
- Push needs HTTPS. On iPhone it also needs the app added to the Home Screen first. Hosts that sleep when idle can delay it.
- For privacy, a push message contains only the title and text, and the server keeps your device's push address and your time zone so that "today" matches your day.
- The service worker never stores API responses, so your data is always live.

## Roadmap

- [x] **v0.1** Single-file timer with subjects, pause and daily goal (see `prototype/`)
- [x] **v0.2** React + Express + PostgreSQL with accounts
- [x] **v0.3** Friends, daily and weekly leaderboards, study groups
- [x] **v0.4** Statistics and streak, rename subjects, rotate invite codes, installable app, deploy files
- [x] **v0.5** Password reset by email
- [x] **v0.6** Push notifications that work while the app is closed
- [x] **v0.7** Focus mode

## Security notes

- Passwords are hashed with bcrypt and are never returned by the API.
- The login token is stored in an httpOnly, SameSite=Lax cookie, and login and sign-up are rate limited.
- All database queries are parameterized.
- Password reset links are random, single use, expire after 1 hour and are stored only as a hash. The form answers the same way whether or not an email has an account, and it is rate limited. The link sits in the URL fragment (`#reset=...`), so it is never sent to the server as part of a page request.
- Changing your recovery email needs your password, because whoever controls that email can reset your account.
- A reset does not sign out your other devices; their logins expire after 7 days. Accounts with no email cannot be recovered.

## License

[MIT](LICENSE)
