/**
 * The broadcast desk.
 *
 * Holds the rundown, packages, corrections and the on-air compositor. Every
 * segment must come from a real feed or real recorded material; the desk never
 * invents a camera or a fact. It also keeps the coverage ledger that the
 * audience model reads.
 */
import { BroadcastCompositor, ITEM_KINDS, MAX_ITEM_SECONDS, MAX_RUNDOWN } from './compositor.js';
import { AudienceModel } from './audience.js';
import { assemblePackage, MAX_PACKAGE_CLAIMS } from './packages.js';
import { clamp, freshness, formatClock, sum } from '../core/util.js';
import { SESSION, VENUE_BY_ID } from '../sim/world.js';

export class NewsDesk {
  constructor({ sim, seed = 0 }) {
    this.sim = sim;
    this.seed = seed;
    this.rundown = [];
    this.history = [];
    this.packages = [];
    this.coverage = new Map();
    this.airedClaims = [];
    this.corrections = [];
    this.actionLog = [];
    this.rollMode = true;
    this.nextId = 1;
    this.packageCounter = 1;
    this.uplinkSpent = 0;
    this.lastAirSeconds = 0;
    this.lastAiredItem = null;
    this.compositor = new BroadcastCompositor({ sim });
    this.audience = new AudienceModel();
    this.compositor.hooks = {
      onStart: (item) => this.handleStart(item),
      onItemEnd: (item, reason) => this.handleItemEnd(item, reason),
      onOffAir: (reason) => this.logAction('off-air', { reason }),
      onAirtimeExhausted: () => this.logAction('airtime-exhausted', {}),
    };
  }

  /* ------------------------------------------------------------------ */
  /* rundown                                                             */
  /* ------------------------------------------------------------------ */

  nextPackageNumber() {
    const value = this.packageCounter;
    this.packageCounter += 1;
    return value;
  }

  itemId() {
    const value = this.nextId;
    this.nextId += 1;
    return `seg-${String(value).padStart(3, '0')}`;
  }

  get airtimeRemaining() {
    return this.compositor.remainingAirtime;
  }

  get onAir() {
    return this.compositor.onAir;
  }

  queueLive(feedId, { claimIds = [], title = null } = {}) {
    const feed = this.sim.feedById(feedId);
    if (!feed) return { ok: false, reason: 'That feed does not exist.' };
    if (!feed.available) return { ok: false, reason: 'That camera is not available right now.' };
    if (this.rundown.length >= MAX_RUNDOWN) return { ok: false, reason: 'The rundown is full. Clear a segment first.' };
    const event = feed.subjectEventId ? this.sim.eventById(feed.subjectEventId) : null;
    const item = {
      id: this.itemId(),
      kind: 'live',
      feedId,
      feedLabel: feed.label,
      placeId: feed.placeId,
      placeName: feed.placeName,
      reporterId: feed.reporterId,
      reporterName: feed.reporterName,
      eventId: event?.id ?? null,
      eventIds: event ? [event.id] : [],
      title: title ?? event?.title ?? `${feed.placeName} live`,
      subtitle: feed.reporterName
        ? `${feed.reporterName} · ${feed.placeName}`
        : `${feed.placeName} · fixed camera`,
      claimIds: claimIds.slice(0, 2).filter((id) => this.sim.claimById(id)),
      limit: MAX_ITEM_SECONDS.live,
      createdAt: this.sim.t,
      status: 'queued',
    };
    this.rundown.push(item);
    this.logAction('queue-live', { feedId, eventId: item.eventId });
    return { ok: true, item };
  }

  makeStudioItem({ title = 'Studio standby', subtitle = 'The last broadcast before dawn' } = {}) {
    return {
      id: this.itemId(),
      kind: 'studio',
      title,
      subtitle,
      eventId: null,
      eventIds: [],
      claimIds: [],
      limit: MAX_ITEM_SECONDS.studio,
      createdAt: this.sim.t,
      status: 'queued',
    };
  }

