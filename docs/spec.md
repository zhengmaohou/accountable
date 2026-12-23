# Spec: Accountable

The spec describes Accountable as it is today. This file is the summary: the problem it solves, what it is, the terms every area uses, and an [index](#index) of the files in `docs/specs/`, which hold the detail for each area. A change edits the files it affects on its branch, so that once the change is merged, the spec describes the product with that change in it. Each change's own intent and plan are in `docs/changes/<branch name>/`.

The look is set by [Visual design](specs/design.md) and the [design reference](specs/design.md#design-reference), `docs/mockups/4-chosen-design.html`. The stack is in `docs/TECH_STACK.md`.

## Problem

A small business keeps track of its customers and sales in spreadsheets, inboxes and people's heads. Nobody can see at a glance which companies we deal with, who our contacts are, what's in the sales pipeline, what happened last with a customer or what needs doing next.

## What Accountable is

Accountable is a business management system: a sales CRM that will grow into a full Business OS, including ERP. Today it's a complete sales CRM that a small team shares on the web: a private Salesforce that does the everyday CRM essentials really well. It should feel sharp, modern and professional, and be a pleasure to use.

**Who uses it:** a small sales team, every day, with their own real data. Everyone signs in and works on the same organizations, contacts and deals, and each record shows who added it. They start from the sample data to look around, then clear it and type in their own records.

**Where it runs:** the team's copy runs on Render, with its data and sign-in on Supabase. Whoever works on Accountable itself runs a separate copy on their own computer with `npm run dev`. It has its own data and made-up teammates to sign in as, and needs no internet connection. [Running Accountable](specs/running.md) compares the two.

**Five sections:**

| Section | What it's for |
|---|---|
| Dashboard | The landing page: how sales are going at a glance, and what needs doing next |
| Organizations | The companies we do business with, each with its contacts, its deals and a combined timeline |
| Contacts | The people we deal with, including leads and customers, each with a timeline |
| Deals | The potential sales, each with its stage, value, close date and timeline |
| Pipeline | The deals as cards on a board, one column per stage, moved by dragging |

A search box in the top bar finds any organization, contact or deal by name, and a menu under your initials holds the theme and signing out.

**Four kinds of record:**

- **Organization:** a company we do business with. It has many contacts and many deals.
- **Contact:** a person we deal with, at an organization, with a status of lead, qualified or customer.
- **Deal:** a potential sale, with an organization and a main contact, moving through six stages.
- **Activity:** a note, call or email that happened, or needs to happen, with a contact or a deal, with an optional follow-up date.

**Not in Accountable yet:**

- Roles and permissions: everyone who signs in can do everything
- Signing up, changing or resetting a password, or signing in with Google or a magic link
- A full history of who did what. Each record keeps only who added it and who last changed it.
- Teammates' changes appearing live. They show after a refresh, a save or coming back to the window.
- A layout for phones
- AI features
- Email, calendar or phone integrations
- Currencies other than US dollars
- Reports beyond the dashboard
- Tags or custom fields
- Changing the pipeline stages
- Importing, exporting or backing up data
- Undo

## Terms

| Term | Meaning |
|---|---|
| Today | The date in the team's time zone, America/New_York. It's the same for everyone, wherever they or the server are. |
| Local mode | How the app runs with `npm run dev` and in the tests: the local SQLite file and the made-up teammates, with no Supabase |
| Made-up teammate | One of three invented people to sign in as in local mode. They also appear as the people who added the sample data. |
| Added by | The person who was signed in when a record was added |
| Open deal | Stage is New, Qualified, Proposal or Negotiation |
| Closed deal | Stage is Won or Lost |
| Late deal | An open deal whose close date is before today. A deal due today isn't late. |
| Usual probability | The probability of close a deal takes when it moves to a stage, from the table below |
| Expected revenue | Value times probability, rounded to the nearest dollar for each deal, then added up. Halves round up, on both the backend and the frontend, using whole-number arithmetic. Open deals only. |
| Month won | The calendar month of a Won deal's close date |
| Lead | A contact with the Lead status. There's no separate list of leads. |
| Overdue follow-up | Not done, with a follow-up date before today |
| Upcoming follow-up | Not done, with a follow-up date of today or later |
| Blank link | A deal's organization or main contact, or a contact's organization, cleared by a delete. Shown as "None". |

| Stage | Usual probability |
|---|---|
| New | 5% |
| Qualified | 20% |
| Proposal | 40% |
| Negotiation | 70% |
| Won | 100% |
| Lost | 0% |

## Index

Read only the files your change touches. Requirements have codes, such as T1 or S1, and the last column says which file holds them.

**What it does, by product area:**

| File | What it covers | Codes |
|---|---|---|
| [sign-in.md](specs/sign-in.md) | Signing in and out, people's names and initials, who added and last changed each record, the made-up teammates | U |
| [shell.md](specs/shell.md) | The top bar, the user menu, addresses, missing pages, connection and read errors, light and dark mode | N, L |
| [search.md](specs/search.md) | The search box in the top bar | K |
| [records.md](specs/records.md) | Organizations and contacts, and what they share with deals: tables, forms, deleting and record pages | T, F, D, R |
| [deals.md](specs/deals.md) | Stage changes and what they do, and how deals are stored. A deal's table, form, delete and page are in records.md | S |
| [pipeline.md](specs/pipeline.md) | The board, its cards and dragging | P |
| [activities.md](specs/activities.md) | Notes, calls, emails, follow-ups and timelines | A |
| [dashboard.md](specs/dashboard.md) | The headline figures, charts, funnel, follow-ups and recent activity | H |
| [data.md](specs/data.md) | The sample data, the two databases, and the rules every table shares | M |
| [running.md](specs/running.md) | The commands, the first run, keeping, resetting and backing up data, the settings, setting up Supabase, adding people and deploying to Render | C |

**What every area shares:**

| File | What it covers | Codes |
|---|---|---|
| [architecture.md](specs/architecture.md) | How the app fits together, the file tree, layout rules, libraries, the API's routes and how the frontend handles data | |
| [design.md](specs/design.md) | Colors, type, shapes, charts, motion, wording and the design reference | |
| [security.md](specs/security.md) | What protects the team's data on the web, and the local copy on this computer | |
| [testing.md](specs/testing.md) | Speed and quality limits, the tests, code checks, hooks, subagents and CI | Q |
