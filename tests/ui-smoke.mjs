/**
 * DOM smoke test for the newsroom UI.
 *
 * jsdom is not a browser and cannot run WebGL, so the renderer, broadcast
 * compositor and audio engine are represented by recording stubs. Everything
 * else - the simulation, the desk, and the real NewsroomUI class - runs for
 * real against index.html. The point is to exercise every panel and modal and
 * catch missing element ids, undefined API calls and template errors.
 *
 * Optional dependency: npm install --no-save jsdom
 */
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');

let JSDOM;
try {
  ({ JSDOM } = await import('jsdom'));
} catch {
  console.log('ui-smoke: jsdom not installed - skipping (npm install --no-save jsdom)');
  process.exit(0);
}

const html = await readFile(resolve(root, 'index.html'), 'utf8');
const dom = new JSDOM(html, { url: 'http://localhost/?seed=4242', pretendToBeVisual: true });
const { window } = dom;

/* --- expose a minimal browser to the ES modules ------------------------- */

globalThis.window = window;
globalThis.document = window.document;
Object.defineProperty(globalThis, 'navigator', { value: window.navigator, configurable: true });
globalThis.HTMLElement = window.HTMLElement;
globalThis.HTMLCanvasElement = window.HTMLCanvasElement;
globalThis.Element = window.Element;
globalThis.Node = window.Node;
globalThis.getComputedStyle = window.getComputedStyle.bind(window);
globalThis.requestAnimationFrame = window.requestAnimationFrame.bind(window);
globalThis.cancelAnimationFrame = window.cancelAnimationFrame.bind(window);
window.HTMLElement.prototype.scrollIntoView = function scrollIntoView() {};

const gradient = { addColorStop() {} };
function context2d() {
  return {
    canvas: null,
    globalAlpha: 1,
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    font: '10px sans-serif',
    clearRect() {},
    fillRect() {},
    strokeRect() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    ellipse() {},
    stroke() {},
    fill() {},
    save() {},
    restore() {},
    translate() {},
    rotate() {},
    scale() {},
    setTransform() {},
    drawImage() {},
    fillText() {},
    strokeText() {},
    measureText(text) { return { width: String(text).length * 6 }; },
    createLinearGradient() { return gradient; },
    createRadialGradient() { return gradient; },
    putImageData() {},
    getImageData() { return { data: new Uint8ClampedArray(4) }; },
  };
}
window.HTMLCanvasElement.prototype.getContext = function getContext() { return context2d(); };
window.HTMLCanvasElement.prototype.toDataURL = function toDataURL() { return 'data:image/jpeg;base64,'; };

class StubResizeObserver { observe() {} unobserve() {} disconnect() {} }
window.ResizeObserver = StubResizeObserver;
globalThis.ResizeObserver = StubResizeObserver;

/* --- import the real modules ------------------------------------------- */

const { Simulation } = await import('../src/sim/engine.js');
const { NewsDesk } = await import('../src/desk/desk.js');
const { NewsroomUI } = await import('../src/ui/ui.js');

const sim = new Simulation({ seed: 4242 });
sim.attachFrameProvider(() => 'data:image/jpeg;base64,');
const desk = new NewsDesk({ sim, seed: 4242 });

const calls = { preview: 0, render: 0, venue: null };
const view = {
  previewCanvas() { calls.preview += 1; return null; },
  studioCanvas() { return null; },
  setSelectedVenue(id) { calls.venue = id; },
  cycleNewsroomShot() {
    calls.shots = (calls.shots ?? 0) + 1;
    return { id: 'floor', label: 'FLOOR' };
  },
  update() {},
};
const broadcast = { render() { calls.render += 1; } };
const audio = new Proxy({}, {
  get(target, key) {
    if (key === 'toggle') return () => true;
    if (key === 'ensure') return () => {};
    if (!(key in target)) target[key] = () => {};
    return target[key];
  },
});

const failures = [];
function check(label, fn) {
  try {
    fn();
    console.log(`  ok   ${label}`);
  } catch (error) {
    failures.push({ label, error });
    console.log(`  FAIL ${label}: ${error.message}`);
  }
}
function assert(condition, message) {
  if (!condition) throw new Error(message);
}

