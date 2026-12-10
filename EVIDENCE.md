# Evidence

Use **PASS**, **FAIL**, **BLOCKED** or **NOT RUN**, and state the scope of each result. A result only covers what was actually executed.

## 2026-12-10 — audit and performance pass

| Field | Record |
| --- | --- |
| Date | 2026-12-10 (UTC) |
| Change | Exhaustive defect sweep plus ten staged performance/asset improvements: crew routing and dispatch economics, desk accounting, corrections, verification history, clip holds, UI focus/novelty/scroll, broadcast chrome, frame caches, off-tick JPEG capture, readback budgets, allocation-free city loops, static batching (183 draw calls), diff-based panels, adaptive resolution, asset/boot pass and full disposal |
| Environment | Linux sandbox, Node 22.22.3, jsdom 27 (temporary, not committed). No browser or WebGL implementation is available in this sandbox. |
| Branch | `arena/5d2dcfde-last-broadcast-before-dawn` from `main` `3951b1bc35f20faa2a87e5ef42d5b3ee5442e046` |

### Commands and results

| Command | Result | Scope |
| --- | --- | --- |
| `node --test tests/simulation.test.mjs` | **PASS** — 41 tests, 41 passed, 0 failed | Adds frame-cache reuse, off-tick clip frames, dispatch cost/ETA, bestFor ranking, package accounting and rundown capacity, off-air correction, verification pruning and v1 ids, pinned-clip refcounts, signal-loss feed identity, immutable package cuts, desk disposal, exhausted-crew recovery, uplink fallback + rundown resume |
| `node tests/ui-smoke.mjs` | **PASS** — 30 checks, 0 failures | Adds Escape/Space focus handling, scanner novelty, returning-crew label, modal scroll retention, dispatch-modal refresh, single interview log, unchanged-panel DOM retention, 320×180 wall tiles |
| `node tests/scene-smoke.mjs` | **PASS** | City 138 scene objects / 183 draw calls (budget < 220), 16 pickables, 6 markers; newsroom 67 objects; 180 update frames |
| Syntax check over `src/**/*.js` | **PASS** | `node --input-type=module --check` for every module |
| Browser load, interaction, screenshot, frame timing | **NOT RUN** | No browser/WebGL binary in the sandbox. Visual composition and GPU frame rate remain unverified. |
| Hosted Pages deployment | **PASS** — Deploy GitHub Pages run [48494683614](https://github.com/westkitty/-LAST-BROADCAST-BEFORE-DAWN/actions/runs/48494683614): build 12 s, deploy 11 s, `main` `180b14c` | Live `index.html` served with the boot seed pinned into the URL; `src/main.js` on Pages contains `pinSeed` and the teardown handlers |

### Reproduction

```sh
npm install --no-save --no-package-lock jsdom
node --test tests/simulation.test.mjs
node tests/ui-smoke.mjs
node tests/scene-smoke.mjs
```

`scene-smoke.mjs` now fails if the city exceeds 220 draw calls, so the batching budget is enforced rather than reported.

## 2026-12-10 — initial full build

| Field | Record |
| --- | --- |
| Date | 2026-12-10 (UTC) |
| Change | Complete simulation, newsroom UI, 3D city and newsroom, feed rig, broadcast compositor, audio, docs, workflows and tests |
| Environment | Linux sandbox, Node 22.22.3, Python 3.13, jsdom 27 (temporary, not committed). No browser or WebGL implementation is available in this sandbox. |
| Branch | `arena/f6f2b5d9-last-broadcast-before-dawn` from `main` `693c9028adc6c2e7a9d5fb43dd09d63f1b4bbd5e` |

### Commands and results

| Command | Result | Scope |
| --- | --- | --- |
| `node --test tests/simulation.test.mjs` | **PASS** — 24 tests, 24 passed, 0 failed, ~0.44 s | Determinism, independence, 16 venues/6 reporters/12 families/24 events, signature concurrency, camera pose correspondence, live coverage attribution, dispatch travel and recall, interview grounding, source seats and crew requirement, immutable truth, aired-claim audit, correction rules, package assembly/playback, rundown order and auto-roll, signal-loss fallback, airtime exhaustion, audience bounds/components/trust delta, full twenty-minute session |
| `node tests/ui-smoke.mjs` | **PASS** — 0 failures | Real `index.html` + real `Simulation`/`NewsDesk`/`NewsroomUI` under jsdom with WebGL/audio stubs: every required element id exists; briefing; begin; panel rendering; story/timeline/claims/witnesses; verification; dispatch; arrival; three-round interview; package builder; live cut; audience; all four views; wall previews; all nine modals; correction control; debrief; automatic end-of-session debrief |
| `node tests/scene-smoke.mjs` | **PASS** | `createCity` yields 732 objects, 16 pickables, 6 reporter markers; `createNewsroom` yields 67 objects; both update loops run 180 frames (90 s of simulation) without exceptions under a jsdom canvas stub |
| Import resolution script | **PASS** — no missing relative imports | Every `src/**/*.js` and `app.js` import target exists |
| `python3 -m http.server` + `curl` | **PASS** — 200 for `index.html`, `styles.css`, `app.js`, `src/main.js`, `vendor/three.module.min.js` | Static serving only; does not execute the page |
| Browser load, interaction, screenshot, frame timing | **NOT RUN** | No browser/WebGL binary in the sandbox. Visual composition and GPU frame rate are unverified. |
| Hosted Pages deployment | **PENDING** | Requires the branch to reach the default branch; the workflow builds only the default branch by design. |

### Reproduction

```sh
node --test tests/simulation.test.mjs
npm install --no-save --no-package-lock jsdom
node tests/ui-smoke.mjs
node tests/scene-smoke.mjs
```

The jsdom smoke tests intentionally skip with exit code 0 when jsdom is absent, so CI does not need the optional dependency.

### What the tests prove, and what they do not

They prove that the simulation, desk, evidence ledger, audience model and compositor behave as described when driven headlessly, that the DOM contract between `index.html` and `NewsroomUI` is complete, and that the Three.js scene graph can be built from the same data the game uses.

They do not prove that the scene looks right on screen, that the interface fits every viewport, that WebAudio is pleasant, or that the frame rate is acceptable on a given GPU. Those remain manual checks; see the limitations in [PROJECT_STATE.md](PROJECT_STATE.md).
