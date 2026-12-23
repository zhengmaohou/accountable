# Activities and timelines

Part of the [Accountable spec](../spec.md). Its index says which file holds each requirement code, such as S1.

- **A1.** Every contact page and deal page has a Log activity button. An activity relates to one contact or one deal, never both. Once logged, it can't move to another contact or deal, so the activity form has no picker for it.
- **A2.** Activities can be edited and deleted from any timeline they appear on. Stage-change entries can't be edited or deleted, and go only when their deal is deleted.
- **A3.** A follow-up can be ticked done on a timeline or on the dashboard, and unticked on a timeline. Once done, it leaves the dashboard but stays on its timeline, marked done.
- **A4.** Timelines show the newest first. Each entry shows its type, when it happened, its description, any follow-up, and a link to the contact or deal it belongs to. An activity also shows who added it, such as "Added by Dana Brooks". A stage change doesn't, because that isn't recorded.
- **A5.** Timelines show 50 entries at first, with a Show more button that reaches the end, however long the timeline is. If it fails, what's showing stays.
- **A6.** A deal's entries follow its main contact: changing the main contact moves them to the new contact's timeline.
- **A7.** Follow-ups belong to the whole team. Anyone can tick one done, whoever added it.

| Timeline on | Shows |
|---|---|
| Deal | Its activities and stage changes |
| Contact | Their activities, plus the activities and stage changes of deals where they're the main contact |
| Organization | Everything from its contacts and its deals, each entry once |

## Data model

**activities**, which also has `created_by` and `updated_by`, described in [sign-in.md](sign-in.md#data-model)

| Column | Type | Notes |
|---|---|---|
| type | text | `note`, `call` or `email` |
| contact_id | foreign key | deleted with the contact |
| deal_id | foreign key | deleted with the deal |
| description | text | required |
| occurred_at | datetime | stored in UTC |
| follow_up_date | date | optional |
| follow_up_done | boolean | false by default |

A check constraint makes sure exactly one of `contact_id` and `deal_id` is set.

## API

A timeline merges activities and stage changes in the backend, removes duplicates and sorts them newest first. Each entry says what it is, so the frontend can show the right controls: stage-change entries have no Edit or Delete.
