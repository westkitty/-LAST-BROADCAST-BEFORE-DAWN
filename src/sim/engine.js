/**
 * The shared city simulation.
 *
 * One Simulation instance owns the clock, every event record, every claim,
 * every camera feed, the reporter pool, the verification desk and the clip
 * recorder. The player's newsroom (NewsDesk) reads from it and never writes
 * back into an event's outcome. That separation is what makes a broadcast
 * verifiably assembled from actual simulated events.
 *
 * Simulation time is measured in seconds from 04:12:00. The full session is
 * 1,200 seconds.
 */
import { streamFor } from '../core/rng.js';
import { clamp } from '../core/util.js';
import {
  CITY_CAMERAS,
  SESSION,
  VENUE_BY_ID,
  VENUES,
  travelSeconds,
} from './world.js';
import {
  FAMILIES,
  FAMILY_BY_ID,
  SIGNATURE,
} from './content.js';
import { PERSONAS, Interview } from './dialogue.js';
import { ReporterPool, REPORTER_DEFS } from './reporters.js';
import { VerificationSystem, SOURCES } from './sources.js';
import { ClipRecorder } from './clips.js';
import { formatClock } from '../core/util.js';
import { scannerLine } from './compose.js';

const FIRST_NAMES = [
  'Ada', 'Bex', 'Cem', 'Dara', 'Emeka', 'Farah', 'Gus', 'Hina', 'Ivo', 'Jae',
  'Kira', 'Lorne', 'Mo', 'Nadia', 'Ori', 'Petra', 'Quinn', 'Rafe', 'Sana', 'Teo',
  'Umi', 'Vela', 'Wren', 'Xan', 'Yara', 'Zeke', 'Marta', 'Hal', 'Ines', 'Omar',
];
const LAST_NAMES = [
  'Adeyemi', 'Brannigan', 'Cho', 'Duarte', 'Eze', 'Ferreira', 'Gallagher', 'Haddad',
  'Ibarra', 'Jensen', 'Kowalski', 'Lindqvist', 'Mensah', 'Nakamura', 'Okonkwo',
  'Petrov', 'Quaye', 'Reyes', 'Silva', 'Takahashi', 'Uddin', 'Voss', 'Whitlock',
  'Yildiz', 'Zamora', 'Bello', 'Cormack', 'Dimitriou', 'Eldridge', 'Fontaine',
];

const SIGNATURE_PLACES = { sport: 'arena', gathering: 'plaza', transit: 'central' };
const EVENT_COUNT_PER_FAMILY = 2;

export class EvidenceLedger {
  constructor() {
    this.entries = new Map();
    this.cleared = new Set();
  }

  ensure(claim) {
    if (!this.entries.has(claim.id)) {
      this.entries.set(claim.id, {
        claimId: claim.id,
        eventId: claim.eventId,
        checks: [],
        heardFrom: [],
        heard: false,
        firstHeardAt: null,
        cleared: false,
      });
    }
    return this.entries.get(claim.id);
  }

  noteHeard(claim, { label, reporter, at }) {
    const entry = this.ensure(claim);
    entry.heard = true;
    if (entry.firstHeardAt === null) entry.firstHeardAt = at;
    if (label && !entry.heardFrom.includes(label)) entry.heardFrom.push(label);
    if (reporter) entry.reporter = reporter;
    return entry;
  }

  addCheck(claim, check) {
    const entry = this.ensure(claim);
    if (entry.checks.some((existing) => existing.requestId === check.requestId)) return entry;
    entry.checks.push(check);
    return entry;
  }

  statusOf(claimId) {
    const entry = this.entries.get(claimId);
    if (!entry) return 'unknown';
    const verdicts = new Set(entry.checks.map((check) => check.verdict));
    if (verdicts.has('confirmed') && verdicts.has('refuted')) return 'disputed';
    if (verdicts.has('confirmed')) return 'confirmed';
    if (verdicts.has('refuted')) return 'refuted';
    if (verdicts.has('partial')) return 'partial';
    if (entry.checks.length) return 'unconfirmed';
    return entry.heard ? 'reported' : 'unknown';
  }

  clear(claimId) {
    this.cleared.add(claimId);
  }

  isCleared(claimId) {
    return this.cleared.has(claimId);
  }

  snapshot(claimsById) {
    return Array.from(this.entries.values()).map((entry) => {
      const claim = claimsById.get(entry.claimId);
      return {
        ...entry,
        text: claim?.text ?? '',
        truth: claim?.truth ?? null,
        status: this.statusOf(entry.claimId),
        placeId: claim?.placeId ?? null,
        family: claim?.family ?? null,
      };
    });
  }
}

