# Deals

Part of the [Accountable spec](../spec.md). Its index says which file holds each requirement code, such as S1.

## Stage changes

- **S1.** These rules apply however a stage changes: on the board, in the deal form, or anywhere else.

| Move | Probability | Close date | Main contact | Timeline |
|---|---|---|---|---|
| To an open stage | The new stage's usual one | Unchanged | Unchanged | New entry |
| To Won | 100% | Today | Status becomes Customer | New entry |
| To Lost | 0% | Today | Unchanged | New entry |
| From Won or Lost to an open stage | The new stage's usual one | Unchanged | Unchanged, stays a Customer if they were one | New entry |

- **S2.** The entry reads "Moved from Proposal to Negotiation". It appears on the deal's timeline, on its main contact's timeline, on its organization's timeline and in the dashboard's recent activity.
- **S3.** Moving a card within its own column changes nothing but its place, and adds no entry.
- **S4.** A probability set by hand stays until the stage changes.
- **S5.** A won deal with a blank main contact is still won. There's just no contact to update.
- **S6.** A contact's status can be edited by hand at any time. Apart from that, only a move to Won changes it, and nothing changes it back. Moving a deal to Qualified doesn't make its contact Qualified: they share a word and nothing else.
- **S7.** A reopened deal keeps its close date, so it shows as late from the next day until someone sets a new date.
- **S8.** A deal added straight into Won counts as a win, so its main contact becomes a customer. It gets no stage-change entry, because nothing moved.
- **S9.** A deal whose stage changes anywhere but the board goes to the top of its new column. A new deal goes to the top of its column too.

## Data model

**deals**, which also has `created_by` and `updated_by`, described in [sign-in.md](sign-in.md#data-model)

| Column | Type | Notes |
|---|---|---|
| name | text | required |
| organization_id | foreign key | set to blank when the organization is deleted |
| main_contact_id | foreign key | set to blank when the contact is deleted |
| stage | text | one of the six stages |
| value | integer | whole US dollars, from 0 to 1 trillion |
| probability | integer | 0 to 100 |
| close_date | date | expected if open, actual if closed |
| position | integer | place in its column, lowest at the top |

**stage_changes**

| Column | Type | Notes |
|---|---|---|
| deal_id | foreign key | deleted with the deal |
| from_stage, to_stage | text | |
| changed_at | datetime | stored in UTC |

Stage changes get their own table because they aren't activities: they have no type or description, can't be edited, and give the funnel its history.

- **Probabilities:** the six usual probabilities live in one place in the backend. The frontend reads them from `GET /api/meta`.

## Backend rules

`rules.py` holds one function that applies a stage change, used by both the deal update and the move. It runs in one transaction, so a failure leaves nothing half done:

1. Add the `stage_changes` row.
2. Set the probability to the new stage's usual one, unless this request gave one.
3. On Won or Lost, set the close date to today, unless this request gave one.
4. On Won, set the main contact's status to customer, if there is a main contact.
5. Put the deal at the top of the new column, unless this request gave a place.
6. Record the signed-in person as the last to change the deal, and the contact too if step 4 changed it.

The function takes today's date and the person as arguments, so tests can fix them. Today is the date in the team's time zone, not the server's, because Render's servers may be set to UTC.

Adding a deal at Won uses step 4 and writes no `stage_changes` row. Moving a card renumbers the target column in the same transaction. With a few hundred rows at most, this is simple and quick enough, and no fractional position scheme is needed.
