/**
 * Independent verification sources.
 *
 * Checks are queued against a two-person research desk, cost operating
 * resources, take time, and return a verdict derived from the claim's fixed
 * ground truth and the source's reliability. A source can be wrong; a wrong
 * source is a real editorial problem, not a UI glitch.
 */
import { streamFor } from '../core/rng.js';
import { clamp } from '../core/util.js';

export const SOURCES = [
  {
    id: 'wire',
    name: 'Meridian Wire',
    short: 'WIRE',
    reliability: 0.92,
    latency: [5, 10],
    cost: 3,
    focus: null,
    description: 'Regional wire service. Fast, careful, expensive per check.',
  },
  {
    id: 'records',
    name: 'City Records Desk',
    short: 'RECORDS',
    reliability: 0.86,
    latency: [12, 22],
    cost: 4,
    focus: ['civic', 'commerce', 'infrastructure', 'science'],
    description: 'Filings, permits and official minutes. Slow but documentary.',
  },
  {
    id: 'transit',
    name: 'Calder Transit Ops',
    short: 'TRANSIT',
    reliability: 0.82,
    latency: [6, 12],
    cost: 3,
    focus: ['transit', 'infrastructure', 'weather'],
    description: 'Live operations desk. Precise in its lane, incurious outside it.',
  },
  {
    id: 'scanner',
    name: 'Emergency Scanner',
    short: 'SCANNER',
    reliability: 0.66,
    latency: [3, 7],
    cost: 2,
    focus: ['emergency', 'protest', 'oddity'],
    description: 'Unfiltered dispatch traffic. Immediate, ambiguous, occasionally wrong.',
  },
  {
    id: 'social',
    name: 'Public Feed',
    short: 'PUBLIC',
    reliability: 0.4,
    latency: [2, 5],
    cost: 1,
    focus: null,
    description: 'Open posts from the district. A signal, not a source.',
  },
  {
    id: 'crew',
    name: 'Own Crew Corroboration',
    short: 'CREW',
    reliability: 0.8,
    latency: [7, 13],
    cost: 0,
    focus: null,
    requiresScene: true,
    description: 'Your reporter at the scene. Free, but only if somebody is actually there.',
  },
];

export const SOURCE_BY_ID = new Map(SOURCES.map((source) => [source.id, source]));

export const RESEARCH_DESK_SEATS = 2;

export function verdictFor({ claim, source, seed }) {
  const rng = streamFor(seed, 'verdict', claim.id, source.id);
  const focusMatch = !source.focus || source.focus.includes(claim.family);
  const skill = clamp(
    source.reliability + (focusMatch ? 0.07 : -0.1) - Math.max(0, claim.difficulty - 1) * 0.075,
    0.16,
    0.97,
  );
  const accurate = rng.next() < skill;
  if (claim.truth === 'true') {
    if (accurate) return 'confirmed';
    return rng.chance(0.14) ? 'refuted' : 'unconfirmed';
  }
  if (claim.truth === 'false') {
    if (accurate) return 'refuted';
    return rng.chance(0.18) ? 'confirmed' : 'unconfirmed';
  }
  return accurate ? 'partial' : 'unconfirmed';
}

export class VerificationSystem {
  constructor({ sim }) {
    this.sim = sim;
    this.requests = [];
    this.nextId = 1;
    this.seats = RESEARCH_DESK_SEATS;
    this.completed = 0;
  }

  get active() {
    return this.requests.filter((request) => request.status === 'running');
  }

  get queued() {
    return this.requests.filter((request) => request.status === 'queued');
  }

  get freeSeats() {
    return Math.max(0, this.seats - this.active.length);
  }

  request(claimId, sourceId, now) {
    const claim = this.sim.claimById(claimId);
    const source = SOURCE_BY_ID.get(sourceId);
    if (!claim) return { ok: false, reason: 'Unknown claim.' };
    if (!source) return { ok: false, reason: 'Unknown source.' };
    if (source.requiresScene) {
      const scene = this.sim.reporters.agents.some(
        (agent) => agent.onScene && agent.placeId === claim.placeId,
      );
      if (!scene) {
        return { ok: false, reason: 'Needs a reporter on the scene at that location.' };
      }
    }
    if (this.requests.some((entry) => entry.claimId === claimId && entry.sourceId === sourceId && entry.status !== 'cancelled')) {
      return { ok: false, reason: 'That source is already working this line.' };
    }
    if (this.sim.resources < source.cost) {
      return { ok: false, reason: 'Not enough operating budget for that check.' };
    }
    this.sim.spendResources(source.cost, `verification:${source.id}`);
    const duration = streamFor(this.sim.seed, 'latency', claim.id, source.id, this.nextId).float(
      source.latency[0],
      source.latency[1],
    );
    const request = {
      id: `v${this.nextId += 1}`,
      claimId,
      sourceId,
      sourceName: source.name,
      status: 'queued',
      requestedAt: now,
      startedAt: null,
      resolveAt: null,
      duration,
      cost: source.cost,
      claimText: claim.text,
      eventId: claim.eventId,
    };
    this.requests.push(request);
    this.assign(now);
    return { ok: true, request };
  }

  assign(now) {
    while (this.freeSeats > 0) {
      const next = this.requests.find((request) => request.status === 'queued');
      if (!next) break;
      next.status = 'running';
      next.startedAt = now;
      next.resolveAt = now + next.duration;
    }
  }

  update(now) {
    let resolved = 0;
    for (const request of this.requests) {
      if (request.status === 'running' && now >= request.resolveAt) {
        this.resolve(request, now);
        resolved += 1;
      }
    }
    this.assign(now);
    // Keep working checks even once the history is long. Completed requests are
    // the only safe thing to forget.
    if (this.requests.length > 80) {
      const live = new Set(this.requests.filter((request) => request.status === 'queued' || request.status === 'running'));
      let excess = this.requests.length - 80;
      this.requests = this.requests.filter((request) => {
        if (live.has(request)) return true;
        if (excess > 0) {
          excess -= 1;
          return false;
        }
        return true;
      });
    }
    return resolved;
  }

  resolve(request, now) {
    const claim = this.sim.claimById(request.claimId);
    const source = SOURCE_BY_ID.get(request.sourceId);
    if (!claim || !source) {
      request.status = 'cancelled';
      return;
    }
    const verdict = verdictFor({ claim: { ...claim, family: claim.family }, source, seed: this.sim.seed });
    request.status = 'complete';
    request.resolvedAt = now;
    request.verdict = verdict;
    this.completed += 1;
    this.sim.addClaimCheck(claim.id, {
      requestId: request.id,
      sourceId: source.id,
      sourceName: source.name,
      verdict,
      at: now,
    });
  }

  progress(request, now) {
    if (request.status === 'queued') return 0;
    if (request.status !== 'running') return 1;
    return clamp((now - request.startedAt) / Math.max(0.001, request.duration), 0, 1);
  }

  snapshot(now) {
    return this.requests
      .filter((request) => request.status !== 'cancelled')
      .slice(-14)
      .reverse()
      .map((request) => ({
        id: request.id,
        claimId: request.claimId,
        claimText: request.claimText,
        sourceName: request.sourceName,
        sourceId: request.sourceId,
        status: request.status,
        verdict: request.verdict ?? null,
        progress: this.progress(request, now),
        requestedAt: request.requestedAt,
        eventId: request.eventId,
      }));
  }
}