export class Simulation {
  constructor({ seed = 20251210, duration = SESSION.duration } = {}) {
    this.seed = Number(seed) >>> 0;
    this.duration = duration;
    this.t = 0;
    this.ended = false;
    this.paused = false;
    this.resources = 100;
    this.resourcesMax = 100;
    this.resourceRate = 0.055;
    this.spendLog = [];
    this.reporters = new ReporterPool({ seed: this.seed });
    this.ledger = new EvidenceLedger();
    this.verification = new VerificationSystem({ sim: this });
    this.recorder = new ClipRecorder({ sim: this });
    this.events = this.buildEvents();
    // Cold open: one ordinary story is already in progress at 04:12, so the
    // scanner and the district have life before the first scheduled event.
    const cold = this.events
      .filter((event) => !event.signature && event.start > 0)
      .sort((a, b) => a.start - b.start)[0];
    if (cold) {
      cold.start = -55;
      cold.end = cold.start + cold.duration;
      cold.startClock = SESSION.startClock + cold.start;
    }
    this.claimsById = new Map();
    this.witnessIndex = new Map();
    for (const event of this.events) {
      for (const claim of event.claims) {
        this.claimsById.set(claim.id, claim);
        this.ledger.ensure(claim);
      }
      for (const witness of event.witnesses) {
        this.witnessIndex.set(witness.id, witness);
      }
    }
    this.activeInterview = null;
    this.lastInterviewSummary = null;
    this.quotes = [];
    this.interviewLog = [];
    this.scanner = [];
    this.dispatchLog = [];
    this.spawned = new Set();
    this.stats = {
      dispatches: 0,
      verifications: 0,
      interviews: 0,
      claimsHeard: 0,
      peakConcurrent: 0,
    };
    this.signature = {
      at: SESSION.signatureAt,
      reached: false,
      eventIds: this.events.filter((event) => event.signature).map((event) => event.id),
    };
    this._feedListCache = null;
    this._activeEventsCache = null;
    this._venueActivityCache = new Map();
    this._frameProvider = null;
    this._lastFeedList = null;
    this._scannerTimer = 0;
    this.log = [];
    this.buildIndexes();
  }

  /* ------------------------------------------------------------------ */
  /* construction                                                        */
  /* ------------------------------------------------------------------ */

  buildIndexes() {
    this.eventIndex = new Map(this.events.map((event) => [event.id, event]));
    this.venueEvents = new Map(VENUES.map((venue) => [venue.id, []]));
    for (const event of this.events) {
      for (const placeId of event.places) {
        this.venueEvents.get(placeId)?.push(event);
      }
    }
  }

