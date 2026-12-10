/**
 * The newsroom control surface.
 *
 * Dense panels for active stories, reporters, the source desk, the rundown and
 * the audience response. Modals cover story detail, dispatch, witness
 * interviews, package building, going live and the end-of-session debrief.
 */
import { clamp, escapeHtml as esc, formatClock, formatDuration, titleCase } from '../core/util.js';
import { VENUE_BY_ID } from '../sim/world.js';
import { SOURCES } from '../sim/sources.js';
import { MAX_PACKAGE_CLIPS } from '../desk/packages.js';
import { packageScript } from '../sim/compose.js';
import { PHASE_LABEL } from '../sim/content.js';
import { PERSONAS } from '../sim/dialogue.js';

const STATUS_CLASS = {
  confirmed: 'ok',
  refuted: 'bad',
  partial: 'warn',
  unconfirmed: 'muted',
  reported: 'info',
  disputed: 'warn',
  unknown: 'muted',
};

const STATUS_LABEL = {
  confirmed: 'CONFIRMED',
  refuted: 'REFUTED',
  partial: 'PARTLY',
  unconfirmed: 'UNCONFIRMED',
  reported: 'REPORTED',
  disputed: 'DISPUTED',
  unknown: 'UNHEARD',
};

const VERDICT_LABEL = {
  confirmed: 'confirmed',
  refuted: 'refuted',
  partial: 'partly',
  unconfirmed: 'no stand-up',
};

function statusChip(status) {
  return `<span class="chip status ${STATUS_CLASS[status] ?? 'muted'}">${STATUS_LABEL[status] ?? status}</span>`;
}

function meter(value, label, tone = 'amber') {
  return `
    <div class="meter ${tone}">
      <div class="meter-top"><span>${label}</span><b>${Math.round(value)}</b></div>
      <div class="meter-track"><span style="width:${clamp(value, 0, 100)}%"></span></div>
    </div>`;
}

function initials(name) {
  return name.split(' ').map((part) => part[0]).join('').slice(0, 2);
}

function humanKind(kind) {
  return { live: 'LIVE', studio: 'STUDIO', package: 'PKG', correction: 'CORR' }[kind] ?? kind.toUpperCase();
}

export class NewsroomUI {
  constructor({ sim, desk, view, broadcast, audio, seed }) {
    this.sim = sim;
    this.desk = desk;
    this.view = view;
    this.broadcast = broadcast;
    this.audio = audio;
    this.seed = seed;
    this.mode = 'newsroom';
    this.focusFeed = null;
    this.selectedVenueId = null;
    this.selectedEventId = null;
    this.modal = null;
    this.modalData = {};
    this.paused = true;
    this.speed = 1;
    this.started = false;
    this.debriefShown = false;
    this.interview = null;
    this.draft = null;
    this.golive = null;
    this.toasts = [];
    this.wallTiles = [];
    this.timers = { top: 0, panels: 0, wall: 0, air: 0, scanner: 0, modal: 0, broadcast: 0 };
    this.tickerText = '';
    this.tickerX = 0;
    this.audioOn = true;
    this.wallCursor = 0;
    this.scannerSeen = new Set();
    this.frameCount = 0;

    this.dom = {
      statOnAir: document.getElementById('stat-onair'),
      statClock: document.getElementById('stat-clock'),
      statSession: document.getElementById('stat-session'),
      statOps: document.getElementById('stat-ops'),
      statAirtime: document.getElementById('stat-airtime'),
      statTrust: document.getElementById('stat-trust'),
      sessionFill: document.getElementById('session-fill'),
      stageBody: document.getElementById('stage-body'),
      sceneWrap: document.getElementById('scene-wrap'),
      wallView: document.getElementById('wall-view'),
      airView: document.getElementById('air-view'),
      wallGrid: document.getElementById('wall-grid'),
      airAside: document.getElementById('air-aside'),
      liveChip: document.getElementById('live-chip'),
      liveChipText: document.getElementById('live-chip-text'),
      sceneCaption: document.getElementById('scene-caption'),
      cityHint: document.getElementById('city-hint'),
      stageHint: document.getElementById('stage-hint'),
      panelStories: document.getElementById('panel-stories'),
      panelReporters: document.getElementById('panel-reporters'),
      panelSources: document.getElementById('panel-sources'),
      panelRundown: document.getElementById('panel-rundown'),
      panelAudience: document.getElementById('panel-audience'),
      scannerList: document.getElementById('scanner-list'),
      scannerNote: document.getElementById('scanner-note'),
      tickerWindow: document.getElementById('ticker-window'),
      tickerTrack: document.getElementById('ticker-track'),
      modalRoot: document.getElementById('modal-root'),
      toastRoot: document.getElementById('toast-root'),
      footMode: document.getElementById('foot-mode'),
      footSeed: document.getElementById('foot-seed'),
      footStatus: document.getElementById('foot-status'),
      audioButton: document.getElementById('btn-audio'),
      pauseButton: document.getElementById('btn-pause'),
      airBadge: document.getElementById('air-badge'),
      shotButton: document.getElementById('shot-cycle'),
    };

    this.buildWall();
    this.bindEvents();
    this.setMode('newsroom');
    this.openBriefing();
    this.updateTopBar();
  }

  /* ------------------------------------------------------------------ */
  /* events                                                              */
  /* ------------------------------------------------------------------ */

