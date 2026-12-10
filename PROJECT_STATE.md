# Project state

| Item | Value |
| --- | --- |
| Project | The Last Broadcast Before Dawn |
| Summary | Real-time 3D newsroom-management and live-broadcast simulation in the fictional district of Meridian Quay, Calder Bay |
| Repository | <https://github.com/westkitty/-LAST-BROADCAST-BEFORE-DAWN> |
| Owner | westkitty |
| Status | Feature-complete for the twenty-minute session; audit corrections and ten performance/asset improvements landed; simulation, DOM and scene suites pass; browser visual verification pending |
| Branch | `arena/5d2dcfde-last-broadcast-before-dawn` (from `main` `3951b1b`) |
| Live URL | <https://westkitty.github.io/-LAST-BROADCAST-BEFORE-DAWN/> |
| Last updated | 2026-12-10 |

## What is built

- **City** — one dense district with 16 venues, instanced traffic, trams, ferries, crowds, wildlife, aircraft, lit windows, venue signs and a dawn sky.
- **Events** — 24 generated stories across 12 recurring families, each with a stage timeline, 3 witnesses and 2–4 structured claims carrying immutable truth. The signature moment starts three stories in three places at 04:16.
- **Newsroom** — a raised studio and working newsroom: anchor desk, assignment pod, six-monitor bank driven by live feed textures, illuminated switchboard, audience wall, clocks, tape shelves, staff, and a panoramic window onto the city.
- **Reporters** — six persistent agents with beats, specialties, crews, energy, travel, interviews, recall and reporter camera feeds.
- **Feeds** — 20 fixed city cameras and 6 reporter cameras rendered from real scene positions into cached 320×180 targets; the Live Wall shows every feed.
- **Verification** — six sources, two research seats, latency, cost, focus and reliability; fallible verdicts against fixed truth.
- **Packages** — clip selection, fact selection, generated script, completeness/accuracy/relevance scoring and rundown playback.
- **Broadcast** — a four-layer 960×540 compositor; live, studio, package and correction segments; lower thirds, ticker, bug, cut transitions, signal-loss and uplink fallbacks; 840 seconds of finite airtime.
- **Audience** — accuracy, completeness, relevance, trust and confidence derived from what actually aired, with sampled history and commentary.
- **UI** — briefing, story detail, venue, dispatch, interview, package builder, go-live, rundown, audience and debrief dialogs; keyboard access and reduced-motion support.
- **Audio** — optional WebAudio newsroom hum, teletype blips, switch clicks, cues, cuts and alert tones.

## Validation

- `node --test tests/simulation.test.mjs` — 41/41 passing.
- `node tests/ui-smoke.mjs` — 30/30 checks passing against `index.html` with jsdom, stubbing WebGL and audio.
- `node tests/scene-smoke.mjs` — city and newsroom build and update without exceptions (138 objects / 183 draw calls and 67 objects respectively).
- Import graph resolves; static server returns 200 for every entry asset.

## Known limitations

- The scene has not been captured in a real browser in this environment (no WebGL/browser binary). Composition, lighting and frame rate are verified by code review and headless object construction, not by pixels.
- Feed rendering uses budgeted render slots instead of true independent render rates; visual freshness of the Live Wall rotates rather than updating all 26 feeds at once.
- Verification outcomes are deterministic per seed but not perfectly calibrated; a source can be confidently wrong by design.
- Audio is generated live and starts only after a user gesture (browser autoplay policy).
- Adaptive quality lowers pixel ratio and feed cadence on slow frames, but frame timing has not been measured on a real GPU.

## Next steps

1. Capture browser screenshots and a frame-time trace on a real GPU; tune the 183 draw calls, readback budget and adaptive thresholds from that data.
2. Add a saved-run replay from the action log.
3. Add a GPU-timed quality trace to the debrief.
4. Consider texture atlasing for the remaining signage materials.
