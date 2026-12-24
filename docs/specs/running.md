# Running Accountable

Part of the [Accountable spec](../spec.md). Its index says which file holds each requirement code, such as S1.

Accountable runs in three ways:

| | `npm run dev` | `npm start` | Render |
|---|---|---|---|
| For | Working on Accountable, and trying it out | Checking the built app before it's deployed | The team's everyday use |
| Data | `data/accountable.db`, on this computer | The team's data, on Supabase | The team's data, on Supabase |
| Signing in | Made-up teammates, no password | Email and password | Email and password |
| Internet connection | Not needed after the first run | Needed | Needed |
| Address | `http://localhost:5173` | `http://localhost:8000` | The service's `onrender.com` address |

## Running and keeping data

- **C1.** `npm run dev` is the one command for running Accountable locally, the same on Mac, Linux and Windows. With Node and uv installed, it fetches what's missing, starts the app and prints its address. It has only been used day to day on a Mac. The checks and tests also pass on Windows 11 and on Ubuntu Linux, apart from the Ctrl+C test, which is skipped on Windows.
- **C2.** After the first run, `npm run dev` starts and works with no internet connection and no settings in `.env`. It loads nothing from outside the computer, including fonts.
- **C3.** Every change survives a browser refresh and a restart.
- **C4.** `npm run seed` resets to the sample data. `npm run empty` removes every record. Both show how many of each record will be lost and go ahead only if `yes` is typed. They only ever touch the local file, never Supabase, whatever the settings say.
- **C5.** With every record removed, every screen still works and invites the first record.
- **C6.** Both commands are safe to run while the app is running. A refresh shows the result.
- **C7.** Accountable makes no backups and has no export. The local data is all in `data/accountable.db`, so a reset, `git clean -x`, deleting the folder or losing the computer loses it all, and copying the file is the backup. The team's data is only as safe as the Supabase project, and Supabase's free plan keeps no backups. `docs/STATUS.md` says both.
- **C8.** `npm start` builds the app and runs it on this computer the way Render does: one server for the pages and the API, against Supabase. It uses the team's real data, so a change made there is a change for everyone.
- **C9.** On Render, Accountable is one web service on the free plan, described by `render.yaml`.
- **C10.** Render stops a free service that nobody has used for 15 minutes, and the next visit starts it again, which takes about a minute. Render shows its own loading page meanwhile. A page that was already open may show N5's message until the service answers.

## Commands and first run

