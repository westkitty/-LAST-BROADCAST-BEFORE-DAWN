# Feature matrix

Status: **Verified** means covered by an automated check in this repository. **Ready** means implemented and import/render-tested but not yet verified on a real GPU. **Setup required** is a repository-level setting.

| Requirement | Status | Implementation | Verification |
| --- | --- | --- | --- |
| One dense fictional district | Ready | `src/sim/world.js` (16 venues), `src/render/city.js` | `scene-smoke.mjs`: 138 objects / 183 draw calls, 16 pickables; venue/feed tests |
| Autonomous inhabitants and traffic | Ready | `city.js` instanced cars, trams, ferries, crowds, birds, aircraft; seeded `rng` | `node --test`: deterministic seeds |
| Businesses, venues, gatherings | Ready | Venue kinds, `venueActivity`, 12 event families | `simulation.test.mjs` family coverage |
| Simultaneous developing events | Verified | `Simulation.buildEvents`, stage timeline | Signature test: 3 events at 04:16, ≥3 concurrent |
| Signature moment (sport + celebration + transport) | Verified | `SESSION.signatureAt`, `SIGNATURE` templates | Signature test: 3 places, same start second |
| Player-run independent newsroom | Ready | `src/ui/ui.js`, `src/render/newsroom.js` | `ui-smoke.mjs`: all panels, 9 modals |
| Dispatch reporters and camera crews | Verified | `ReporterPool`, `Simulation.dispatchReporter` | Travel/arrival/recall test; ETA cost test |
| Select live feeds | Verified | `Simulation.feedList`, `broadcast` queue/cut | Feed correspondence and refusal tests |
| Structured witness interviews | Verified | `src/sim/dialogue.js`, `Interview` | Three-round dialogue test; claims heard |
| Verify with independent sources | Verified | `src/sim/sources.js` | Immutable truth, seat limit, crew-scene requirement |
| Assemble news packages | Verified | `src/desk/packages.js`, `compose.packageScript` | Package assembly from real clips; quality score |
| Switch live vs recorded | Verified | `NewsDesk`, `BroadcastCompositor` | Rundown order, auto-roll, package playback |
| Manage airtime, trust, staff, resources | Verified | `desk.js`, `audience.js`, reporter energy | Airtime exhaustion, trust delta, resource spend |
| Follow stories without controlling outcomes | Verified | Player actions never mutate event records | Independence test compares full skeletons |
| Every broadcast from real events | Verified | Items carry `eventIds`/`feedId`; coverage ticked only while airing | Live correspondence test; unrelated events stay at 0 s |
| Detailed retro-modern newsroom | Ready | `src/render/newsroom.js` | Builds/updates in `scene-smoke.mjs` |
| Physical monitors and switchboard | Ready | Monitor bank with live feed textures, switchboard lamps | Object construction; feed texture attachment |
| Architectural windows and city panorama | Ready | Interior glass wall, city camera orbit | Camera/projection review; not pixel-verified |
| Animated staff | Ready | Presenter, producer, camera operator, walker, switchboard operator | `newsroom.update` exercised headlessly |
| Miniature urban modelling | Ready | 600+ procedural buildings, roads, river, bridge, skyline | `scene-smoke.mjs` |
| Cinematic street-level rendering | Ready | 26 handheld/fixed camera poses, cached render targets | Feed pose and distance tests |
| Feeds update independently | Verified | `FeedRig` rotation and per-feed caches; camera availability follows reporters | `feedById` availability and cache tests |
| Reporters keep moving | Verified | Continuous position interpolation and travel ETA | Movement/arrival test |
| Audience display reflects coverage | Verified | Audience model reads aired claims and coverage | Confidence bounds and component test |
| Shared city simulation | Verified | One `Simulation` used by desk, render and UI | Single composition root; independence test |
| Event records | Verified | Event/stage/claim/witness records | Skeleton comparisons |
| Persistent reporter agents | Verified | Reporter state persists across dispatch/recall | Reporter lifecycle test |
| Structured source claims | Verified | Claim `truth`, `status`, checks, ledger | Evidence tests |
| Cached camera feeds | Verified | 320×180 target per feed, JPEG captures | Clip thumbnail test; preview test |
| Bounded broadcast compositor | Verified | ≤4 layers, per-kind limits, 840 s airtime | Airtime exhaustion test |
| Template captions and commentary (no external AI) | Verified | `src/sim/compose.js`, `dialogue.js`; no network calls | Script generated for packages; static review |
| Twenty-minute replayable session | Verified | 1200 s duration, seeded variation | Full-session test; debrief auto-open |
| No puzzles or mandatory outcomes | Verified | No win/lose state; debrief reports, never gates | Debrief code; independence test |
| Live Pages deployment | Setup required | `.github/workflows/pages.yml` stages `src/` and `vendor/` | Verify the run and live URL after merge |

## Validation coverage

| Area | Test |
| --- | --- |
| Event independence | `player actions cannot alter a single event outcome`; `rebuilding the same seed…` |
| Live-feed correspondence | `a live cut only credits the story that feed is actually covering`; camera pose test |
| Reporter deployment | `reporters travel, arrive, work and can be recalled` |
| Evidence tracking | `verification changes status, never the ground truth`; claim audit; correction rules |
| Audience response | `audience confidence is bounded and derived from the broadcast`; trust/correction test |
| Broadcast playback | package playback, rundown order, signal loss, airtime exhaustion |
| Determinism | same-seed / different-seed test |
| Session completeness | `a twenty-minute session ends with the city still independent` |
| UI shell | `ui-smoke.mjs` (all ids, panels, modals, actions) |
