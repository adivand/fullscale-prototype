# FULLSCALE P2.1 changelog

## Gameplay

- Opening hands contain exactly eight predetermined cards. New draw cards arrive only through a paid Draw Card Instruction, including when its owner is intentionally over budget and the Instruction remains affordable.
- Draw Card and Oil Rig return the following turn. Built Rigs remain independently in their slots and start producing at the next production event.
- Surprise uses attacker Power +1 for the comparison. Equal effective Power destroys both. Clash still uses unmodified Power.
- Every Troop type can attack from either enemy-facing terminal-row cell in its lane. Arriving or starting there grants one automatic attack. Aircraft return to their original column even on a shortened approach.
- Off-board Commands explain which Troop, origin and attempted destination caused the failure. Competing Push chains and final-City contact use simultaneous state.

## Interface and playtesting

- The city board rotates on private unlock. A compass, next-direction arrows, token Power, endpoint-aware forecasts and the shared activation schedule connect the interface to engine state.
- Drag or tap to reorder any card including END. The estimated budget updates as cards move. Concealed handoffs allow safe commitment edits.
- Drafts survive reload, tab switching and backgrounding. Reveal playback separates the historical cursor from the live state.
- Reveal and replay autoplay keep the board anchored in the viewport instead of jumping back to the page header between beats.
- Match History includes archived and completed games, statistics, public live exports, full post-victory exports, validated imports and replay. Browser agents can copy a redacted game state or enter a full draft by card instance ID.
- The release preserves the P2.0 and P1.0 routes and versioned saves, and retains the GitHub Pages base path.
