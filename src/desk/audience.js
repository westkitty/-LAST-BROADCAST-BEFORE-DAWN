/**
 * Audience response.
 *
 * Four independent readings (accuracy, completeness, relevance, trust) are
 * derived from what actually went to air: which claims were broadcast, which
 * events received airtime, how important and fresh they were, and how many
 * distinct places the coverage visited. Nothing here is scripted.
 */
import { clamp, mean, sum } from '../core/util.js';
import { audienceCommentary } from '../sim/compose.js';

export const AUDIENCE_START = {
  accuracy: 52,
  completeness: 0,
  relevance: 0,
  trust: 62,
  confidence: 46,
};

const CLAIM_SCORE = {
  confirmedTrue: 1,
  reportedTrue: 0.62,
  unconfirmedTrue: 0.6,
  disputedTrue: 0.42,
  refutedTrue: 0.38,
  partial: 0.72,
  reportedFalse: 0.06,
  refutedFalse: 0.08,
  confirmedFalse: 0.06,
};

export class AudienceModel {
  constructor() {
    this.accuracy = AUDIENCE_START.accuracy;
    this.completeness = AUDIENCE_START.completeness;
    this.relevance = AUDIENCE_START.relevance;
    this.trust = AUDIENCE_START.trust;
    this.confidence = AUDIENCE_START.confidence;
    this.claimAirings = [];
    this.corrections = 0;
    this.history = [];
    this.sampleTimer = 0;
    this.lastCommentary = 'The desk is quiet. Nothing has gone to air yet.';
    this.previousConfidence = this.confidence;
    this.totalAirSeconds = 0;
    this.deadAirSeconds = 0;
  }

  applyAiredClaim(claim, { at, itemId, kind, truth }) {
    const resolvedTruth = truth ?? claim.truth;
    const status = claim.status ?? 'reported';
    const repeat = this.claimAirings.filter((entry) => entry.claimId === claim.id).length + 1;
    const damping = 1 / Math.max(1, repeat * 0.8);
    let delta = 0;
    if (resolvedTruth === 'false') {
      delta -= (status === 'refuted' ? 7.2 : 5.2) * damping;
    } else if (resolvedTruth === 'partial') {
      delta += (status === 'partial' ? 1.1 : 0.35) * damping;
    } else if (status === 'confirmed') {
      delta += 2.1 * damping;
    } else if (status === 'disputed' || status === 'refuted') {
      delta -= 2.6 * damping;
    } else {
      delta += 0.45 * damping;
    }
    this.trust = clamp(this.trust + delta, 0, 100);
    this.claimAirings.push({
      claimId: claim.id,
      eventId: claim.eventId,
      truth: resolvedTruth,
      status,
      at,
      itemId,
      kind,
      repeat,
      delta,
    });
    return delta;
  }

  applyCorrection(claim, at = null) {
    this.corrections += 1;
    this.trust = clamp(this.trust + 2.8, 0, 100);
    this.lastCommentary = 'We went back on air and corrected ourselves. Some of the audience noticed.';
    return { claimId: claim.id, at };
  }

  claimScore(entry) {
    if (entry.truth === 'false') {
      return entry.status === 'refuted' ? CLAIM_SCORE.refutedFalse : CLAIM_SCORE.reportedFalse;
    }
    if (entry.truth === 'partial') return CLAIM_SCORE.partial;
    if (entry.status === 'confirmed') return CLAIM_SCORE.confirmedTrue;
    if (entry.status === 'disputed') return CLAIM_SCORE.disputedTrue;
    if (entry.status === 'refuted') return CLAIM_SCORE.refutedTrue;
    if (entry.status === 'unconfirmed') return CLAIM_SCORE.unconfirmedTrue;
    return CLAIM_SCORE.reportedTrue;
  }

  /** Unique claims, most recent airing wins. */
  uniqueClaimAirings() {
    const map = new Map();
    for (const entry of this.claimAirings) map.set(entry.claimId, entry);
    return Array.from(map.values());
  }