  buildEvents() {
    const rng = streamFor('event-schedule', this.seed);
    const entries = [];
    for (const family of FAMILIES) {
      const offset = rng.int(0, family.templates.length - 1);
      for (let slot = 0; slot < EVENT_COUNT_PER_FAMILY; slot += 1) {
        entries.push({
          family,
          slot,
          template: family.templates[(slot + offset) % family.templates.length],
          signature: false,
        });
      }
    }

    // Pin the signature trio to the same moment, each in its own family.
    for (const [familyId, templateId] of Object.entries(SIGNATURE)) {
      const family = FAMILY_BY_ID.get(familyId);
      const template = family.templates.find((entry) => entry.id === templateId);
      const target = entries.find((entry) => entry.family.id === familyId && !entry.signature);
      if (target && template) {
        target.template = template;
        target.signature = true;
      }
    }

    const normal = entries.filter((entry) => !entry.signature);
    const signatureEntries = entries.filter((entry) => entry.signature);
    const count = normal.length;
    const span = this.duration - 150;
    const times = normal.map((entry, index) => {
      const base = 65 + index * (span / Math.max(1, count - 1));
      let time = clamp(base + rng.float(-16, 16), 40, this.duration - 40);
      if (time > 195 && time < 300) time = 305 + rng.float(-12, 8);
      return Math.round(time);
    });

    const order = rng.shuffle(normal);
    const assigned = order.map((entry, index) => ({ ...entry, start: times[index] }));
    for (const entry of signatureEntries) {
      entry.start = SESSION.signatureAt;
      entry.placeId = SIGNATURE_PLACES[entry.family.id];
      assigned.push(entry);
    }

    assigned.sort((a, b) => a.start - b.start || a.family.id.localeCompare(b.family.id));

    const events = [];
    const placeUse = new Map();
    for (const [index, entry] of assigned.entries()) {
      const template = entry.template;
      const id = `ev-${String(index + 1).padStart(2, '0')}`;
      const placeId = this.choosePlace(entry, events, placeUse);
      const duration = Math.max(150, template.duration + Math.round(rng.float(-20, 20)));
      const importance = clamp(
        template.importance + (entry.signature ? 0.03 : 0) + rng.float(-0.035, 0.035),
        0.3,
        0.99,
      );
      const start = entry.start;
      const eventRng = streamFor('event', this.seed, id, template.id);
      const claims = template.claims.map((claim, claimIndex) => ({
        id: `${id}.${claim.key ?? claimIndex}`,
        key: claim.key ?? `c${claimIndex}`,
        eventId: id,
        family: entry.family.id,
        placeId,
        text: claim.text,
        truth: claim.truth,
        difficulty: claim.difficulty ?? 2,
        status: 'unknown',
        heard: false,
        checks: [],
      }));
      const stages = template.stages.map((stage) => ({
        ...stage,
        atSeconds: Math.round(stage.at * duration),
      }));
      const witnesses = this.buildWitnesses({
        template,
        eventId: id,
        placeId,
        familyId: entry.family.id,
        rng: eventRng.fork('witnesses'),
      });
      const event = {
        id,
        family: entry.family.id,
        familyLabel: entry.family.label,
        familyColour: entry.family.color,
        familyIcon: entry.family.icon,
        templateId: template.id,
        title: template.titles[0],
        titles: template.titles.slice(),
        short: template.short,
        hooks: template.hooks.slice(),
        placeId,
        places: template.places.slice(),
        start,
        end: start + duration,
        duration,
        startClock: SESSION.startClock + start,
        importance,
        interest: template.interest ?? entry.family.interest,
        signature: entry.signature,
        lineage: [],
        stages,
        claims,
        witnesses,
        stageIndex: 0,
        phase: 'build',
        seed: this.seed,
        tags: [entry.family.id, placeId],
      };
      events.push(event);
      placeUse.set(placeId, [...(placeUse.get(placeId) ?? []), { start, family: entry.family.id }]);
    }
    return events;
  }

  choosePlace(entry, built, placeUse) {
    if (entry.signature && entry.placeId) return entry.placeId;
    const options = entry.template.places;
    const preferred = options[0];
    const conflict = (placeId) =>
      built.some(
        (event) =>
          event.placeId === placeId &&
          Math.abs(event.start - entry.start) < 110 &&
          event.family === entry.family.id,
      );
    if (!conflict(preferred)) return preferred;
    for (const option of options) {
      if (!conflict(option)) return option;
    }
    // Spread to a neighbouring venue rather than stacking a third event.
    const venue = VENUE_BY_ID.get(preferred);
    const alternatives = VENUES
      .filter((other) => other.id !== venue?.id)
      .map((other) => ({
        id: other.id,
        d: Math.hypot((other.x ?? 0) - (venue?.x ?? 0), (other.z ?? 0) - (venue?.z ?? 0)),
      }))
      .sort((a, b) => a.d - b.d);
    return alternatives[0]?.id ?? preferred;
  }

  buildWitnesses({ template, eventId, placeId, familyId, rng }) {
    const used = new Set();
    const makeName = () => {
      for (let attempt = 0; attempt < 12; attempt += 1) {
        const name = `${rng.pick(FIRST_NAMES)} ${rng.pick(LAST_NAMES)}`;
        if (!used.has(name)) {
          used.add(name);
          return name;
        }
      }
      return `${rng.pick(FIRST_NAMES)} ${rng.pick(LAST_NAMES)}-${rng.int(2, 9)}`;
    };
    return template.witnesses.map((archetype, index) => {
      const persona = PERSONAS[archetype] ?? PERSONAS.resident;
      return {
        id: `${eventId}.w${index + 1}`,
        eventId,
        placeId,
        family: familyId,
        index,
        name: makeName(),
        archetype,
        personaLabel: persona.labels[0],
        role: rng.pick(persona.labels),
        age: rng.int(19, 68),
        colour: persona.colour,
        reliability: rng.float(persona.reliability[0], persona.reliability[1]),
        startingTrust: clamp(rng.float(0.45, 0.82), 0.2, 0.95),
        interviewed: false,
      };
    });
  }

  /* ------------------------------------------------------------------ */
  /* clock and updates                                                   */
  /* ------------------------------------------------------------------ */

  get clock() {
    return SESSION.startClock + this.t;
  }

  get clockLabel() {
    return formatClock(this.clock);
  }