/* --- element contract --------------------------------------------------- */

const ids = [
  'stat-onair', 'stat-clock', 'stat-session', 'stat-ops', 'stat-airtime', 'stat-trust',
  'session-fill', 'stage-body', 'scene-wrap', 'wall-view', 'air-view', 'wall-grid', 'air-aside',
  'live-chip', 'live-chip-text', 'scene-caption', 'city-hint', 'stage-hint',
  'panel-stories', 'panel-reporters', 'panel-sources', 'panel-rundown', 'panel-audience',
  'scanner-list', 'scanner-note', 'ticker-window', 'ticker-track', 'modal-root', 'toast-root',
  'foot-mode', 'foot-seed', 'foot-status', 'btn-audio', 'btn-pause', 'air-badge', 'wall-count',
];
console.log('document contract');
check('every id used by NewsroomUI exists', () => {
  const missing = ids.filter((id) => !window.document.getElementById(id));
  assert(missing.length === 0, `missing ids: ${missing.join(', ')}`);
});

/* --- construction and briefing ----------------------------------------- */

const ui = new NewsroomUI({ sim, desk, view, broadcast, audio, seed: 4242 });

console.log('briefing');
check('opens on the briefing, paused', () => {
  assert(ui.modal === 'brief', 'briefing modal not open');
  assert(ui.paused === true, 'session should start paused');
  assert(window.document.querySelector('.modal-card h2').textContent.length > 0, 'modal has no title');
  assert(window.document.querySelector('[data-action="begin"]'), 'no begin button');
});
check('the briefing cannot be dismissed before the night starts', () => {
  ui.closeModal();
  assert(ui.modal === 'brief', 'briefing was dismissed');
  assert(ui.started === false, 'night started without the player');
});
check('story list is empty and wall is built', () => {
  assert(ui.wallTiles.length === sim.feedList().length, `wall tiles ${ui.wallTiles.length}`);
  assert(ui.dom.wallGrid.querySelectorAll('.wall-tile').length === 26, 'wall tile markup');
});

console.log('session start');
window.document.querySelector('[data-action="begin"]').click();
check('begin closes the modal and starts the clock', () => {
  assert(ui.started === true, 'started flag');
  assert(ui.paused === false, 'still paused');
  assert(ui.modal === null, 'modal still open');
});

function advance(seconds, step = 0.5) {
  for (let i = 0; i < seconds; i += step) {
    sim.update(step);
    desk.update(step);
  }
  for (let i = 0; i < 4; i += 1) ui.update(0.3);
}

advance(260);
check('frame update renders every panel', () => {
  assert(window.document.querySelectorAll('#panel-stories .story-card').length > 0, 'no story cards');
  assert(window.document.querySelectorAll('#panel-reporters .reporter').length === 6, 'reporter cards');
  assert(window.document.querySelector('#panel-audience .confidence-number'), 'no audience number');
  assert(window.document.querySelectorAll('#scanner-list .scan-item').length > 0, 'scanner empty');
});
check('signature moment produced concurrent events', () => {
  const signature = sim.events.filter((event) => event.signature);
  assert(signature.length === 3, `expected 3 signature events, got ${signature.length}`);
  const active = sim.events.filter((event) => event.start <= 260 && 260 < event.end);
  assert(active.length >= 3, `only ${active.length} events active at 04:16`);
});

/* --- story and dispatch ------------------------------------------------- */

