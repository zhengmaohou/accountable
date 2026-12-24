# Data

Part of the [Accountable spec](../spec.md). Its index says which file holds each requirement code, such as S1.

## Two databases

The same tables, queries and migrations work on both:

| | SQLite | Postgres |
|---|---|---|
| Where | `data/accountable.db`, on this computer | The team's Supabase project |
| Used by | `npm run dev`, `npm run seed`, `npm run empty` and the tests | `npm start` and Render |

[Local mode](sign-in.md#backend) decides which one, not the settings: in local mode the backend never reads `DATABASE_URL`. The seed and empty commands are always in local mode. Code that's only for one database is in `db.py`, or in the migration that needs it.

## Data model

Every table also has `id` and `created_at`, and all but `stage_changes` have `updated_at`.

The columns of `organizations` and `contacts` are in [records.md](records.md#data-model), `deals` and `stage_changes` in [deals.md](deals.md#data-model), `activities` in [activities.md](activities.md#data-model), and `people`, `created_by` and `updated_by` in [sign-in.md](sign-in.md#data-model).

Notes:

- **Links:** required links are enforced by the API, not the database, because deletes have to be able to blank them. The database columns allow blank.
- **New database:** on SQLite, a first start builds the database under a temporary name and renames it once the migrations and sample data are done, so an interrupted first start can't leave an empty database behind. On Postgres, the migrations and the sample data go in as one transaction, which does the same job. "New" there means no migration has ever run on it.
- **Ids:** never used twice, so an old address can't open a different record. SQLite would otherwise give the newest record's id to the next one after a delete. Every table with numbered ids gets `TABLE_OPTIONS` from `db.py`. Postgres never reuses one.
- **Large numbers:** ids and deal values are 64-bit on both. Postgres's ordinary whole number stops at about 2.1 billion, and a deal's value can go up to 1 trillion.
- **Foreign keys:** SQLite turns these off by default. They're turned on for each connection with `connection.setconfig(sqlite3.SQLITE_DBCONFIG_ENABLE_FKEY, True)` in a SQLAlchemy connect event. This keeps to the "no raw SQL" rule, and it has been checked on Python 3.12.
- **Migrations:** these run all in one transaction, on either database. On SQLite, foreign keys are off meanwhile. SQLite makes most table changes by rebuilding the table, and dropping the old table with foreign keys on would run its delete rules, blanking links and deleting activities. Steps only SQLite needs, such as the rebuild in `0002_ids_are_never_reused.py`, are skipped on Postgres, which refuses to drop a table that others link to. `0004_row_level_security.py` is the other way round: it's skipped on SQLite, which has no row-level security.
- **Postgres:** the tables, and Alembic's own, live in a schema called `accountable`, for the reason in [Security](security.md#the-teams-data). Connections are checked before they're used, because one left idle can be closed at the other end.
- **Indexes:** on every foreign key except `created_by` and `updated_by`, because people are never deleted and nothing looks records up by person. Also on `deals (stage, position)`, `activities (occurred_at)`, `activities (follow_up_date)` and `stage_changes (changed_at)`.
- **Times:** stored in UTC with no time zone, on both databases, so the API always sends times with a `Z`. Otherwise the browser would read a UTC time as local. Times show in each person's own time zone, and so does the date in "Added by Dana Brooks, Oct 31, 2026". Only [Today](../spec.md#terms) follows the team's.
- **Dates:** close dates and follow-up dates are plain dates. In the frontend, always read them with date-fns `parseISO`. `new Date("2026-10-31")` reads as UTC and shows the day before in US time zones.

## Backend rules

Every write takes one lock in `db.py`, because FastAPI runs requests on separate threads and renumbering reads a column before writing it, so two quick moves could otherwise undo each other. On Postgres the lock is in the database itself and lasts until the transaction ends, because more than one copy of the app can be writing: two during a deploy, and `npm start` on someone's computer. Migrations take the same lock, so two copies starting together can't both run them.

`npm run seed` and `npm run empty` delete rows inside a transaction and leave the file and tables in place. This is why they're safe while the app is running, and why an emptied database isn't treated as new.

## Sample data

- **M1.** A new database is filled with sample data, on Supabase as well as locally. "New" means the database was only just created, not that its tables are empty, so an emptied database stays empty after a restart.
- **M2.** Sample dates are worked out from the day of seeding, in the team's time zone, so a fresh copy always looks current. Running `npm run seed` later refreshes it.
- **M3.** The content is fictional, realistic and the same each time, in these rough amounts:

| Record | About | Must include |
|---|---|---|
| Organizations | 24 | At least 6 industries |
| Contacts | 75 | Every status, with the main contact of every won deal a Customer |
| Deals | 80 | 36 open across all four open stages, at least 5 of them late, and some closing in each of the next 3 months |
| | | 32 won and 12 lost across the past 12 months, with a win in every month and an upward trend |
| | | At least 2 wins dated this month, even on the 1st |
| Activities | 300 | All three types, at least 6 overdue follow-ups and at least 10 upcoming |

- **M4.** Every sample deal has a full stage history, so timelines and the funnel look right from the start.
- **M5.** Emails and websites use the reserved `.example` domain, so nothing points at a real company.
- **M6.** The sample Won and Lost columns start newest first.
- **M7.** The sample records are added by the three made-up teammates, some by each. On Supabase they're only names, and nobody can sign in as them.