  queueStudio(options = {}) {
    if (this.rundown.length >= MAX_RUNDOWN) return { ok: false, reason: 'The rundown is full.' };
    const item = this.makeStudioItem(options);
    this.rundown.push(item);
    return { ok: true, item };
  }

  queuePackage(pkg, { atFront = false } = {}) {
    if (!pkg) return { ok: false, reason: 'No package.' };
    if (this.rundown.length >= MAX_RUNDOWN) return { ok: false, reason: 'The rundown is full.' };
    const item = {
      id: this.itemId(),
      kind: 'package',
      packageId: pkg.id,
      clipIds: pkg.clipIds.slice(),
      eventId: pkg.eventId,
      eventIds: pkg.eventIds.slice(),
      claimIds: pkg.claimIds.slice(),
      title: pkg.title,
      subtitle: `${pkg.clips.length} clips · recorded ${pkg.clockLabel}`,
      limit: Math.min(MAX_ITEM_SECONDS.package, pkg.duration),
      package: pkg,
      createdAt: this.sim.t,
      status: 'queued',
    };
    if (atFront) this.rundown.unshift(item);
    else this.rundown.push(item);
    this.logAction('queue-package', { packageId: pkg.id });
    return { ok: true, item };
  }

  craftPackage({ clipIds, claimIds = [], title = '' }) {
    if (this.rundown.length >= MAX_RUNDOWN) {
      return { ok: false, reason: 'The rundown is full. Clear a segment before cutting another package.' };
    }
    const cost = Math.max(1, Math.min(5, new Set(clipIds).size));
    if (this.sim.resources < cost) {
      return { ok: false, reason: `Editing a package costs ${cost} ops.` };
    }
    const result = assemblePackage({
      sim: this.sim,
      desk: this,
      clipIds,
      claimIds: claimIds.slice(0, MAX_PACKAGE_CLAIMS),
      title,
      now: this.sim.t,
    });
    if (!result.ok) return result;
    const queued = this.queuePackage(result.pkg);
    if (!queued.ok) return { ok: false, reason: queued.reason, pkg: result.pkg };
    this.sim.spendResources(cost, 'package-edit');
    this.packages.push(result.pkg);
    this.logAction('package-built', { packageId: result.pkg.id, quality: result.pkg.scores.quality });
    return { ...result, item: queued.item };
  }

  removeItem(itemId) {
    const index = this.rundown.findIndex((item) => item.id === itemId);
    if (index < 0) return { ok: false, reason: 'Not in the rundown.' };
    const [item] = this.rundown.splice(index, 1);
    this.releaseItemClips(item);
    this.logAction('remove-item', { itemId, kind: item.kind });
    return { ok: true, item };
  }

  /** A package owns one hold on each source clip while it is queued or airing. */
  /** Release every clip hold the desk owns; safe to call more than once. */
  dispose() {
    for (const item of this.rundown) this.releaseItemClips(item);
    this.releaseItemClips(this.compositor.current);
    for (const pkg of this.packages) {
      if (pkg.clipsReleased) continue;
      pkg.clipsReleased = true;
      this.sim.recorder.release(pkg.clipIds ?? []);
    }
    this.lastAiredItem = null;
  }

  releaseItemClips(item) {
    if (!item || item.kind !== 'package' || item.clipsReleased) return;
    item.clipsReleased = true;
    if (item.package) item.package.clipsReleased = true;
    this.sim.recorder.release(item.clipIds ?? []);
  }

  moveItem(itemId, direction) {
    const index = this.rundown.findIndex((item) => item.id === itemId);
    if (index < 0) return { ok: false };
    const target = clamp(index + direction, 0, this.rundown.length - 1);
    if (target === index) return { ok: true };
    const [item] = this.rundown.splice(index, 1);
    this.rundown.splice(target, 0, item);
    return { ok: true };
  }

  clearRundown() {
    this.rundown = [];
  }