  get progress() {
    return clamp(this.t / this.duration);
  }

  get signatureMoment() {
    return this.signature;
  }

  attachFrameProvider(provider) {
    this._frameProvider = provider;
    this.recorder.attachProvider(provider);
  }

  spendResources(amount, reason) {
    const cost = Math.max(0, amount);
    if (this.resources < cost) return false;
    this.resources = Math.max(0, this.resources - cost);
    this.spendLog.push({ t: this.t, amount: cost, reason });
    return true;
  }

  update(dt) {
    if (this.ended || this.paused) return;
    const step = Math.max(0, Math.min(dt, 0.5));
    this.t = Math.min(this.duration, this.t + step);
    this._feedListCache = null;
    this._activeEventsCache = null;
    this._venueActivityCache?.clear();
    this.resources = Math.min(this.resourcesMax, this.resources + step * this.resourceRate);
    this.reporters.update(this.t, step);
    this.updateEvents();
    this.verification.update(this.t);
    if (!this._lastFeedList || this._scannerTimer <= 0) {
      this._lastFeedList = this.feedList(this.t);
      this._scannerTimer = 0.5;
    }
    this._scannerTimer -= step;
    this.recorder.update(this.t, this._lastFeedList);
    this.stats.peakConcurrent = Math.max(this.stats.peakConcurrent, this.activeEvents().length);
    if (this.t >= this.duration) {
      this.ended = true;
      this.log.push({ t: this.t, type: 'session-end' });
    }
  }

  updateEvents() {
    const now = this.t;
    let concurrent = 0;
    for (const event of this.events) {
      const elapsed = now - event.start;
      if (elapsed < 0) continue;
      if (now >= event.end) {
        event.phase = 'ended';
        event.active = false;
        continue;
      }
      event.active = true;
      concurrent += 1;
      let index = 0;
      for (let i = 0; i < event.stages.length; i += 1) {
        if (elapsed >= event.stages[i].atSeconds) index = i;
      }
      if (index !== event.stageIndex) {
        event.stageIndex = index;
        event.phase = event.stages[index].phase;
        this.pushScanner(event, { stageChange: true });
      } else {
        event.phase = event.stages[index].phase;
      }
      if (!this.spawned.has(event.id)) {
        this.spawned.add(event.id);
        this.pushScanner(event, { stageChange: false });
      }
      if (event.signature) this.signature.reached = now >= event.start;
    }
    this.concurrent = concurrent;
  }

  pushScanner(event, { stageChange }) {
    const venue = VENUE_BY_ID.get(event.placeId);
    const stage = event.stages[event.stageIndex] ?? event.stages[0];
    const entry = {
      id: `${event.id}-${stageChange ? `s${event.stageIndex}` : 'spawn'}`,
      t: this.t,
      clock: formatClock(this.clock, { seconds: false }),
      eventId: event.id,
      title: event.title,
      placeId: event.placeId,
      placeName: venue?.name ?? 'Meridian Quay',
      family: event.family,
      familyLabel: event.familyLabel,
      importance: event.importance,
      phase: stage.phase,
      stageLabel: stage.label,
      signature: event.signature,
      line: scannerLine(event, { clock: this.t }),
    };
    this.scanner.unshift(entry);
    this.scanner = this.scanner.slice(0, 60);
  }

  /* ------------------------------------------------------------------ */
  /* events and venues                                                   */
  /* ------------------------------------------------------------------ */

  eventById(id) {
    return this.eventIndex.get(id) ?? null;
  }

  stageOf(event, now = this.t) {
    if (!event) return null;
    const elapsed = clamp(now - event.start, 0, event.duration);
    let index = 0;
    for (let i = 0; i < event.stages.length; i += 1) {
      if (elapsed >= event.stages[i].atSeconds) index = i;
    }
    const stage = event.stages[index];
    const next = event.stages[index + 1] ?? null;
    const span = (next ? next.atSeconds : event.duration) - stage.atSeconds;
    return {
      index,
      stage,
      next,
      elapsed,
      progress: clamp((elapsed - stage.atSeconds) / Math.max(1, span)),
      overall: clamp(elapsed / event.duration),
    };
  }

  activeEvents(now = this.t) {
    const cacheable = now === this.t;
    if (cacheable && this._activeEventsCache) return this._activeEventsCache;
    const events = this.events.filter((event) => event.start <= now && now < event.end);
    if (cacheable) this._activeEventsCache = events;
    return events;
  }

  upcomingEvents(now = this.t, window = 120) {
    return this.events.filter((event) => event.start > now && event.start <= now + window);
  }

