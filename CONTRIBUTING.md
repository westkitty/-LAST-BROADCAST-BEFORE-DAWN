# Contributing

## Define the change

Start with an issue or agreed brief. Describe the player-visible outcome, the simulation rule it depends on, and observable acceptance criteria. For a bug, include the seed, the time on the session clock, reproduction steps, expected and actual behaviour, and the affected browser.

## Branch and standards

Branch from the default branch, keep commits focused, and leave unrelated refactors for another branch.

- Simulation code lives in `src/core`, `src/sim` and `src/desk` and must stay DOM-free and Three-free.
- Never call `Math.random` in simulation code. Use `streamFor` / `rngFor` so a seed fully determines the event, witness, claim and verdict record. Presentation and audio may use randomness.
- Claims carry an immutable `truth`. Player-facing code may change `status`, never truth.
- The player must not be able to change what happens in the city. Reporter, verification and broadcast actions only change the newsroom's knowledge and coverage.
- Rendering code must not mutate simulation records.
- Keep UI element ids in `index.html` and `src/ui/ui.js` in sync; the DOM smoke test enforces the contract.
- New visuals should degrade gracefully when WebGL context is lost.

## Verify

```sh
node --test tests/simulation.test.mjs
npm install --no-save --no-package-lock jsdom
node tests/ui-smoke.mjs
node tests/scene-smoke.mjs
```

Then serve locally with `python3 -m http.server 8000 --bind 127.0.0.1` and check the affected view in a WebGL2 browser at narrow and wide widths, with keyboard access and `prefers-reduced-motion` enabled.

Update [PROJECT_STATE.md](PROJECT_STATE.md), [FEATURE_MATRIX.md](FEATURE_MATRIX.md) and [EVIDENCE.md](EVIDENCE.md) when behaviour, status or verification changes. Record only checks that actually ran.

## Pull requests

Open against the default branch, link the issue, map evidence to acceptance criteria, and state whether the change affects the published Pages artifact. Do not commit `node_modules`, browser profiles, screenshots with personal data, or generated caches.
