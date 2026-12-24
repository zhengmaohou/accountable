# Sign-in and people

Part of the [Accountable spec](../spec.md). Its index says which file holds each requirement code, such as S1.

## Signing in and out

- **U1.** Signed out, every address shows the sign-in screen and nothing else, including an unknown address. Signing in then shows the page at that address.
- **U2.** People sign in with an email and password, which Supabase Auth checks. If they don't match, the screen says so and keeps the email. If Supabase can't be reached, it says that instead.
- **U3.** Someone stays signed in on that browser through a refresh and a restart, until they sign out.
- **U4.** Sign out is in the [user menu](shell.md#user-menu). It signs out this browser, in all its tabs, and leaves the person's other devices signed in. Everything the page had read is forgotten. The saved sign-in is removed at once, even with no connection, and a change still being saved can't bring old data back.
- **U5.** If Supabase or the backend stops accepting a sign-in, the app returns to the sign-in screen and says to sign in again. Anything typed but not saved is lost.
- **U6.** There's no sign-up page, and no way to change or reset a password in the app. [Adding people](running.md#adding-and-removing-people) happens in Supabase's dashboard.
- **U7.** Everyone who can sign in can see, change and delete everything. There are no roles.

## People

- **U8.** A person's name is the display name on their Supabase profile. Without one, their email shows instead, wherever a name would.
- **U9.** Initials are the first letters of the first and last words of the name, such as DB for Dana Brooks. A one-word name gives one letter, and so does an email. They're always capitals.
- **U10.** Each organization, contact, deal and activity records who added it and who last changed it. The backend takes both from the sign-in, never from the request.
- **U11.** Every record page shows who added the record and when, and every activity on a timeline shows who added it. Who last changed a record is stored but isn't on screen.
- **U12.** These count as changing a record: saving its form, moving a deal to another stage, ticking or unticking a follow-up, and winning a deal, which also changes the main contact it makes a customer. Moving a card within its column doesn't, and neither does losing a link because another record was deleted.
- **U13.** Someone who's been removed from Supabase keeps their name on the records they added.
- **U14.** Records added before Accountable had sign-in show "Not recorded".

## Made-up teammates

- **U15.** `npm run dev` and the tests use three made-up teammates in place of Supabase: Dana Brooks, Theo Grant and Mei Sato. The sign-in screen lists them, and choosing one signs in, with no password and no internet connection.
- **U16.** Nobody can sign in as a made-up teammate with `npm start` or on Render. They appear there only as the people who added the sample data (M7).

## Screens

### Sign-in

One panel, 400px wide, in the middle of the page background, with no top bar. It holds the Accountable wordmark, the title "Sign in", Email and Password fields, and a Sign in button in Sea Green with Midnight text. An error sits under the fields in the Raspberry text color. The button can't be pressed twice while a sign-in is on its way.

With the made-up teammates, the same panel holds a button for each one, showing their initials and name, under "Choose a teammate. They're made up, and this copy keeps its data on this computer."

The screen uses the theme saved in this browser. The theme can only be changed once signed in.

## Data model

**people**

| Column | Type | Notes |
|---|---|---|
| id | text | the person's id in Supabase, or a fixed one for a made-up teammate |
| email | text | required |
| name | text | the display name, blank if there isn't one |

`people` belongs to every business area, so it sits outside `crm/`. The backend adds a person's row on their first request and updates it when a later sign-in carries a new name or email. This table is why a name can be shown for someone who isn't signed in, and why the same queries work on SQLite and Postgres. Rows are never deleted.

`organizations`, `contacts`, `deals` and `activities` each have two more columns:

| Column | Type | Notes |
|---|---|---|
| created_by | foreign key to people | who added it. Blank only for records from before sign-in. |
| updated_by | foreign key to people | who last changed it. The same as `created_by` until someone does. |

`stage_changes` has neither, so a "Moved from Proposal to Negotiation" entry doesn't say who moved the deal.

## Backend

- **Every route under `/api` needs a sign-in.** `main.py` adds the check to all the routers at once, so a new route can't be left out. Without a sign-in, the reply is 401. The one exception is a body that isn't JSON at all, which is refused first with a 415 or a 422, because FastAPI reads the body before it runs any check. Those replies give nothing away.
- **Checking a sign-in:** the browser sends Supabase's access token in the `Authorization` header. `sign_in.py` checks the token itself, on every request, against the project's public signing keys. The checks are listed in [Security](security.md#sign-in). It fetches the keys from the project and keeps them for 10 minutes, as long as Supabase's own cache does, so most requests need no call to Supabase Auth. If the keys can't be fetched, the reply is 503, not 401, so a short Supabase outage shows "Couldn't load this" instead of signing everyone out.
- **Local mode:** `ACCOUNTABLE_LOCAL=1` makes the backend use the SQLite file and accept only the made-up teammates. `scripts/dev.mjs` and the test scripts set it. Without it, the backend needs all three Supabase settings and won't start if one is missing, naming the one it needs.
- **The person in a route:** routes ask for the signed-in person the way they ask for today, so tests can choose one.

## Frontend

- **`lib/signIn.ts` is the only file that talks to Supabase.** It uses `@supabase/supabase-js` for signing in, keeping the sign-in fresh and signing out, and for nothing else. Data always comes from the backend. `lib/api.ts` adds the token to every request.
- **Settings:** the project's address and publishable key are built into the frontend by `npm start` and by Render's build. They aren't served by a route, because every route needs a sign-in.
- **Made-up teammates:** only Vite's dev server includes them. The built app has no code for signing in as them.
- **While it's checking:** a refresh shows the plain page background until the saved sign-in has been read, so the sign-in screen never flashes up for someone who's signed in. If the saved token has run out and Supabase can't be reached, that takes up to 5 seconds, and then the app opens with N5's message. Once the connection is back it can take a minute to carry on, because `supabase-js` waits before it tries again. A refresh does it straight away.
- **Signed out in another tab:** the other tabs say "You've been signed out. Sign in again.", as they do for a refused sign-in, because Supabase doesn't say which it was.
- **Too many attempts:** if Supabase refuses because there have been too many, the screen says it can't reach the sign-in service. It doesn't blame the password.
