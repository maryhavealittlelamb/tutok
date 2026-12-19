# Deploying Tutok

Tutok is one Node.js server (it serves both the API and the built React app) plus a PostgreSQL database. The `Dockerfile` in the project root packages the server and the app together, so any host that can run a Docker image and give you a PostgreSQL database will work.

Use HTTPS. The login cookie is marked `Secure` in production, and browsers only allow installing the app (PWA) and showing notifications on HTTPS sites. Hosts like Render, Railway and Fly give you HTTPS automatically.

## Settings (environment variables)

| Variable | Required | What it is |
| --- | --- | --- |
| `NODE_ENV` | yes | Set to `production`. |
| `JWT_SECRET` | yes | A long random string used to sign logins. Generate one with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`. Changing it logs everyone out. |
| `DATABASE_URL` | yes | Your PostgreSQL connection string. |
| `DATABASE_SSL` | sometimes | `true` if your database host requires an encrypted connection (many external databases do). It encrypts the connection but does not check the server certificate. Use `verify` to check it as well. |
| `TRUST_PROXY` | behind a proxy | Set to `1` when a reverse proxy sits in front of the server, so rate limiting sees each visitor's real address. |
| `APP_URL` | for email | The public address of your site, for example `https://tutok.onrender.com`, with no slash at the end. Reset links are built from it. The server refuses to start in production if `SMTP_HOST` is set without it. |
| `SMTP_HOST` | for email | Your email provider's SMTP server. Without it, password reset is switched off in production (and the "Forgot your password?" link is hidden). |
| `SMTP_PORT` | no | Usually `587` (the default) or `465`. |
| `SMTP_SECURE` | no | `true` only for port 465. |
| `SMTP_USER`, `SMTP_PASS` | usually | Your SMTP login. Many providers want an app password or API key here, not your normal password. |
| `MAIL_FROM` | no | The sender shown on emails, for example `Tutok <no-reply@yourdomain.com>`. Many providers only allow addresses you have verified with them. |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | for push | Keys for notifications that work while the app is closed. Create them with `npm run vapid`. Without them, notifications only work while Tutok is open. |
| `VAPID_SUBJECT` | for push | A contact for the push services, written as `mailto:you@example.com` or your site's address. |
| `ADMIN_USERNAME` | for the Ideas board | Your own Tutok username (lowercase). That account can set an idea's status and hide posts. Without it, nobody is admin. |
| `PORT` | no | Most hosts set this for you. Defaults to 4000. |

The server creates or updates the database tables every time it starts, so there is no separate migration step.

## Option A: Render for the app, Neon for the database (free, always online)

This setup lets other people use Tutok any time, without your computer or Docker running. The repository includes `render.yaml` for the web service. The database is separate because Render's free PostgreSQL expires 30 days after you create it, and an expired one is deleted after a grace period.

