# Pipeline

Part of the [Accountable spec](../spec.md). Its index says which file holds each requirement code, such as S1.

- **P1.** One column per stage, in order: New, Qualified, Proposal, Negotiation, Won, Lost. Each column is headed by a solid block in its stage color.
- **P2.** Dragging a card to another column changes its stage, following S1. Dragging within a column changes its place. A card can be dropped anywhere and stays there after a refresh and a restart.
- **P3.** The board shows the total value and expected revenue of open deals. Each open column shows its deal count, total value and expected revenue. Won and Lost show their count and total value, because expected revenue would just repeat the value or show zero.
- **P4.** All figures change the moment a card lands, before the server replies. If the save fails, the card returns to where it was and a message says so. Every move gets its own message, even if another move has started or the board has been left. A teammate's moves show the next time the board is read, as set out in [Architecture](architecture.md#frontend).
- **P5.** A card shows the deal's name, organization, main contact, value, probability and close date. Clicking it opens the deal.
- **P6.** A late card stands out through a Late chip and a Raspberry tint across the whole card, pale in light mode and deep in dark mode.
- **P7.** Each column has an Add deal button that opens the form at that stage.
- **P8.** After a drop on Won or Lost, a message says what else changed, such as "Marked as Won. Close date set to today. Sam Carter is now a customer."
- **P9.** Cards can also be moved with the keyboard. Space picks a card up, the arrow keys move it within and across columns, and Space drops it. Enter opens the deal.
- **P10.** There's no undo. Dropping a card on Won replaces the expected close date and any hand-set probability, and makes the main contact a customer. Dragging it back restores none of these, which is why P8's message says exactly what changed.
- **P11.** Every deal stays on the board, so the Won and Lost columns only get longer and could reach hundreds of cards. Each column scrolls by itself.

## Screens

### Pipeline

```
Pipeline                      Open pipeline $1,240,000   Expected revenue $369,500

+-----------+ +-----------+ +-----------+ +-----------+ +-----------+ +-----------+
| New    11 | | Qualified | | Proposal  | | Negotiat. | | Won    32 | | Lost   12 |
| $310,000  | | $420,000  | | $290,000  | | $220,000  | | $494,500  | | $186,000  |
| Expected  | | Expected  | | Expected  | | Expected  | |           | |           |
| + Add deal| | + Add deal| | + Add deal| | + Add deal| | + Add deal| | + Add deal|
+-----------+ +-----------+ +-----------+ +-----------+ +-----------+ +-----------+
+-----------+ +-----------+
| $36,000   | | $36,000 Late   (late card: Raspberry tint)
| Deal name | | Deal name |
| Org       | | Org       |
| Contact   | | Contact   |
| 5%   Date | | 20%  Date |
+-----------+ +-----------+
```

Each column is headed by a solid block in its stage color, using the text color from the [stage table](design.md#stage-chip-and-chart-colors). The block holds the stage name and deal count, the total value, the expected revenue for open stages, and Add deal. It stays put while the cards below it scroll, and the page header stays put too.

Cards are in the panel color on the page background and lead with their value, so the money is the first thing read down a column. A dragged card lifts with a soft shadow, the only shadow on the board. Card text is cut off with an ellipsis if it doesn't fit, with the full text in the browser's own tooltip, because a component on each of 500 cards would slow dragging.

## Frontend

- **Board figures:** worked out in the browser from the deals list, so they change as a card lands. They use the same formula as the backend, with a unit test on each side using the same cases.
- **Dragging:** a 6px move starts a drag, so a click still opens the deal. Keyboard dragging comes from dnd-kit's keyboard sensor, set to pick up and drop on Space only, because by default Enter would pick up the card instead of opening the deal. Cards are memoized to stay smooth at 500 deals. Columns aren't virtualized, because that conflicts with dropping a card anywhere. Each column is a droppable, and the board has one draggable that's pointed at a card as it's picked up. While a card is dragged, the others slide apart around a faint slot showing where it will land, and the gap closes behind it. `@dnd-kit/sortable` isn't used: its per-card hooks re-render every card each time a drag crosses a card, which took 241ms at 500 deals. The longest task on this board is about 70ms to 180ms, slowest on the first drags after loading.
