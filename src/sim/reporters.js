/**
 * Persistent reporter agents.
 *
 * Six reporters live in the simulation for the whole session. They travel the
 * street graph, hold a position in the city, tire, and can only be in one place
 * at a time. Their camera is available from the moment they leave Broadcast
 * House, which is what makes a live cut possible before they arrive.
 */
import { NEWSROOM, REPORTER_BASE, VENUE_BY_ID, travelSeconds } from './world.js';
import { clamp, smoothstep } from '../core/util.js';

export const REPORTER_DEFS = [
  {
    id: 'osei',
    name: 'Mireille Osei',
    short: 'OSEI',
    beat: 'Civic',
    specialty: ['civic', 'protest', 'commerce'],
    age: 38,
    crew: 'Camera: A. Boateng',
    colour: '#ffc46b',
    speed: 1.0,
    stamina: 1.0,
    interviewing: 0.9,
    bio: 'City hall and the unions. Will not put a claim to air she cannot stand behind.',
  },
  {
    id: 'sandhu',
    name: 'Dev Sandhu',
    short: 'SANDHU',
    beat: 'Sport',
    specialty: ['sport', 'gathering'],
    age: 31,
    crew: 'Camera: R. Ilic',
    colour: '#7ee0a8',
    speed: 1.12,
    stamina: 0.92,
    interviewing: 0.78,
    bio: 'Fast on his feet in a crowd, quicker with a quote. Has covered every Halos final since 2014.',
  },
  {
    id: 'okafor',
    name: 'Tomas Okafor',
    short: 'OKAFOR',
    beat: 'Transport',
    specialty: ['transit', 'infrastructure', 'weather'],
    age: 44,
    crew: 'Camera: J. Fenwick',
    colour: '#8fd0ff',
    speed: 0.94,
    stamina: 1.08,
    interviewing: 0.72,
    bio: 'Knows every signal cabin and bridge joint in the quay. Slow to move, hard to shake.',
  },
  {
    id: 'raman',
    name: 'Priya Raman',
    short: 'RAMAN',
    beat: 'General',
    specialty: ['emergency', 'oddity', 'science'],
    age: 29,
    crew: 'Camera: K. Mensah',
    colour: '#ff9d5c',
    speed: 1.18,
    stamina: 0.86,
    interviewing: 0.82,
    bio: 'General assignment. First through a crowd, last to leave a scene.',
  },
  {
    id: 'katz',
    name: 'Lior Katz',
    short: 'KATZ',
    beat: 'Culture',
    specialty: ['culture', 'gathering', 'commerce'],
    age: 35,
    crew: 'Camera: S. Duarte',
    colour: '#ffb3d9',
    speed: 1.04,
    stamina: 1.0,
    interviewing: 0.94,
    bio: 'Talks to people until they forget the camera is there. Best colour in the building.',
  },
  {
    id: 'whitfield',
    name: 'Nia Whitfield',
    short: 'WHITFIELD',
    beat: 'Weather',
    specialty: ['weather', 'science', 'infrastructure'],
    age: 41,
    crew: 'Camera: D. Achebe',
    colour: '#7fe6ea',
    speed: 0.9,
    stamina: 1.14,
    interviewing: 0.84,
    bio: 'Meteorology desk. Can read a squall off the river an hour before it lands.',
  },
];

export const REPORTER_BY_ID = new Map(REPORTER_DEFS.map((def) => [def.id, def]));

const STATE_LABEL = {
  available: 'AVAILABLE',
  enroute: 'EN ROUTE',
  scene: 'ON SCENE',
  returning: 'RETURNING',
  exhausted: 'EXHAUSTED',
};

export class ReporterAgent {
  constructor(def, { seed }) {
    this.def = def;
    this.id = def.id;
    this.seed = seed;
    this.state = 'available';
    this.energy = 100;
    this.placeId = REPORTER_BASE.placeId;
    this.targetPlaceId = null;
    this.eventId = null;
    this.departT = 0;
    this.arriveT = 0;
    this.dispatchCount = 0;
    this.interviewCount = 0;
    this.lastQuote = null;
    this.lastFiledT = 0;
    this.pressure = 0;
    this.x = REPORTER_BASE.x;
    this.z = REPORTER_BASE.z;
    this.departX = this.x;
    this.departZ = this.z;
    this.distanceTravelled = 0;
  }

