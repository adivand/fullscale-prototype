# FULLSCALE — Codex development instructions

## Source of truth

- Read all of `docs/TEST_RULES_P2.md` before implementing P2.0 City Siege. It is authoritative for this version, including its binding PROTOTYPE-ONLY decisions.
- Read `docs/TEST_RULES.md` for P1.0 history and expressly retained geometry and combat. Keep that document, the P1 engine and its acceptance cases available.
- Keep the separate FULLSCALE GAME — Rules & Mechanics Google Doc intact. Document P2 interpretations in `docs/IMPLEMENTATION_DECISIONS_P2.md`.
- Preserve the terms Border (between lanes), Barrier (snake segment), Wall (lane end), and Boundary (outer North/South edge).

## Engine and interface

- Keep pure deterministic transitions, seeded draws, typed events, and public player projections separate from the view layer.
- Validate opposing Actions on one pre-beat snapshot. Resolve paired Troop movement together, then group City attacks for mutual final defense.
- Keep Actions, Troop and City slot tokens, Staging, and Out of Commission distinct. Derive Resources from Cities and Oil Rigs.
- Conceal orders through private same-device handoffs. Persist validated replay inputs under a P2-specific save key.
- Target iPhone 14 Safari portrait. Support touch order controls, safe areas, responsive layouts, and accessible labels.
- Keep TypeScript, Vite and the GitHub Pages base path `/fullscale-prototype/`. Online multiplayer, AI opponents, offline caching and additional mechanics are out of scope.

## Verification and delivery

- Keep all P2-TEST-01 through P2-TEST-34 executable across unit, integration, and browser checks. Include the seeded mutual final-defense browser case.
- Run tests, typechecking, the production build, and mobile Chromium/WebKit tests where available. State physical device and deployment verification accurately.
- Use a development branch and PR targeting `main`. Pages deploys from reviewed changes on `main`.