| Command | What it does |
|---|---|
| `npm run dev` | Sets up if needed, starts the app with the local file, prints its address |
| `npm start` | Sets up if needed, builds the app, runs it against Supabase, prints its address |
| `npm test` | Sets up if needed, runs the type checks and all tests, fails if any fail or unit coverage is under 80% |
| `npm run check` | Runs the code checks in [Testing](testing.md#testing), then everything `npm test` runs, and fails if any of them fail |
| `npm run check:quick` | The same, without the end-to-end and speed tests |
| `npm run format` | Fixes the formatting with Prettier and ruff |
| `npm run seed` | Resets the local file to the sample data, after asking |
| `npm run empty` | Empties the local file, after asking |

`npm run dev` can't depend on any npm package, because on the first run none are installed. So `scripts/dev.mjs` uses only what comes with Node:

1. Check that Node is version 24 or later and that uv is installed. If not, say which is missing and how to get it, then stop.
2. Run `npm install` if `node_modules` is missing, or if `package-lock.json` is more than 2 seconds newer than `node_modules/.package-lock.json`. Compare that file and not the folder, because the folder's date doesn't reliably change and a needless install would break offline starts. npm writes the two files less than a millisecond apart, hence the margin. If an install fails with `node_modules` already there, warn and carry on.
3. Run `uv sync --frozen` on every start, with no date check. With nothing to do it takes about a millisecond and reaches no network. uv fetches Python 3.12 if needed.
4. Start the backend, in local mode, and the frontend with concurrently, using `uv run --no-sync`, so nothing reaches for the network after the first run.
5. When both answer, print `Accountable is running at http://localhost:5173` and to keep the window open while using it. A 401 from the backend counts as an answer, because every route needs a sign-in.
6. Ctrl+C stops both servers on every platform.

If a port is taken, stop and say "Port 5173 is in use. Is Accountable already running?". Scripts run through Node, with no shell-specific syntax, so they behave the same on all three platforms. Windows can't run `npm.cmd` directly with Node's `spawn`, so every process starts through one helper in `scripts/setup.mjs`.

`npm run seed` and `npm run empty` run the same setup first, so they work before the first `npm run dev`. They accept `--yes` for tests. Without it, they ask, and if there's no one at the keyboard to answer, they stop without wiping anything. They keep the made-up teammates, so signing in still works afterwards.

`data/accountable.db` is the default database path, and the `ACCOUNTABLE_DB` setting overrides it for tests.

The large packages are listed in Vite's `optimizeDeps.include`, because finding a new package during a first visit makes Vite reload the page.

`docs/STATUS.md` is where the run instructions live, because `README.md` is the course's own guide. Written for someone non-technical, it covers installing Node and uv, running `npm run dev`, keeping the window open, stopping with Ctrl+C, the seed and empty commands, copying `data/accountable.db` as a backup, `npm start`, setting up Supabase and Render, and adding people.

## The built app

`scripts/start.mjs` has two halves, build and serve. `npm start` runs setup and then both. Render runs the build half when it deploys and the serve half when it starts, so the two can't drift apart.

- **Build:** builds the frontend into `frontend/dist/`, which git ignores, with the Supabase project's address and publishable key in it.
- **Serve:** starts the backend, which brings the database up to date, then serves the API and the built frontend from one address. If the database can't be reached or updated, it stops and says so.

On this computer it listens on 127.0.0.1, on port 8000. On Render it listens on 0.0.0.0, on the port Render gives it.

## Settings

| Setting | What it is |
|---|---|
| `DATABASE_URL` | The Supabase database's connection string, password included. Use the session pooler's, because on Supabase's free plan the direct connection needs IPv6. |
| `SUPABASE_URL` | The Supabase project's address |
| `SUPABASE_PUBLISHABLE_KEY` | The project's publishable key, which starts `sb_publishable_` |

- `npm start` reads them from `.env` in the project root, with Node's own reader. It's the only command that reads the file, and it takes them from nowhere else, so one left over in the terminal is ignored. On Render they're entered in Render's dashboard.
- If one is missing, `npm start` stops and names it. It also stops if `SUPABASE_PUBLISHABLE_KEY` doesn't start `sb_publishable_`, because the build puts that key in the page, where anyone can read a secret one. No command ever prints a value: `npm start` hides any that turns up in the build's or the backend's own output.
- `DATABASE_URL` works as Supabase gives it, with only the password to fill in. `db.py` picks the driver and requires encryption.
- The team's time zone, America/New_York, isn't one of these. It's one line in `backend/accountable/settings.py`, and the frontend gets it from the backend.

## Setting up Supabase

Done once, in Supabase's dashboard, before the first `npm start` or deploy:

1. Turn off **Allow new users to sign up**. [Security](security.md#sign-in) says why it matters.
2. Turn off the Data API.
3. Check that the project signs its tokens with a public-key signing key, not the older shared secret, which the backend refuses.
4. Copy the three settings.

The first start builds the tables and fills them with the sample data (M1). To clear it when the team is ready to use its own records, run this in Supabase's SQL editor. It removes every organization, contact, deal and activity, and can't be undone:

```sql
truncate accountable.organizations, accountable.contacts, accountable.deals,
  accountable.activities, accountable.stage_changes;
```

It keeps `people`. The sample data doesn't come back at the next start, because the database isn't new.

Supabase pauses a free project after about a week with little activity. Accountable can't be used until someone restores the project in the dashboard.

## Adding and removing people

People are managed in Supabase's dashboard, under Authentication:

- **Add:** create the user with their email and a password, with the email already confirmed, and give them the password.
- **Name:** set their display name when adding them, or afterwards with one line in the SQL editor: `update auth.users set raw_user_meta_data = raw_user_meta_data || '{"display_name": "Dana Brooks"}' where email = 'dana@accountable.example';`. A new name shows up the next time their sign-in is refreshed, within an hour, or straight away if they sign out and in.
- **Remove:** delete the user. They lose access within an hour, and their name stays on what they added (U13).

## Deploying to Render

`render.yaml` describes one web service on the free plan, using Render's Python runtime, which also has Node for the build. It sets the full Python 3.12 and Node 26 versions, because Render's default Python is newer than the project allows. It marks the three settings `sync: false`, so Render asks for their values and the file never holds them.

- A push to `main` deploys by itself, but only once every CI check on it passes. If one fails, or none ran, such as after a commit with `[skip ci]` in its message, the old version stays. CI leaves out the end-to-end tests, so `npm run check` comes before the push.
- Render checks the service at `/`. The server only starts answering once the database is up to date, so a deploy whose migrations fail is cancelled and the old version carries on.
- Migrations run as the app starts, because the free plan has no separate step for them.
- During a deploy, the old version and the new one can run side by side for a short time, on a database the new one has already changed. So a migration must leave the old version working: add first, and remove in a later change.
- Nothing is kept on the server itself. Render's free plan clears its disk at every restart.
- The service should be in the region nearest the Supabase project, because every page makes several trips to the database.