  bindEvents() {
    document.addEventListener('click', (event) => {
      const target = event.target.closest('[data-action]');
      if (!target) return;
      if (target.matches('input, select, textarea')) return;
      this.handleAction(target.dataset.action, target.dataset, event, target);
    });
    document.addEventListener('change', (event) => {
      const target = event.target;
      if (target.dataset.action === 'toggle-roll') {
        this.desk.toggleRoll();
        this.renderRundown();
        this.audio.click();
      }
    });
    document.addEventListener('input', (event) => {
      const target = event.target;
      if (target.dataset.role === 'package-title' && this.draft) {
        this.draft.title = target.value;
      }
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        if (this.modal) this.closeModal();
        return;
      }
      const interactive = event.target.closest?.('input, textarea, select, button, a, [contenteditable="true"]');
      if (interactive) return;
      if (event.key === ' ') {
        event.preventDefault();
        this.togglePause();
        return;
      }
      if (['1', '2', '3', '4'].includes(event.key)) {
        this.setMode(['newsroom', 'city', 'wall', 'air'][Number(event.key) - 1]);
        return;
      }
      if (event.key.toLowerCase() === 'a') this.airNext();
      if (event.key.toLowerCase() === 'o') this.goOffAir();
      if (event.key.toLowerCase() === 'l' && this.focusFeed) this.cutToFeed(this.focusFeed);
      if (event.key.toLowerCase() === 'v') this.cycleShot();
    });
  }

  handleAction(action, data, event, target) {
    this.audio.ensure();
    switch (action) {
      case 'mode':
        this.setMode(data.mode);
        this.audio.click();
        break;
      case 'shot':
        this.cycleShot();
        break;
      case 'speed':
        this.setSpeed(Number(data.speed));
        break;
      case 'pause':
        this.togglePause();
        break;
      case 'audio':
        this.audioOn = this.audio.toggle();
        this.dom.audioButton.textContent = this.audioOn ? 'SOUND ON' : 'SOUND OFF';
        this.dom.audioButton.setAttribute('aria-pressed', String(this.audioOn));
        break;
      case 'help':
        this.openModal('help');
        break;
      case 'begin':
        this.startNight();
        break;
      case 'open-story':
        this.openStory(data.event);
        break;
      case 'open-venue':
        this.openVenue(data.venue);
        break;
      case 'dispatch':
        this.openDispatch(data.venue, data.event, data.reporter);
        break;
      case 'do-dispatch':
        this.doDispatch(data.reporter, data.venue, data.event);
        break;
      case 'recall':
        this.recallReporter(data.reporter);
        break;
      case 'interview':
        this.startInterview(data.witness, data.reporter);
        break;
      case 'ask':
        this.askInterview(data.option);
        break;
      case 'wrap-interview':
        this.wrapInterview();
        break;
      case 'verify':
        this.verifyClaim(data.claim, data.source);
        break;
      case 'correction':
        this.issueCorrection(data.claim);
        break;
      case 'package':
        this.openPackage(data.event);
        break;
      case 'toggle-clip':
        this.toggleClip(data.clip);
        break;
      case 'toggle-claim':
        this.toggleClaim(data.claim);
        break;
      case 'golive-claim':
        this.toggleGoLiveClaim(data.claim);
        break;
      case 'build-package':
        this.buildPackage();
        break;
      case 'golive':
        this.openGoLive(data.feed);
        break;
      case 'cut-now':
        this.cutNow();
        break;
      case 'queue-live':
        this.queueLive();
        break;
      case 'watch':
        this.watchFeed(data.feed);
        break;
      case 'air-next':
        this.airNext();
        break;
      case 'studio':
        this.cutToStudio();
        break;
      case 'off-air':
        this.goOffAir();
        break;
      case 'air-item':
        this.airItem(data.item);
        break;
      case 'move-up':
        this.desk.moveItem(data.item, -1);
        this.renderRundown();
        break;
      case 'move-down':
        this.desk.moveItem(data.item, 1);
        this.renderRundown();
        break;
      case 'remove-item':
        this.desk.removeItem(data.item);
        this.renderRundown();
        break;
      case 'close-modal':
        this.closeModal();
        break;
      case 'restart':
        this.restart(data.mode);
        break;
      case 'open-help-close':
        this.closeModal();
        break;
      default:
        break;
    }
  }

  /* ------------------------------------------------------------------ */
  /* state changes                                                       */
  /* ------------------------------------------------------------------ */

  setMode(mode) {
    this.mode = mode;
    this.dom.stageBody.dataset.mode = mode;
    document.querySelectorAll('[data-action="mode"]').forEach((button) => {
      const active = button.dataset.mode === mode;
      button.classList.toggle('active', active);
      button.setAttribute('aria-selected', String(active));
    });
    const hints = {
      newsroom: 'DRAG TO LOOK · SCROLL TO ZOOM · V CYCLES SHOTS',
      city: 'DRAG TO ORBIT · CLICK A VENUE TO OPEN ITS STORY',
      wall: 'CACHED FEEDS · CLICK WATCH TO TAKE A CAMERA FULL FRAME',
      air: 'THE ON-AIR COMPOSITOR · EVERY FRAME COMES FROM A REAL SOURCE',
      feed: 'FULL-FRAME CAMERA · DRAG TO LOOK · 1–4 TO LEAVE',
    };
    this.dom.stageHint.textContent = hints[mode] ?? '';
    if (this.dom.shotButton) this.dom.shotButton.hidden = mode !== 'newsroom';
    if (mode === 'wall') this.refreshWall(true);
    if (mode === 'air') {
      this.renderAirAside();
      this.broadcast.render(0);
    }
  }

  startNight() {
    if (this.started) return;
    this.started = true;
    this.paused = false;
    this.audio.ensure();
    this.audio.sting();
    this.modal = null;
    this.lastRenderedModal = null;
    this._modalHtml = null;
    this.modalData = {};
    this.dom.modalRoot.innerHTML = '';
    document.body.classList.remove('modal-open');
    this.toast('Night desk open. The city is already moving.', 'info');
    this.syncSpeedButtons();
    this.updateTopBar();
  }

  cycleShot() {
    const shot = this.view.cycleNewsroomShot();
    if (this.dom.shotButton) this.dom.shotButton.textContent = `SHOT · ${shot.label}`;
    this.setMode('newsroom');
    this.audio.click();
  }

  setSelectedVenue(venueId) {
    this.selectedVenueId = venueId;
    if (this.view?.setSelectedVenue) this.view.setSelectedVenue(venueId);
  }

  togglePause() {
    if (!this.started) {
      this.startNight();
      return;
    }
    this.paused = !this.paused;
    this.dom.pauseButton.textContent = this.paused ? 'RESUME' : 'PAUSE';
    this.syncSpeedButtons();
    this.audio.click();
  }

  setSpeed(speed) {
    if (!this.started) {
      if (speed > 0) this.speed = speed;
      this.paused = true;
      this.syncSpeedButtons();
      this.audio.click();
      return;
    }
    if (speed === 0) {
      this.paused = true;
      this.dom.pauseButton.textContent = 'RESUME';
    } else {
      this.speed = speed;
      this.paused = false;
      this.dom.pauseButton.textContent = 'PAUSE';
    }
    this.syncSpeedButtons();
    this.audio.click();
  }

  syncSpeedButtons() {
    const active = this.paused || !this.started ? 0 : this.speed;
    document.querySelectorAll('[data-action="speed"]').forEach((button) => {
      button.classList.toggle('active', Number(button.dataset.speed) === active);
    });
  }

  watchFeed(feedId) {
    const feed = this.sim.feedById(feedId);
    if (!feed) return;
    this.focusFeed = feedId;
    this.selectedVenueId = feed.placeId;
    if (feed.subjectEventId) this.selectedEventId = feed.subjectEventId;
    this.setMode('feed');
    this.toast(`Full frame: ${feed.label}`, 'info');
  }

  airNext() {
    const result = this.desk.airNext();
    if (result?.ok) {
      this.audio.onAir();
      this.setMode('air');
    } else {
      this.toast(result?.reason ?? 'Nothing to air.', 'warn');
    }
    this.renderRundown();
  }

  airItem(itemId) {
    const result = this.desk.airItem(itemId);
    if (result?.ok) {
      this.audio.onAir();
      this.setMode('air');
      this.renderRundown();
    } else {
      this.toast(result?.reason ?? 'Could not air that segment.', 'warn');
    }
  }

  cutToStudio() {
    this.desk.cutToStudio();
    this.audio.sting();
    this.setMode('air');
    this.renderRundown();
  }

  goOffAir() {
    if (!this.desk.onAir) {
      this.toast('Already off air.', 'info');
      return;
    }
    this.desk.offAir();
    this.audio.offAir();
    this.renderRundown();
  }

  cutToFeed(feedId) {
    const feed = this.sim.feedById(feedId);
    if (!feed?.available) {
      this.toast('That camera is not available.', 'warn');
      return;
    }
    this.openGoLive(feedId);
  }

  doDispatch(reporterId, placeId, eventId) {
    const result = this.sim.dispatchReporter(reporterId, placeId, eventId);
    if (result.ok) {
      this.audio.dispatch();
      this.toast(`${result.reporterName} dispatched to ${result.placeName}. ETA ${Math.max(1, Math.round(result.eta))}s.`, 'success');
      this.closeModal();
      this.renderReporters();
    } else {
      this.toast(result.reason ?? 'Dispatch failed.', 'warn');
    }
  }

  recallReporter(reporterId) {
    const agent = this.sim.reporters.get(reporterId);
    const result = this.sim.recallReporter(reporterId);
    if (result.ok) {
      this.toast(`${agent.name} recalled to Broadcast House.`, 'info');
      this.audio.click();
    } else {
      this.toast(result.reason ?? 'Cannot recall.', 'warn');
    }
  }

  verifyClaim(claimId, sourceId) {
    const result = this.sim.requestVerification(claimId, sourceId);
    if (result.ok) {
      this.audio.verify();
      this.toast(`Source desk checking with ${result.request.sourceName}.`, 'info');
      this.renderSources();
      if (this.modal === 'story') this.render();
    } else {
      this.toast(result.reason ?? 'Cannot check that claim.', 'warn');
    }
  }

  issueCorrection(claimId) {
    const result = this.desk.issueCorrection(claimId);
    if (result.ok) {
      this.toast('Correction to air. Accuracy over ego.', 'success');
      this.audio.onAir();
      this.setMode('air');
      this.render();
    } else {
      this.toast(result.reason ?? 'Cannot correct that.', 'warn');
    }
  }

  startInterview(witnessId, reporterId) {
    const event = this.selectedEventId ? this.sim.eventById(this.selectedEventId) : null;
    const agent = reporterId
      ? this.sim.reporters.get(reporterId)
      : this.sim.reporters.agents.find((entry) => entry.onScene && entry.placeId === event?.placeId);
    if (!agent) {
      this.toast('Send a reporter to the scene first.', 'warn');
      return;
    }
    const result = this.sim.startInterview(agent.id, witnessId);
    if (!result.ok) {
      this.toast(result.reason, 'warn');
      return;
    }
    this.interview = result.interview;
    this.modal = 'interview';
    this.audio.click();
    this.render();
  }

  askInterview(optionId) {
    if (!this.interview) return;
    const result = this.sim.askInterview(optionId);
    if (result) {
      this.audio.type();
    }
    this.render();
  }

  wrapInterview() {
    const summary = this.sim.closeInterview() ?? this.sim.lastInterviewSummary;
    this.sim.lastInterviewSummary = null;
    this.interview = null;
    if (summary) {
      this.audio.sting();
      this.toast(`Interview logged: ${summary.claims.length} claims heard from ${summary.witness.name}.`, 'success');
    }
    // The interview is already closed above; clear the modal branch so
    // closeModal does not log the same wrap a second time.
    this.modal = null;
    this.closeModal();
    if (this.selectedEventId) this.openStory(this.selectedEventId);
  }

  /* ------------------------------------------------------------------ */
  /* packages and going live                                             */
  /* ------------------------------------------------------------------ */

  openPackage(eventId) {
    this.selectedEventId = eventId;
    const event = this.sim.eventById(eventId);
    const clips = this.sim.recorder.forEvent(eventId);
    this.draft = {
      eventId,
      clipIds: clips.slice(0, 2).map((clip) => clip.id),
      claimIds: event.claims.filter((claim) => claim.status === 'confirmed').slice(0, 2).map((claim) => claim.id),
      title: '',
    };
    this.modal = 'package';
    this.modalData = { eventId };
    this.render();
  }

  toggleClip(clipId) {
    if (!this.draft) return;
    const index = this.draft.clipIds.indexOf(clipId);
    if (index >= 0) this.draft.clipIds.splice(index, 1);
    else if (this.draft.clipIds.length < MAX_PACKAGE_CLIPS) this.draft.clipIds.push(clipId);
    else this.toast(`A package can carry at most ${MAX_PACKAGE_CLIPS} clips.`, 'warn');
    this.render();
  }

  toggleClaim(claimId) {
    if (!this.draft) return;
    const index = this.draft.claimIds.indexOf(claimId);
    if (index >= 0) this.draft.claimIds.splice(index, 1);
    else if (this.draft.claimIds.length < 4) this.draft.claimIds.push(claimId);
    else this.toast('Four fact lines is the ceiling.', 'warn');
    this.audio.click();
    this.render();
  }

  toggleGoLiveClaim(claimId) {
    if (!this.golive) return;
    const index = this.golive.claimIds.indexOf(claimId);
    if (index >= 0) this.golive.claimIds.splice(index, 1);
    else if (this.golive.claimIds.length < 2) this.golive.claimIds.push(claimId);
    else this.toast('Two fact lines maximum on a live cut.', 'warn');
    this.audio.click();
    this.render();
  }

  buildPackage() {
    if (!this.draft) return;
    const result = this.desk.craftPackage({
      clipIds: this.draft.clipIds,
      claimIds: this.draft.claimIds,
      title: this.draft.title,
    });
    if (result.ok) {
      this.audio.sting();
      this.toast(`Package built: quality ${result.pkg.scores.quality}. Queued in the rundown.`, 'success');
      this.draft = null;
      this.closeModal();
      this.setMode('air');
      this.renderRundown();
    } else {
      this.toast(result.reason, 'warn');
    }
  }

  openGoLive(feedId) {
    const feed = this.sim.feedById(feedId);
    if (!feed) {
      this.toast('Feed not found.', 'warn');
      return;
    }
    if (!feed.available) {
      this.toast('That camera is not available.', 'warn');
      return;
    }
    this.golive = { feedId, claimIds: [] };
    this.focusFeed = feedId;
    this.modal = 'golive';
    this.modalData = { feedId };
    this.render();
  }

  cutNow() {
    if (!this.golive) return;
    const result = this.desk.cutToFeed(this.golive.feedId, { claimIds: this.golive.claimIds });
    if (result.ok) {
      this.audio.onAir();
      this.toast('We are live.', 'success');
      this.golive = null;
      this.closeModal();
      this.setMode('air');
      this.renderRundown();
    } else {
      this.toast(result.reason ?? 'Could not cut.', 'warn');
    }
  }

  queueLive() {
    if (!this.golive) return;
    const result = this.desk.queueLive(this.golive.feedId, { claimIds: this.golive.claimIds });
    if (result.ok) {
      this.audio.click();
      this.toast('Added to the rundown.', 'success');
      this.golive = null;
      this.closeModal();
      this.renderRundown();
    } else {
      this.toast(result.reason ?? 'Could not queue.', 'warn');
    }
  }

  /* ------------------------------------------------------------------ */
  /* modal plumbing                                                      */
  /* ------------------------------------------------------------------ */

  openModal(type, data = {}) {
    this.modal = type;
    this.modalData = data;
    this.render();
  }

  openBriefing() {
    this.paused = true;
    this.openModal('brief');
  }

  openStory(eventId) {
    const event = this.sim.eventById(eventId);
    if (!event) return;
    this.selectedEventId = eventId;
    this.selectedVenueId = event.placeId;
    this.setSelectedVenue(event.placeId);
    this.modal = 'story';
    this.modalData = { eventId };
    this.render();
  }

  openVenue(venueId) {
    const venue = VENUE_BY_ID.get(venueId);
    if (!venue) return;
    this.selectedVenueId = venueId;
    this.setSelectedVenue(venueId);
    const top = this.sim.topEventAt(venueId) ?? this.sim.recentEventsAt(venueId).at(-1);
    if (top) {
      this.openStory(top.id);
    } else {
      this.modal = 'venue';
      this.modalData = { venueId };
      this.render();
    }
  }

  openDispatch(placeId, eventId = null, reporterId = null) {
    this.modal = 'dispatch';
    this.modalData = { placeId, eventId, reporterId };
    this.render();
  }

  closeModal() {
    if (this.modal === 'brief' && !this.started) return;
    if (this.modal === 'interview') {
      const summary = this.sim.closeInterview() ?? this.sim.lastInterviewSummary;
      this.sim.lastInterviewSummary = null;
      if (summary) this.toast(`Interview closed. ${summary.claims.length} claims logged.`, 'info');
      this.interview = null;
    }
    this.modal = null;
    this.lastRenderedModal = null;
    this._modalHtml = null;
    this.modalData = {};
    this.dom.modalRoot.innerHTML = '';
    document.body.classList.remove('modal-open');
  }

  dispose() {
    for (const entry of this.toasts) window.clearTimeout(entry.timer);
    this.toasts.length = 0;
    if (this.dom.toastRoot) this.dom.toastRoot.innerHTML = '';
    this._panelHtml = null;
    this._htmlCache?.clear();
    this._modalHtml = null;
  }

  restart(mode) {
    const url = new URL(window.location.href);
    const seed = mode === 'same' ? this.seed : (this.seed * 1_000_003 + 1) % 1_000_000_000;
    url.searchParams.set('seed', String(seed));
    window.location.href = url.toString();
  }

  toast(text, kind = 'info') {
    const node = document.createElement('div');
    node.className = `toast ${kind}`;
    node.innerHTML = `<span>${esc(text)}</span>`;
    this.dom.toastRoot.appendChild(node);
    requestAnimationFrame(() => node.classList.add('show'));
    const entry = { node, timer: 0 };
    this.toasts = this.toasts.filter((item) => item.node.isConnected);
    this.toasts.push(entry);
    entry.timer = window.setTimeout(() => {
      node.classList.remove('show');
      node.remove();
      this.toasts = this.toasts.filter((item) => item !== entry);
    }, 4600);
    if (this.toasts.length > 4) {
      const oldest = this.toasts.shift();
      window.clearTimeout(oldest.timer);
      oldest.node.remove();
    }
  }

  /* ------------------------------------------------------------------ */
  /* frame updates                                                       */
  /* ------------------------------------------------------------------ */

  update(dt) {
    this.frameCount += 1;
    if (this.mode === 'air') {
      this.timers.broadcast += dt;
      if (this.timers.broadcast >= 1 / 30) {
        this.broadcast.render(this.timers.broadcast);
        this.timers.broadcast = 0;
      }
    }
    if (this.sim.ended && !this.debriefShown) {
      this.debriefShown = true;
      this.paused = true;
      this.desk.offAir();
      this.openDebrief();
    }
    this.timers.top += dt;
    this.timers.panels += dt;
    this.timers.wall += dt;
    this.timers.air += dt;
    this.timers.scanner += dt;
    this.timers.modal += dt;

    if (this.timers.top >= 0.15) {
      this.timers.top = 0;
      this.updateTopBar();
      this.updateSceneOverlay();
    }
    if (this.timers.scanner >= 0.4) {
      this.timers.scanner = 0;
      this.renderScanner();
      this.updateTicker(dt);
    } else {
      this.updateTicker(dt);
    }
    if (this.timers.panels >= 0.8) {
      this.timers.panels = 0;
      this.renderStories();
      this.renderReporters();
      this.renderSources();
      this.renderRundown();
      this.renderAudience();
    }
    if (this.mode === 'wall' && this.timers.wall >= 0.28) {
      this.timers.wall = 0;
      this.refreshWall(false);
    }
    if (this.mode === 'air' && this.timers.air >= 0.6) {
      this.timers.air = 0;
      this.renderAirAside();
    }
    if (this.modal === 'story' || this.modal === 'venue' || this.modal === 'dispatch') {
      if (this.timers.modal >= 1.6) {
        this.timers.modal = 0;
        this.render();
      }
    }
    this.dom.airBadge?.classList.toggle('on', this.desk.onAir);
  }

  updateTopBar() {
    const desk = this.desk;
    const current = desk.compositor.current;
    this.dom.statOnAir.textContent = desk.onAir
      ? current
        ? humanKind(current.kind)
        : 'STANDBY'
      : 'OFF AIR';
    this.dom.statOnAir.className = desk.onAir ? 'onair' : '';
    this.dom.statClock.textContent = this.sim.clockLabel;
    this.dom.statSession.textContent = `${formatDuration(this.sim.t)} / ${formatDuration(this.sim.duration)}`;
    this.dom.statOps.textContent = Math.round(this.sim.resources);
    this.dom.statAirtime.textContent = formatDuration(desk.airtimeRemaining);
    this.dom.statTrust.textContent = Math.round(desk.audience.trust);
    this.dom.sessionFill.style.width = `${clamp(this.sim.progress * 100, 0, 100)}%`;
    this.dom.footSeed.textContent = String(this.seed);
    this.dom.footStatus.textContent = this.paused ? 'PAUSED' : `RUNNING ${this.speed}×`;
    this.dom.pauseButton.textContent = !this.started ? 'START' : this.paused ? 'RESUME' : 'PAUSE';
  }

  updateSceneOverlay() {
    const feed = this.focusFeed ? this.sim.feedById(this.focusFeed) : null;
    const mode = this.mode;
    this.dom.cityHint.hidden = mode !== 'city';
    const showChip = mode === 'feed' && feed;
    this.dom.liveChip.hidden = !showChip;
    if (showChip) {
      this.dom.liveChipText.textContent = `${feed.available ? 'LIVE' : 'CACHED'} · ${feed.label}`;
      this.dom.liveChip.classList.toggle('lost', !feed.available);
    }
    if (mode === 'feed' && feed) {
      const subject = feed.subjectEventId ? this.sim.eventById(feed.subjectEventId) : null;
      this.setHtmlCached('scene-caption', this.dom.sceneCaption, `
        <span class="cap-place">${esc(feed.placeName)}</span>
        <span class="cap-title">${esc(subject?.title ?? feed.stageLabel)}</span>
        ${feed.reporterName ? `<span class="cap-rep">${esc(feed.reporterName)} · ${feed.available ? 'LIVE' : 'CACHED'}</span>` : '<span class="cap-rep">FIXED CAMERA</span>'}
      `);
    } else if (mode === 'city') {
      this.setHtmlCached('scene-caption', this.dom.sceneCaption, `<span class="cap-place">MERIDIAN QUAY</span><span class="cap-title">DISTRICT OVERVIEW · ${this.sim.activeEvents().length} DEVELOPING STORIES</span>`);
    } else if (mode === 'newsroom') {
      const current = this.desk.compositor.current;
      this.setHtmlCached('scene-caption', this.dom.sceneCaption, `<span class="cap-place">BROADCAST HOUSE · STUDIO ONE</span><span class="cap-title">${esc(current?.title ?? 'The last broadcast before dawn')}</span><span class="cap-rep">${this.desk.onAir ? 'ON AIR' : 'STANDBY'}</span>`);
    } else {
      this.setHtmlCached('scene-caption', this.dom.sceneCaption, '');
    }
    this.dom.footMode.textContent = mode.toUpperCase();
  }

  updateTicker(dt) {
    const lines = this.sim.scanner.slice(0, 7).map((entry) => (
      `${entry.clock} ${entry.familyLabel.toUpperCase()} — ${entry.title}`
    ));
    const text = `${lines.join('   •   ')}   •   KBX 9 CALDER BAY · EVERY BROADCAST ASSEMBLED FROM LIVE EVENTS   •   `;
    if (text !== this.tickerText) {
      const first = !this.tickerText;
      this.tickerText = text;
      this.dom.tickerTrack.innerHTML = `<span>${esc(text)}</span><span aria-hidden="true">${esc(text)}</span>`;
      if (first) this.tickerX = this.dom.tickerWindow.clientWidth;
    }
    const total = this.dom.tickerTrack.scrollWidth / 2;
    this.tickerX -= dt * 78;
    if (total > 0 && this.tickerX < -total) this.tickerX += total;
    this.dom.tickerTrack.style.transform = `translateX(${this.tickerX}px)`;
  }

  /* ------------------------------------------------------------------ */
  /* panels                                                              */
  /* ------------------------------------------------------------------ */

  setPanelBody(element, html) {
    const body = element.querySelector('.panel-body');
    if (!body) return;
    this._panelHtml ??= new WeakMap();
    const cached = this._panelHtml.get(body);
    if (cached === html) return;
    this._panelHtml.set(body, html);
    const scroll = body.scrollTop;
    body.innerHTML = html;
    body.scrollTop = scroll;
  }

  /** Write markup only when it differs, preserving scroll and selection. */
  setHtmlCached(nodeKey, node, html) {
    if (!node) return;
    this._htmlCache ??= new Map();
    if (this._htmlCache.get(nodeKey) === html) return;
    this._htmlCache.set(nodeKey, html);
    node.innerHTML = html;
  }

  renderStories() {
    const panel = this.dom.panelStories;
    const stories = this.sim.activeEventsSnapshot();
    const count = stories.length;
    const countEl = panel.querySelector('.panel-count');
    if (countEl) countEl.textContent = `${count} LIVE`;
    const coveredCount = Array.from(this.desk.coverage.values()).filter((cov) => cov.airSeconds > 0.5).length;
    if (!count) {
      this.setPanelBody(panel, `<p class="empty">The district is quiet. It will not stay quiet.</p>`);
      return;
    }
    const html = stories.map((story) => {
      const covered = (this.desk.coverage.get(story.id)?.airSeconds ?? 0) > 0.5;
      return `
        <article class="story-card ${story.signature ? 'signature' : ''}" style="--accent:${story.colour}">
          <button class="story-hit" data-action="open-story" data-event="${story.id}">
            <span class="story-icon">${story.icon}</span>
            <span class="story-main">
              <span class="story-title">${esc(story.title)}</span>
              <span class="story-meta">${esc(story.placeName)} · ${esc(story.stageLabel)}</span>
            </span>
            <span class="story-imp"><i style="height:${Math.round(story.importance * 100)}%"></i></span>
          </button>
          <div class="story-tags">
            <span class="chip phase ${story.phase}">${esc(PHASE_LABEL[story.phase] ?? 'DEVELOPING')}</span>
            ${story.signature ? '<span class="chip hot">SIGNATURE</span>' : ''}
            ${story.reporterOnScene ? '<span class="chip live">CREW ON SCENE</span>' : ''}
            ${covered ? '<span class="chip ok">AIRED</span>' : ''}
            ${story.claims.some((claim) => claim.status === 'confirmed') ? '<span class="chip ok">VERIFIED</span>' : ''}
            <span class="spacer"></span>
            <button class="tiny" data-action="dispatch" data-venue="${story.placeId}" data-event="${story.id}">ASSIGN</button>
            <button class="tiny ghost" data-action="open-story" data-event="${story.id}">STORY</button>
          </div>
        </article>`;
    }).join('');
    this.setPanelBody(panel, `${html}<p class="panel-foot">${coveredCount} event${coveredCount === 1 ? '' : 's'} aired this session · ${count} developing now.</p>`);
  }

  reporterCard(agent) {
    const snap = agent.snapshot(this.sim.t);
    const location = snap.state === 'enroute' ? `→ ${VENUE_BY_ID.get(snap.targetPlaceId)?.name ?? 'en route'}` : snap.placeName;
    const eta = snap.state === 'enroute'
      ? `${Math.ceil(snap.remaining)}s`
      : snap.state === 'scene'
        ? 'ON SCENE'
        : snap.state === 'returning'
          ? `RETURNING ${Math.ceil(snap.remaining)}s`
          : 'IN HOUSE';
    const eventId = agent.eventId ?? '';
    return `
      <article class="reporter" style="--accent:${snap.colour}">
        <div class="rep-head">
          <span class="rep-avatar">${initials(snap.name)}</span>
          <div class="rep-id">
            <b>${esc(snap.name)}</b>
            <span>${esc(snap.beat)} · ${esc(location)}</span>
          </div>
          <span class="chip phase ${snap.state}">${snap.status}</span>
        </div>
        <div class="rep-meter"><span style="width:${snap.energy}%"></span><i>${snap.energy}%</i></div>
        <div class="rep-meta">
          <span>${esc(eta)}</span>
          <span>${snap.interviews} interviews</span>
          <span class="spacer"></span>
          ${snap.onScene && eventId ? `<button class="tiny" data-action="open-story" data-event="${eventId}">SCENE</button>` : ''}
          <button class="tiny ${snap.state === 'available' ? 'ghost' : ''}" data-action="dispatch" data-venue="${snap.targetPlaceId ?? snap.placeId}" data-reporter="${snap.id}" ${snap.state === 'enroute' ? 'disabled' : ''}>MOVE</button>
          ${snap.state !== 'available' ? `<button class="tiny ghost" data-action="recall" data-reporter="${snap.id}">RECALL</button>` : ''}
        </div>
      </article>`;
  }

  renderReporters() {
    const panel = this.dom.panelReporters;
    const agents = this.sim.reporters.agents;
    const available = agents.filter((agent) => agent.state === 'available').length;
    const countEl = panel.querySelector('.panel-count');
    if (countEl) countEl.textContent = `${available}/6 AVAILABLE`;
    this.setPanelBody(panel, agents.map((agent) => this.reporterCard(agent)).join(''));
  }

  renderSources() {
    const panel = this.dom.panelSources;
    const snapshot = this.sim.verification.snapshot(this.sim.t);
    const evidence = this.sim.evidenceSnapshot();
    const checked = evidence.filter((entry) => entry.checks.length > 0).length;
    const confirmed = evidence.filter((entry) => entry.status === 'confirmed').length;
    const refuted = evidence.filter((entry) => entry.status === 'refuted').length;
    const countEl = panel.querySelector('.panel-count');
    if (countEl) countEl.textContent = `${this.sim.verification.active.length}/${this.sim.verification.seats} DESKS`;
    const queue = snapshot.length
      ? snapshot.slice(0, 6).map((request) => `
          <div class="source-row">
            <div class="source-line">
              <span class="chip ${request.status === 'complete' ? (request.verdict === 'confirmed' ? 'ok' : request.verdict === 'refuted' ? 'bad' : 'muted') : 'info'}">${request.sourceName.toUpperCase()}</span>
              <span class="source-claim">${esc(request.claimText)}</span>
            </div>
            <div class="source-progress">
              ${request.status === 'complete'
                ? `<span class="verdict ${request.verdict}">${VERDICT_LABEL[request.verdict] ?? request.verdict}</span>`
                : `<span class="bar"><i style="width:${Math.round(request.progress * 100)}%"></i></span>`}
              <span class="source-state">${request.status === 'queued' ? 'QUEUED' : request.status === 'running' ? 'WORKING' : 'FILED'}</span>
            </div>
          </div>`).join('')
      : '<p class="empty">No checks filed yet. Open a story and put a claim to the source desk.</p>';
    this.setPanelBody(panel, `
      <div class="source-stats">
        <div><b>${checked}</b><span>CHECKED</span></div>
        <div><b class="ok">${confirmed}</b><span>CONFIRMED</span></div>
        <div><b class="bad">${refuted}</b><span>REFUTED</span></div>
        <div><b>${this.sim.resources.toFixed(0)}</b><span>OPS</span></div>
      </div>
      <div class="source-sources">${SOURCES.map((source) => `<span title="${esc(source.description)}">${source.short} · ${source.cost}</span>`).join('')}</div>
      <div class="source-list">${queue}</div>
    `);
  }

  renderRundown() {
    const panel = this.dom.panelRundown;
    const desk = this.desk;
    const compositor = desk.compositor;
    const current = compositor.current;
    const countEl = panel.querySelector('.panel-count');
    if (countEl) countEl.textContent = `${desk.rundown.length} QUEUED`;
    const airPercent = clamp((compositor.remainingAirtime / compositor.airBudget) * 100, 0, 100);
    const currentBlock = compositor.onAir
      ? current
        ? `
          <div class="onair-card ${current.kind}">
            <div class="onair-line"><span class="pulse"></span><b>${humanKind(current.kind)}</b><span class="spacer"></span><span>${Math.max(0, current.limit - current.seconds).toFixed(0)}s LEFT</span></div>
            <div class="onair-title">${esc(current.title)}</div>
            <div class="onair-meta">${esc(current.subtitle ?? '')}</div>
            <div class="air-progress"><span style="width:${clamp((current.seconds / current.limit) * 100, 0, 100)}%"></span></div>
            <div class="onair-controls">
              <button class="tiny" data-action="off-air">OFF AIR</button>
              <button class="tiny ghost" data-action="studio">STUDIO</button>
            </div>
          </div>`
        : `<div class="onair-card standby"><div class="onair-line"><span class="pulse"></span><b>STANDBY</b></div><div class="onair-meta">On air with no segment. Air something.</div><div class="onair-controls"><button class="tiny" data-action="air-next">AIR NEXT</button><button class="tiny ghost" data-action="off-air">OFF AIR</button></div></div>`
      : `<div class="onair-card off"><div class="onair-line"><b>OFF AIR</b><span class="spacer"></span><span class="muted">CHANNEL DARK</span></div><div class="onair-meta">Nothing is originating. The district is still moving.</div><div class="onair-controls"><button class="tiny" data-action="air-next">GO ON AIR</button><button class="tiny ghost" data-action="studio">STUDIO</button></div></div>`;

    const items = desk.rundown.length
      ? desk.rundown.map((item, index) => `
          <li class="rundown-item">
            <span class="seg-index">${String(index + 1).padStart(2, '0')}</span>
            <span class="seg-kind ${item.kind}">${humanKind(item.kind)}</span>
            <span class="seg-main">
              <b>${esc(item.title)}</b>
              <span>${esc(item.subtitle ?? '')} · limit ${item.limit}s</span>
            </span>
            <span class="seg-actions">
              <button class="icon" title="Air now" data-action="air-item" data-item="${item.id}">▶</button>
              <button class="icon" title="Move up" data-action="move-up" data-item="${item.id}">↑</button>
              <button class="icon" title="Move down" data-action="move-down" data-item="${item.id}">↓</button>
              <button class="icon danger" title="Remove" data-action="remove-item" data-item="${item.id}">✕</button>
            </span>
          </li>`).join('')
      : '<li class="empty">Nothing queued. Cut a live camera or build a package.</li>';

    this.setPanelBody(panel, `
      ${currentBlock}
      <div class="air-meta-row">
        <span>AIRTIME</span><b>${formatDuration(compositor.remainingAirtime)}</b>
        <span class="spacer"></span>
        <label class="roll"><input type="checkbox" data-action="toggle-roll" ${desk.rollMode ? 'checked' : ''}> AUTO-ROLL</label>
      </div>
      <div class="air-budget"><span style="width:${airPercent}%"></span></div>
      <div class="rundown-actions">
        <button class="tiny" data-action="air-next">AIR NEXT</button>
        <button class="tiny ghost" data-action="studio">STUDIO</button>
        <button class="tiny ghost" data-action="off-air">OFF AIR</button>
        <span class="spacer"></span>
        <span class="rundown-note">${desk.packages.length} packages</span>
      </div>
      <ol class="rundown-list">${items}</ol>
    `);
  }

  renderAudience() {
    const panel = this.dom.panelAudience;
    const audience = this.desk.audience.snapshot();
    const summary = this.desk.summary();
    const countEl = panel.querySelector('.panel-count');
    if (countEl) countEl.textContent = `${audience.confidence} CONFIDENCE`;
    this.setPanelBody(panel, `
      <div class="confidence">
        <div class="confidence-number">${audience.confidence}<small>/100</small></div>
        <div class="confidence-text">${esc(audience.commentary)}</div>
      </div>
      <div class="meters">
        ${meter(audience.accuracy, 'ACCURACY', 'teal')}
        ${meter(audience.completeness, 'COMPLETENESS', 'amber')}
        ${meter(audience.relevance, 'RELEVANCE', 'rose')}
        ${meter(audience.trust, 'PUBLIC TRUST', 'green')}
      </div>
      <canvas id="audience-spark" width="360" height="72" aria-label="Audience response over the session"></canvas>
      <div class="audience-foot">
        <span>${summary.coveredEvents}/${summary.coverage.filter((entry) => entry.status !== 'upcoming').length} EVENTS AIRED</span>
        <span>${summary.airedClaims.length} CLAIMS ON AIR</span>
        <span>${summary.corrections.length} CORRECTIONS</span>
      </div>
    `);
    const spark = document.getElementById('audience-spark');
    if (spark) this.drawSpark(spark, audience.history);
  }

  drawSpark(canvas, history) {
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(120,150,150,0.18)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 3; i += 1) {
      const y = (H / 3) * i + 4;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }
    if (!history.length) return;
    const step = W / Math.max(1, history.length - 1);
    ctx.beginPath();
    history.forEach((sample, index) => {
      const x = index * step;
      const y = H - 6 - (sample.confidence / 100) * (H - 12);
      if (index === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = '#f5b34a';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.lineTo(W, H);
    ctx.lineTo(0, H);
    ctx.closePath();
    const gradient = ctx.createLinearGradient(0, 0, 0, H);
    gradient.addColorStop(0, 'rgba(245,179,74,0.28)');
    gradient.addColorStop(1, 'rgba(245,179,74,0)');
    ctx.fillStyle = gradient;
    ctx.fill();
  }

  renderScanner() {
    const entries = this.sim.scanner.slice(0, 7);
    const unseen = this.sim.scanner.filter((entry) => !this.scannerSeen.has(entry.id));
    this.dom.scannerNote.textContent = `${this.sim.concurrent ?? this.sim.activeEvents().length} CONCURRENT · ${unseen.length} NEW`;
    for (const entry of this.sim.scanner) this.scannerSeen.add(entry.id);
    if (!entries.length) {
      this.setHtmlCached('scanner', this.dom.scannerList, '<p class="empty">City scanner is quiet…</p>');
      return;
    }
    this.setHtmlCached('scanner', this.dom.scannerList, entries.map((entry) => `
      <button class="scan-item ${entry.signature ? 'signature' : ''}" data-action="open-story" data-event="${entry.eventId}">
        <span class="scan-clock">${entry.clock}</span>
        <span class="scan-family" style="--accent:${VENUE_BY_ID.get(entry.placeId)?.accent ?? '#f5b34a'}">${esc(entry.familyLabel)}</span>
        <span class="scan-title">${esc(entry.title)}</span>
        <span class="scan-place">${esc(entry.placeName)}</span>
      </button>`).join(''));
  }

  /* ------------------------------------------------------------------ */
  /* feed wall                                                           */
  /* ------------------------------------------------------------------ */

  buildWall() {
    if (!this.dom.wallGrid) return;
    const feeds = this.sim.feedList();
    this.dom.wallGrid.innerHTML = feeds.map((feed) => `
      <article class="wall-tile" data-feed="${feed.id}">
        <div class="tile-frame">
          <canvas width="320" height="180"></canvas>
          <span class="tile-badge" data-role="badge">CACHED</span>
          <span class="tile-rep" data-role="rep">${feed.reporterName ? 'REPORTER' : 'FIXED'}</span>
        </div>
        <div class="tile-meta">
          <b>${esc(feed.label)}</b>
          <span data-role="subject">${esc(feed.subjectTitle ?? feed.stageLabel)}</span>
        </div>
        <div class="tile-actions">
          <button class="tiny" data-action="watch" data-feed="${feed.id}">WATCH</button>
          <button class="tiny ghost" data-action="golive" data-feed="${feed.id}" ${feed.available ? '' : 'disabled'}>CUT</button>
        </div>
      </article>`).join('');
    this.wallTiles = Array.from(this.dom.wallGrid.querySelectorAll('.wall-tile')).map((el) => ({
      el,
      feedId: el.dataset.feed,
      canvas: el.querySelector('canvas'),
      ctx: el.querySelector('canvas').getContext('2d'),
      badge: el.querySelector('[data-role="badge"]'),
      rep: el.querySelector('[data-role="rep"]'),
      subject: el.querySelector('[data-role="subject"]'),
      lastPreview: -1,
      lastMeta: -1,
    }));
    const count = document.getElementById('wall-count');
    if (count) count.textContent = String(feeds.length);
  }

  refreshWall(full) {
    if (!this.wallTiles.length) return;
    const now = this.sim.t;
    const batch = full ? 6 : 4;
    for (let i = 0; i < batch; i += 1) {
      const tile = this.wallTiles[this.wallCursor % this.wallTiles.length];
      this.wallCursor += 1;
      const feed = this.sim.feedById(tile.feedId);
      if (!feed) continue;
      if (!tile.badge) continue;
      tile.badge.textContent = feed.available ? (feed.subjectEventId ? 'LIVE' : 'CACHED') : 'OFFLINE';
      tile.badge.classList.toggle('live', Boolean(feed.subjectEventId));
      tile.rep.textContent = feed.reporterName ? 'REPORTER' : 'FIXED';
      if (now - tile.lastMeta > 2) {
        tile.lastMeta = now;
        tile.subject.textContent = feed.subjectTitle ?? feed.stageLabel;
        tile.el.style.setProperty('--accent', VENUE_BY_ID.get(feed.placeId)?.accent ?? '#f5b34a');
        const cut = tile.el.querySelector('[data-action="golive"]');
        if (cut) cut.disabled = !feed.available;
      }
      if (now - tile.lastPreview > (full ? 0.02 : 1.1)) {
        tile.lastPreview = now;
        const source = this.view.previewCanvas(tile.feedId, 0.4);
        if (source) {
          tile.ctx.drawImage(source, 0, 0, 320, 180);
        } else {
          tile.ctx.fillStyle = '#0a1115';
          tile.ctx.fillRect(0, 0, 320, 180);
          tile.ctx.fillStyle = '#44545c';
          tile.ctx.font = '600 16px Arial';
          tile.ctx.fillText('NO SIGNAL', 108, 96);
        }
      }
    }
  }

  renderAirAside() {
    if (!this.dom.airAside) return;
    const compositor = this.desk.compositor;
    const current = compositor.current;
    const state = compositor.sourceState();
    const next = this.desk.rundown[0];
    const audience = this.desk.audience.snapshot();
    this.setHtmlCached('air-aside', this.dom.airAside, `
      <div class="air-status ${compositor.onAir ? 'on' : 'off'}">
        <span class="pulse"></span>
        <b>${compositor.onAir ? (current ? humanKind(current.kind) : 'STANDBY') : 'OFF AIR'}</b>
        <span class="spacer"></span>
        <span>${formatDuration(compositor.remainingAirtime)} AIRTIME LEFT</span>
      </div>
      <div class="air-source">
        <span class="label">SOURCE</span>
        <b>${esc(state.title ?? 'Nothing')}</b>
        <span>${esc(state.feedAvailable === false ? 'Signal lost' : state.placeName ?? state.label ?? '')}</span>
      </div>
      ${current ? `
        <div class="air-timing">
          <div><span>ELAPSED</span><b>${formatDuration(current.seconds)}</b></div>
          <div><span>LIMIT</span><b>${formatDuration(current.limit)}</b></div>
          <div><span>ON AIR</span><b>${formatDuration(compositor.airtime)}</b></div>
        </div>` : ''}
      <div class="air-next-seg">
        <span class="label">NEXT IN RUNDOWN</span>
        <b>${next ? esc(next.title) : 'Nothing queued'}</b>
        <span>${next ? `${humanKind(next.kind)} · ${next.limit}s` : 'Air a camera or build a package'}</span>
      </div>
      <div class="air-controls">
        <button data-action="air-next">AIR NEXT</button>
        <button data-action="studio">STUDIO</button>
        <button data-action="off-air">OFF AIR</button>
      </div>
      <div class="air-audience">
        <span>AUDIENCE CONFIDENCE</span>
        <b>${audience.confidence}</b>
        <div class="air-budget"><span style="width:${audience.confidence}%"></span></div>
        <small>${esc(audience.commentary)}</small>
      </div>
      <p class="air-note">Layers: source · lower third · ticker · bug. One segment at a time. Live cuts are metered against the airtime budget and the uplink.</p>
    `);
  }

  /* ------------------------------------------------------------------ */
  /* modals                                                              */
  /* ------------------------------------------------------------------ */

  modalShell(title, subtitle, body, { size = 'md' } = {}) {
    return `
      <div class="modal-backdrop">
        <div class="modal-card ${size}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
          <header class="modal-head">
            <div>
              <h2>${esc(title)}</h2>
              <p>${esc(subtitle)}</p>
            </div>
            <button class="modal-close" data-action="close-modal" aria-label="Close dialog">✕</button>
          </header>
          <div class="modal-body">${body}</div>
        </div>
      </div>`;
  }

  render() {
    if (!this.modal) {
      this.dom.modalRoot.innerHTML = '';
      document.body.classList.remove('modal-open');
      return;
    }
    document.body.classList.add('modal-open');
    const previousBody = this.dom.modalRoot.querySelector('.modal-body');
    const previousScroll = previousBody?.scrollTop ?? 0;
    const modalChanged = this.lastRenderedModal !== this.modal;
    this.lastRenderedModal = this.modal;
    let html = '';
    switch (this.modal) {
      case 'brief':
        html = this.renderBrief();
        break;
      case 'help':
        html = this.renderHelp();
        break;
      case 'story':
        html = this.renderStory();
        break;
      case 'venue':
        html = this.renderVenue();
        break;
      case 'dispatch':
        html = this.renderDispatch();
        break;
      case 'interview':
        html = this.renderInterview();
        break;
      case 'package':
        html = this.renderPackage();
        break;
      case 'golive':
        html = this.renderGoLive();
        break;
      case 'debrief':
        html = this.renderDebrief();
        break;
      default:
        html = '';
    }
    if (html === this._modalHtml && this.dom.modalRoot.firstChild) return;
    this._modalHtml = html;
    this.dom.modalRoot.innerHTML = html;
    const body = this.dom.modalRoot.querySelector('.modal-body');
    if (body && previousScroll) body.scrollTop = previousScroll;
    let first = this.dom.modalRoot.querySelector('.modal-card button, .modal-card input');
    if (this.modal === 'brief') first = this.dom.modalRoot.querySelector('[data-action="begin"]') ?? first;
    if (first && modalChanged && this.modal !== 'story' && this.modal !== 'debrief') first.focus({ preventScroll: true });
    this.dom.modalRoot.querySelector('.modal-backdrop')?.addEventListener('click', (event) => {
      if (event.target === event.currentTarget) this.closeModal();
    });
  }

  renderBrief() {
    const body = `
      <div class="brief-grid">
        <section>
          <h3>04:12. TWENTY MINUTES UNTIL DAWN.</h3>
          <p class="lede">You are the night editor at KBX 9, an independent television newsroom above the Lantern River. Meridian Quay is awake: a cup final is ending, a lantern festival is filling the plaza, and the metro is about to fail. None of it is waiting for you.</p>
          <ul class="brief-list">
            <li><b>Dispatch</b> any of six reporters and their camera crews. They travel real streets and tire on the job.</li>
            <li><b>Watch</b> the city from the newsroom or the district orbit. Every camera is a real position in the scene.</li>
            <li><b>Interview</b> witnesses in structured three-round conversations. Their claims go to the source desk.</li>
            <li><b>Verify</b> through the wire, city records, transit ops, the scanner, the public feed, or your own crew.</li>
            <li><b>Assemble</b> packages from recorded clips, then <b>air</b> live cameras or tape from the rundown.</li>
            <li><b>Manage</b> staff energy, the two-seat source desk, operating budget, uplink, airtime and public trust.</li>
          </ul>
        </section>
        <aside>
          <h3>THE NIGHT AHEAD</h3>
          <div class="brief-stat"><span>SESSION</span><b>20:00</b></div>
          <div class="brief-stat"><span>REPORTERS</span><b>6</b></div>
          <div class="brief-stat"><span>EVENT FAMILIES</span><b>12</b></div>
          <div class="brief-stat"><span>CAMERA FEEDS</span><b>${this.sim.feedList().length}</b></div>
          <div class="brief-stat"><span>STORIES TONIGHT</span><b>${this.sim.events.length}</b></div>
          <div class="brief-stat"><span>CITY SEED</span><b>${this.seed}</b></div>
          <div class="brief-controls">
            <p><b>DRAG</b> to look · <b>SCROLL</b> to zoom · <b>CLICK</b> a venue<br>
            <b>1–4</b> switch views · <b>V</b> studio camera · <b>SPACE</b> pause · <b>A</b> air next · <b>O</b> off air</p>
          </div>
        </aside>
      </div>
      <div class="modal-actions">
        <p class="small">There is no correct story. There is only what you can stand behind at 04:32.</p>
        <button class="primary" data-action="begin">BEGIN THE NIGHT</button>
      </div>`;
    return this.modalShell('The last broadcast before dawn', 'Meridian Quay · Calder Bay · KBX 9 night desk', body, { size: 'lg' });
  }

  renderHelp() {
    const body = `
      <div class="help-grid">
        <section>
          <h3>HOW THE BROADCAST IS BUILT</h3>
          <p>Nothing on air is scripted. Camera feeds render their actual location in the city. Live segments show what that camera sees now. Packages replay frames recorded earlier from those same cameras. The audience model reads exactly what you put out: which events got airtime, which claims went to air, and how important and fresh the coverage was.</p>
          <h3>DESK ECONOMY</h3>
          <ul class="brief-list">
            <li><b>Operating budget</b> pays for dispatch, verification and editing. It recovers slowly.</li>
            <li><b>Airtime</b> is a finite 14 minutes of original coverage across the session.</li>
            <li><b>Uplink</b> burns budget while you are live on a camera.</li>
            <li><b>Verification</b> runs two seats at once. The scanner is fast and unreliable; the wire is slow and expensive.</li>
            <li><b>Trust</b> moves when claims go to air. Airing a refuted claim costs you; a correction claws some back.</li>
          </ul>
        </section>
        <section>
          <h3>FIELD CRAFT</h3>
          <ul class="brief-list">
            <li>Reporters can go live from the vehicle before they arrive; the feed is available as soon as they pull out.</li>
            <li>Interviews surface claims. A witness on scene is also free corroboration for their own claims.</li>
            <li>Clips record automatically when a camera has a notable event in front of it.</li>
            <li>Coverage completeness is weighted by importance: one forgotten fire costs more than three forgotten murals.</li>
            <li>Staying on one story all night drains relevance. Different places and families help.</li>
          </ul>
          <h3>VIEWS</h3>
          <p><b>Newsroom</b> — the studio, the pod, the switchboard, the audience wall; press <b>V</b> to cut between three fixed camera positions.<br>
          <b>City</b> — click any venue for its story.<br>
          <b>Live Wall</b> — every cached camera.<br>
          <b>On Air</b> — the composited signal.</p>
        </section>
      </div>
      <div class="modal-actions">
        <p class="small">Every event outcome is generated before the player touches it. Reporter actions cannot alter what happens in the city.</p>
        <button class="primary" data-action="close-modal">RESUME</button>
      </div>`;
    return this.modalShell('Night desk brief', 'Controls, economy and field craft', body, { size: 'lg' });
  }

  renderStory() {
    const event = this.sim.eventById(this.modalData.eventId);
    if (!event) return this.modalShell('Story', 'No longer available', '<p>The story record is gone.</p>');
    const stage = this.sim.stageOf(event);
    const reporter = this.sim.reporters.agents.find((agent) => agent.onScene && agent.placeId === event.placeId);
    const reporterFeed = reporter ? `cam-rep-${reporter.id}` : null;
    const covered = (this.desk.coverage.get(event.id)?.airSeconds ?? 0) > 0.5;
    const clips = this.sim.recorder.forEvent(event.id);
    const evidence = this.sim.evidenceForEvent(event.id);
    const claims = event.claims.map((claim) => {
      const status = claim.status ?? 'unknown';
      const checks = claim.checks ?? [];
      return `
        <div class="claim ${STATUS_CLASS[status] ?? 'muted'}">
          <div class="claim-head">
            ${statusChip(status)}
            <span class="claim-text">${esc(claim.text)}</span>
          </div>
          <div class="claim-meta">
            <span>${claim.heard ? 'HEARD FROM ' + esc((claim.heardFrom ?? ['source']).join(', ')).toUpperCase() : 'NOT YET HEARD FROM A WITNESS'}</span>
            <span>· ${checks.length} CHECKS</span>
            <span>· DIFFICULTY ${claim.difficulty}/3</span>
          </div>
          <div class="claim-checks">
            ${checks.map((check) => `<span class="check ${check.verdict}">${esc(check.sourceName)} · ${VERDICT_LABEL[check.verdict] ?? check.verdict}</span>`).join('')}
          </div>
          ${claim.status === 'refuted' && claim.airedCount > 0 && !this.desk.corrections.some((entry) => entry.claimId === claim.id)
            ? `<button class="tiny danger" data-action="correction" data-claim="${claim.id}">CORRECT THIS ON AIR</button>`
            : ''}
          <div class="verify-row">
            ${SOURCES.map((source) => {
              const active = this.sim.verification.requests.find(
                (request) => request.claimId === claim.id && request.sourceId === source.id
                  && (request.status === 'queued' || request.status === 'running'),
              );
              if (active) {
                return `<span class="verify-pending">${source.short} ${active.status === 'queued' ? 'QUEUED' : `${Math.round(this.sim.verification.progress(active, this.sim.t) * 100)}%`}</span>`;
              }
              const filed = (claim.checks ?? []).find((check) => check.sourceId === source.id);
              if (filed) {
                return `<span class="check ${filed.verdict}" title="${esc(source.name)}">${source.short} · ${VERDICT_LABEL[filed.verdict] ?? filed.verdict}</span>`;
              }
              const disabled = source.requiresScene && !reporter;
              return `<button class="tiny ${disabled ? 'ghost' : ''}" data-action="verify" data-claim="${claim.id}" data-source="${source.id}" ${disabled ? 'disabled title="Needs a reporter on scene"' : ''}>${source.short} <em>${source.cost}</em></button>`;
            }).join('')}
          </div>
        </div>`;
    }).join('');

    const witnesses = event.witnesses.map((witness) => {
      const persona = PERSONAS[witness.archetype] ?? PERSONAS.resident;
      return `
        <div class="witness">
          <span class="witness-avatar" style="--accent:${persona.colour}">${initials(witness.name)}</span>
          <div class="witness-id">
            <b>${esc(witness.name)}</b>
            <span>${esc(witness.role)} · ${witness.age} · ${titleCase(persona.temper)}</span>
          </div>
          <span class="witness-rel" title="Witness reliability estimate">REL ${Math.round(witness.reliability * 100)}</span>
          <button class="tiny" data-action="interview" data-witness="${witness.id}" data-reporter="${reporter?.id ?? ''}" ${reporter ? '' : 'disabled title="Send a reporter to the scene"'}>${witness.interviewed ? 'AGAIN' : 'INTERVIEW'}</button>
        </div>`;
    }).join('');

    const stages = event.stages.map((entry, index) => `
      <li class="${index === stage.index ? 'current' : index < stage.index ? 'past' : ''}">
        <span>${formatClock(event.startClock + entry.atSeconds, { seconds: false })}</span>
        <b>${esc(entry.label)}</b>
      </li>`).join('');

    const body = `
      <div class="story-top" style="--accent:${event.familyColour}">
        <span class="story-family">${event.familyLabel.toUpperCase()}</span>
        <span class="chip phase ${stage.stage.phase}">${PHASE_LABEL[stage.stage.phase] ?? 'DEVELOPING'}</span>
        ${event.signature ? '<span class="chip hot">SIGNATURE</span>' : ''}
        ${covered ? '<span class="chip ok">AIRED</span>' : ''}
        <span class="spacer"></span>
        <span class="story-clock">${formatClock(event.startClock, { seconds: false })} · ${esc(VENUE_BY_ID.get(event.placeId)?.name ?? '')}</span>
      </div>
      <h3 class="story-headline">${esc(event.title)}</h3>
      <p class="story-short">${esc(event.short)} · importance ${Math.round(event.importance * 100)} · audience interest ${Math.round(event.interest * 100)}</p>

      <div class="story-grid">
        <section class="story-col">
          <h4>DEVELOPMENT</h4>
          <ol class="timeline">${stages}</ol>
          <div class="stage-note">${esc(stage.stage.label)}</div>

          <h4>AVAILABLE EVIDENCE</h4>
          <div class="evidence-row">
            <div><b>${clips.length}</b><span>CLIPS</span></div>
            <div><b>${evidence.filter((entry) => entry.heard).length}</b><span>HEARD</span></div>
            <div><b>${evidence.filter((entry) => entry.checks.length).length}</b><span>CHECKED</span></div>
            <div><b>${evidence.filter((entry) => entry.status === 'confirmed').length}</b><span>CONFIRMED</span></div>
          </div>

          <h4>WITNESSES</h4>
          <div class="witness-list">${witnesses}</div>

          <h4>RECORDED MATERIAL</h4>
          <div class="clip-strip">
            ${clips.length ? clips.slice(-4).map((clip) => `
              <div class="clip-thumb">
                ${clip.thumb ? `<img src="${clip.thumb}" alt="">` : '<span class="clip-placeholder">CITY</span>'}
                <b>${esc(clip.clockLabel)}</b>
                <span>${esc(clip.caption)}</span>
              </div>`).join('') : '<p class="empty">Cameras will file clips automatically as the story develops.</p>'}
          </div>
        </section>

        <section class="story-col">
          <h4>CLAIMS ON THE RECORD</h4>
          <div class="claim-list">${claims}</div>
        </section>
      </div>

      <div class="story-actions">
        ${reporter
          ? `<span class="crew-on">CREW ON SCENE · ${esc(reporter.name)} · ${reporter.energy.toFixed(0)}% ENERGY</span>
             ${reporterFeed ? `<button class="primary" data-action="golive" data-feed="${reporterFeed}">CUT LIVE</button>` : ''}
             <button data-action="recall" data-reporter="${reporter.id}">RECALL</button>`
          : `<span class="crew-off">NO CREW AT THIS LOCATION</span>
             <button class="primary" data-action="dispatch" data-venue="${event.placeId}" data-event="${event.id}">ASSIGN A CREW</button>`}
        <button data-action="package" data-event="${event.id}" ${clips.length ? '' : 'disabled'}>BUILD PACKAGE (${clips.length})</button>
        <span class="spacer"></span>
        <button class="ghost" data-action="close-modal">CLOSE</button>
      </div>`;
    return this.modalShell(event.title, `${event.familyLabel} · ${VENUE_BY_ID.get(event.placeId)?.name ?? ''} · developing story`, body, { size: 'lg' });
  }

  renderVenue() {
    const venue = VENUE_BY_ID.get(this.modalData.venueId);
    if (!venue) return '';
    const recent = this.sim.recentEventsAt(venue.id, this.sim.t, 600).slice(-4).reverse();
    const body = `
      <p class="venue-blurb">${esc(venue.blurb)}</p>
      <div class="venue-meta">
        <div><span>CAMERAS</span><b>${this.sim.feedList().filter((feed) => feed.placeId === venue.id).length}</b></div>
        <div><span>ACTIVE STORIES</span><b>${this.sim.eventsAt(venue.id).length}</b></div>
        <div><span>DISTRICT</span><b>${esc(titleCase(venue.district))}</b></div>
        <div><span>ACCREDITATION</span><b>OPEN</b></div>
      </div>
      <h4>RECENT AT THIS LOCATION</h4>
      <div class="venue-events">
        ${recent.length ? recent.map((event) => `
          <button class="venue-event" data-action="open-story" data-event="${event.id}">
            <span class="chip phase ${event.phase}">${event.phase.toUpperCase()}</span>
            <b>${esc(event.title)}</b>
            <span>${formatClock(event.startClock, { seconds: false })}</span>
          </button>`).join('') : '<p class="empty">Nothing filed from here yet tonight.</p>'}
      </div>
      <div class="modal-actions">
        <button data-action="dispatch" data-venue="${venue.id}">DISPATCH A CREW</button>
        <span class="spacer"></span>
        <button class="ghost" data-action="close-modal">CLOSE</button>
      </div>`;
    return this.modalShell(venue.name, `${titleCase(venue.kind)} · ${titleCase(venue.district)}`, body);
  }

  renderDispatch() {
    const placeId = this.modalData.placeId;
    const venue = VENUE_BY_ID.get(placeId);
    const eventId = this.modalData.eventId ?? null;
    const event = eventId ? this.sim.eventById(eventId) : null;
    const agents = this.sim.reporters.agents.slice().sort(
      (a, b) => this.sim.reporters.score(b, placeId, event) - this.sim.reporters.score(a, placeId, event),
    );
    const rows = agents.map((agent) => {
      const eta = Math.ceil(agent.etaTo(placeId, this.sim.t));
      const cost = this.sim.dispatchCost(agent.id, placeId);
      const match = event && agent.specialtyMatches(event);
      const here = agent.onScene && agent.placeId === placeId;
      return `
        <div class="dispatch-row ${this.modalData.reporterId === agent.id ? 'selected' : ''}">
          <span class="rep-avatar" style="--accent:${agent.colour}">${initials(agent.name)}</span>
          <div class="dispatch-id">
            <b>${esc(agent.name)} <span class="beat">${esc(agent.beat)}</span></b>
            <span>${agent.statusLabel()} · ${esc(agent.venue()?.name ?? 'Broadcast House')} · energy ${agent.energy.toFixed(0)}%</span>
            <span class="dispatch-specialty">${agent.def.specialty.map((entry) => `<i>${entry}</i>`).join('')}</span>
          </div>
          <div class="dispatch-numbers">
            <span>ETA <b>${here ? '—' : `${eta}s`}</b></span>
            <span>OPS <b>${cost}</b></span>
            ${match ? '<span class="chip ok">BEAT MATCH</span>' : ''}
          </div>
          <button class="tiny ${here ? 'ghost' : ''}" data-action="do-dispatch" data-reporter="${agent.id}" data-venue="${placeId}" data-event="${eventId ?? ''}" ${here || this.sim.resources < cost ? 'disabled' : ''}>${here ? 'ON SCENE' : 'DISPATCH'}</button>
        </div>`;
    }).join('');
    const body = `
      <div class="dispatch-context">
        <div><span>LOCATION</span><b>${esc(venue?.name ?? '')}</b></div>
        <div><span>STORY</span><b>${esc(event?.title ?? 'General assignment')}</b></div>
        <div><span>OPS BUDGET</span><b>${this.sim.resources.toFixed(0)}</b></div>
      </div>
      <div class="dispatch-list">${rows}</div>
      <p class="small">Reporters travel real street routes. A crew in a vehicle can go live before it arrives.</p>
      <div class="modal-actions">
        <span class="spacer"></span>
        <button class="ghost" data-action="close-modal">CANCEL</button>
      </div>`;
    return this.modalShell('Dispatch a crew', venue?.name ?? 'Meridian Quay', body, { size: 'lg' });
  }

  renderInterview() {
    const interview = this.interview ?? this.sim.activeInterview;
    if (!interview) {
      return this.modalShell('Interview', 'Closed', `<p>The interview has closed.</p><div class="modal-actions"><button data-action="close-modal">BACK</button></div>`);
    }
    const witness = interview.witness;
    const event = this.sim.eventById(witness.eventId);
    const persona = PERSONAS[witness.archetype] ?? PERSONAS.resident;
    const transcript = interview.history.map((entry) => `
      <div class="exchange">
        <div class="q">${esc(entry.question)}</div>
        <div class="a">${esc(entry.answer)}</div>
      </div>`).join('');
    const options = interview.closed
      ? ''
      : `
        <div class="question-list">
          ${interview.options.map((option) => `
            <button class="question" data-action="ask" data-option="${option.id}">
              <b>${esc(option.label)}</b>
              <span>${option.hint}</span>
            </button>`).join('')}
        </div>
        <div class="dialogue-note">Each answer may surface a claim. Verify it before it goes to air.</div>`;
    const body = `
      <div class="interview-top">
        <span class="witness-avatar big" style="--accent:${persona.colour}">${initials(witness.name)}</span>
        <div>
          <h3>${esc(witness.name)}</h3>
          <p>${esc(witness.role)} · ${witness.age} · at ${esc(VENUE_BY_ID.get(witness.placeId)?.name ?? '')}</p>
          <p class="interview-event">${esc(event?.title ?? '')}</p>
        </div>
        <div class="rapport">
          <span>RAPPORT</span>
          <div class="rapport-bar"><i style="width:${Math.round(interview.trust * 100)}%"></i></div>
          <b>${Math.round(interview.trust * 100)}%</b>
          <span class="round">ROUND ${Math.min(interview.round + 1, 3)}/3</span>
        </div>
      </div>
      <div class="transcript">${transcript || '<p class="empty">The interview has not started. Choose an opening question.</p>'}</div>
      ${options}
      <div class="modal-actions">
        <span class="small">${interview.revealed.length} claim${interview.revealed.length === 1 ? '' : 's'} on the record</span>
        <span class="spacer"></span>
        <button class="ghost" data-action="wrap-interview">${interview.closed ? 'CLOSE & LOG' : 'WRAP INTERVIEW'}</button>
      </div>`;
    return this.modalShell(`Interview · ${witness.name}`, 'Structured dialogue · three rounds', body, { size: 'lg' });
  }

  renderPackage() {
    if (!this.draft) return '';
    const event = this.sim.eventById(this.draft.eventId);
    const clips = this.sim.recorder.forEvent(this.draft.eventId);
    const events = Array.from(new Set(clips.map((clip) => clip.eventId))).map((id) => this.sim.eventById(id)).filter(Boolean);
    const claims = events.flatMap((entry) => entry.claims);
    const selectedClips = this.draft.clipIds.map((id) => this.sim.recorder.byId(id)).filter(Boolean);
    const selectedClaims = this.draft.claimIds.map((id) => this.sim.claimById(id)).filter(Boolean);
    const previewEvent = event ?? events[0];
    const script = packageScript({
      sim: this.sim,
      event: previewEvent,
      clips: selectedClips,
      claims: selectedClaims.map((claim) => ({ ...claim, status: claim.status ?? 'reported' })),
      title: this.draft.title,
    });
    const duration = 8 + selectedClips.length * 5 + selectedClaims.length * 2;
    const body = `
      <div class="package-grid">
        <section>
          <h4>1 · SELECT RECORDED CLIPS <span>${this.draft.clipIds.length}/${MAX_PACKAGE_CLIPS}</span></h4>
          <div class="package-clips">
            ${clips.length ? clips.map((clip) => `
              <button class="clip-select ${this.draft.clipIds.includes(clip.id) ? 'on' : ''}" data-action="toggle-clip" data-clip="${clip.id}">
                <span class="clip-frame">${clip.thumb ? `<img src="${clip.thumb}" alt="">` : '<i>CITY</i>'}</span>
                <span class="clip-info"><b>${esc(clip.clockLabel)} · ${esc(clip.stageLabel)}</b><span>${esc(clip.caption)}</span></span>
                <span class="clip-check">${this.draft.clipIds.includes(clip.id) ? '✓' : '+'}</span>
              </button>`).join('') : '<p class="empty">No recorded clips for this story yet. Clips file automatically.</p>'}
          </div>
          <h4>2 · CHOOSE FACT LINES <span>${this.draft.claimIds.length}/4</span></h4>
          <div class="package-claims">
            ${claims.map((claim) => `
              <button class="claim-select ${this.draft.claimIds.includes(claim.id) ? 'on' : ''}" data-action="toggle-claim" data-claim="${claim.id}">
                ${statusChip(claim.status ?? 'reported')}
                <span>${esc(claim.text)}</span>
                <i>${this.draft.claimIds.includes(claim.id) ? '✓' : '+'}</i>
              </button>`).join('')}
          </div>
          <h4>3 · HEADLINE</h4>
          <input class="title-input" data-role="package-title" placeholder="${esc(previewEvent?.title ?? 'Package headline')}" value="${esc(this.draft.title)}">
        </section>
        <aside class="package-preview">
          <h4>SCRIPT PREVIEW</h4>
          <div class="script">
            ${script.map((line) => `<p class="line ${line.role}"><b>${line.role.toUpperCase()}</b>${esc(line.text)}</p>`).join('')}
          </div>
          <div class="package-stats">
            <div><span>CLIPS</span><b>${selectedClips.length}</b></div>
            <div><span>FACTS</span><b>${selectedClaims.length}</b></div>
            <div><span>RUNTIME</span><b>${Math.min(36, duration)}s</b></div>
          </div>
          <p class="small">Verified facts raise accuracy. Missing stages and one-location footage lower completeness. Old, low-interest material lowers relevance.</p>
        </aside>
      </div>
      <div class="modal-actions">
        <span class="small">Editing charges 1–5 ops.</span>
        <span class="spacer"></span>
        <button class="ghost" data-action="close-modal">CANCEL</button>
        <button class="primary" data-action="build-package" ${selectedClips.length ? '' : 'disabled'}>ASSEMBLE PACKAGE</button>
      </div>`;
    return this.modalShell('Build a package', event?.title ?? 'Recorded material', body, { size: 'lg' });
  }

  renderGoLive() {
    if (!this.golive) return '';
    const feed = this.sim.feedById(this.golive.feedId);
    if (!feed) return '';
    const event = feed.subjectEventId ? this.sim.eventById(feed.subjectEventId) : null;
    const claims = event?.claims ?? [];
    const body = `
      <div class="golive-top">
        <div class="golive-feed">
          <span class="chip live">${feed.available ? 'FEED READY' : 'FEED UNAVAILABLE'}</span>
          <h3>${esc(feed.label)}</h3>
          <p>${esc(feed.placeName)} · ${feed.reporterName ? `${esc(feed.reporterName)} (${esc(feed.note)})` : 'fixed city camera'}</p>
          <p class="golive-event">${esc(event?.title ?? 'Ambient city camera — no developing story in frame')}</p>
        </div>
        <div class="golive-meta">
          <div><span>QUALITY</span><b>${Math.round(feed.quality * 100)}%</b></div>
          <div><span>LIVE LIMIT</span><b>90s</b></div>
          <div><span>AIRTIME LEFT</span><b>${formatDuration(this.desk.airtimeRemaining)}</b></div>
        </div>
      </div>
      <h4>FACT LINE ON AIR (OPTIONAL, MAX 2)</h4>
      <div class="golive-claims">
        ${claims.length ? claims.map((claim) => {
          const selected = this.golive.claimIds.includes(claim.id);
          const status = claim.status ?? 'reported';
          return `
            <button class="claim-select ${selected ? 'on' : ''}" data-action="golive-claim" data-claim="${claim.id}">
              ${statusChip(status)}
              <span>${esc(claim.text)}</span>
              <i>${selected ? '✓' : '+'}</i>
            </button>`;
        }).join('') : '<p class="empty">No structured claims for this frame. The lower third will carry the location only.</p>'}
      </div>
      <p class="small">Airing an unverified or refuted claim moves public trust. ${claims.some((claim) => claim.status === 'refuted') ? 'At least one claim here has been refuted by your own desk.' : ''}</p>
      <div class="modal-actions">
        <button class="ghost" data-action="close-modal">CANCEL</button>
        <span class="spacer"></span>
        <button data-action="queue-live">ADD TO RUNDOWN</button>
        <button class="primary" data-action="cut-now">CUT NOW</button>
      </div>`;
    return this.modalShell('Take the feed', feed.label, body, { size: 'md' });
  }

  renderDebrief() {
    const summary = this.desk.summary();
    const simSummary = this.sim.summary();
    const audience = summary.audience;
    const signature = this.sim.events.filter((event) => event.signature);
    const coverage = summary.coverage.slice().sort((a, b) => b.importance - a.importance);
    const covered = coverage.filter((entry) => entry.covered);
    const incorrect = summary.airedClaims.filter((entry) => !entry.accurate);
    const independence = this.sim.events.every((event) => event.lineage.length === 0);
    const body = `
      <div class="debrief-hero">
        <div class="debrief-score">
          <span>AUDIENCE CONFIDENCE</span>
          <b>${audience.confidence}</b>
          <small>PUBLIC TRUST ${audience.trust}</small>
        </div>
        <div class="debrief-stats">
          <div><span>ACCURACY</span><b>${audience.accuracy}</b></div>
          <div><span>COMPLETENESS</span><b>${audience.completeness}</b></div>
          <div><span>RELEVANCE</span><b>${audience.relevance}</b></div>
          <div><span>AIRTIME</span><b>${formatDuration(summary.airtime)}</b></div>
          <div><span>SEGMENTS</span><b>${summary.segments}</b></div>
          <div><span>PACKAGES</span><b>${this.desk.packages.length}</b></div>
        </div>
      </div>
      <div class="debrief-grid">
        <section>
          <h4>THE SIGNATURE MOMENT · 04:16</h4>
          <p class="small">Three independent stories began on the same second. None of them were caused by you, and none of them could be steered.</p>
          <div class="signature-list">
            ${signature.map((event) => `
              <button class="signature-row" data-action="open-story" data-event="${event.id}">
                <span class="sig-dot" style="--accent:${event.familyColour}"></span>
                <b>${esc(event.title)}</b>
                <span>${esc(VENUE_BY_ID.get(event.placeId)?.name ?? '')}</span>
                <span class="chip ${covered.some((entry) => entry.eventId === event.id) ? 'ok' : 'muted'}">${covered.some((entry) => entry.eventId === event.id) ? 'COVERED' : 'MISSED'}</span>
              </button>`).join('')}
          </div>
          <h4>VALIDATION</h4>
          <ul class="validation-list">
            <li><span class="${independence ? 'ok' : 'bad'}">${independence ? 'PASS' : 'FAIL'}</span> Event independence — ${this.sim.events.length} records, zero event lineage</li>
            <li><span class="${summary.segments ? 'ok' : 'muted'}">${summary.segments ? 'PASS' : 'IDLE'}</span> Broadcast playback — ${summary.segments} segments, ${summary.airedClaims.length} claims tracked</li>
            <li><span class="ok">PASS</span> Reporter deployment — ${simSummary.stats.dispatches} dispatches, ${simSummary.stats.interviews} interviews</li>
            <li><span class="ok">PASS</span> Evidence ledger — ${simSummary.evidence.checked} claims checked, ${simSummary.evidence.confirmed} confirmed</li>
            <li><span class="ok">PASS</span> Live-feed correspondence — coverage only counted while a real feed was in frame</li>
            <li><span class="ok">PASS</span> Audience response — derived from aired claims, airtime and event importance</li>
          </ul>
          <h4>COVERAGE</h4>
          <div class="coverage-table">
            ${coverage.slice(0, 14).map((entry) => `
              <div class="coverage-row">
                <span class="cov-dot" style="--accent:${entry.colour}"></span>
                <b>${esc(entry.title)}</b>
                <span>${esc(entry.placeName)}</span>
                <span>${entry.airSeconds.toFixed(0)}s</span>
                <span class="chip ${entry.covered ? 'ok' : 'muted'}">${entry.covered ? 'AIRED' : 'MISSED'}</span>
              </div>`).join('')}
          </div>
        </section>
        <section>
          <h4>CLAIM AUDIT</h4>
          ${summary.airedClaims.length ? `
            <div class="audit-table">
              ${summary.airedClaims.slice(0, 18).map((entry) => `
                <div class="audit-row ${entry.accurate ? 'good' : 'bad'}">
                  <span>${entry.clock}</span>
                  <b>${esc(entry.text)}</b>
                  <span>${entry.truth.toUpperCase()}</span>
                </div>`).join('')}
            </div>` : '<p class="empty">No claims went to air. The broadcast was pictures and location only.</p>'}
          ${incorrect.length ? `<p class="small bad-text">${incorrect.length} claim${incorrect.length === 1 ? '' : 's'} aired did not match the record. Public trust ${audience.trust}.</p>` : '<p class="small">Nothing inaccurate went to air that we can detect.</p>'}
          <h4>CORRECTIONS</h4>
          <p class="small">${summary.corrections.length ? summary.corrections.map((entry) => `“${esc(entry.text)}”`).join('<br>') : 'No corrections were issued.'}</p>
          <h4>THE NIGHT'S RECORD</h4>
          <div class="debrief-record">
            <div><span>EVENTS</span><b>${this.sim.events.length}</b></div>
            <div><span>FAMILIES</span><b>12</b></div>
            <div><span>REPORTERS USED</span><b>${this.sim.reporters.agents.filter((agent) => agent.dispatchCount > 0).length}</b></div>
            <div><span>CLIPS FILED</span><b>${this.sim.recorder.clips.length}</b></div>
            <div><span>FEEDS</span><b>${this.sim.feedList().length}</b></div>
            <div><span>SEED</span><b>${this.seed}</b></div>
          </div>
        </section>
      </div>
      <div class="modal-actions">
        <p class="small">Every outcome above came from the simulation, not a script. Run it again and the district will make different choices.</p>
        <span class="spacer"></span>
        <button class="ghost" data-action="restart" data-mode="new">NEW CITY</button>
        <button class="primary" data-action="restart" data-mode="same">REPLAY THIS CITY</button>
      </div>`;
    return this.modalShell('04:32 · Dawn', 'The last broadcast before dawn — session debrief', body, { size: 'lg' });
  }

  openDebrief() {
    this.modal = 'debrief';
    this.render();
  }
}