  airItem(itemId, { via = 'rundown' } = {}) {
    const index = this.rundown.findIndex((item) => item.id === itemId);
    if (index < 0) return { ok: false, reason: 'Not in the rundown.' };
    const item = this.rundown[index];
    const check = this.compositor.canAir(item);
    if (!check.ok) return check;
    this.rundown.splice(index, 1);
    const result = this.compositor.air(item, { via });
    return result;
  }

  airNext() {
    const item = this.rundown[0];
    if (!item) {
      const studio = this.makeStudioItem();
      const result = this.compositor.air(studio, { via: 'studio' });
      return result;
    }
    return this.airItem(item.id);
  }

  cutToFeed(feedId, options = {}) {
    const queued = this.queueLive(feedId, options);
    if (!queued.ok) return queued;
    const result = this.airItem(queued.item.id, { via: 'cut' });
    if (!result.ok) this.removeItem(queued.item.id);
    return result;
  }

  cutToPackage(pkg, { claimIds } = {}) {
    // The stored package stays immutable; a cut with a different claim set is
    // a new prepared copy.
    const prepared = claimIds ? { ...pkg, claimIds: claimIds.slice() } : pkg;
    const queued = this.queuePackage(prepared);
    if (!queued.ok) return queued;
    return this.airItem(queued.item.id, { via: 'cut' });
  }

  goOnAir() {
    if (this.compositor.onAir && this.compositor.current) return { ok: true, alreadyOnAir: true };
    if (this.compositor.onAir) return this.cutToStudio();
    return this.airNext();
  }

  cutToStudio(options = {}) {
    const item = this.makeStudioItem(options);
    return this.compositor.air(item, { via: 'studio' });
  }

  offAir() {
    const current = this.compositor.current;
    const result = this.compositor.offAir('manual');
    this.releaseItemClips(current);
    this.lastAiredItem = null;
    return result;
  }

  toggleRoll() {
    this.rollMode = !this.rollMode;
    return this.rollMode;
  }

  /* ------------------------------------------------------------------ */
  /* on-air lifecycle                                                    */
  /* ------------------------------------------------------------------ */

  handleStart(item) {
    item.status = 'airing';
    this.history.push({
      type: 'start',
      at: this.sim.t,
      itemId: item.id,
      kind: item.kind,
      title: item.title,
      eventIds: item.eventIds ?? [],
    });
    for (const eventId of item.eventIds ?? []) {
      const cov = this.ensureCoverage(eventId);
      cov.segments += 1;
      cov.lastKind = item.kind;
    }
    if (item.kind === 'correction') {
      const claim = this.sim.claimById(item.correctionClaimId);
      if (claim) {
        this.corrections.push({
          claimId: claim.id,
          eventId: claim.eventId,
          at: this.sim.t,
          text: claim.text,
        });
        this.audience.applyCorrection(claim, this.sim.t);
        this.logAction('correction-aired', { claimId: claim.id });
      }
      return;
    }
    for (const claimId of item.claimIds ?? []) {
      const claim = this.sim.claimById(claimId);
      if (!claim) continue;
      const statusAtAir = claim.status ?? 'reported';
      this.airedClaims.push({
        claimId,
        eventId: claim.eventId,
        itemId: item.id,
        at: this.sim.t,
        statusAtAir,
        truth: claim.truth,
        kind: item.kind,
      });
      claim.airedCount = (claim.airedCount ?? 0) + 1;
      this.audience.applyAiredClaim(claim, {
        at: this.sim.t,
        itemId: item.id,
        kind: item.kind,
        truth: claim.truth,
      });
    }
  }

  handleItemEnd(item, reason) {
    this.history.push({
      type: 'end',
      at: this.sim.t,
      itemId: item?.id ?? null,
      reason,
    });
    item && (item.status = 'done');
    if (reason === 'signal-lost' || reason === 'uplink-lost') {
      this.logAction('fallback-studio', { reason, itemId: item?.id ?? null });
      const studio = this.makeStudioItem({
        title: reason === 'signal-lost' ? 'SIGNAL LOST · STUDIO' : 'UPLINK LOST · STUDIO',
        subtitle: 'Returning to the desk',
      });
      this.compositor.air(studio, { via: 'fallback' });
      return;
    }
    if (!this.rollMode) return;
    const next = this.rundown.shift();
    if (next) {
      const result = this.compositor.air(next, { via: 'auto' });
      if (!result.ok) {
        this.logAction('auto-air-failed', { itemId: next.id, reason: result.reason });
      }
    }
  }