  concludedEvents(now = this.t) {
    return this.events.filter((event) => event.end <= now);
  }

  eventsAt(placeId, now = this.t) {
    return this.events.filter(
      (event) => event.placeId === placeId && event.start <= now && now < event.end,
    );
  }

  recentEventsAt(placeId, now = this.t, within = 180) {
    return this.events.filter(
      (event) =>
        event.placeId === placeId &&
        event.start <= now &&
        event.end > now - within,
    );
  }

  topEventAt(placeId, now = this.t) {
    const events = this.eventsAt(placeId, now);
    if (!events.length) return null;
    return events.reduce((best, event) => (event.importance > best.importance ? event : best), events[0]);
  }

  /** What the city is visibly doing at a place, used by the renderer. */
  venueActivity(placeId, now = this.t) {
    const cacheable = now === this.t;
    if (cacheable) {
      this._venueActivityCache ??= new Map();
      const cached = this._venueActivityCache.get(placeId);
      if (cached) return cached;
    }
    const events = this.eventsAt(placeId, now);
    const activity = {
      placeId,
      crowd: 0,
      smoke: 0,
      alarm: 0,
      flare: 0,
      traffic: 0,
      water: 0,
      lights: 0,
      eventIds: events.map((event) => event.id),
      bestEventId: null,
      headline: null,
      reporter: null,
    };
    let best = 0;
    for (const event of events) {
      const stage = event.stages[event.stageIndex] ?? event.stages[0];
      activity.crowd = Math.max(activity.crowd, stage.crowd ?? 0);
      activity.smoke = Math.max(activity.smoke, stage.smoke ?? 0);
      activity.alarm = Math.max(activity.alarm, stage.alarm ?? 0);
      activity.flare = Math.max(activity.flare, stage.flare ?? 0);
      activity.traffic = Math.max(activity.traffic, stage.traffic ?? 0);
      activity.water = Math.max(activity.water, stage.water ?? 0);
      activity.lights = Math.max(activity.lights, stage.lights ?? 0);
      if (event.importance > best) {
        best = event.importance;
        activity.bestEventId = event.id;
        activity.headline = event.title;
      }
    }
    const agent = this.reporters.agents.find((entry) => entry.onScene && entry.placeId === placeId);
    if (agent) activity.reporter = agent.snapshot(now);
    if (cacheable) this._venueActivityCache.set(placeId, activity);
    return activity;
  }

  claimById(id) {
    return this.claimsById.get(id) ?? null;
  }

  witnessById(id) {
    return this.witnessIndex.get(id) ?? null;
  }

  claimsForEvent(eventId) {
    return this.eventById(eventId)?.claims ?? [];
  }

  noteClaimHeard(claimId, label, reporterName) {
    const claim = this.claimById(claimId);
    if (!claim) return null;
    const alreadyHeard = this.ledger.entries.get(claimId)?.heard === true;
    this.ledger.noteHeard(claim, { label, reporter: reporterName, at: this.t });
    claim.heard = true;
    if (!claim.heardFrom) claim.heardFrom = [];
    if (label && !claim.heardFrom.includes(label)) claim.heardFrom.push(label);
    claim.status = this.ledger.statusOf(claimId);
    if (!alreadyHeard) this.stats.claimsHeard += 1;
    return claim;
  }

  addClaimCheck(claimId, check) {
    const claim = this.claimById(claimId);
    if (!claim) return;
    this.ledger.addCheck(claim, check);
    claim.checks = this.ledger.entries.get(claimId)?.checks ?? [];
    claim.status = this.ledger.statusOf(claimId);
    const event = this.eventById(claim.eventId);
    this.log.push({
      t: this.t,
      type: 'claim-check',
      claimId,
      eventId: claim.eventId,
      verdict: check.verdict,
      sourceId: check.sourceId,
      title: event?.title ?? claim.text,
    });
  }

  requestVerification(claimId, sourceId) {
    const result = this.verification.request(claimId, sourceId, this.t);
    if (result.ok) this.stats.verifications += 1;
    return result;
  }

  evidenceSnapshot() {
    return this.ledger.snapshot(this.claimsById);
  }

  evidenceForEvent(eventId) {
    return this.evidenceSnapshot().filter((entry) => entry.eventId === eventId);
  }

  setClaimCleared(claimId, cleared) {
    if (cleared) this.ledger.clear(claimId);
    else this.ledger.cleared.delete(claimId);
    const claim = this.claimById(claimId);
    if (claim) claim.cleared = cleared;
  }

