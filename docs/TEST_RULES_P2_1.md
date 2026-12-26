# FULLSCALE City Siege P2.1 test rules

FULLSCALE is a two-player, same-device strategy game. West and East privately program cards, reveal paired Actions, and automatically activate surviving Troops. Destroy all three opposing Cities to win. These rules specify P2.1. Confirmed FULLSCALE mechanics and retained prototype conventions are identified below.

## Board and pieces

The playable grid is six columns by eight rows. Coordinates are one-based. World North decreases x, South increases x, West decreases y and East increases y. West moves forward toward increasing y and East toward decreasing y. Lane 1 uses x=1–2, Lane 2 x=3–4 and Lane 3 x=5–6. A Border separates lanes, a Barrier defines the snake within a lane, a Wall marks the end of the board, and a Boundary marks the outside North or South edge. West sees L1–L3 left to right, with East above and North to the left. East sees L3–L1 left to right, with West above and North to the right. The two views differ by a 180° rotation and share the same world coordinates, lane IDs and movement rules.

For the odd column a of each lane, West's Land route is the following, indexed 0–15. East traverses the same route in reverse.

```text
(a,1) (a+1,1) (a+1,2) (a,2) (a,3) (a+1,3) (a+1,4) (a,4)
(a,5) (a+1,5) (a+1,6) (a,6) (a,7) (a+1,7) (a+1,8) (a,8)
```

Each player owns three disconnected City slots, one per lane behind their home Wall. Each starts with a single City. Standing Troops occupy playable cells, at most one per cell. City and Infrastructure Assets occupy only the six slots. Infrastructure stacks above a City or the ruins of a City. Destroyed Assets go permanently Out of Commission (OOC).

## Cards and setup

Each player begins with exactly one copy of L1, L2, L3, END, Infantry Deploy, Command SOUTH, Draw Card and Oil Rig. Every physical card has a stable owner-specific ID. Each player has a seeded ten-card draw pile with three extra Infantry Deploys, two Patrol Boat Deploys, two Aircraft Deploys, two Command NORTHs and one extra Command SOUTH. There are no automatic draws, maximum hand size or reshuffles.

| Card | Type | Cost | Turn Wait | Effect |
| --- | --- | ---: | ---: | --- |
| L1, L2, L3 | Signal | 0 | — | Select the lane for following lane-dependent Actions. |
| END | Signal | 0 | — | Stop revealing the owner's stack. |
| Infantry Deploy | Deploy | 1 | 0 | Create level 1 Land Infantry with Power 2. |
| Patrol Boat Deploy | Deploy | 2 | 1 | Create level 1 Sea Patrol Boat with Power 2. |
| Aircraft Deploy | Deploy | 3 | 2 | Create level 1 Aircraft with Power 3. |
| Command NORTH | Command | 1 | 0 | Move the frontmost friendly Troop in the selected lane. |
| Command SOUTH | Command | 1 | 0 | Move or attack with the frontmost friendly Troop in the selected lane. |
| Draw Card | Instruction | 1 | 0 | Draw exactly one physical Action if available. |
| Oil Rig | Construct | 2 | 0 | Create one Oil Rig in the friendly slot of the selected lane. |

Signals stay available each turn and never consume a paid play or enter Staging. Paid Actions that resolve successfully enter Staging. An Action with Turn Wait (TW) n played on T returns at the start of T+n+1. At turn start, recover entries already at zero, then decrement positive counters. Deploy and Construct Actions are distinct from the Assets they create. The same reusable Action can create multiple independently identified Assets over a match. Destroyed Assets never return with their source Actions.

Draw Card immediately adds a card to its owner's hand, outside the committed stack. It is first programmable next turn. An empty pile still accepts and charges Draw Card for zero cards, then stages the Action. Oil Rig can be played on any friendly lane slot, including one whose City was destroyed. Oil Rigs stack without a cap.

## Turn and economy

1. Recover eligible Staged Actions. Set each player's Resources to their intact Cities plus active Oil Rigs. Each contributes one. A Rig built this turn contributes at the following production event and stops contributing after destruction.
2. Both players privately order every card currently in hand. A Signal applies to successive lane-dependent Actions until superseded. Draw Card works without a lane. END can be anywhere and conceals everything below it. The player may edit their own commitment on the concealed confirmation or handoff screen. Unlocking the next player locks the previous commitment. Beginning shared reveal locks both.
3. In each Order beat, scan each remaining program past any lane Signals until an Action or END is reached. Record the signals. Reveal the next actual Action from each side together. END does not take an Action beat. One player can keep playing after the other stops. Once both stop, freeze the automatic schedule.
4. Resolve paired automatic activations from front to back in the frozen order. After the last pair, expire unspent Resources and start the next turn, unless victory has already ended the match.

