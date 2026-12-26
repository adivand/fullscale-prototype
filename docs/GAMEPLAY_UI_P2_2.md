# FULLSCALE P2.2 gameplay interface

P2.2 presents the P2.1 game engine in a viewport-sized shell. It uses the existing GitHub Pages base path and P2.1 save and match formats. Earlier rules and the P1.0 and P2.0 apps are available through their original routes. The previous P2.1 interface is in commit `967b6e7`.

## P2.2.1 correction

- West sees lanes L1, L2, L3 from left to right, with East at the top and North at the left. East sees L3, L2, L1, with West at the top and North at the right. Each player’s City stacks appear at the bottom in their own view.
- An automatic Aircraft flight swings up to two cells North in its first leg and returns the same distance South in its second leg. Each leg advances one row toward the opponent when space allows. Forecasts and resolution use the same world path. Commands and deployment remain separate movements.
- Previously resolved events use the Aircraft path from their original game version, even after a saved match is resumed. New activations use the corrected path. The board projection applies to both live and historical views.

## Programming

- Wide or landscape viewports place the battlefield and Orders side by side. The board fits both the width and height left after allocating the City banks, Walls and lane labels.
- In portrait, Split gives both panes space for a usable board and a scrolling Orders list. Shorter screens offer Board and Orders. The mode buttons and sheet handle change the layout without reconstructing the draft.
- The order list shows effective lanes, Resources and budget warnings from the engine’s program analysis. The END divider separates the revealed prefix from reserved cards. Use the drag handles or select a row and use **Up**, **Down** or **Before END**. Commit remains accessible below the list. Going over budget still permits commitment.
- Selecting a lane Signal, playable Action or Troop updates its board preview. **Card info** shows the selected card’s printed statistics and current projection. In Orders view, **Inspect board** shows the current selection’s board context. Forecasts use the current position and may change during paired execution.
- A backgrounded or reloaded private draft requires the usual handoff unlock. A per-tab presentation snapshot restores the matching draft’s selection and list position. Commitment clears that private snapshot. The saved layout preference contains only the view choice.

## Resolution and tools

The paired result strip holds the board in place during reveals and automatic movement. Use **Previous Beat**, **Play/Pause**, the advancing button, or **Latest**. **Events** shows the displayed beat and public event history. **Activations** shows ranks and statuses, and selecting a Troop locates it on the board. **Playback settings** provides speed and replay turn navigation.

**Menu** contains game setup and reset, Match History with import, export and statistics, card and board reference, player zones, Copy Game State, and AI Playtest Mode during private programming. Drawers use native modal focus and can be closed with Escape or Close.

## Verification

`npm ci`, `npm test`, `npm run typecheck`, and `npm run build` are the standard verification commands. The browser suite exercises the production build, including a full nine-turn match compared against the deterministic reference, earlier save restoration, import and replay, and portable fixtures built from legal game commands.

The layout matrix runs at 320 × 568, 375 × 667, 390 × 664, 390 × 844, 430 × 932, 844 × 390, 768 × 1024, 1024 × 768, 1366 × 768, 1440 × 900, and 1920 × 1080. The long-hand fixture tests 18 cards, the maximum possible with the current deck. Set `FULLSCALE_SCREENSHOTS` to an output directory to capture the P2.2 browser screenshots.