  /* ------------------------------------------------------------------ */
  /* cameras and feeds                                                   */
  /* ------------------------------------------------------------------ */

  staticFeed(camera, now) {
    const events = this.eventsAt(camera.placeId, now);
    const subject = events.reduce(
      (best, event) => (!best || event.importance > best.importance ? event : best),
      null,
    );
    const stage = subject ? subject.stages[subject.stageIndex] : null;
    const venue = VENUE_BY_ID.get(camera.placeId);
    return {
      id: camera.id,
      label: camera.label,
      kind: 'city',
      placeId: camera.placeId,
      placeName: venue?.name ?? '',
      available: true,
      availableReason: null,
      quality: camera.quality,
      reporterId: null,
      reporterName: null,
      subjectEventId: subject?.id ?? null,
      subjectTitle: subject?.title ?? null,
      eventIds: events.map((event) => event.id),
      phase: stage?.phase ?? 'ambient',
      stageLabel: stage?.label ?? 'Ambient city camera',
      clock: this.clock,
      pose: {
        position: camera.position,
        target: camera.target,
        fov: camera.fov,
        handheld: camera.handheld ?? 0,
      },
      note: camera.note,
      cacheHz: 6,
      signature: subject?.signature ?? false,
      importance: subject?.importance ?? 0,
    };
  }

  reporterFeed(agent, now) {
    const placeId = agent.state === 'enroute' ? agent.targetPlaceId : agent.placeId;
    const venue = VENUE_BY_ID.get(placeId);
    const events = this.eventsAt(placeId, now);
    const subject = events.reduce(
      (best, event) => (!best || event.importance > best.importance ? event : best),
      null,
    );
    const stage = subject ? subject.stages[subject.stageIndex] : null;
    const angle = Math.atan2(agent.z - (venue?.z ?? 0), agent.x - (venue?.x ?? 0));
    const distance = 22;
    return {
      id: `cam-rep-${agent.id}`,
      label: `REP · ${agent.short}`,
      kind: 'reporter',
      placeId,
      placeName: venue?.name ?? 'En route',
      available: agent.feedAvailable,
      availableReason: agent.state === 'available' ? 'Reporter in the newsroom' : null,
      quality: 0.88 * (0.92 + agent.energy / 800),
      reporterId: agent.id,
      reporterName: agent.name,
      subjectEventId: subject?.id ?? null,
      subjectTitle: subject?.title ?? null,
      eventIds: events.map((event) => event.id),
      phase: stage?.phase ?? 'ambient',
      stageLabel: stage?.label ?? (agent.state === 'enroute' ? 'Crew in transit' : 'Crew standing by'),
      clock: this.clock,
      pose: {
        position: [
          agent.x + Math.cos(angle) * distance,
          7.4 + (agent.id.length % 3),
          agent.z + Math.sin(angle) * distance,
        ],
        target: [agent.x, 3.2, agent.z],
        fov: 58,
        handheld: 1,
      },
      note: agent.state === 'enroute' ? 'Moving with the crew' : 'Reporter camera',
      cacheHz: 8,
      signature: subject?.signature ?? false,
      importance: subject?.importance ?? 0,
      energy: Math.round(agent.energy),
    };
  }

  feedList(now = this.t) {
    const cacheable = now === this.t;
    if (cacheable && this._feedListCache) return this._feedListCache;
    const feeds = CITY_CAMERAS.map((camera) => this.staticFeed(camera, now));
    for (const agent of this.reporters.agents) {
      feeds.push(this.reporterFeed(agent, now));
    }
    if (cacheable) this._feedListCache = feeds;
    return feeds;
  }

  feedById(feedId, now = this.t) {
    if (feedId.startsWith('cam-rep-')) {
      const agent = this.reporters.get(feedId.replace('cam-rep-', ''));
      return agent ? this.reporterFeed(agent, now) : null;
    }
    const camera = CITY_CAMERAS.find((entry) => entry.id === feedId);
    return camera ? this.staticFeed(camera, now) : null;
  }

  availableFeeds(now = this.t) {
    return this.feedList(now).filter((feed) => feed.available);
  }

  feedSubject(feedId, now = this.t) {
    const feed = this.feedById(feedId, now);
    if (!feed?.subjectEventId) return null;
    return this.eventById(feed.subjectEventId);
  }

  /** Camera pose for the renderer, with a little handheld drift handled there. */
  cameraPose(feedId, now = this.t) {
    return this.feedById(feedId, now)?.pose ?? null;
  }