Commitment accepts any legal permutation even when its Actions cost more than the current Resources. The estimate counts costed Actions above END, including ones that might fail. Resolve affordability and target legality per Action on the shared pre-beat snapshot. Missing lanes, missing Command targets, off-board Commands and insufficient Resources fail for free and stay in hand. A later cheaper Action may succeed. Both players pay for accepted Actions. Independent instructions and construction apply before contact and City attacks that beat. An accepted movement or deployment can be blocked or destroyed without a refund. There are no automatic turn-number grants, carryover, or Simple Counter effects.

## Orders and geometry

Deploy sets the token at index 1 of the chosen lane on its owner route. Index 0 is a visual entry point. Deployment contact is at the index-1 cell. If an accepted deployment is blocked without destruction, its card is still staged and the token never occupies the board. Surviving newly deployed Troops are eligible for automatic activation that turn.

Command selects the friendly Troop of greatest owner-route progress in the selected lane, regardless of type. Land SOUTH advances one index, Land NORTH retreats one index. Sea NORTH and SOUTH change x by −1 and +1, respectively. Air NORTH and SOUTH change x by −2 and +2. Sea and Air Commands preserve y, may cross a Border, and have contact only at the destination. Land NORTH off the home end and off-grid Sea or Air Commands fail. A Land SOUTH Command at either enemy terminal-row cell attacks in place once. A Land SOUTH Command arriving on that row can attack after surviving contact. Only a qualifying forward Land Command or a friendly Push that crosses into the enemy terminal row can produce an Order Phase City attack. Ordinary Deploy, lateral Commands, Instructions, Constructs, failed movement and passive presence do not grant Order attacks.

## Automatic activation and movement

Freeze each owner's Troop IDs when Resolution starts. Sort by decreasing owner-route progress, ascending lane, then ascending stable token ID. Pair the West and East Troops at each rank. Each eligible ID activates at most once. Destroyed Troops are skipped. Displaced Troops act from their actual current location at their scheduled rank.

- Land advances up to two positions along its owner route, stopping at the first position on the enemy terminal row.
- Sea shifts one cell North, or one cell South from x=1, then advances up to two forward rows. It may change lanes.
- Air — One atomic flight has two legs for both players. First move one row toward the opponent and two cells North. Then move one more row toward the opponent and two cells South. At the North boundary, shorten both lateral shifts equally to stay on the board. From one row away, land on the terminal row at the original x. If already there, attack once in place. The first leg’s endpoint and the landing cell define the two legs. Only the landing cell can make contact. West flies (4,3) → (2,4) → (4,5). East flies (4,6) → (2,5) → (4,4). The midpoint is a waypoint within the same activation.

The terminal row is y=8 for West and y=1 for East. Both cells of each lane on that row qualify for every Troop type. Starting on the terminal row ends the activation with one stationary City-stack attack. Reaching it by automatic motion stops at the legal destination, resolves contact, and gives one attack if the Troop survives. Excess forward motion is discarded. The route drawn on screen can include multiple transit cells. Only the endpoint and direct swaps interact with occupancy. Air returning to original x is part of reaching its atomic endpoint.

## Simultaneous contact and Push

Use one starting board snapshot for each Order beat or automatic pair.

1. Opposing movers to the same destination or directly swapping origins Clash. Compare printed Power. Higher Power survives. Equal Power destroys both. If a third occupant was at a shared destination, the Clash survivor still resolves contact with it.
2. A surviving mover contacting a stationary enemy produces Surprise. Compare attacker Power +1 to defender Power. A greater effective Power destroys the defender, equal destroys both, and lower destroys the attacker. Printed and stored Power does not change. For printed attacker/defender Power, 3/2 and 2/2 favor the attacker, 1/2 and 2/3 destroy both, and 1/3 favors the defender.
3. An arriving mover contacting a friendly occupant tries to Push it one step forward along that occupant's own snake, recursively. Resolve a successful chain farthest first. An enemy, a reserved destination or the end of the snake can block a chain. Push never crosses a lane Border. If the chain fails, the original mover remains in place, or the blocked deployment has no placement. An opposing mover vacating its origin is not a stationary defender. If it cannot vacate, its retained origin blocks a dependent arrival. Try the paired placements first. If the pair cannot fit, accept a single placement only if exactly one can succeed independently. Equally viable conflicting Push placements both block.
4. Commit positions. Send destroyed combatants to OOC. A pushed Troop crossing into its enemy terminal row may attack as part of the event. A Push entirely within the terminal row does not grant an attack. Deduplicate attacks within the event by attacking Troop. A Push attack and a later separate scheduled activation may each attack.

