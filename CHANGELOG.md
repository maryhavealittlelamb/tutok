# Changelog

## v0.12: Ideas board
- New feedback page (speech bubble in the top bar). Post an idea, a problem or something else (3 to 500 characters, up to 5 a day).
- Vote for ideas you'd use. Sort by Most wanted or Newest. Your own post starts with your vote, and you can delete it.
- Admin: set `ADMIN_USERNAME` on the server to your username. That account can mark ideas Open, Planned, Done or Not planned, hide posts, and delete any post.
- Top-bar buttons are icon-only on phones so five fit.
- Database change: new `feedback` and `feedback_votes` tables (created automatically on start, or run `npm run db:migrate`).

## v0.11: Notifications
- A bell in the top bar. A red number counts what you haven't seen; open it for the list and it marks everything as read.
- You are notified when someone sends you a friend request, accepts yours, or joins a group you own.
- Tap a notification to jump to Friends or Groups. "Clear all" empties the list.
- If push is set up and turned on, the same messages arrive on your devices when Tutok is closed.
- A cancelled or declined friend request disappears from the bell.
- Database change: a new `notifications` table. Run `npm run db:migrate` once.

## v0.10: Planner
- New Planner tab: a month calendar (weeks start on Monday). Dots on each day show its tasks, colored by subject.
- Tap a day to see its tasks, add one (what to study, optional subject, optional start time), tick it off or remove it.
- Today's tasks also show on the timer page. The play button picks the task's subject for the timer.
- Database change: a new `tasks` table. Run `npm run db:migrate` once.

## v0.9: Profile and themes
- Profile picture: pick one of 12 icons on one of 8 colors, or keep your initials. Shows in the top bar, friends list, group members and leaderboards.
- Themes: System, Light or Dark, plus six accent colors (Tutok teal, Ocean blue, Grape violet, Sakura rose, Sunset amber, Graphite).
- Choices save on your account, so they follow you to every device, and are cached so the login screen matches.
- Database change: four new columns on `users`. Run `npm run db:migrate` once.

## v0.8: New look
- Show or hide your password with an eye button on log in, sign up, password reset and the account page.
- New sign-in screen with a Log in and Create account switch, field icons and a short list of what Tutok does.
- The clock is now a ring that fills toward your daily goal. The ring, the digits and the Start button use the color of the subject you are studying.
- Icon buttons instead of plain text: Log out, Account, Install, Edit, Change goal, Remove and more. Tabs have icons too.
- Main page cleaned up into cards. Notification and focus mode settings moved into a "Timer settings" group.

## v0.7: Focus mode
- Optional. Counts the times you leave the tab or window while the timer runs, and your total time away.
- Can pause the timer after a limit you choose (15 seconds to 5 minutes), even if you close the browser.
- Leaves show in the session log and on the Stats tab.

## v0.6: Push notifications
- "Daily goal reached" notification that arrives even when the app is closed (needs push keys on the server).
- Per-device switch with a test button.

## v0.5: Password reset by email
- Optional recovery email on your account.
- One-time reset links that expire after 1 hour.

## v0.4: Stats, installable app and deploy files
- Stats tab with a study streak and a 7, 30 or 90 day chart.
- Rename subjects, and replace a group's invite code.
- Installable app with an offline screen, and an optional goal notification.
- Dockerfile, Render blueprint and deploy guide.

## v0.3: Friends and groups
- Friend requests, daily and weekly leaderboards with a live studying status.
- Study groups with invite codes.

## v0.2: Accounts and database
- React client, Express API and PostgreSQL database with accounts.
- Timer that runs on the server and survives reloads and devices.

## v0.1: Prototype
- Single-file timer with subjects, pause and daily goal (see `prototype/`).