**1. Create the database (Neon)**
1. Sign up at [neon.com](https://neon.com) and create a project. Pick the region closest to your users (Singapore is closest to the Philippines when it is offered).
2. In the project's dashboard, open **Connect**, and copy the connection string. It looks like `postgresql://user:password@ep-something.region.aws.neon.tech/neondb?sslmode=require`.
3. Keep it secret. It is the password to all your data.

**2. Create the tables**
On your computer, in the Tutok folder, put the connection string in `.env`:
```
DATABASE_URL=postgresql://...your Neon string...
DATABASE_SSL=true
```
Then run `npm run db:migrate`. It should print "Database is up to date." Do the same again whenever a new version adds database changes.

**3. Create the web service (Render)**
1. Push the project to GitHub.
2. On [render.com](https://render.com), choose **New > Blueprint** and select your repository.
3. Render asks for the values marked in `render.yaml`. Paste your Neon string into `DATABASE_URL`. `JWT_SECRET` is generated for you. The email and push values can stay empty for now.
4. When the deploy finishes, open the address Render gives you, create an account and start studying.
5. Add `APP_URL` (your Render address, with no slash at the end) in the service's Environment settings if you later set up password reset email.

Every push to the branch you deployed redeploys the app.

**Limits of the free plans** (checked on 15 December 2026, and they change, so look at both pricing pages before you rely on them):
- Render free web services go to sleep after 15 minutes without visits, and waking takes about a minute. The first visitor after a quiet period waits. Free services also get 750 instance hours a month and may be restarted at any time.
- While the app sleeps, the server-side checks cannot run: push notifications for reaching the daily goal can come late or not at all, and focus mode's automatic pause waits until someone opens the app. Everything still works while it is awake.
- Neon's free plan gives 1 GB of storage per project, and its database pauses after 5 minutes without use and wakes on the next request, which adds a short delay. Neon's page does not say whether free projects expire, so read their plans page.
- To keep the app always awake, use a paid instance on Render or another host.

## Option B: any host that runs Docker

1. Create a PostgreSQL database and note its connection string.
2. Build and run the image:

   ```bash
   docker build -t tutok .
   docker run -d --name tutok -p 4000:4000 \
     -e NODE_ENV=production \
     -e JWT_SECRET=your-long-random-string \
     -e DATABASE_URL=postgres://USER:PASSWORD@HOST:5432/DBNAME \
     -e TRUST_PROXY=1 \
     tutok
   ```

3. Put HTTPS in front of port 4000 (Caddy and Nginx are common choices, or use your host's built-in HTTPS).

## Option C: without Docker

On a server with Node.js 20 or newer:

```bash
npm ci
npm run build
NODE_ENV=production JWT_SECRET=... DATABASE_URL=... npm run db:migrate
NODE_ENV=production JWT_SECRET=... DATABASE_URL=... npm start
```

Keep it running with a process manager such as systemd or PM2.

## Setting up password reset email

Tutok sends reset links through any SMTP provider, so you are not tied to one company. Brevo, Resend, Mailgun, SendGrid, Gmail (with an app password) and your school or hosting email all work. Check the provider's current free allowance, because those change.

1. Create an account with a provider and find its SMTP settings (host, port, username, password or API key).
2. Verify the sender address or domain the provider asks for, then use it in `MAIL_FROM`.
3. Add `APP_URL`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` and `MAIL_FROM` to your host's environment settings and redeploy.
4. Open your site, create an account with your own email, log out, press "Forgot your password?" and check that the email arrives (look in spam too).

Notes: the link works once and expires after 1 hour. Only a hash of the link is stored. A person can request a reset for an account at most once a minute, and each address is limited to a few requests per hour. Existing logins on other devices stay signed in until they expire (7 days). Accounts without an email cannot be recovered by this feature.

While developing on your own computer you need no email account: without `SMTP_HOST`, the reset link is printed in the terminal where the server runs.

## Setting up push notifications

Push lets Tutok tell you "Daily goal reached" even when the app is closed. It needs no outside account: the browser's own push service (run by Google, Apple or Mozilla) delivers the message.

1. On your computer, run `npm run vapid`. It prints a public key, a private key and a subject line.
2. Add `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT` to your host's environment settings and redeploy. Keep the private key secret.
3. Open the site, go to the Timer tab, switch on "Notify me when I reach my daily goal", then press "Send a test notification".

Notes:
- It needs HTTPS and the installed or built app (the service worker). On iPhone, the site must be added to the Home Screen first (iOS 16.4 or newer).
- Each device opts in on its own. A person can have up to 10 devices.
- The server checks every 20 seconds for running timers that crossed their daily goal, and sends one notification per day. Free hosts that put the server to sleep when nobody visits it cannot do this while asleep, so a notification may come late or not at all. A host that stays awake is more reliable.
- If you change the keys later, everyone has to switch notifications on again.

## Focus mode needs a server that stays awake

Focus mode pauses timers from a check that runs inside the server every 15 seconds. On a host that sleeps when idle, a timer whose owner left may keep running until someone opens the app again. The pause is still dated correctly when the person returns, but friends may see them as "studying" in the meantime.

## After it is live

- **Install it on your phone.** On Android with Chrome, open the site and use the **Install app** button in Tutok, or the browser menu. On iPhone, open it in Safari, tap Share, then **Add to Home Screen**.
- **Check it works:** create an account, add a subject, start and finish a session, then open the Stats tab.
- **Back up the database** regularly: `pg_dump "$DATABASE_URL" > tutok-backup.sql`. Restore with `psql "$DATABASE_URL" < tutok-backup.sql`.

## Troubleshooting

| Problem | What to check |
| --- | --- |
| The server stops with "JWT_SECRET must be set" | Add the `JWT_SECRET` variable. |
| "Can't reach the database" | Check `DATABASE_URL`. If the database is on another host, try `DATABASE_SSL=true`. |
| You log in but are logged out on the next page | The site is not on HTTPS, or a proxy is removing cookies. |
| Too many login attempts for everyone | Set `TRUST_PROXY=1` so each visitor is counted separately. |
| An old version still shows after a deploy | Close and reopen the app. The service worker replaces the old files on the next visit. |
