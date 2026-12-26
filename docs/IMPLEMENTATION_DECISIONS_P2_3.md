# P2.3 implementation decisions

[Standalone rules](TEST_RULES_P2_3.md) · [Changelog](CHANGELOG_P2_3.md)

- New games use cylindrical geometry. Each signed lateral leg supplies its displacement and, on a crossing, the arrival index in its canonical path and the geographic boundary. Aircraft routes include the midpoint and landing. Shared contact consumes one destination per mover and evaluates both sides on the same snapshot.
- Forecasts call the same preparation and movement code as execution, then simulate contact for the selected Troop on a copy of the current position. They include projected survival, placement and City attacks, including those from a Push. Paired interference can change that projection.
- INTENT records the path before contact. Successful MOVE records include wrap data when applicable. Reports count successful wrapped Commands and automatic moves and count Troop combat involvements associated with wrapped intents, including destroyed attackers. An Aircraft activation that crosses twice counts once.
- Active saves use `fullscale.p23.session` with a fallback to the original `fullscale.p21.session`. The first write uses the new key. Match History keeps its existing IndexedDB store. Replay uses the recorded rule family and applies the existing P2.1 Aircraft prefix when present. Older unfinished matches keep bounded movement. P1 and P2.0 keep their original routes and keys. Starting a new match or resetting starts P2.3.
- The board projects split routes in screen coordinates from the signed legs and crossing indices. A wrapped animation uses two keyframes at the same time for the departure and arrival. Reduced-motion playback retains the static route and event feedback.
