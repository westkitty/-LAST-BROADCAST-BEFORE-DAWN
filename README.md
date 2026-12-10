# The Last Broadcast Before Dawn

**A real-time newsroom-management and live-broadcast simulation set in Calder Bay, one hour before sunrise.**

You are the night editor at KBX 9, an independent television station on the south bank of the Lantern River. Through the studio window, the Meridian Quay district is still awake: a cup final is going to extra time, a lantern festival is filling the plaza, and the last metro is about to fail. Six reporters and their camera crews are on shift. You have fourteen minutes of airtime, two research seats, a finite operating budget, and twenty minutes until dawn.

Nothing on air is scripted. Every headline comes from a simulated event. Every live shot is rendered from a camera that actually exists in the city. Every witness statement is a structured claim with a fixed ground truth that you can verify, misreport, or correct.


## Play

Open the hosted build: **<https://westkitty.github.io/-LAST-BROADCAST-BEFORE-DAWN/>**

Or serve the repository locally — there is no build step:

```sh
python3 -m http.server 8000 --bind 127.0.0.1
# http://127.0.0.1:8000/?seed=4242
```

A WebGL2 browser (current Chrome, Edge, Firefox or Safari) with hardware acceleration is required. `?seed=` fixes the city; every seed produces a different district, a different set of stories and a different signature moment.

### Controls

| Input | Action |
| --- | --- |
| Drag / scroll | Orbit and zoom the newsroom or the district |
| Click a venue in **City** | Open the story happening there |
| `1` `2` `3` `4` | Newsroom · City · Live Wall · On Air |
| `Space` | Pause / resume the simulation |
| `A` | Air the next rundown segment |
| `O` | Go off air |
| `L` | Take the focused camera live |
| `V` | Cycle the studio camera: anchor, floor, switchboard |
| `Esc` | Close the current dialog |

The **BRIEF** button reopens the controls and the desk economy. Speed controls run the simulation at 1×, 2× or 4×; the session is twenty minutes of simulated time regardless.

## What you actually do

1. **Watch the scanner.** Events begin independently and develop through stages. The wire board shows only what the city is doing, not what you should cover.
2. **Dispatch crews.** Six persistent reporters with beats, specialties, crew, travel time and stamina move through the district. A reporter in a vehicle can originate live before arriving; the picture changes as they move.
3. **Take feeds live.** Twenty fixed city cameras plus six reporter feeds are cached and rendered from their real positions. A live cut credits only the event that camera is actually covering.
4. **Interview witnesses.** Three-round structured conversations surface claims. Rapport affects how much a witness will say; every claim keeps the truth it was generated with.
5. **Verify.** Send a claim to the wire, city records, transit operations, the emergency scanner, the public feed, or your own crew. Sources are fast or careful, cheap or expensive, reliable or not. Verdicts can be wrong.
6. **Build packages.** Select recorded clips and the fact lines you are willing to stand behind. Completeness, accuracy and relevance are computed from the actual footage and claims.
7. **Run the rundown.** Queue live segments, tape and studio breaks; auto-roll or cut manually. Airtime is finite, the uplink costs money, and a lost signal falls back to the studio card.
8. **Live with it.** Public trust, audience confidence, accuracy, completeness and relevance respond to what went to air. At 04:32 you get a debrief of what you covered, what you missed and what you got wrong.

There is no hidden correct sequence, no puzzle solution and no mandatory editorial outcome. A quiet, accurate broadcast and a loud, messy one are both legitimate ways to reach dawn.

## The simulation