  get name() {
    return this.def.name;
  }

  get short() {
    return this.def.short;
  }

  get beat() {
    return this.def.beat;
  }

  get colour() {
    return this.def.colour;
  }

  get currentEvent() {
    return this.eventId;
  }

  get busy() {
    return this.state === 'enroute' || this.state === 'scene' || this.state === 'returning';
  }

  get onScene() {
    return this.state === 'scene';
  }

  get feedAvailable() {
    return this.state === 'enroute' || this.state === 'scene';
  }

  venue() {
    return VENUE_BY_ID.get(this.placeId) ?? null;
  }

  specialtyMatches(event) {
    if (!event) return false;
    return this.def.specialty.includes(event.family);
  }

  etaFor(placeId) {
    return travelSeconds(this.placeId, placeId) ?? 60;
  }

  /**
   * Seconds from where the crew actually is to the destination. A crew already
   * moving finishes its current leg first; that keeps ETA, ops cost and the
   * interpolated route honest.
   */
  etaTo(placeId, now = 0) {
    let seconds = 0;
    if (this.state === 'enroute' || this.state === 'returning') {
      seconds += this.remaining(now);
    }
    const legFrom = this.state === 'returning'
      ? REPORTER_BASE.placeId
      : this.targetPlaceId ?? this.placeId;
    seconds += (travelSeconds(legFrom, placeId) ?? 60) / this.def.speed;
    return Math.max(1, seconds);
  }

  dispatch(placeId, eventId, now, { eta } = {}) {
    if (this.state === 'enroute') return { ok: false, reason: 'Already moving.' };
    if (this.state === 'exhausted') return { ok: false, reason: 'The crew is exhausted; let them recover.' };
    if (this.state === 'scene' && this.placeId === placeId) {
      if (eventId) this.eventId = eventId;
      return { ok: true, alreadyThere: true, eta: 0 };
    }
    const venue = VENUE_BY_ID.get(placeId);
    if (!venue) return { ok: false, reason: 'Unknown location.' };
    const travel = Math.max(0, eta ?? this.etaTo(placeId, now));
    this.departX = this.x;
    this.departZ = this.z;
    this.targetPlaceId = placeId;
    this.eventId = eventId ?? null;
    this.departT = now;
    this.arriveT = now + travel;
    this.state = 'enroute';
    this.dispatchCount += 1;
    this.distanceTravelled += Math.hypot(venue.x - this.x, venue.z - this.z);
    return { ok: true, eta: travel };
  }

  recall(now) {
    if (this.state === 'available') return { ok: false, reason: 'Already in the newsroom.' };
    const eta = this.etaTo(REPORTER_BASE.placeId, now);
    this.departX = this.x;
    this.departZ = this.z;
    this.state = 'returning';
    this.targetPlaceId = REPORTER_BASE.placeId;
    this.eventId = null;
    this.departT = now;
    this.arriveT = now + eta;
    return { ok: true, eta };
  }

  update(now, dt) {
    if (this.state === 'available') {
      this.energy = clamp(this.energy + dt * 0.34, 0, 100);
      this.placeId = REPORTER_BASE.placeId;
      this.x = REPORTER_BASE.x;
      this.z = REPORTER_BASE.z;
      return;
    }
    if (this.state === 'enroute' || this.state === 'returning') {
      this.energy = clamp(this.energy - dt * 0.06 * (1 / this.def.stamina), 0, 100);
      const duration = Math.max(0.001, this.arriveT - this.departT);
      const t = clamp((now - this.departT) / duration);
      this.advancePosition(t);
      if (now >= this.arriveT) {
        this.placeId = this.targetPlaceId ?? REPORTER_BASE.placeId;
        this.x = this.positionFor(this.placeId).x;
        this.z = this.positionFor(this.placeId).z;
        if (this.state === 'returning' || this.placeId === REPORTER_BASE.placeId) {
          this.state = 'available';
          this.targetPlaceId = null;
          this.eventId = null;
        } else {
          this.state = 'scene';
        }
      }
      return;
    }
    if (this.state === 'scene') {
      this.energy = clamp(this.energy - dt * 0.075 / this.def.stamina, 0, 100);
      if (this.energy <= 10) {
        this.energy = 10;
        this.state = 'exhausted';
      }
      return;
    }
    if (this.state === 'exhausted') {
      this.energy = clamp(this.energy + dt * 0.5, 0, 100);
      if (this.energy >= 45) this.recall(now);
    }
  }

