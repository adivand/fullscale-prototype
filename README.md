# FULLSCALE · City Siege

FULLSCALE P2.1 is a two-player hot-seat strategy game. Program Actions privately, reveal paired plays, and resolve Troop activations. Destroy all three opposing Cities to win.

[Rules](docs/TEST_RULES_P2_1.md) · [Implementation decisions](docs/IMPLEMENTATION_DECISIONS_P2_1.md) · [Changelog](docs/CHANGELOG_P2_1.md) · [AI playtest guide](docs/AI_PLAY_GUIDE.md)

## Run locally

Use Node.js 24, as in CI.

```sh
npm ci
npm run dev
```

Open the Vite URL at `/fullscale-prototype/` for P2.1. Open `/fullscale-prototype/p2.html` for P2.0 or `/fullscale-prototype/p1.html` for P1.0. The versions keep separate saves in the same browser and origin. Commit `53e648a` is the original P2.0 revision.

Arrange a lane Signal above the Actions it targets. The last Signal stays active until the next one. Draw Card is global. Cards below END stay hidden. Both players commit before shared reveal. You can intentionally program above your available Resources.

Use **Match History** to resume an archived match, export results, load a completed JSON match, or open replay. **Copy Game State** provides the current player's observable state. You can paste card IDs into **AI Playtest Mode** to review a draft before committing.

## Verify

```sh
npm test
npm run typecheck
npm run build
npx playwright install --with-deps chromium webkit
npm run test:browser
```

The browser suite runs against the production build on desktop Chromium and the iPhone 14 Chromium and WebKit profiles. Set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to use system Chromium. The unit suite includes 120 seeded matches using six scripted policies, played in pairs with sides swapped.

## Earlier rules

[P2.0 test rules](docs/TEST_RULES_P2.md) · [P2.0 decisions](docs/IMPLEMENTATION_DECISIONS_P2.md) · [P1.0 test rules](docs/TEST_RULES.md)

## License

No license selected yet.
