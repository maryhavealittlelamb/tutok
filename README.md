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
- Light and dark mode that follow your device

## Tech stack

| Part | Tools |
| --- | --- |
| Client | React 18, Vite |
| Server | Node.js 20+, Express 5, `pg`, zod, bcryptjs, jsonwebtoken, helmet |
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

Finished sessions keep a copy of the subject's name and color. Renaming, recoloring or deleting a subject never changes your history.

## Project structure

```
tutok/
├── client/                 React app (Vite)
│   └── src/
│       ├── components/     Shell (tabs), Dashboard, SubjectPicker, GoalSection, Stats, SessionLog,
│       │                   FriendsPage, GroupsPage, Leaderboard, AuthForm
│       ├── api.js          fetch wrapper for the API
│       ├── hooks.js        leaderboard loading and refreshing
│       ├── colors.js       subject color palette helpers
│       └── styles.css      all styles, with light and dark tokens
├── server/
│   ├── db/schema.sql       tables: users, subjects, sessions, timers, friendships, study_groups, group_members
│   ├── scripts/migrate.js  applies schema.sql
│   ├── src/
│   │   ├── routes/         auth, me, subjects, timer, sessions, friends, groups
│   │   ├── lib/            validation helpers, leaderboard ranking
│   │   ├── middleware/     login check
│   │   └── app.js          builds the Express app
│   └── test/               API tests (accounts, timer, friends, groups, leaderboards)
├── prototype/              the original single-file version (v0.1)
├── docker-compose.yml      local PostgreSQL
└── .env.example            settings template
```

## API

All routes except register, login and health need a login cookie. Errors look like `{ "error": "message" }`.

| Method | Route | Purpose |
| --- | --- | --- |
| POST | `/api/auth/register` | Create an account `{ username, password }` |
| POST | `/api/auth/login` | Log in |
| POST | `/api/auth/logout` | Log out |
| GET / PATCH | `/api/me` | Read the profile / change `dailyGoalMinutes` |
| GET / POST | `/api/subjects` | List / create `{ name, color }` |
| PATCH / DELETE | `/api/subjects/:id` | Rename or recolor / delete |
| GET | `/api/timer` | The open session, or `null` |
| POST | `/api/timer/start` | Start `{ subjectId }`, or resume a paused session |
| POST | `/api/timer/pause` | Pause |
| POST | `/api/timer/finish` | End the session and save it |
| GET | `/api/sessions?from=&to=` | Sessions that started in an ISO date-time range |
| DELETE | `/api/sessions/:id` | Remove a session |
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

1. Set `NODE_ENV=production`, a long random `JWT_SECRET`, and `DATABASE_URL` on your host. Set `TRUST_PROXY=1` if you are behind a reverse proxy.
2. Run `npm install && npm run build && npm run db:migrate`.
3. Start with `npm start`. Express serves the API and the built client from one port.

Serve it over HTTPS. In production the login cookie is marked `Secure`.

## Roadmap

- [x] **v0.1** Single-file timer with subjects, pause and daily goal (see `prototype/`)
- [x] **v0.2** React + Express + PostgreSQL with accounts
- [x] **v0.3** Friends, daily and weekly leaderboards, study groups
- [ ] Your own weekly and monthly statistics and a study streak
- [ ] Rename subjects, and a way to rotate a group's invite code
- [ ] Password reset by email
- [ ] Installable app (PWA) with a timer notification

## Security notes

- Passwords are hashed with bcrypt and are never returned by the API.
- The login token is stored in an httpOnly, SameSite=Lax cookie, and login and sign-up are rate limited.
- All database queries are parameterized.
- There is no password reset yet. Keep your password safe.

## License

[MIT](LICENSE)