  computeAccuracy() {
    const claims = this.uniqueClaimAirings();
    if (!claims.length) return 55;
    return 100 * mean(claims, (entry) => this.claimScore(entry));
  }

  computeCompleteness(sim, coverage) {
    const started = sim.events.filter((event) => event.start <= sim.t);
    if (!started.length) return 0;
    const total = sum(started, (event) => event.importance);
    const covered = sum(started, (event) => {
      const cov = coverage.get(event.id);
      if (!cov) return 0;
      const ratio = clamp(cov.airSeconds / 8, 0, 1);
      return event.importance * ratio;
    });
    return total > 0 ? clamp((covered / total) * 100, 0, 100) : 0;
  }

  computeRelevance(coverage) {
    let airSeconds = 0;
    let relevant = 0;
    let places = new Set();
    let segments = 0;
    for (const [, cov] of coverage) {
      airSeconds += cov.airSeconds;
      relevant += cov.relevanceAccum;
      if (cov.airSeconds > 0.5) {
        places.add(cov.placeId);
        segments += cov.segments ?? 1;
      }
    }
    if (airSeconds <= 0) return 0;
    const base = (relevant / airSeconds) * 100;
    const repeatPenalty = 1 / (1 + Math.max(0, segments - places.size * 2) * 0.04);
    const diversity = 1 + Math.min(0.1, places.size * 0.022);
    return clamp(base * repeatPenalty * diversity, 0, 100);
  }

  update(dt, sim, coverage, { onAir = false } = {}) {
    this.previousConfidence = this.confidence;
    const accuracy = this.computeAccuracy();
    const completeness = this.computeCompleteness(sim, coverage);
    const relevance = this.computeRelevance(coverage);
    this.accuracy += (accuracy - this.accuracy) * clamp(dt / 2.5, 0, 1);
    this.completeness += (completeness - this.completeness) * clamp(dt / 4, 0, 1);
    this.relevance += (relevance - this.relevance) * clamp(dt / 4, 0, 1);

    if (onAir) {
      this.totalAirSeconds += dt;
      this.deadAirSeconds = 0;
    } else {
      this.deadAirSeconds += dt;
      this.trust = clamp(this.trust - dt * 0.012, 0, 100);
      this.relevance = clamp(this.relevance - dt * 0.06, 0, 100);
    }

    const target =
      this.accuracy * 0.34 +
      this.completeness * 0.28 +
      this.relevance * 0.24 +
      this.trust * 0.14;
    this.confidence += (target - this.confidence) * clamp(dt / 6, 0, 1);
    this.confidence = clamp(this.confidence, 0, 100);

    this.sampleTimer += dt;
    if (this.sampleTimer >= 4) {
      this.sampleTimer = 0;
      this.history.push({
        t: sim.t,
        confidence: Math.round(this.confidence * 10) / 10,
        accuracy: Math.round(this.accuracy * 10) / 10,
        completeness: Math.round(this.completeness * 10) / 10,
        relevance: Math.round(this.relevance * 10) / 10,
        trust: Math.round(this.trust * 10) / 10,
      });
      if (this.history.length > 240) this.history.shift();
      if (this.totalAirSeconds > 0) {
        this.lastCommentary = audienceCommentary(this.confidence, this.previousConfidence);
      }
    }
  }

  snapshot() {
    return {
      accuracy: Math.round(this.accuracy),
      completeness: Math.round(this.completeness),
      relevance: Math.round(this.relevance),
      trust: Math.round(this.trust),
      confidence: Math.round(this.confidence),
      corrections: this.corrections,
      claimAirings: this.claimAirings.length,
      uniqueClaims: this.uniqueClaimAirings().length,
      history: this.history.slice(-120),
      commentary: this.lastCommentary,
      gauges: {
        accuracy: this.accuracy,
        completeness: this.completeness,
        relevance: this.relevance,
        trust: this.trust,
        confidence: this.confidence,
      },
    };
  }
}