const active = sim.activeEventsSnapshot();
const story = active[0];
console.log('story modal');
check('opens a story with timeline, claims and witnesses', () => {
  ui.openStory(story.id);
  const card = window.document.querySelector('.modal-card');
  assert(card, 'no modal card');
  assert(card.textContent.includes(story.title), 'story title missing');
  assert(card.querySelectorAll('.timeline li').length === sim.eventById(story.id).stages.length, 'timeline');
  assert(card.querySelectorAll('.claim').length > 0, 'claims missing');
  assert(card.querySelectorAll('.witness').length > 0, 'witnesses missing');
  assert(calls.venue === story.placeId, 'selected venue not pushed to the view');
});
check('verification can be requested from a claim row', () => {
  const button = Array.from(window.document.querySelectorAll('[data-action="verify"]'))
    .find((entry) => !entry.disabled);
  assert(button, 'no enabled verify button');
  button.click();
  assert(sim.verification.requests.length > 0, 'no verification request');
  assert(sim.resources < 100, 'verification should cost budget');
});
check('dispatch modal lists six crews and dispatches one', () => {
  window.document.querySelector('[data-action="dispatch"]').click();
  const rows = window.document.querySelectorAll('.dispatch-row');
  assert(rows.length === 6, `expected 6 rows, got ${rows.length}`);
  const button = Array.from(window.document.querySelectorAll('[data-action="do-dispatch"]'))
    .find((entry) => !entry.disabled);
  assert(button, 'no dispatch button available');
  button.click();
  assert(sim.reporters.agents.some((agent) => agent.state === 'enroute' || agent.state === 'scene'), 'nobody dispatched');
});

advance(140);
check('reporter arrives and the story shows a crew on scene', () => {
  const agent = sim.reporters.agents.find((entry) => entry.onScene);
  assert(agent, 'no reporter reached a scene');
  const eventAtScene = sim.activeEventsSnapshot().find((entry) => entry.placeId === agent.placeId);
  assert(eventAtScene, 'reporter is on scene with no active event');
  ui.openStory(eventAtScene.id);
  const text = window.document.querySelector('.modal-card').textContent;
  assert(text.includes('CREW ON SCENE'), 'crew on scene not shown');
  assert(window.document.querySelector('[data-action="golive"]'), 'no cut live button');
});

/* --- interview --------------------------------------------------------- */

console.log('interview');
check('structured interview opens and answers three rounds', () => {
  ui.openStory(active[0].id);
  const witnessButton = Array.from(window.document.querySelectorAll('[data-action="interview"]'))
    .find((entry) => !entry.disabled);
  assert(witnessButton, 'no interview button');
  witnessButton.click();
  assert(ui.modal === 'interview', 'interview modal did not open');
  for (let round = 0; round < 3; round += 1) {
    const option = window.document.querySelector('[data-action="ask"]');
    assert(option, `no question in round ${round}`);
    option.click();
  }
  assert(window.document.querySelectorAll('.exchange').length === 3, 'transcript should have 3 exchanges');
  window.document.querySelector('[data-action="wrap-interview"]').click();
  assert(ui.interview === null, 'interview not cleared');
  assert(sim.quotes.length > 0, 'no quotes logged');
  const logged = Array.from(window.document.querySelectorAll('.toast'))
    .filter((toast) => toast.textContent.includes('Interview logged'));
  assert(logged.length === 1, `interview logged ${logged.length} times`);
});

/* --- package ----------------------------------------------------------- */

console.log('package');
advance(30);
let clipEvent = null;
let clips = [];
for (const event of sim.events) {
  const found = sim.recorder.forEvent(event.id);
  if (found.length >= 2) {
    clipEvent = event;
    clips = found;
    break;
  }
}
check('recorded material exists for a developing story', () => {
  assert(clipEvent, 'no event accumulated two clips');
  assert(clips[0].thumb, 'clip thumbnails are missing');
  assert(clips[0].caption, 'clip captions are missing');
});
if (clipEvent) {
  check('package builder assembles and queues a package', () => {
    ui.openPackage(clipEvent.id);
    const clipButtons = window.document.querySelectorAll('[data-action="toggle-clip"]');
    assert(clipButtons.length >= 2, 'clip picker empty');
    clipButtons[1].click();
    const claimButtons = window.document.querySelectorAll('[data-action="toggle-claim"]');
    if (claimButtons.length) claimButtons[0].click();
    const build = window.document.querySelector('[data-action="build-package"]');
    assert(build && !build.disabled, 'assemble button unavailable');
    build.click();
    assert(desk.packages.length === 1, 'package not crafted');
    assert(desk.rundown.length === 1, 'package not queued');
    assert(desk.packages[0].scores.quality > 0, 'package has no quality score');
  });
}

