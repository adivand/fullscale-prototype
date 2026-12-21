# FULLSCALE GAME — P2.0 TEST RULES

CITY SIEGE PROTOTYPE • Specification P2.0 • December 20, 2026

STATUS AND AUTHORITY. This is a NEW, self-contained, TEST-ONLY specification for implementing the second playable browser prototype. The master FULLSCALE GAME — Rules & Mechanics (v0.6.2) controls CONFIRMED design decisions; P1.0 Test Rules provide the prior prototype’s geometry and deterministic resolution foundations. Where master mechanics are OPEN, choices explicitly marked PROTOTYPE-ONLY below close gaps solely for P2.0 implementation. Do NOT overwrite the master document, docs/TEST_RULES.md (P1.0), or the existing P1.0 engine/tests without a reviewed migration. For the P2 workstream THIS document supersedes P1.0 behavior where the two conflict.

Canonical inputs: master https://docs.google.com/document/d/1A90VK0l-zmM-ZXHCgQpKNG_m1uqqRE1ZUMm6bjmJE4U/edit ; P1.0 https://docs.google.com/document/d/1jlDsXEQgh-dZcRKGmgITzTa0Ci4IPraLJoRrTjlrDvU/edit ; repository https://github.com/adivand/fullscale-prototype .

## 0. Summary and rule precedence

Two players (WEST, EAST) program concealed full hands; L1/L2/L3 Signals select the lane of subsequent Actions and END stops the owner’s plays. Non-Signal Actions cost Resources produced by intact Cities and Oil Rigs, then enter Staging. Deploy creates separate on-board Troop tokens; Construct creates Infrastructure. Each side defends three disconnected City spaces, each behind any Infrastructure stack. Troops attack a City stack from the terminal board row without entering that space. Destroying all three enemy Cities wins, except when simultaneous opposing Troops would destroy BOTH players’ last Cities: both attackers go OOC, Cities survive and play continues.

Priority order: (1) this P2 test specification for its prototype, (2) master v0.6.2 CONFIRMED mechanics, (3) P1 geometry/combat only when expressly retained here. A rule marked PROTOTYPE-ONLY is not a final game-design decision; document a different choice before implementing it. Never silently carry over old P1 breach scoring, R(t)=t, lane-wave semantics, LEFT/RIGHT Commands, or recovered destroyed Troop cards.

## 1. Coordinate system, board and City slots

P2-BRD-01 [P1 RETAINED]. Movement board has exactly 6 columns × 8 rows = 48 playable cells; x=1..6 increases right on screen, y=1..8 increases down. Fixed compass: NORTH=(−1,0), SOUTH=(+1,0), WEST=(0,−1), EAST=(0,+1). WEST moves forward toward increasing y; EAST toward decreasing y. Lane 1 uses x1–2, Lane 2 x3–4, Lane 3 x5–6. BORDER separates lanes at x=2|3 and 4|5; BARRIER is a one-cell snake-forming separator within a lane; WALL is the y=0 or y=8 terminal edge; BOUNDARY is the outer x=0 or x=6 edge.

P2-BRD-02 [P1 RETAINED]. For odd x=a∈{1,3,5}, WEST Land path indexed 0..15 is (a,1),(a+1,1),(a+1,2),(a,2),(a,3),(a+1,3),(a+1,4),(a,4),(a,5),(a+1,5),(a+1,6),(a,6),(a,7),(a+1,7),(a+1,8),(a,8). EAST path is the exact reverse. Terminal playable cell is path index 15: WEST (a,8), EAST (a,1). Auto Land moves along that route; Sea/Air may cross Borders under their own rules. Frontmost in a lane = greatest owner-specific route progress.

P2-BRD-03 [CONFIRMED]. External City spaces are DISCONNECTED from the movement grid: SIX slots, WEST-L1/WEST-L2/WEST-L3 and EAST-L1/EAST-L2/EAST-L3. Slot identifiers are (defendingOwner,lane), never regular (x,y) cells; the display may draw a slot beyond each corresponding Wall. Each slot initially contains that owner’s City at stack bottom. Infrastructure is stacked above it; a slot remains usable even when City is absent. Troops can attack slots but never occupy them or move into them. Only the defending owner may Construct there [PROTOTYPE-ONLY ownership restriction].

## 2. Card taxonomy and distinct zones

