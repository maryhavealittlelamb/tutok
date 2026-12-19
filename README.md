# Tutok

A study timer for students. Pick a subject, press start, and Tutok keeps your focused time, your daily goal and your time per subject. Add friends, join study groups and see who is studying right now. Your data lives in an account, so it follows you across devices.

*Tutok* is Filipino for "focused". It is inspired by Korean study-timer apps such as Yeolpumta, but it is an independent project with its own name and design, and it is not affiliated with them.

**Live app:** https://tutok-f1ox.onrender.com

The free host puts the app to sleep when nobody uses it, so the first visit can take about a minute.

## What's new

**v0.12: Ideas board.** Post ideas or problems and vote for the ones you want. The admin account marks ideas Planned or Done.

**v0.11: Notifications.** A bell in the top bar with a list of friend requests, accepted requests and people joining your groups. Also sent as push messages if you turned push on.

**v0.10: Planner.** A month calendar with study tasks per day (subject and optional time). Tick them off, and see today's tasks on the timer page.

**v0.9: Profile and themes.** Pick an avatar (icon and color, or initials) and a theme: light, dark or system, with six accent colors. Friends see your avatar.

**v0.8: New look.** A show-password button, a new sign-in screen, a clock ring that wears each subject's color, and icon buttons throughout.

Earlier versions: focus mode (v0.7), password reset by email (v0.5), push notifications (v0.6), stats and installable app (v0.4), friends and study groups (v0.3). The full list is in [CHANGELOG.md](CHANGELOG.md).

## Features

- Study timer with pause and finish, kept on the server so closing the tab never loses time
- Subjects you create yourself, with your own colors, and a daily goal
- Stats and study streak, with charts for 7, 30 or 90 days
- Friends, leaderboards and study groups
- Optional focus mode, password reset by email and goal notifications
- Installable on your phone or computer, with light and dark mode

## Built with

React 18 and Vite, Node.js and Express 5, PostgreSQL 16.

## Run it on your computer

You need Node.js 20 or newer and a PostgreSQL database (Docker is the easiest way to get one).

```bash
npm install
cp .env.example .env      # then open .env and set JWT_SECRET
docker compose up -d      # skip if you already have PostgreSQL and set DATABASE_URL
npm run db:migrate
npm run dev
```

Open http://localhost:5173, create an account and start studying.

## More

- [Reference](docs/REFERENCE.md): how the timer works, project layout, API, privacy and security
- [Deploying](docs/DEPLOY.md): putting Tutok online, with every setting explained
- [Changelog](CHANGELOG.md): what changed in each version

## License

[MIT](LICENSE)