/* --- going live -------------------------------------------------------- */

console.log('broadcast');
check('cut a live camera to air', () => {
  const feed = sim.feedList().find((entry) => entry.available && entry.subjectEventId);
  assert(feed, 'no live feed with a subject');
  ui.openGoLive(feed.id);
  const claims = window.document.querySelectorAll('[data-action="golive-claim"]');
  if (claims.length) claims[0].click();
  window.document.querySelector('[data-action="cut-now"]').click();
  assert(desk.onAir === true, 'desk did not go on air');
  assert(desk.compositor.current.kind === 'live', 'wrong segment kind');
  assert(desk.compositor.current.feedId === feed.id, 'wrong feed on air');
});
check('compositor advances and the audience responds', () => {
  for (let i = 0; i < 30; i += 1) {
    sim.update(1);
    desk.update(1);
  }
  ui.update(0.016);
  assert(desk.compositor.current.seconds >= 29, 'segment clock frozen');
  const snap = desk.audience.snapshot();
  assert(snap.history.length > 0, 'no audience history');
  assert(snap.confidence >= 0 && snap.confidence <= 100, 'confidence out of range');
});
check('air next takes the package from the rundown', () => {
  const result = desk.airNext();
  assert(result.ok, result.reason ?? 'airNext failed');
  assert(desk.compositor.current.kind === 'package', 'package did not air');
});
check('off air leaves the compositor idle', () => {
  desk.offAir();
  assert(desk.onAir === false, 'still on air');
  ui.renderRundown();
  assert(window.document.querySelector('#panel-rundown .onair-card.off'), 'off-air card missing');
});

/* --- corrections -------------------------------------------------------- */

console.log('correction');
check('a refuted, aired claim exposes a correction control', () => {
  const candidate = sim.activeEventsSnapshot()
    .map((story) => ({ story, feed: sim.feedList().find((entry) => entry.available && entry.eventIds.includes(story.id)) }))
    .find((entry) => entry.feed);
  assert(candidate, 'no active story with a live camera');
  const claim = sim.eventById(candidate.story.id).claims[0];
  claim.status = 'refuted';
  const cut = desk.cutToFeed(candidate.feed.id, { claimIds: [claim.id] });
  assert(cut.ok, cut.reason ?? 'could not air the claim');
  sim.update(0.5);
  desk.update(0.5);
  ui.openStory(candidate.story.id);
  const button = window.document.querySelector('[data-action="correction"]');
  assert(button, 'no correction button on a refuted, aired claim');
  button.click();
  assert(desk.corrections.length === 1, 'correction was not issued');
  assert(desk.compositor.current?.kind === 'correction', 'correction did not go to air');
  desk.offAir();
});

/* --- every view and modal ---------------------------------------------- */

console.log('views and modals');
check('all four views switch', () => {
  for (const mode of ['newsroom', 'city', 'wall', 'air']) {
    ui.setMode(mode);
    assert(window.document.getElementById('stage-body').dataset.mode === mode, `mode ${mode}`);
    ui.update(0.02);
  }
  assert(calls.render > 0, 'air view never drew the broadcast canvas');
  ui.setMode('newsroom');
});
check('wall previews draw without a renderer', () => {
  ui.setMode('wall');
  ui.refreshWall(true);
  assert(calls.preview >= 12, `preview stub called ${calls.preview} times`);
});
check('studio camera shots cycle and return to the newsroom view', () => {
  ui.setMode('city');
  const button = window.document.getElementById('shot-cycle');
  assert(button.hidden === true, 'shot control should hide outside the newsroom');
  ui.cycleShot();
  assert(ui.mode === 'newsroom', 'shot cycle did not return to the newsroom');
  assert(button.hidden === false, 'shot control did not reappear');
  assert(button.textContent.includes('FLOOR'), 'shot label did not update');
});
check('every modal renders', () => {
  const before = failures.length;
  ui.openBriefing();
  ui.openModal('help');
  ui.openVenue(sim.events[0].placeId);
  ui.openDispatch(sim.events[0].placeId, sim.events[0].id);
  ui.openStory(sim.events[0].id);
  ui.openPackage(sim.events[0].id);
  ui.openGoLive(sim.feedList()[0].id);
  ui.openDebrief();
  assert(failures.length === before, 'a modal render threw');
  assert(window.document.querySelector('.modal-card'), 'debrief modal missing');
});
check('debrief reports validation and coverage', () => {
  const text = window.document.querySelector('.modal-card').textContent;
  assert(text.includes('Event independence'), 'no independence line');
  assert(text.includes('Live-feed correspondence'), 'no correspondence line');
  assert(text.includes('Audience response'), 'no audience line');
  assert(window.document.querySelectorAll('.coverage-row').length > 0, 'no coverage rows');
  assert(window.document.querySelector('[data-action="restart"]'), 'no restart control');
});