  /* ------------------------------------------------------------------ */
  /* reporters                                                           */
  /* ------------------------------------------------------------------ */

  dispatchCost(reporterId, placeId) {
    const agent = this.reporters.get(reporterId);
    if (!agent) return Infinity;
    return 4 + Math.round(agent.etaTo(placeId, this.t) / 10);
  }

  dispatchReporter(reporterId, placeId, eventId = null) {
    if (this.ended) return { ok: false, reason: 'The session has ended.' };
    const agent = this.reporters.get(reporterId);
    if (!agent) return { ok: false, reason: 'Unknown reporter.' };
    if (!VENUE_BY_ID.has(placeId)) return { ok: false, reason: 'Unknown location.' };
    const event = eventId ? this.eventById(eventId) : null;
    if (event && !event.places.includes(placeId)) eventId = null;
    const cost = this.dispatchCost(reporterId, placeId);
    if (agent.state !== 'scene' || agent.placeId !== placeId) {
      if (this.resources < cost) {
        return { ok: false, reason: 'Not enough operating budget to move the crew.' };
      }
    }
    const result = agent.dispatch(placeId, eventId, this.t);
    if (!result.ok) return result;
    if (cost > 0 && !result.alreadyThere) this.spendResources(cost, `dispatch:${agent.id}`);
    this.stats.dispatches += 1;
    const venue = VENUE_BY_ID.get(placeId);
    this.dispatchLog.push({
      t: this.t,
      reporterId,
      placeId,
      eventId,
      eta: result.eta ?? 0,
      cost,
      clock: formatClock(this.clock, { seconds: false }),
    });
    this.log.push({ t: this.t, type: 'dispatch', reporterId, placeId, eventId, venue: venue?.name });
    return {
      ...result,
      cost,
      placeName: venue?.name,
      reporterName: agent.name,
      eta: result.eta ?? 0,
    };
  }

  recallReporter(reporterId) {
    const agent = this.reporters.get(reporterId);
    if (!agent) return { ok: false, reason: 'Unknown reporter.' };
    const result = agent.recall(this.t);
    if (result.ok) {
      this.log.push({ t: this.t, type: 'recall', reporterId });
    }
    return result;
  }

  reportersAt(placeId) {
    return this.reporters.agents.filter(
      (agent) => agent.placeId === placeId && (agent.onScene || agent.state === 'enroute'),
    );
  }

  /* ------------------------------------------------------------------ */
  /* interviews                                                          */
  /* ------------------------------------------------------------------ */

  startInterview(reporterId, witnessId) {
    const reporter = this.reporters.get(reporterId);
    const witness = this.witnessById(witnessId);
    if (!reporter) return { ok: false, reason: 'Unknown reporter.' };
    if (!witness) return { ok: false, reason: 'Unknown witness.' };
    if (!reporter.onScene || reporter.placeId !== witness.placeId) {
      return { ok: false, reason: `Send ${reporter.name} to ${VENUE_BY_ID.get(witness.placeId)?.name ?? 'the scene'} first.` };
    }
    if (this.activeInterview && !this.activeInterview.closed) {
      return { ok: false, reason: 'An interview is already open.' };
    }
    const interview = new Interview({ sim: this, witness, reporter });
    this.activeInterview = interview;
    this.stats.interviews += 1;
    this.log.push({
      t: this.t,
      type: 'interview-open',
      reporterId,
      witnessId,
      eventId: witness.eventId,
    });
    return { ok: true, interview };
  }

  askInterview(optionId) {
    const interview = this.activeInterview;
    if (!interview) return null;
    const result = interview.ask(optionId);
    if (result?.closed) {
      // The third answer ends the interview automatically. Keep the summary so
      // the desk can still log the quotes instead of silently losing them.
      const summary = this.closeInterview();
      if (summary) this.lastInterviewSummary = summary;
      return { ...result, summary };
    }
    return result;
  }

  closeInterview() {
    const interview = this.activeInterview;
    if (!interview) return null;
    const summary = interview.wrap();
    if (summary.soundbite) {
      interview.reporter.lastQuote = summary.soundbite;
      this.quotes.push({
        t: this.t,
        witnessId: interview.witness.id,
        witnessName: interview.witness.name,
        reporterId: interview.reporter.id,
        reporterName: interview.reporter.name,
        eventId: interview.witness.eventId,
        text: summary.soundbite,
        claims: summary.claims,
      });
    }
    interview.witness.interviewed = true;
    interview.reporter.interviewCount += 1;
    this.interviewLog.push({
      t: this.t,
      witnessId: interview.witness.id,
      reporterId: interview.reporter.id,
      eventId: interview.witness.eventId,
      claims: summary.claims.map((claim) => claim.claimId),
    });
    this.activeInterview = null;
    return summary;
  }

