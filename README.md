# FULLSCALE — City Siege

FULLSCALE P2.0 is a two-player hot-seat strategy game. Program Actions privately on the same device, then reveal paired plays and resolve Troop activations together. Destroy all three enemy Cities to win.

See the [P2.0 Test Rules](docs/TEST_RULES_P2.md) and [prototype decisions](docs/IMPLEMENTATION_DECISIONS_P2.md). The original [P1.0 Test Rules](docs/TEST_RULES.md) and the P1 game at `/fullscale-prototype/p1.html` remain available.

## Run locally

Use Node.js 24 for the same version as CI.

```sh
npm ci
npm run dev
```

Open the `/fullscale-prototype/` route printed by Vite. Move a lane Signal above the Actions it should target. The latest Signal stays active until the next Signal. Cards below END remain hidden. Each player commits their full stack before the shared reveal.

P2 saves committed progress in its own browser storage key. Reloading during programming returns to handoff and discards the uncommitted draft. **Reset** restarts the same shuffle. **New P2 Game** generates a fresh shuffle.

## Verify

```sh
npm test
npm run typecheck
npm run build
npx playwright install --with-deps chromium webkit
npm run test:browser
```

Browser tests run the production build using iPhone 14 viewport profiles for Chromium and WebKit. Set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` and select `--project=chromium-iphone14` to use system Chromium.

## License

No license selected yet.
