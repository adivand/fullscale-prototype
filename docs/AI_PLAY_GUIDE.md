# FULLSCALE P2.3 browser playtest guide

Open `/fullscale-prototype/`. The [test rules](TEST_RULES_P2_3.md) explain all mechanics, and the same server exposes `/fullscale-prototype/rules-p2-3.json`.

1. At the private handoff, select **I’m West** or **I’m East** when you control that side. Ask the human to take their side when playing against them. The board rotates with each unlock.
2. Open **Menu → Copy Game State**. Read the JSON in its accessible text box or from the clipboard. The snapshot identifies the active viewer, exact card IDs and order, Resources, world coordinates, Power, Cities and Rigs, public events, legal programming options and geometric forecasts.
3. Put the desired lane Signal before its Actions. Draw Card needs no Signal. Include exactly one of every available card instance ID. Put END after the Actions you want to attempt. Budget estimates do not guarantee an Action succeeds. The first player cannot edit after the second player unlocks. The second can edit until reveal begins.
4. To enter a full draft, open **Menu → AI Playtest Mode** and submit a JSON array or a comma- or whitespace-separated list of IDs. Select **Review draft**, check the displayed stack, then select **Commit orders**. You can also tap to select a card and use **Before END**, **Up** and **Down**.
5. In shared reveal, use **Reveal orders** or **Next beat** for a new beat and **Resolve rank** to move through paired activations. Use **Previous Beat** and **Latest** to inspect resolved events. Do not treat a projected move as certain when an opponent can interfere. Stop at the agreed testing goal or at victory.
6. Use **Menu → Match History** to open read-only replay, or export completed JSON, CSV and Markdown. The live JSON export is public and cannot be imported as a complete match.

The copied JSON excludes the opponent's hand, concealed stacks, future draw order and seed. Placement forecasts show current target legality and possible endpoint contact. Orders may change the board before a later Action resolves.

In P2.3, North and South edges connect. North from x=1 enters x=6 and South from x=6 enters x=1.
A Sea Command moves one x cell and an Air Command moves two. Sea moves North before advancing.
Aircraft go two North and then two South during a single activation, returning to their original x.
Target the intended destination lane for City forecasts. Use `geometry.lateralWrap` to distinguish
older saved matches. Forecasts include signed lateral legs and zero-based crossing indices into
`path`. Contact resolves only at the endpoint, including on a wrapped route. The x and y coordinate
system is the same when the board rotates.

| Control | Stable identifier |
| --- | --- |
| Lane Signals | `signal-lane-1`, `signal-lane-2`, `signal-lane-3` |
| END | `signal-end` |
| Draw Card and Oil Rig | `card-draw-instruction`, `card-construct-oil-rig` |
| Card instance | `data-card-id="WEST-A7"` or the matching value from the snapshot |
| Commit and undo | `commit-orders`, `edit-orders` |
| Board views | `view-board`, `view-split`, `view-orders` |
| Orders and spending | `orders-panel`, `orders-drag-handle`, `resource-estimate` |
| Playback | `resolution-controls`, `playback-next`, `playback-previous`, `playback-toggle` |
| Open drawers | `open-game-menu`, `open-event-history` |
| Order beat aliases | `reveal-next-beat`, `reveal-previous-beat` |
| Resolution | `resolve-next-activation` |
| Copy and export | `copy-game-state`, `export-match` |
| Board position and Troop | `cell-x3-y6`, `troop-WEST-A7-T1` |

For reproducible reports, record the match ID, turn, beat or rank, expected result and observed result. Share the completed JSON if a reviewer needs to replay the entire match.