  /* ------------------------------------------------------------------ */
  /* snapshots                                                           */
  /* ------------------------------------------------------------------ */

  activeEventsSnapshot(now = this.t) {
    return this.activeEvents(now)
      .slice()
      .sort((a, b) => b.importance - a.importance)
      .map((event) => {
        const stage = this.stageOf(event, now);
        const venue = VENUE_BY_ID.get(event.placeId);
        const reporter = this.reporters.agents.find(
          (agent) => agent.placeId === event.placeId && agent.onScene,
        );
        return {
          id: event.id,
          title: event.title,
          family: event.family,
          familyLabel: event.familyLabel,
          colour: event.familyColour,
          icon: event.familyIcon,
          placeId: event.placeId,
          placeName: venue?.name ?? '',
          importance: event.importance,
          interest: event.interest,
          signature: event.signature,
          phase: stage.stage.phase,
          stageLabel: stage.stage.label,
          stageIndex: stage.index,
          stageCount: event.stages.length,
          progress: stage.progress,
          overall: stage.overall,
          startClock: formatClock(event.startClock, { seconds: false }),
          claims: event.claims.map((claim) => ({
            id: claim.id,
            text: claim.text,
            status: claim.status ?? this.ledger.statusOf(claim.id),
            truth: claim.truth,
            difficulty: claim.difficulty,
            heard: claim.heard,
            heardFrom: claim.heardFrom ?? [],
            cleared: this.ledger.isCleared(claim.id),
          })),
          witnesses: event.witnesses.map((witness) => ({
            id: witness.id,
            name: witness.name,
            role: witness.role,
            age: witness.age,
            archetype: witness.archetype,
            reliability: witness.reliability,
            interviewed: witness.interviewed,
            colour: witness.colour,
          })),
          reporterOnScene: reporter ? reporter.snapshot(now) : null,
          feedIds: this.feedList(now)
            .filter((feed) => feed.placeId === event.placeId && feed.available)
            .map((feed) => feed.id),
          clips: this.recorder.forEvent(event.id).length,
          eventsAtPlace: this.eventsAt(event.placeId, now).map((entry) => entry.id),
        };
      });
  }

  summary() {
    const byFamily = {};
    for (const event of this.events) {
      byFamily[event.family] = byFamily[event.family] ?? { events: 0, importance: 0 };
      byFamily[event.family].events += 1;
      byFamily[event.family].importance += event.importance;
    }
    return {
      seed: this.seed,
      duration: this.duration,
      clockStart: SESSION.startClock,
      clockEnd: SESSION.startClock + this.duration,
      elapsed: this.t,
      events: this.events.map((event) => ({
        id: event.id,
        title: event.title,
        family: event.family,
        placeId: event.placeId,
        startClock: formatClock(event.startClock, { seconds: false }),
        importance: Math.round(event.importance * 100) / 100,
        signature: event.signature,
        lineage: event.lineage,
        claims: event.claims.map((claim) => ({
          id: claim.id,
          text: claim.text,
          truth: claim.truth,
          status: claim.status ?? 'unknown',
        })),
      })),
      signature: {
        at: this.signature.at,
        reached: this.signature.reached,
        eventIds: this.signature.eventIds,
      },
      families: FAMILIES.map((family) => ({
        id: family.id,
        label: family.label,
        events: this.events.filter((event) => event.family === family.id).length,
      })),
      reporters: this.reporters.snapshot(this.t),
      feeds: this.feedList(this.t).length,
      clips: this.recorder.clips.length,
      evidence: {
        heard: this.ledger.snapshot(this.claimsById).filter((entry) => entry.heard).length,
        checked: this.evidenceSnapshot().filter((entry) => entry.checks.length > 0).length,
        confirmed: this.evidenceSnapshot().filter((entry) => entry.status === 'confirmed').length,
        refuted: this.evidenceSnapshot().filter((entry) => entry.status === 'refuted').length,
      },
      stats: { ...this.stats },
      concurrentPeak: this.concurrent ?? 0,
      reportTimes: this.events.map((event) => event.start),
    };
  }
}

export const SIM_STATIC_COUNT = CITY_CAMERAS.length;
export const SIM_REPORTER_COUNT = REPORTER_DEFS.length;
export const SIM_SOURCE_COUNT = SOURCES.length;
export const SIM_VENUE_COUNT = VENUES.length;