  advancePosition(t) {
    const from = { x: this.departX, z: this.departZ };
    const to = this.positionFor(this.targetPlaceId ?? REPORTER_BASE.placeId);
    const eased = smoothstep(0, 1, t);
    // Route through the plaza to suggest a street path rather than a straight line.
    const midX = (from.x + to.x) / 2 + Math.sin(t * Math.PI) * 18;
    const midZ = (from.z + to.z) / 2 - Math.sin(t * Math.PI) * 24;
    const inv = 1 - eased;
    this.x = inv * inv * from.x + 2 * inv * eased * midX + eased * eased * to.x;
    this.z = inv * inv * from.z + 2 * inv * eased * midZ + eased * eased * to.z;
  }

  positionFor(placeId) {
    const venue = VENUE_BY_ID.get(placeId);
    if (!venue) return { x: REPORTER_BASE.x, z: REPORTER_BASE.z };
    const angle = 0.7 + (venue.id.length % 5) * 0.4;
    return {
      x: venue.x + Math.cos(angle) * venue.radius * 0.42,
      z: venue.z + Math.sin(angle) * venue.radius * 0.42,
    };
  }

  progress(now) {
    if (this.state === 'enroute' || this.state === 'returning') {
      const duration = Math.max(0.001, this.arriveT - this.departT);
      return clamp((now - this.departT) / duration);
    }
    return this.state === 'scene' ? 1 : 0;
  }

  remaining(now) {
    if (this.state === 'enroute' || this.state === 'returning') {
      return Math.max(0, this.arriveT - now);
    }
    return 0;
  }

  statusLabel() {
    return STATE_LABEL[this.state] ?? this.state.toUpperCase();
  }

  snapshot(now) {
    return {
      id: this.id,
      name: this.name,
      short: this.short,
      beat: this.beat,
      colour: this.colour,
      state: this.state,
      status: this.statusLabel(),
      energy: Math.round(this.energy),
      placeId: this.placeId,
      placeName: this.venue()?.name ?? 'Broadcast House',
      targetPlaceId: this.targetPlaceId,
      eventId: this.eventId,
      progress: this.progress(now),
      remaining: Math.round(this.remaining(now)),
      eta: Math.round(this.remaining(now)),
      specialty: this.def.specialty,
      crew: this.def.crew,
      bio: this.def.bio,
      interviews: this.interviewCount,
      dispatches: this.dispatchCount,
      onScene: this.onScene,
      feedAvailable: this.feedAvailable,
    };
  }
}

export class ReporterPool {
  constructor({ seed }) {
    this.agents = REPORTER_DEFS.map((def) => new ReporterAgent(def, { seed }));
    this.byId = new Map(this.agents.map((agent) => [agent.id, agent]));
  }

  get(id) {
    return this.byId.get(id) ?? null;
  }

  available() {
    return this.agents.filter((agent) => agent.state === 'available');
  }

  onScene() {
    return this.agents.filter((agent) => agent.onScene);
  }

  update(now, dt) {
    for (const agent of this.agents) agent.update(now, dt);
  }

  bestFor(placeId, event) {
    return this.agents
      .slice()
      .sort((a, b) => this.score(b, placeId, event) - this.score(a, placeId, event))[0];
  }

  score(agent, placeId, event) {
    let score = 0;
    if (agent.state === 'available') score += 100;
    else if (agent.state === 'scene') score += 20;
    else if (agent.state === 'returning') score -= 20;
    else score -= 30;
    if (agent.state === 'enroute' && agent.targetPlaceId === placeId) score += 60;
    score -= (agent.etaTo(placeId, 0) ?? 50) / 4;
    if (agent.specialtyMatches(event)) score += 24;
    score += agent.energy / 8;
    return score;
  }

  snapshot(now) {
    return this.agents.map((agent) => agent.snapshot(now));
  }
}

export const REPORTER_SEATS = REPORTER_DEFS.length;
export const NEWSROOM_ANCHOR = {
  name: 'Ama Boateng',
  role: 'Anchor',
  note: 'Studio desk, KBX 9',
  position: NEWSROOM,
};
