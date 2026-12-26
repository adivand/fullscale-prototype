# P2.1 implementation decisions

[Standalone rules](TEST_RULES_P2_1.md) · [Changelog](CHANGELOG_P2_1.md) · [AI playtest guide](AI_PLAY_GUIDE.md)

## Baseline and diagnoses

The starting checkout was P2.0 commit `53e648a`. Its 63 Vitest cases, TypeScript check, production build and nine Chromium mobile browser cases passed. Those tests continue running against the preserved P1 and P2.0 routes and engines.

| Finding | Cause and P2.1 behavior |
| --- | --- |
| Tab switch or backgrounding cleared the current draft. | P2.0 discarded the draft during visibility changes and persisted only seed and committed input. P2.1 writes the draft continuously and hides its UI on backgrounding. Unlocking restores its exact order. |
| Aircraft appeared to move an extra cell. | The seeded geometry already landed two rows forward under normal conditions. The prior trace could repeat the origin against the North Boundary or repeat the landed point near terminal. P2.1's trace omits zero-length steps and identifies the endpoint separately. Deployment is a separate entry and surviving new Aircraft still get their scheduled activation the same turn. The reported visual overshoot was not reproduced in the audited engine. |
| West Command SOUTH could report an off-board move. | A frontmost Sea Troop at x=6 or Air Troop at x=5 or x=6 has a legitimately off-board world-South destination. The same limits apply to East. Land SOUTH uses the owning route and attacks from either terminal cell. Failures now name the targeted Troop and both coordinates. |
| A reported Power-1 Land Troop survived attacking a Power-2 Patrol Boat. | The P2.0 registry prints Power 2 for Infantry and Patrol Boat. The board tokens formerly did not show Power. The deck has no Power-1 Land card, and the named observation could not be reproduced with a stock deck. P2.1 renders the token's stored Power and reports both printed powers in combat. An injected Power-1 Land attacker and Power-2 Patrol Boat now both go OOC. No base Power values changed. |
| Both Land cells at the far row did not act terminal. | P2.0 tested Land against snake index 15. P2.1 tests terminal rows for every type. Land stops at the first terminal cell. A Push across the row boundary may attack, and a normal Push within the terminal row still occupies only one new cell. |

## Engine and rules

- P2.1 has its own engine, with shared board geometry and the original engine and UI available at `p2.html`. P1 keeps its original entry point. Opening inventory keeps stable card IDs and the seeded remaining supply.
- Opposing movers evaluate contact from one snapshot. An origin is cleared for placement only when its mover is accepted or destroyed. The resolution checks both placements together and evaluates independent placements if they cannot coexist. If either could go alone but both cannot fit, both block. This addresses contention for a shared free cell at the end of otherwise legal Push chains.
- The multi-attacker case remains provisional. Hits are allocated to actual stack layers in same-slot token order. If multiple hits would otherwise destroy both final Cities and one or both were shielded at event start, defer only the hits on the initially shielded final Cities. Infrastructure still takes its hits. This keeps the exposed-last-City exception tied to the pre-attack snapshot and avoids awarding a victory through cross-owner iteration order.
- Direction arrows and numbered traces come from the engine route. The last cell is the contact destination. A preview is a projection from the displayed position and may differ after an opposing move or a previous scheduled event. The activation list uses frozen IDs and starting cells, with actual current cell highlighting.

## Save, playback and data

- P2.1 holds the active seed, commands, draft and undo authorization in `fullscale.p21.session`. It archives records in IndexedDB. P2.0 and P1 use their original keys. Reloading or returning to a tab requires a private unlock. A second tab synchronizes committed changes through the storage event.
- A saved command stream is authoritative. Replay frames checkpoint command and event counts. Navigation rebuilds the exact historical state under the recorded rules version. Full JSON includes initial state, checkpoints and events, and import regenerates and compares them. A live export uses only the public projection and reindexes public events so gaps do not disclose private event activity.
- Undo withdraws the latest sealed command before sharing can start. An undone commitment is excluded from match analytics. Completed files include private card and order information. Imported matches are read-only and never replace the active game during import.
- Duration is wall-clock time between match creation and recorded completion or archival. Completed unused Resources include expired turn budgets and funds left at victory. A successful paid Deploy is counted even if the placement is blocked or its Troop immediately dies. Combat kills credit the opposing Troop even if both die.
- Browser-local history depends on the browser's storage availability. There is no account sync. The save and file readers enforce encoded size limits. Preserve important completed games with a full JSON export.

## P2.2.1 compatibility

The original P2.1 and P2.2 sessions and exports both identify themselves as game version `P2.1`. They replay their existing commands with the original Aircraft trace. The first new advance records game version `P2.2.1` and the length of that legacy command prefix. Future commands use the corrected path. The rule family remains P2.1, and the local storage and history keys stay the same.

## Open design questions

The tested strategies are simple scripted policies. Unit balance, conservation versus spending, long-match policy, Card supply, lane or Command terminology and additional attack types remain design questions. The simulation uses a 36-turn safety limit; ordinary gameplay has no turn cap.

## Verification results

- 101 Vitest tests passed, including P1 and P2.0 acceptance, P2.1 engine and persistence regression cases, mirrored scenarios, machine-readable rules synchronization, and deterministic simulation playback.
- TypeScript and the GitHub Pages production build passed. All 19 executed browser cases passed on desktop Chromium and iPhone 14 portrait Chromium. The test flow covered browser-played victory, both-player commitment edits and lockouts, touch drag and scroll, restoration, final defense, all three export types and read-only import. Browser backgrounding was simulated. The Cloud workspace received HTTP 403 when downloading WebKit. GitHub CI runs the WebKit mobile profile. Its touch-gesture cases dispatch synthetic touch events because Playwright WebKit exposes taps without a multi-step native touch driver. Physical iPhone behavior remains unverified.
- In 120 seeded simulations, West won 50 and East won 69. Average duration was 11.97 turns. The single unfinished match was seed `1992887243`, infantry West against economy East, with one City remaining per side and its last City destruction on turn 15. It reached the 36-turn test limit.
- Across those matches the suite recorded 4,474 Land, 655 Sea and 380 Air deployments. It recorded 2,491 Land, 292 Sea and 173 Air losses. Generated Resources totaled 6,256 for West and 6,433 for East. There were zero engine exceptions, invariant violations, or deterministic replay mismatches.
- The economy and infantry policies won more often in this set than the aircraft and sea policies. The policies prioritize different acquisitions, and ownership affects which shuffle is used. Mirrored scenarios with matched inventories passed. This sample did not establish a side advantage or justify changing unit statistics.