P2-CARD-01 [CONFIRMED]. ACTION types: Signal, Command, Deploy, Instruction, Construct. Signals (L1,L2,L3,END) are NOTE-ONLY, not successful plays, pay no Cost, enter no recovery zone, and remain available every new turn. Command moves only the furthest friendly Troop in the active lane. Deploy summons the matching type/level Troop Asset token. Instruction pays Resources for immediate effect. Construct summons the matching Infrastructure Asset to a selected City slot. Successfully played non-Signal Actions enter STAGING, never OOC merely for having been played.

P2-CARD-02 [CONFIRMED]. ASSET types: City, Infrastructure, Troop. Cities and Infrastructure stay in external City slots; Troops stay on the 48-cell board. A destroyed Asset/token enters OUT-OF-COMMISSION (OOC) and NEVER automatically recovers through Turn Wait. A deployed/constructed Asset is a separately identified token; the original Deploy/Construct ACTION card goes to Staging. A Troop is formerly called Military Asset/MA in P1 code; renaming must not confuse Action ownership with board-Asset identity.

P2-CARD-03 [CONFIRMED]. STAGING contains non-Signal Actions that successfully resolved and are waiting TW rounds to recover into hand. OOC contains destroyed Troop/Infrastructure/City tokens. Hand is available to program; Draw Pile is face-down; unrevealed cards below END remain in the owner's hand for later turns. No automatic return from OOC. Failed Actions remain in hand, cost 0 and do not enter Staging [PROTOTYPE-ONLY retained P1 failure rule].

P2-CARD-04 [PROTOTYPE-ONLY timing; consistent with P1]. A played Action on turn t with printed TW=0 returns at the START of t+1; TW=1 returns at the START of t+2; TW=2 at t+3. At turn start return Staging entries whose counter already equals 0, then decrement positive counters. Display TW and earliest return turn clearly. Signals never get staged.

## 3. Card registry, setup and draws

