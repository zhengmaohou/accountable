# Intent: sign-in, search and a user menu

## Problem

Accountable runs on one computer for one person. A team can't share it, nobody signs in, and there's no quick way to find a record.

## Proposed outcome

A small team shares one Accountable on the web. Everyone signs in and works on the same organizations, contacts and deals, and each record shows who added it. A search box in the top bar finds any organization, contact or deal. A menu under your initials holds the theme, light, dark or system, and signing out.

## Constraints

- The team's data lives in Postgres on Supabase, still through SQLAlchemy Core. The tests keep their own SQLite databases.
- `npm run dev` uses the local SQLite file, with the sample data and a few made-up teammates to sign in as. It uses no Supabase and no internet connection.
- A new `npm start` runs the built app the way Render does, against Supabase. The made-up teammates can't sign in there or on Render.
- `npm run seed` and `npm run empty` only ever touch the local file, never Supabase.
- Sign-in uses Supabase Auth with an email and password. The browser holds only the publishable key. The backend checks the token on every request and takes the user from it, never from the request.
- There's no sign-up page. People are added in Supabase's dashboard.
- A person's name is the display name on their Supabase profile, set when they're added or with one line of SQL. Without one, their email shows instead. Initials come from the name, or from the email's first letter.
- The Supabase settings live in .env as DATABASE_URL, SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY.
- Each organization, contact, deal and activity records who added it and who last changed it.
- The end-to-end tests and ui-check sign in without anyone's real password and never touch Supabase. CI needs no secrets.
- Search ignores case and works the same on SQLite and Postgres.
- The theme moves from the dark mode button into the menu. System follows the device's setting.
- Today is the date in one team time zone, America/New_York, kept in one setting. It's the same for everyone, wherever they or the server are.
- On Render and with `npm start`, Accountable now needs an internet connection, for Supabase. `npm run dev` and the tests still run without one.
- The app deploys to Render's free plan as one web service: FastAPI serves the built frontend and the API, migrations run when it starts, and it answers at its onrender.com address. A render.yaml describes it, with the Supabase settings entered in Render, not written in the file.
- Every unit test, old and new, runs in under a second on this computer, because CI runs on a much slower machine.
- No new dependencies unless the plan makes the case for one.

## Not in this change

- Roles and permissions: everyone can do everything.
- Moving the data in the local SQLite file to Supabase. Supabase starts with the sample data.
- Signing in with Google, magic links or a password reset.

## Success criteria

1. npm run check passes and never touches Supabase, with or without the settings in .env.
2. Signed out, every page shows the sign-in screen and every API route refuses. Signed in, everything works as before.
3. Every record and activity shows who added it.
4. Search finds an organization, a contact and a deal by part of a name, in any case.
5. The menu's theme choice is remembered, and System follows the device's setting.
6. `npm start` runs the built app on this computer the way Render runs it, signed in against Supabase.
7. `npm run dev` works with no settings in .env and no internet connection, signed in as a made-up teammate.
8. Late deals, close dates and the dashboard's months follow the team's time zone, even on a server set to UTC.
