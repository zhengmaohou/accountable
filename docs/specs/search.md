# Search

Part of the [Accountable spec](../spec.md). Its index says which file holds each requirement code, such as S1.

This is the search box in the top bar. The search box above each table is separate, and T2 covers it.

- **K1.** A search box in the top bar, on every screen, finds any organization, contact or deal by any part of its name, in any case.
- **K2.** Results update as you type, in a list under the box, grouped as Organizations, Contacts and Deals. A group with no matches is left out.
- **K3.** Each group shows up to five results, and its heading says when there are more, such as "5 of 12". Names that start with the search come first, then the rest, each in alphabetical order, with an accented letter beside the plain one.
- **K4.** A contact also shows its organization, and a deal shows its organization and stage, so records that share a name can be told apart.
- **K5.** Choosing a result opens the record, closes the list and clears the box. The up and down arrows move through the results, Enter opens one and Escape closes the list. Moving on with Tab or clicking elsewhere closes it too. Any of these before the results arrive stops the list from opening. What was typed stays, and a click in the box or the down arrow opens the list again.
- **K6.** If nothing matches, the list says so. If the search fails, the list says that instead, and never shows results for something typed earlier.
- **K7.** Spaces at either end are ignored, and every other character is looked for as typed, `%` and `_` included. Accents count, so "Tomas" doesn't find "Tomás". The results are the same on SQLite and Postgres.

## Screens

The box sits in the top bar after the five sections. It's 240px wide, in the page color with an 8px radius like other inputs, with a search icon and the placeholder "Search". The results open under it on the raised surface, 360px wide, rounded like cards with a soft shadow. Group headings are in muted ink. Names are in ink, with the organization in muted ink on the line below. A deal's stage is a stage chip. The highlighted result takes the page color.

## Backend rules

`GET /api/search?q=` reads the names from the three tables and matches them in Python, not in the database. SQLite ignores case only for unaccented letters and Postgres follows its own language settings, so a database match could find "TOMÁS" on one and miss it on the other. At the Q1 limits there are only a few thousand short rows to read.

The route lives in `crm/`, because it knows about contacts and deals. An empty search returns nothing. A search over 100 characters is a validation error, and the box takes no more than that.

## Frontend

The list is `cmdk` in a Radix Popover, as in the record pickers. The search goes out once typing pauses for 150ms, and an older reply can't replace a newer one. Results show only for exactly what's typed now, so the list closes with each change and opens again when the new results arrive. Nothing is kept from earlier searches. The first result starts out highlighted.