  ensureCoverage(eventId) {
    if (!this.coverage.has(eventId)) {
      const event = this.sim.eventById(eventId);
      this.coverage.set(eventId, {
        eventId,
        placeId: event?.placeId ?? null,
        airSeconds: 0,
        liveSeconds: 0,
        packageSeconds: 0,
        segments: 0,
        relevanceAccum: 0,
        firstAir: null,
        lastAir: null,
        lastKind: null,
      });
    }
    return this.coverage.get(eventId);
  }

  tickCoverage(dt, item) {
    const eventIds = item.eventIds ?? [];
    eventIds.forEach((eventId, index) => {
      const event = this.sim.eventById(eventId);
      if (!event) return;
      const weight = index === 0 || eventId === item.eventId ? 1 : 0.45;
      const cov = this.ensureCoverage(eventId);
      cov.airSeconds += dt * weight;
      cov.liveSeconds += item.kind === 'live' ? dt * weight : 0;
      cov.packageSeconds += item.kind === 'package' ? dt * weight : 0;
      cov.relevanceAccum += dt * weight * event.interest * freshness(this.sim.t - event.start, 900);
      cov.lastAir = this.sim.t;
      if (cov.firstAir === null) cov.firstAir = this.sim.t;
    });
  }

  issueCorrection(claimId) {
    const claim = this.sim.claimById(claimId);
    if (!claim) return { ok: false, reason: 'Unknown claim.' };
    if (claim.status !== 'refuted') {
      return { ok: false, reason: 'Only a claim your desk has refuted can be corrected on air.' };
    }
    const aired = this.airedClaims.some((entry) => entry.claimId === claimId);
    if (!aired) return { ok: false, reason: 'That claim never went to air.' };
    if (this.corrections.some((entry) => entry.claimId === claimId)) {
      return { ok: false, reason: 'Already corrected.' };
    }
    const item = {
      id: this.itemId(),
      kind: 'correction',
      title: 'ON-AIR CORRECTION',
      subtitle: claim.text,
      eventId: claim.eventId,
      eventIds: [],
      claimIds: [],
      correctionClaimId: claim.id,
      limit: MAX_ITEM_SECONDS.correction,
      createdAt: this.sim.t,
      status: 'queued',
    };
    const result = this.compositor.air(item, { via: 'correction' });
    if (!result.ok) return result;
    return { ok: true, item, aired: true };
  }

  /* ------------------------------------------------------------------ */
  /* runtime                                                             */
  /* ------------------------------------------------------------------ */

  update(dt) {
    this.compositor.update(dt);
    const item = this.compositor.current;
    if (this.lastAiredItem && this.lastAiredItem.id !== item?.id) {
      this.releaseItemClips(this.lastAiredItem);
    }
    this.lastAiredItem = item;
    if (this.compositor.onAir && item) {
      this.tickCoverage(dt, item);
      if (item.kind === 'live') {
        const cost = dt * 0.36;
        const affordable = Math.min(cost, this.sim.resources);
        this.sim.resources = Math.max(0, this.sim.resources - cost);
        this.uplinkSpent += affordable;
        if (this.sim.resources <= 0 && item.seconds > 2) {
          this.compositor.failCurrent('uplink-lost');
        }
      }
    }
    this.audience.update(dt, this.sim, this.coverage, {
      onAir: this.compositor.onAir && !!this.compositor.current,
    });
  }

  logAction(type, detail = {}) {
    this.actionLog.push({ t: this.sim.t, type, ...detail });
    if (this.actionLog.length > 400) this.actionLog.shift();
  }