| System | Behaviour |
| --- | --- |
| District | 16 venues across one dense quay: arena, plaza, interchange, market, tower, hospital, promenade, bridge, foundry, university, relay station, courthouse, pier, gardens, broadcast house |
| Population | Autonomous traffic, trams, ferries, crowds, birds, aircraft and venue activity driven by the simulation clock |
| Stories | Twelve recurring families, two generated instances each, 24 events per session, each with stages, witnesses and 2–4 structured claims |
| Signature moment | At 04:16 the arena result, the plaza gathering and the transit failure begin on the same second in three separate places — six events active at once |
| Reporters | Six agents with persistent position, energy, beat match, interviews and dispatch history; travel uses the district street graph and takes real seconds |
| Dialogue | Fourteen personas with temper and reliability; three-round interviews, rapport, claim revelation and soundbites |
| Verification | Six sources, two concurrent seats, per-source latency and reliability, deterministic but fallible verdicts against immutable ground truth |
| Clips | Cameras record notable frames automatically with caption, phase, reporter and JPEG thumbnail; packages replay those frames |
| Broadcast | Four-layer compositor (source, lower third, ticker, bug); live 90 s, studio 45 s, package 36 s; 840 s airtime; signal-loss and uplink fallbacks |
| Audience | Accuracy, completeness, relevance and trust sampled every four seconds; `confidence = 0.34 accuracy + 0.28 completeness + 0.24 relevance + 0.14 trust` |
| Generation | All captions, lower thirds, ticker copy, interview answers and package scripts come from local templates and seeded RNG. No network calls, no external AI |

Determinism is a design constraint: simulation code never calls `Math.random`. Given a seed, the city, events, witnesses, claims and verdicts are identical. The chosen seed is written into the address bar, so every night can be replayed; a new night advances the seed deterministically. Rendering effects use their own seeded streams, and only audio noise is random.

## Architecture

Pure ES modules, no bundler and no build step. Three.js r160 is vendored under `vendor/`.

```
index.html          shell and every panel
styles.css          broadcast-graphics visual system
app.js              module entry, boot error surface
src/main.js         composition root and frame loop
src/core/           seeded RNG, math and formatting
src/sim/            world, content, event engine, reporters, dialogue, sources, clips
src/desk/           rundown, compositor, package assembly, audience model
src/render/         city, newsroom, camera-feed rig, textures, view
src/ui/             DOM control surface, broadcast compositor, WebAudio desk
tests/              Node validation suite and browser-stub smoke tests
vendor/             three.js and its licence
```

`src/core`, `src/sim` and `src/desk` are DOM-free and Three-free, which is why the validation suite can run them in Node. The renderer owns one scene and one WebGL context: interior meshes live on layer 1, city meshes on layer 0, and the feed rig renders the same scene from 26 cached camera targets at 320×180. The on-air canvas is composited in 2D at 960×540 from those cached frames.

### Performance

- **Batched city.** Static geometry is baked into material batches; building windows share five textures with tiling baked into UVs. The district is 138 scene objects and 183 draw calls instead of 1130 meshes.
- **Frame-scoped queries.** `feedList`, `activeEvents` and `venueActivity` are memoised for the current simulation tick and invalidated by `Simulation.update`.
- **Budgeted readbacks.** A token bucket rations GPU readbacks (12 credits/s; 1 per preview, 2 for the studio frame), and the wall refreshes in small batches.
- **Off-tick captures.** Clip frames receive a capture slot immediately; the feed rig encodes at most one JPEG per render tick and fills the frame in place.
- **Adaptive resolution.** Smoothed frame time steps the renderer pixel ratio between 0.7 and 1.5 and lowers feed cadence on slow machines.
- **Diff-based UI.** Panels, the scanner, air aside and the memo modal only write markup when their content changes.
- **Lifecycle.** Feed targets, merged geometry, material textures, clip holds, audio timers and image caches are released on page unload.

## Validate

```sh
node --test tests/simulation.test.mjs   # 41 behavioural checks
node tests/ui-smoke.mjs                # optional: npm install --no-save jsdom
node tests/scene-smoke.mjs             # optional: builds city and newsroom without WebGL
```

The suite covers event independence, seed determinism, live-feed correspondence, reporter travel, recall and exhaustion, interview grounding, evidence immutability, verification history, package assembly and accounting, rundown playback, signal loss and uplink fallback, airtime exhaustion, audience response and a full twenty-minute session. The DOM suite adds focus handling, modal scroll retention, scanner novelty, wall resolution and panel diffing; the scene suite enforces the draw-call budget. Results and limitations are recorded in [EVIDENCE.md](EVIDENCE.md).

## Deploy

The Pages workflow stages `index.html`, `styles.css`, `app.js`, `.nojekyll`, `src/` and `vendor/`, then publishes the static tree. See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Credits and licence

Code and content: KBX 9 project, MIT licence. [Three.js](https://threejs.org/) r160 is included under the MIT licence in `vendor/THREE-LICENSE.txt`. All city names, stations, teams, businesses and people are fictional.