/* --- session end ------------------------------------------------------- */

console.log('session end');
check('debrief opens automatically when the clock expires', () => {
  ui.closeModal();
  ui.debriefShown = false;
  while (sim.t < sim.duration) {
    sim.update(0.5);
    desk.update(0.5);
  }
  ui.update(0.3);
  assert(sim.ended === true, 'session did not end');
  assert(ui.modal === 'debrief', 'debrief did not open');
  assert(ui.paused === true, 'session not paused at dawn');
});

/* --- interaction hygiene ------------------------------------------------ */

console.log('interaction');
check('Space on a focused control does not toggle the clock', () => {
  const was = ui.paused;
  const button = window.document.getElementById('btn-audio');
  button.dispatchEvent(new window.KeyboardEvent('keydown', { key: ' ', bubbles: true }));
  assert(ui.paused === was, 'Space double-fired on a focused button');
  window.document.dispatchEvent(new window.KeyboardEvent('keydown', { key: ' ', bubbles: true }));
  assert(ui.paused === !was, 'Space stopped toggling the clock outside controls');
  ui.paused = was;
});
check('the wall requests full-resolution cached frames', () => {
  ui.setMode('wall');
  const canvas = window.document.querySelector('#wall-grid .wall-tile canvas');
  assert(canvas, 'no wall tile canvas');
  assert(canvas.width === 320 && canvas.height === 180, `wall tile is ${canvas.width}x${canvas.height}`);
});
check('the scanner NEW count clears after the entries are shown', () => {
  ui.scannerSeen = new Set();
  ui.renderScanner();
  const firstName = window.document.getElementById('scanner-note').textContent;
  const first = Number(firstName.match(/(\d+) NEW/)?.[1] ?? NaN);
  assert(first > 0, `first pass showed ${firstName}`);
  ui.renderScanner();
  const secondName = window.document.getElementById('scanner-note').textContent;
  assert(/ 0 NEW$/.test(secondName), `NEW never cleared: ${secondName}`);
});
check('a returning crew is labelled as returning, not in house', () => {
  const agent = sim.reporters.agents[0];
  agent.state = 'returning';
  agent.arriveT = sim.t + 12;
  ui.renderReporters();
  const card = window.document.querySelector('#panel-reporters .reporter');
  assert(card.textContent.includes('RETURNING'), 'returning crew shown as in house');
});
check('unchanged panels keep their DOM nodes', () => {
  ui.renderStories();
  const first = window.document.querySelector('#panel-stories .story-card');
  assert(first, 'no story card');
  ui.renderStories();
  const second = window.document.querySelector('#panel-stories .story-card');
  assert(first === second, 'story panel was rebuilt without a change');
});
check('re-rendering a long story keeps the reader in place', () => {
  ui.openStory(sim.events[0].id);
  const body = window.document.querySelector('.modal-body');
  body.scrollTop = 64;
  ui.render();
  assert(window.document.querySelector('.modal-body').scrollTop === 64, 'modal jumped to the top');
  ui.closeModal();
});

/* --- report ------------------------------------------------------------ */

console.log(`ui-smoke: ${failures.length} failure${failures.length === 1 ? '' : 's'}`);
for (const failure of failures) console.error(failure.error.stack);
if (failures.length) process.exit(1);
window.close();
