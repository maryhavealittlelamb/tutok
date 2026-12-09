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
| `PORT` | no | Most hosts set this for you. Defaults to 4000. |

The server creates or updates the database tables every time it starts, so there is no separate migration step.

## Option A: Render (one blueprint file)

The repository includes `render.yaml`, which creates the web service and the database together.

1. Push the project to a GitHub repository.
2. On [render.com](https://render.com), choose **New > Blueprint** and select your repository.
3. Render reads `render.yaml`, shows the web service and the database, and asks you to confirm. It generates `JWT_SECRET` for you and connects `DATABASE_URL` automatically.
4. When the first deploy finishes, open the address Render gives you, create an account and start studying.

Things to know about the free plans (check Render's pricing page, because plans and limits change):

- Free web services go to sleep when nobody uses them, so the first visit after a while can take about a minute.
- Free databases have a limited lifetime and size. Back up anything you care about (see below) or choose a paid database for real use.

Every push to the branch you deployed redeploys the app.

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