P2-SET-01 [CONFIRMED]. Each player starts with three Cities (one in each of that player's City slots), four Signals (L1,L2,L3,END), ONE Draw Card Instruction and ONE Oil Rig Construct Action. Draw Card: Cost 1, draw exactly one card, TW 1. Oil Rig Construct: Cost 2, TW 1, create an Oil Rig Infrastructure token that produces +1 Resource per turn. These two Actions must both be in the opening hand. Each intact City itself produces +1 Resource per turn.

P2-SET-02 [PROTOTYPE-ONLY placeholder supply]. For continuity with P1, each player also starts with one Infantry Deploy and one Command SOUTH Action. The remaining seeded draw supply consists of 3 additional Infantry Deploy, 2 Patrol Boat Deploy, 2 Aircraft Deploy, 2 Command NORTH and 1 additional Command SOUTH = 10 physical Actions. All costed Actions have permanent unique IDs. Registry: Infantry Deploy → Troop LAND level 1, Power 2, Cost 1, TW 0; Patrol Boat Deploy → Troop SEA level 1, Power 2, Cost 2, TW 1; Aircraft Deploy → Troop AIR level 1, Power 3, Cost 3, TW 2; Command NORTH/SOUTH → Cost 1, TW 0. No level-2 cards, Tanks, stat bonuses, repair, multi-hit or special cards in P2. Cards listed as starting inventory are NOT also duplicated in the remaining draw supply.

P2-SET-03 [PROTOTYPE-ONLY draws]. At turn 1, perform ONE automatic seeded draw from each player's remaining draw pile; at the start of later turns draw up to TWO, preserving P1's seeded RNG and depleted-pile behavior. The Draw Card Instruction's effect draws ONE additional card immediately upon successful play. Because an entire stack was committed before reveal, that newly drawn card enters its owner's hand but CANNOT be inserted into or played from the already committed stack; it becomes programmable on the following turn. Empty draw pile: successful Instruction still pays 1 and enters Staging but draws zero [PROTOTYPE-ONLY]. No automatic discard reshuffle; no maximum hand size in P2.

P2-SET-04 [PROTOTYPE-ONLY tokens]. Each successful Deploy/Construct generates a new stable Asset/token ID derived deterministically from its owner, source Action ID and activation sequence. Unlimited virtual tokens for repeated Action plays are permitted; OOC tokens are never silently recycled. Render all cards, assets, stacks, and owners with distinguishable names/symbols; maintain a registry entry for each created token.

## 4. Production-only Resource economy

P2-ECO-01 [CONFIRMED]. The old automatic Resource grant R(t)=t is ABOLISHED. An intact City produces exactly 1 Resource per turn. An active Oil Rig produces exactly 1 per turn, including if its City was previously destroyed. Production equals intactCities + activeOilRigs, plus only any future explicitly defined production effect. Oil Rigs and Cities produce zero after destruction; no troop production.

P2-ECO-02 [PROTOTYPE-ONLY timing]. At the start of each turn (AFTER Staging recovery/draw, BEFORE orders), snapshot the surviving Cities and Oil Rigs, then set that player's spendable Resources equal to that production. This is a non-carrying turn budget: unused Resources expire at cleanup. An Oil Rig constructed during a turn starts contributing at the NEXT turn's production event, not midturn. These timing and carryover choices are prototype decisions, not master-rule confirmations.

P2-ECO-03 [P1 RETAINED payment]. A valid, affordable non-Signal Action pays its Cost when the effect is accepted against the pre-beat state. A later collision or destruction does not refund a played Action. An invalid target, insufficient Resources, illegal construction slot, or impossible displacement causes PLAY_FAIL: cost 0 and keep the card in hand. Neither a Signal nor END consumes Resources or a costed play.

## 5. Hidden Order programming and actual-play beats

P2-TURN-01 [CONFIRMED]. ORDER phase: each player privately orders their ENTIRE available hand into a top-to-bottom list, including all four Signals, then commits. Unrevealed cards BELOW END do not play and stay hidden. Both players' committed stacks are immutable after commitment; require a private handoff screen between players. Use gameView projections that never leak the opponent's hand, unrevealed cards, draft or chosen lanes.

P2-TURN-02 [CONFIRMED / PROTOTYPE-ONLY pairing]. Signals do not count as a played card. On each owner's programming stream, consume/note zero or more successive L1/L2/L3 signals, updating activeLane; consume END as STOP. The NEXT non-Signal Action is that player's ACTUAL play for the current beat. Once each still-active owner has either reached an actual Action or END, reveal the two actual plays together (one if the other owner ended), validate against one pre-beat snapshot and resolve simultaneously. Then begin the next actual-play beat. Opponent may continue after the other reveals END. Any Signal processed in scanning must be logged in its actual relative order but never consumes a paired play beat on its own. If neither owner has an actual play remaining, end ORDER.

P2-TURN-03 [PROTOTYPE-ONLY active lane]. A player's most recently noted L1/L2/L3 selects the target lane for following Command, Deploy, and Construct Actions; no extra per-card lane override is permitted. An Instruction is a global effect and does not require an active lane [PROTOTYPE-ONLY]. Command/Deploy/Construct revealed before the first lane Signal fails for no active lane at zero cost. Construct targets the owner's City slot in that active lane; infrastructure always stacks on top. END may appear before unused Signals and those Signals simply stay unrevealed.

P2-TURN-04 [CONFIRMED exclusion]. Order Phase attacks on an external City-space stack are legal ONLY (a) when a friendly Push moves a Troop UP the lane into the opponent-facing terminal cell, or (b) when a LAND Troop is Commanded DOWN the lane toward that terminal cell and reaches it. Neither Sea/Air Command, Deploy, Instruction nor ordinary untriggered presence at terminal makes an Order Phase City attack. A successful Order Phase attack destroys at most the exposed top stationary layer; WIN-002 may override paired last-City hits.

P2-TURN-05 [PROTOTYPE-ONLY action timing]. Command, Deploy, Instruction and Construct effects are evaluated atomically in paired actual-play beats. Independent Instructions/Constructs may both apply. Commands and Deploys create movement/placement intents resolved under P2-COM. The paid original ACTION enters Staging after the beat whether its resulting Troop is destroyed or placement is blocked after acceptance. Failed Actions remain in hand. Newly drawn cards are not included in a committed order.

## 6. Commands and placement

P2-MOVE-01 [CONFIRMED]. Command targets ONLY the single frontmost friendly TROOP in the selected active lane, by greatest owner-route progress; the target is not a City, Infrastructure or a Deploy Action. A missing target fails without cost. Source Command Action is Staged after a legal play. Exactly two printed directions exist: NORTH and SOUTH, interpreted by Troop type.

P2-MOVE-02 [PROTOTYPE-ONLY mapping]. LAND Command SOUTH = advance +1 on its owner's 16-cell snake path toward the opponent's City ("down the lane"); LAND Command NORTH = retreat −1 index. This convention is independent of the world compass and works identically for WEST and EAST. A SOUTH Land move from index 14 to index 15 triggers one Order Phase City-stack attack; NORTH does not. A SOUTH Land Command targeting a Troop already at index 15 creates ONE attack with no displacement [PROTOTYPE-ONLY interpretation of command toward City]; a NORTH from index 0 fails. Mark this as a replaceable choice when the final North/South movement language is defined.

P2-MOVE-03 [PROTOTYPE-ONLY mapping]. SEA Command NORTH moves the selected Sea Troop x−1; SOUTH moves x+1. AIR Command NORTH jumps x−2; SOUTH jumps x+2, preserving its relative side in the neighboring lane. Both preserve y and must end on a valid board cell. They may cross Borders; Air ignores intermediate occupancy. Sea/Air Commands NEVER cause a City-space attack during ORDER even when their destination is terminal. A Command move outside the grid is invalid and free.

P2-MOVE-04 [P1 migration, PROTOTYPE-ONLY]. A successful Deploy creates its Troop token at path index 1 of the chosen active lane (WEST (a+1,1), EAST (a+1,8)); index 0 is visual-only, not a collision/contact cell. Deployment is a legal paid play even if a simultaneous Clash/Surprise kills the token or a later friendly Push cannot complete. A blocked deployment leaves no token on the board and the Deploy Action still enters Staging. Newly deployed Troops ARE eligible for Resolution auto-movement that turn. Deploy itself cannot attack a City slot in ORDER.

P2-MOVE-05 [PROTOTYPE-ONLY order collision]. Two accepted moves in a beat use one starting board snapshot. Combine competing placements with Clash, Surprise, friendly Push, and deterministic dependencies below. Do not process WEST sequentially before EAST. Successful paired Commands can move their own distinct Troops, including when their paths cross; only same destination and direct swaps are Clash candidates.

## 7. Resolution automatic movement

P2-AUTO-01 [CONFIRMED trigger; PROTOTYPE-ONLY scheduling]. After BOTH players reveal END, all eligible Troop tokens that began Resolution on the board may automatically activate exactly ONCE that turn; Signals no longer create P1 lane-activation waves. Freeze each player's eligible Troop IDs at Resolution start and sort by decreasing owner-route progress, then ascending lane number, then permanent token ID. For rank k, WEST and EAST submit one intent each simultaneously if present; resolve that pair, then go to rank k+1. A surviving Troop relocates using its position when its rank acts. A dead Troop is skipped; one displaced before acting still activates if alive. A freshly drawn card does not create a Troop. This schedule is PROTOTYPE-ONLY and should be easy to replace if later Signals regain an activation role.

P2-AUTO-02 [P1 RETAINED geometry]. LAND auto-advances TWO snake positions, clamped to index 15. SEA auto changes x to x−1 (or x=2 if starting x=1) and advances two y rows toward opponent, clamped to y=8 for WEST, y=1 for EAST. AIR performs an atomic north-first sweep up to three x cells, +1 forward y, returns the same x distance south, +1 forward y; final x equals origin x, final y advances two toward opponent clamped to the Wall. For Sea/Air, intermediate route points do not attack/collide; only final destination and direct swaps count. Land does not cross lane Borders/Barriers.

P2-AUTO-03 [CONFIRMED]. If the auto-move newly ARRIVES at the opponent-facing terminal playable row, resolve EXACTLY ONE attack against the external City-space stack for the lane in which it finishes, and stop its movement there. If it ALREADY BEGINS the automatic activation at the terminal row, do not leave that cell: resolve EXACTLY ONE repeat attack and end the move immediately. One activation never grants two attacks merely because an auto trace would overshoot. Do not remove the Troop for a normal attack; it remains on its terminal cell unless killed by combat or WIN-002.

P2-AUTO-04 [PROTOTYPE-ONLY edge behavior]. Terminal position for LAND is path index 15; terminal for SEA/AIR is y=8 for WEST and y=1 for EAST. A newly arriving Troop's terminal attack occurs AFTER it survives the simultaneous move/contact/Push placement event. If no City or Infrastructure exists in the defending slot, emit ATTACK_EMPTY and leave the Troop in place. Only one normal attack per originating movement/activation; one layer max per attack. A new lane reached by Sea/Air movement decides which City slot is attacked.

## 8. Troop contact, Push and simultaneous resolution

P2-COM-01 [P1 RETAINED]. One Troop per ordinary board cell after each resolved event; City spaces are separate stacks. CLASH: opposing moving Troops simultaneously want the same destination or directly swap origins; higher Power survives, equal Power destroys both into OOC. SURPRISE: moving Troop attacks a truly stationary opposing Troop; moving Power >= defender Power wins and destroys defender into OOC; otherwise attacker goes OOC. There are no Power buffs, home-field bonuses or special contact effects in P2. Intermediate points in rendered Land/Sea/Air traces do not contact anything.

P2-COM-02 [P1 RETAINED with terminal clarification]. A friendly mover arriving in a friendly Troop's cell PUSHES the occupant one +1 position on the OCCUPANT'S own snake path, recursively if needed. Apply push chain farthest-to-nearest. Cannot push beyond path index 15, across a lane Border, into an unmovable enemy or an impossible chain. A failed Push leaves the original mover in its origin (or cancels a deployment token with no persistent origin), but an otherwise accepted Action remains paid/staged. When a pushed Troop moves FROM index 14 TO index 15 during ORDER, that pushed Troop can immediately attack the enemy's City stack exactly once. A Troop already at 15 cannot be pushed beyond it [PROTOTYPE-ONLY].

P2-COM-03 [P1 RETAINED]. For each paired beat or auto-rank: freeze pre-event snapshot; validate both intents/Costs; detect incoming Clashes (same destination/direct swap) before stationary Surprises; remove destroyed Troops to OOC; resolve remaining stationary contacts; apply friendly Push chains/dependencies; commit survivors together; then resolve permitted terminal attacks. A Troop that is actively moving and vacates its origin is NOT a Surprise defender. No owner-priority ordering: deterministic rare ties use ascending stable token ID. Animations/render order MUST NOT affect outcomes.

P2-COM-04 [PROTOTYPE-ONLY]. A Push that newly places a friendly Troop in a terminal cell during RESOLUTION triggers at most one attack for that pushed Troop in that event; the same Troop cannot gain a second independent attack from the very same move event. Track per-event attack eligibility by token ID. The attacked slot is determined by pushed Troop's owner/opponent and final lane. A mover that would arrive terminal as an accepted move attacks once; invalid/blocked movers do not.

## 9. Infrastructure, Cities and victory

P2-CITY-01 [CONFIRMED]. City slots hold a bottom City (if alive) and zero or more Infrastructure tokens above it. A Construct ACTION for Oil Rig places one Oil Rig atop the selected OWN City slot, even if its City is gone. Oil Rig infrastructure is stationary, produces +1 Resource each next turn while alive, and can shield an underlying City. Destroying it sends its ASSET token to OOC; its Construct ACTION, already in Staging, is independent.

P2-CITY-02 [CONFIRMED]. Each eligible City-stack attack destroys EXACTLY the top exposed Infrastructure token; if none is present, one attack destroys the City. There is no Power comparison for a City or an Oil Rig. Destroyed layers enter OOC. Each City may be destroyed only once; an empty City space remains valid for later Construction. One attack never pierces surviving layers.

P2-WIN-01 [CONFIRMED]. Lose as soon as all THREE of your Cities are destroyed, except WIN-002. The other player wins; do not score breaches, use a two-breach threshold, or impose the old P1 turn-12 tiebreak. P2 has no forced turn limit [PROTOTYPE-ONLY safety choice]. Show surviving City count per owner and whether any exposed last City is threatened.

P2-WIN-02 [CONFIRMED]. If opposing Troops in the SAME atomic paired event would each destroy the opposing player's ONE final surviving exposed City, CANCEL BOTH City destructions; destroy BOTH attacking Troops into OOC; leave BOTH Cities untouched in their spaces; declare no winner or draw; continue the match. Detect the joint condition using the SAME pre-attack snapshot before resolving either side. If one attack strikes Infrastructure or only one last City is attacked, do NOT trigger this exception. If more than one attacker from a player is involved in one event, preserve deterministic behavior and flag that case as deferred rather than inventing a rule.

P2-WIN-03 [PROTOTYPE-ONLY]. Any attack against an already empty opposing City space is a no-op (ATTACK_EMPTY), never a breach or bonus point. A game can continue after a single City destruction, and destroyed Cities do not regenerate by Constructing Infrastructure. If both sides have one surviving City after WIN-002, the game remains playable from that state.

## 10. Persistence, visibility and event log

P2-STATE-01 [IMPLEMENTATION CONTRACT]. Separate pure engine from UI. Maintain Game {version:2, seed, turn, phase, beat, players, cardRegistry, tokenRegistry, board, citySlots, eventLog, result}. Per player: hand, drawPile, staging[{cardId,twRemaining}], ooc[{tokenId}], committedOrders, orderCursor, activeLane, resources, intactCityIds, ended. Board: map cellKey->tokenID; citySlots: map owner:lane -> ordered tokenID stack from bottom City to top Infrastructure. Action and Asset IDs never alias.

P2-STATE-02 [IMPLEMENTATION CONTRACT]. Record typed events with stable IDs, turn, beat/rank and privacy scope: DRAW, SIGNAL_NOTE, END, COMMIT, ACTION_REVEAL, PLAY_OK, PLAY_FAIL, RESOURCE_PRODUCE, RESOURCE_PAY, STAGE, RECOVER, DEPLOY, CONSTRUCT, INTENT, CLASH, SURPRISE, PUSH, MOVE, CITY_ATTACK, ATTACK_EMPTY, CITY_DESTROY, INFRA_DESTROY, TOKEN_OOC, MUTUAL_FINAL_DEFENSE, CLEANUP, WIN. Store enough to replay seeded tests exactly. Do not expose unrevealed orders to either opponent or public shared-screen state.

P2-STATE-03 [UI / SAVE]. Introduce a distinctly versioned P2 local storage key (e.g., fullscale.p2.session). Never silently load/interpret a P1 save as P2; present a safe New P2 Game flow. Persist seed and validated order/advance commands; reconstruct full state deterministically; reject malformed or oversized payloads; avoid saving hidden cards into any publicly projected screen. Display private player hand only after private handoff, never on public resolution screens.

P2-STATE-04 [UI]. iPhone 14 portrait first: legible 6×8 board; SIX City-slot areas (3 per owner) with City alive/dead and Infrastructure stack; obvious top defender; Resource income and spendable budget; cards with Action subtype/Cost/TW; Staging and OOC zones; safe card reordering and lane selection; concealed handoff; stepwise paired reveals; visible City attacks (including repeated terminal activation and WIN-002 exception); responsive event log and match result/New Game. Use tap controls without mandatory drag, hover or keyboard; support safe areas and accessible labels. Animated paths must never alter rules.

## 11. Mandatory executable P2 acceptance tests

P2-TEST-01 — Board is 6×8, 3 two-column lanes; WEST snake has exactly 16 unique ordered cells/lane; EAST reverse; borders/barriers/walls/boundaries and progress match P1.

P2-TEST-02 — Setup creates exactly six external City slots, three intact Cities per player, no City on any of the 48 grid cells; both owning sides map lanes correctly.

P2-TEST-03 — Production-only economy: at turn 1 or turn 10, three Cities and no Rigs generate 3 Resources, NEVER 3+turn or R(t)=t.

P2-TEST-04 — Two intact Cities and two Oil Rigs generate 4; City destruction reduces next-turn income by 1; Rig survives on a City-less slot and still produces 1.

P2-TEST-05 — Constructed Oil Rig produces first at NEXT turn production event, not immediately; unspent Resources expire at cleanup (both PROTOTYPE-ONLY rules).

P2-TEST-06 — Each opening hand contains L1/L2/L3/END, Infantry Deploy, Command SOUTH, Draw Card Instruction (Cost1,TW1), Oil Rig Construct (Cost2,TW1).

P2-TEST-07 — Draw Card costs 1, reveals one new physical Action from drawPile into hand, never retroactively modifies the committed stack; empty drawPile draws zero and still stages the paid Instruction.

P2-TEST-08 — Oil Rig Construct costs 2; creates a distinct on-slot Infrastructure token; the Construct Action enters Staging TW1; token remains producing and protecting City while its Action later recovers.

P2-TEST-09 — TW recovery boundary: Action staged with TW0 on t returns t+1; TW1 on t returns t+2; no midturn return; Signals never stage.

P2-TEST-10 — Destroy Troop, Oil Rig and City tokens: ALL go to OOC, never return via TW. Their Deploy/Construct Action cards retain independent Staging/hand lifecycle.

P2-TEST-11 — Order sequence [L2, Deploy, L1, Command SOUTH, END] yields TWO actual card-play beats; lane targets are L2 and L1; Signals and END do not consume costed play beats.

P2-TEST-12 — Consecutive Signals [L1,L3,Instruction] use activeLane L3; Instruction is global; opposing actual-play beats are paired even when Signal counts differ; no phantom beats.

P2-TEST-13 — END prevents owner's lower cards from revealing; opponent continues until own END; shared/handoff gameView never reveals opponent's hand, hidden choices or orders.

P2-TEST-14 — Command selects only frontmost friendly Troop in its active lane; absent troop gives PLAY_FAIL for zero cost; cannot move Oil Rig/City.

P2-TEST-15 — Land Command SOUTH advances exactly +1 snake index toward opponent; NORTH retreats exactly −1; WEST and EAST use owner-relative route; NORTH from index0 invalid.

P2-TEST-16 — Sea Command NORTH/SOUTH moves x−1/x+1; Air moves x−2/x+2; both preserve y; crossing Border allowed and off-grid disallowed. These are PROTOTYPE-ONLY mappings.

P2-TEST-17 — Deploy in L1 enters WEST or EAST path index1; creates distinct Troop token; Action enters Staging. Newly deployed surviving Troop auto-activates once that turn.

P2-TEST-18 — Land two-step auto from index 12 goes 14; Sea WEST (2,2) goes (1,4); Air WEST (4,2) goes (4,4) with intermediate non-contact and final-only collision.

P2-TEST-19 — Automatic Resolution activates all eligible Troops once, without P1 lane-wave Signal dependency; priority is frontmost, lane, token ID, paired across players.

P2-TEST-20 — Same-destination simultaneous opposing Troops Clash: higher Power survives, tie sends both to OOC; direct swap also Clashes; stationary equal-Power Surprise favors mover.

P2-TEST-21 — Friendly Push advances chain by occupant-specific snake indices and resolves farthest-to-nearest; blocked endpoint/enemy occupancy blocks without duplicating or deleting tokens.

P2-TEST-22 — Auto Troop reaching terminal playable row attacks exactly one exposed City-stack layer, stops on board and never occupies disconnected City slot.

P2-TEST-23 — Troop already on terminal row at a later auto activation makes one further attack and no displacement. Two Infrastructure layers need two separate activations/attacks before City is exposed.

P2-TEST-24 — ORDER Phase friendly Push from index14 to index15 produces exactly ONE City-stack attack by PUSHED Troop; push from index15 beyond terminal is blocked.

P2-TEST-25 — ORDER Phase Land Command SOUTH from index14 to index15 produces exactly ONE City-stack attack; LAND NORTH does not; prototype SOUTH at index15 attacks without displacement.

P2-TEST-26 — ORDER Phase Sea/Air Commands, Deploy and Instruction NEVER create an independent City attack, even if the resulting Troop occupies terminal row.

P2-TEST-27 — City slot with [City,OilRig,OilRig] is attacked three times: top Rig then second Rig then City, one layer per attack; each destroyed token goes OOC.

P2-TEST-28 — After City destroyed its slot remains; owner can Construct another Oil Rig there, which produces 1/turn but does not restore City or change City-loss count.

P2-TEST-29 — One owner loses after its THIRD distinct City is destroyed, not first or second; no breach points or turn-12 result/tiebreak.

P2-TEST-30 — WEST and EAST each on exactly one exposed City: simultaneous opposing lethal Troop attacks in SAME paired event cause WIN-002—both attackers OOC, both Cities survive, no result; reverse iteration yields identical state.

P2-TEST-31 — WIN-002 negative controls: one-sided lethal attack wins normally; attack on Infrastructure while opponent exposed City is attacked does not preserve both Cities; no false mutual defense.

P2-TEST-32 — Same seed + same hidden orders generates byte-for-byte equivalent deterministic public events, token identities, Resource production, City stacks and match result.

P2-TEST-33 — P2 save/replay restores legal state and hides unrevealed orders; a P1 save fails validation/is isolated; malformed commands are rejected.

P2-TEST-34 — Mobile browser flow: private handoff → order programming → paired actual plays with Signal notes → auto Resolution → Oil Rig/Cities visible → a City destroyed → next turn; iPhone viewport no horizontal scroll, touch-only inputs.

## 12. Migration rules and delivery gates

P2-MIG-01. DO NOT overwrite docs/TEST_RULES.md (P1.0) or silently alter the published P1 game. Implement P2 on a new dev/p2-city-siege branch. Reuse pure geometry and combat helpers where still correct; refactor old MA=card coupling into separate Action/Asset tokens. Version the engine and save data. Keep P1 executable acceptance cases historically intact where possible; old breach-specific tests are P1-only and must not be asserted as P2 behavior.

P2-MIG-02. For this branch, change AGENTS.md (in the P2 branch only) so it explicitly identifies docs/TEST_RULES_P2.md as the P2 implementation specification and makes the P1 instruction subordinate for P2. Maintain P1 paths/test fixtures when feasible, and add new P2-specific tests. Avoid scattering card details in the UI; use a typed registry. Track all PROTOTYPE-ONLY choices in docs/IMPLEMENTATION_DECISIONS_P2.md.

P2-MIG-03. Done means: all P2-TEST-01 through P2-TEST-34 implemented as executable tests or documented split unit/integration/browser coverage; test/typecheck/build green; actual game playable from new start to three-City result in a browser; touch-ready board, cities, infrastructure, zones and handoff; CI green. Browser test must include WIN-002 seeded fixture, not only static UI. Do NOT claim iPhone physical testing or deployed URL verification without performing it.

P2-MIG-04. GitHub Pages must continue to use Vite base '/fullscale-prototype/'. Keep deployment on main after review; create a PR rather than force-pushing to main. Include test output, implementation decisions and remaining limitations in PR description. Online multiplayer, AI opponents, production art, offline caching and service workers are out of scope.

## 13. Intentional prototype-only choices / future confirmation list

P2-OPEN-01. PROTOTYPE-ONLY: NORTH/SOUTH Command geometry (Land SOUTH=forward+1, NORTH=back; Sea x±1; Air x±2); Land SOUTH while already terminal attacks.

P2-OPEN-02. PROTOTYPE-ONLY: Signal parsing consumes consecutive Signals as notes before pairing next real Action; automatic movement every Troop once per turn rather than Signal-driven lane waves.

P2-OPEN-03. PROTOTYPE-ONLY: Resources computed once at start of turn, do not carry, new Oil Rig produces next turn; empty Draw Card pile costs 1 and draws zero.

P2-OPEN-04. PROTOTYPE-ONLY: opening Infantry Deploy and Command SOUTH, plus P1-inspired seeded draw supply; exact future card balance, levels, draw inventory and number of players remain design-open.

P2-OPEN-05. PROTOTYPE-ONLY: own City-slot construction only, unbounded generated tokens, no automatic OOC recovery or City repair.

P2-OPEN-06. Deferred: collision traces/intermediate contact and multi-hit; Push past terminal; multiple same-event simultaneous attackers beyond one per side; whether City-stack attacks from special non-Troop effects can trigger WIN-002; additional production and instruction effects.

## 14. Copyable Codex implementation prompt

Work in repository adivand/fullscale-prototype on a NEW branch named dev/p2-city-siege.

Your authoritative implementation spec for this task is docs/TEST_RULES_P2.md. Read it IN FULL before coding, along with AGENTS.md, docs/TEST_RULES.md (P1 history), docs/IMPLEMENTATION_DECISIONS.md and the existing TypeScript engine, UI, tests and GitHub Pages workflow. P2 supersedes P1 where they conflict. Do not change the separate master Google Doc.

Implement FULLSCALE P2.0 City Siege as a genuinely playable mobile-first two-player hot-seat browser game, not a mockup. Preserve the original P1 docs and avoid breaking deployed P1 behavior until the P2 PR is merged.

Critical changes: six disconnected City slots (three per side), one-hit Cities shielded by stacked Infrastructure, loss after all three Cities fall, simultaneous opposing last-City mutual-defense exception (both attackers OOC, Cities survive), production-only Resources from surviving Cities and active Oil Rigs (no R(t)=t), initial Draw Card Instruction Cost1/TW1 and Oil Rig Construct Cost2/TW1, Action subtypes Signal/Command/Deploy/Instruction/Construct, separate on-board Troop/Infrastructure/City tokens, STAGING for spent Actions, OOC for destroyed Assets, Signals that select lane without consuming an actual-play beat, North/South type-specific Commands, repeat terminal-row auto attacks, and Order Phase City attacks ONLY by friendly Push up lane or Land Command down lane.

Treat every PROTOTYPE-ONLY decision explicitly labeled in docs/TEST_RULES_P2.md as binding for this P2 implementation but NOT as a final master rule. Do not invent other rules. Keep deterministic simultaneous paired intent processing, reproducible seed/event logs, hidden-order privacy and validated P2-only local save format.

Implement automated P2-TEST-01 through P2-TEST-34 with unit, integration and mobile browser coverage as appropriate. Add regression tests for mutual final-City attacks independent of player processing order; staging-vs-OOC separation; economy; and simultaneous actual-play beats after Signal notes. Keep prior P1-specific tests historically available where feasible, but do not mistake obsolete P1 breach tests for P2 requirements.

Update the P2 branch's AGENTS.md so it references this P2 specification; document any implementation assumptions in docs/IMPLEMENTATION_DECISIONS_P2.md. Run npm test, npm run typecheck, npm run build, and browser tests including iPhone 14 viewport/Chromium/WebKit if available. Fix failures; report any environment limitations truthfully.

Commit code on dev/p2-city-siege, push the branch, open a pull request targeting main, and provide the PR URL plus exact verification results and remaining limitations. Do NOT merge or deploy automatically; deployment follows review.

END OF P2.0 TEST RULES. Record any further deviations explicitly; do not confuse the P2 test-only choices with master CONFIRMED game rules.
