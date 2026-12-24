This project will use the following high level technical stack:

1. Node.js 26, the current LTS (24 or later works) / TypeScript for the frontend, using React and Vite, in `frontend/`
2. Python 3.12 for the backend using uv, with FastAPI, in `backend/`, with `pyproject.toml` and `uv.lock` at the repo root

The frontend gets its data from the backend's JSON API. The backend keeps the data in a database, using SQLAlchemy Core with no raw SQL: a local SQLite file with `npm run dev` and in the tests, and Postgres on Supabase, through Psycopg 3, with `npm start` and on Render. It fills the database with the sample data when it's new. Alembic migrations update the tables when they change, so later features don't wipe real data, and they run by themselves when the backend starts.

Prefer popular, well-supported libraries to custom code, such as for the data tables, the charts and the drag-and-drop pipeline. Don't hand-roll what a mature library does well.

Supabase Auth provides sign-in, with `@supabase/supabase-js` in the browser and PyJWT checking each token in the backend. `npm run dev` and the tests use made-up teammates instead, with no Supabase and no internet connection.

The app is deployed to Render's free plan as one web service, described by `render.yaml`: FastAPI serves the built frontend and the API.

Commands are npm scripts in a `package.json` at the repo root, with `frontend/` as an npm workspace, so they work the same on Mac, Linux and Windows:

- `npm run dev` fetches whatever is missing on the first run, then starts the backend and the frontend together and prints the app's address
- `npm start` builds the app and runs it the way Render does, against Supabase, with the settings in `.env`
- `npm test` runs all the tests and fails if any test fails
- `npm run check` runs the formatting, lint, complexity, type and secrets checks and all the tests, and fails if any of them fail. `npm run check:quick` leaves out the end-to-end tests
- `npm run format` fixes the formatting
- A git pre-commit hook, through lefthook, formats the staged files, then runs the lint, type and secrets checks
- GitHub Actions runs gitleaks and then `npm run check:quick` on every push, to any branch
- `npm run seed` resets the local database to the sample data, after asking
- `npm run empty` empties the local database, after asking

`docs/STATUS.md` says how to run the app. `README.md` is the course's own guide, so leave it as it is.

Testing will cover:

1. Unit tests for the frontend, using Vitest
2. Unit tests for the backend, using pytest
3. End-to-end tests of the whole app in a browser, in `e2e/`, using Playwright Test (`@playwright/test`) with the installed Google Chrome. CI leaves them out. They start the app themselves, so `npm test` needs nothing else running.

The tests use a database of their own, so running them never changes your data, and they never reach Supabase.