## City attacks and victory

An eligible surviving attacker targets the opposing slot in its final lane. An attack destroys exactly one exposed layer, selecting the topmost Rig first and the underlying City only when exposed. Attacks against an empty slot produce an empty attack event without damage. Attackers remain on the board after ordinary attacks. Destroyed City and Infrastructure tokens go to OOC. Each destroyed City reduces the defender's intact-City count and cannot be revived.

If only one side loses its last City, the other wins immediately. If opposing attacks in the same simultaneous event target both exposed final Cities, use the pre-attack snapshot. Cancel both City losses and destroy their attackers into OOC. Both Cities survive. Play continues with no winner or draw. A shielded slot or attacks in different events do not qualify. For rare larger groups, first apply mutual final defense to all participants targeting those exposed last Cities. Plan the remaining hits in stable token order within each stack. If successive hits would eliminate both Cities that event, apply the Infrastructure hits and defer hits on last Cities that were shielded in the pre-attack snapshot. An initially exposed final City can still fall and decide the match. The final design for larger attack groups remains open.

## Presentation, preservation and replay

The engine is deterministic from the rules version, seed, initial conditions and committed program stream. The program estimate, previews and activation schedule use engine rules. Preview contact assumes no future interference. The board, arrows and compass present world coordinates for the viewing perspective. Shared screens show revealed information only. Historical playback reads earlier resolved states and never changes the live match.

P2.1 stores an active match and draft locally, returns to concealed handoff after refresh or backgrounding, and records matches with version-specific metadata and a deterministic event stream. Match History can resume locally archived matches, show completed statistics, export files and import a compatible complete match as a read-only replay. Live and abandoned match exports disclose only public information. Full exports after victory contain private draw and order information. The normal game has no turn cap or forced draw.

## Rule status

**Confirmed and retained** mechanics include distinct Actions and Assets, permanent OOC, concealed order programming, lane Signals and END, printed Resource payment, simultaneous resolution, City and Rig production, one exposed City-stack layer per attack, and the simultaneous final-City exception.

**P2.1 release decisions** include removal of automatic draws, Draw Card and Oil Rig TW 0, intentional over-budget programs, Surprise +1 comparison, and terminal-row eligibility at both cells. The tiny seeded supply, Deploy entry, NORTH/SOUTH mapping, paired rank schedule, non-carrying production, depleted-pile payment, and atomic endpoint-only contact are retained prototype conventions.

**Open design questions** include eventual card balance and supply, final Command terminology, support for richer transit contact and attack grouping, additional production, repair and Counter effects. P2.1 playtesting does not establish final design answers.

## North–South wraparound (BRD-015, December 25, 2026)

BRD-015 describes a separate design change. P2.2.1 uses bounded movement as specified above.

North and South connect L1 and L3 for all legal lateral movement, including Commands and automatic moves. South from x=6 enters x=1. North from x=1 enters x=6. Each crossing costs one movement step and preserves y. Complete the full lateral distance and apply forward movement normally. Resolve contact at the wrapped endpoint and use its lane for any eligible attack. Crossing alone causes no failure, destruction or extra attack. East and West City Walls never wrap. Land and Push retain their snake routes.

For a horizontal displacement dx, use `x′ = 1 + mod(x − 1 + dx, 6)` with nonnegative modulo. Apply it to each leg. The active Signal stays unchanged.

**Acceptance examples**

- Sea Command SOUTH from (6,4) lands at (1,4). NORTH from (1,4) lands at (6,4).
- Air Command SOUTH from (6,4) lands at (2,4). NORTH from (1,4) lands at (5,4).
- West Sea from (1,6) auto-moves to (6,8). If it survives contact, it attacks L3 once.
- West Air flies (1,3) → (5,4) → (1,5). East Air flies (2,6) → (6,5) → (2,4). Check the midpoint even when the final column is unchanged.
