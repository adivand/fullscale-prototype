# FULLSCALE — Codex development instructions

## Source of truth

- Use `docs/TEST_RULES_P2_1.md` and `docs/IMPLEMENTATION_DECISIONS_P2_1.md` for P2.1 City Siege. Read `docs/TEST_RULES_P2.md` to verify retained P2.0 behavior.
- Read `docs/TEST_RULES.md` for P1.0 history and expressly retained geometry and combat. Keep that document, the P1 engine and its acceptance cases available.
- Keep the separate FULLSCALE GAME — Rules & Mechanics Google Doc intact. Preserve the P2.0 engine, tests, rules and saves alongside P2.1.
- Preserve the terms Border (between lanes), Barrier (snake segment), Wall (lane end), and Boundary (outer North/South edge).

## Engine and interface

- Keep pure deterministic transitions, seeded draws, typed events, and public player projections separate from the view layer.
- Validate opposing Actions on one pre-beat snapshot. Resolve paired Troop movement together, then group City attacks for mutual final defense.
- Keep Actions, Troop and City slot tokens, Staging, and Out of Commission distinct. Derive Resources from Cities and Oil Rigs.
- Conceal orders through private same-device handoffs. Persist validated replay inputs and private drafts under version-specific storage keys.
- Target iPhone 14 Safari portrait. Support touch order controls, safe areas, responsive layouts, and accessible labels.
- Keep TypeScript, Vite and the GitHub Pages base path `/fullscale-prototype/`. Online multiplayer, AI opponents, offline caching and additional mechanics are out of scope.

## Verification and delivery

- Keep the P1 and P2.0 acceptance cases executable. Run the P2.1 regression, replay and simulation suites and preserve the seeded mutual final-defense browser case.
- Run tests, typechecking, the production build, and mobile Chromium/WebKit tests where available. State physical device and deployment verification accurately.
- Use a development branch and PR targeting `main`. Pages deploys from reviewed changes on `main`.
