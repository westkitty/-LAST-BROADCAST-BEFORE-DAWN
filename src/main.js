/**
 * Boot: one shared simulation, one newsroom desk, one renderer, one UI.
 */
import { Simulation } from './sim/engine.js';
import { NewsDesk } from './desk/desk.js';
import { CityView } from './render/view.js';
import { BroadcastView } from './ui/broadcast.js';
import { NewsroomUI } from './ui/ui.js';
import { NewsroomAudio } from './ui/audio.js';

function readSeed() {
  const params = new URLSearchParams(window.location.search);
  const raw = params.get('seed');
  if (raw !== null) {
    const parsed = Number(raw);
    if (Number.isFinite(parsed)) return Math.abs(Math.floor(parsed)) % 1_000_000_000;
    let hash = 0;
    for (let i = 0; i < raw.length; i += 1) hash = (hash * 31 + raw.charCodeAt(i)) | 0;
    return Math.abs(hash);
  }
  return Math.floor(Math.random() * 1_000_000_000);
}

function pinSeed(seed) {
  const url = new URL(window.location.href);
  if (url.searchParams.get('seed') === String(seed)) return;
  url.searchParams.set('seed', String(seed));
  window.history.replaceState(null, '', url);
}

export async function boot() {
  const seed = readSeed();
  // Every night is reproducible: the chosen seed lives in the address bar.
  pinSeed(seed);
  const sim = new Simulation({ seed });
  const desk = new NewsDesk({ sim, seed });

  const canvas = document.getElementById('scene');
  if (!canvas) throw new Error('Scene canvas missing from the document.');
  const view = new CityView({ canvas, sim, desk });

  const airCanvas = document.getElementById('air-canvas');
  const broadcast = new BroadcastView({ canvas: airCanvas, sim, desk, view });
  const audio = new NewsroomAudio();
  const ui = new NewsroomUI({ sim, desk, view, broadcast, audio, seed });
  view.pickHandler = (venueId) => ui.openVenue(venueId);
  view.onContextLost = () => ui.toast('Graphics context lost. Reload the desk to restore the picture.', 'warn');

  const footReps = document.getElementById('foot-reps');
  if (footReps) footReps.textContent = String(sim.reporters.agents.length);
  const wallNote = document.getElementById('wall-count-note');
  if (wallNote) wallNote.textContent = `${sim.feedList().length} feeds`;
  document.documentElement.style.setProperty('--seed', String(seed));

  let last = performance.now();
  let frames = 0;
  function frame(now) {
    const raw = (now - last) / 1000;
    last = now;
    const dt = Math.min(0.06, Math.max(0, raw));
    if (!ui.paused && !sim.ended) {
      const scaled = dt * ui.speed;
      sim.update(scaled);
      desk.update(scaled);
    }
    view.update(dt, {
      mode: ui.mode,
      focusFeed: ui.focusFeed,
      selectedVenueId: ui.selectedVenueId,
    });
    ui.update(dt);
    frames += 1;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // Exposed deliberately: the validation suite can inspect the same objects the
  // player is using without reaching into private state.
  window.__LBB = {
    sim,
    desk,
    view,
    ui,
    broadcast,
    seed,
    get frames() {
      return frames;
    },
  };
  const teardown = () => {
    audio.dispose();
    ui.dispose();
    desk.dispose();
    view.dispose();
    broadcast.dispose();
  };
  window.addEventListener('beforeunload', teardown);
  window.addEventListener('pagehide', teardown, { once: true });
  return window.__LBB;
}