  /* ------------------------------------------------------------------ */
  /* snapshots                                                           */
  /* ------------------------------------------------------------------ */

  coverageList() {
    return this.sim.events
      .map((event) => {
        const cov = this.coverage.get(event.id);
        return {
          eventId: event.id,
          title: event.title,
          family: event.family,
          familyLabel: event.familyLabel,
          colour: event.familyColour,
          placeId: event.placeId,
          placeName: VENUE_BY_ID.get(event.placeId)?.name ?? '',
          importance: event.importance,
          interest: event.interest,
          startClock: formatClock(event.startClock, { seconds: false }),
          status: event.start > this.sim.t ? 'upcoming' : event.end <= this.sim.t ? 'concluded' : 'active',
          signature: event.signature,
          airSeconds: Math.round((cov?.airSeconds ?? 0) * 10) / 10,
          segments: cov?.segments ?? 0,
          covered: (cov?.airSeconds ?? 0) > 0.5,
          firstAirClock: cov?.firstAir !== null && cov?.firstAir !== undefined
            ? formatClock(SESSION.startClock + cov.firstAir, { seconds: false })
            : null,
        };
      })
      .sort((a, b) => b.importance - a.importance);
  }

  rundownSnapshot() {
    return this.rundown.map((item, index) => ({
      index,
      id: item.id,
      kind: item.kind,
      title: item.title,
      subtitle: item.subtitle ?? '',
      eventIds: item.eventIds ?? [],
      claimIds: item.claimIds ?? [],
      limit: item.limit,
      feedId: item.feedId ?? null,
      packageId: item.packageId ?? null,
      status: item.status,
    }));
  }

  snapshot() {
    const compositor = this.compositor.snapshot();
    return {
      onAir: this.compositor.onAir,
      airtime: compositor.airtime,
      airBudget: compositor.airBudget,
      remaining: compositor.remaining,
      rollMode: this.rollMode,
      rundown: this.rundownSnapshot(),
      current: compositor.current,
      layers: compositor.layers,
      transitions: compositor.transitions,
      audience: this.audience.snapshot(),
      packages: this.packages.length,
      airedClaims: this.airedClaims.length,
      corrections: this.corrections.length,
      uplinkSpent: Math.round(this.uplinkSpent * 10) / 10,
    };
  }

  summary() {
    const audience = this.audience.snapshot();
    const coverage = this.coverageList();
    const claimedAudit = this.airedClaims.map((entry) => {
      const claim = this.sim.claimById(entry.claimId);
      return {
        claimId: entry.claimId,
        eventId: entry.eventId,
        text: claim?.text ?? '',
        truth: entry.truth,
        statusAtAir: entry.statusAtAir,
        accurate: entry.truth === 'true',
        at: entry.at,
        clock: formatClock(SESSION.startClock + entry.at, { seconds: false }),
        kind: entry.kind,
      };
    });
    const covered = coverage.filter((entry) => entry.covered);
    const uncovered = coverage
      .filter((entry) => !entry.covered && entry.status !== 'upcoming')
      .sort((a, b) => b.importance - a.importance)
      .slice(0, 8);
    const totalSegments = this.history.filter((entry) => entry.type === 'start').length;
    return {
      onAir: this.compositor.onAir,
      airtime: Math.round(this.compositor.airtime),
      airBudget: this.compositor.airBudget,
      segments: totalSegments,
      packages: this.packages.map((pkg) => ({
        id: pkg.id,
        title: pkg.title,
        scores: pkg.scores,
        duration: pkg.duration,
        eventIds: pkg.eventIds,
        clips: pkg.clipIds.length,
        claims: pkg.claimIds.length,
      })),
      audience,
      coverage,
      coveredEvents: covered.length,
      uncovered,
      airedClaims: claimedAudit,
      corrections: this.corrections.slice(),
      rollMode: this.rollMode,
      coverageSeconds: Math.round(sum(coverage, (entry) => entry.airSeconds)),
    };
  }
}

export { ITEM_KINDS, MAX_RUNDOWN };
