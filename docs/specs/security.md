# Security

Part of the [Accountable spec](../spec.md). Its index says which file holds each requirement code, such as S1.

On Render, anyone can reach Accountable's address, so signing in is what protects the team's data. `npm run dev` has no passwords, so it relies on being reachable only from this computer.

## Sign-in

- Every route under `/api` refuses a request with no valid sign-in. The page itself loads for anyone, but holds no records, only the Supabase project's address and publishable key, which are meant to be public.
- The backend checks each token's signature against the project's public keys, that the project issued it for a signed-in user, that it hasn't run out, and that it isn't an anonymous sign-in. It accepts only public-key signatures (ES256 or RS256), so a token can't choose a weaker check.
- The person comes from the token's user id, never from the rest of the request. Names are for display only, because people can change their own display name through Supabase. Nothing is decided by a name or an email.
- **New sign-ups must be turned off in Supabase.** The publishable key is in the page, so with sign-ups on, anyone could make themselves an account, and the backend would accept it like any other. [Setting up Supabase](running.md#setting-up-supabase) covers this.
- A token lasts an hour unless the project's setting is changed. Someone who's been removed, or a token that's been copied, can keep working until it runs out, because the backend doesn't ask Supabase about each request.
- The browser keeps the sign-in in its local storage and sends it in a header, not a cookie, so another website can't make requests as the person signed in. The app loads no scripts from anywhere else that could read it.
- Supabase limits repeated sign-in attempts.

## Made-up teammates

- They work only in local mode, which `npm run dev` and the tests turn on (see [Sign-in](sign-in.md#backend)). Local mode never connects to Supabase, even with the settings in place, so it can't open the team's data.
- The backend won't start in local mode on Render, which it can tell from the `RENDER` variable Render sets.

## The team's data

- Only the backend connects to the database. `DATABASE_URL` holds its password, so it stays in `.env` and in Render's settings, and never reaches the browser, a log or an error message. The connection is always encrypted.
- Supabase can also serve tables over the web by itself, through its Data API, to anyone with the publishable key. Accountable doesn't use that. Its tables live in a schema of their own, `accountable`, which the Data API doesn't cover unless someone adds it, and setup turns the Data API off as well.
- Every table on Supabase, Alembic's own included, has row-level security on and no policies. Supabase's public roles have no access to the tables anyway. If someone gave them some by mistake, they would still see no rows and couldn't add any. The backend isn't held back, because it connects as the role that owns the tables. A new table needs its own migration step for this, and a test fails without it.
- `.gitignore` keeps `.env` and the local database file out of git, and `render.yaml` names the settings without their values.

## Requests

These hold everywhere, on Render and on this computer:

- No cross-origin access is allowed, so other websites in the same browser can't read replies.
- The backend's trusted host check accepts only the service's own `onrender.com` name on Render, and only `localhost` and `127.0.0.1` anywhere else.
- The API accepts only JSON request bodies.
- Website links must be `http` or `https`, so a saved value can't run a script when clicked.
- The backend serves the built frontend from a list of the files that were there when it started. An address is looked up in the list and never turned into a path, so it can't reach another file or, on Windows, another computer. Any other address outside `/api` gets the page itself, which shows the right screen or N4's message. An unknown address under `/api` never gets the page.

## On this computer

- With `npm run dev`, the backend and Vite listen on the local machine only, and so does the backend with `npm start`.
- Vite refuses any address whose path has a backslash or two slashes in a row, encoded or not. On Windows such a path can name another computer, and Vite would connect to it just to look for the file, so any web page could have set that off. The part after the `?` isn't checked, so a search for a web address still works.
- Vite is the address the browser uses with `npm run dev`, and it sits in front of the backend. Its CORS support is off, since by default it trusts pages on other local ports, and it serves only `frontend/`, `shared/` and the packages, since by default it serves the whole repo, database included.
