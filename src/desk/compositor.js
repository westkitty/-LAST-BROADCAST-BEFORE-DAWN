/**
 * Bounded broadcast compositor.
 *
 * The on-air signal is always four layers deep - source, lower third, ticker,
 * bug - and can only ever hold one item at a time. Airtime is metered, live
 * items have a hard limit, and a live source that becomes unavailable forces a
 * real fallback rather than freezing the channel.
 */
import { clamp } from '../core/util.js';

export const MAX_RUNDOWN = 10;
export const AIR_BUDGET = 840; // seconds of original coverage per session
export const MAX_ITEM_SECONDS = { live: 90, studio: 45, package: 36, correction: 8 };
export const TRANSITION_SECONDS = 0.7;
export const COMPOSITOR_LAYERS = Object.freeze(['source', 'lowerThird', 'ticker', 'bug']);
export const ITEM_KINDS = Object.freeze(['live', 'studio', 'package', 'correction']);

export class BroadcastCompositor {
  constructor({ sim, airBudget = AIR_BUDGET }) {
    this.sim = sim;
    this.airBudget = airBudget;
    this.onAir = false;
    this.current = null;
    this.airtime = 0;
    this.transition = 0;
    this.history = [];
    this.cuts = [];
    this.hooks = {};
    this.layers = COMPOSITOR_LAYERS.slice();
    this.forcedOffAir = false;
    this.nextTransitionKind = 'cut';
  }

  get remainingAirtime() {
    return Math.max(0, this.airBudget - this.airtime);
  }

  get elapsedCurrent() {
    return this.current?.seconds ?? 0;
  }

  canAir(item) {
    if (!item) return { ok: false, reason: 'Nothing to air.' };
    if (!ITEM_KINDS.includes(item.kind)) return { ok: false, reason: 'Unknown segment type.' };
    if (item.kind === 'live') {
      const feed = this.sim.feedById(item.feedId);
      if (!feed) return { ok: false, reason: 'Feed does not exist.' };
      if (!feed.available) return { ok: false, reason: 'That camera is not available.' };
    }
    if (item.kind === 'package' && !item.clipIds?.length) {
      return { ok: false, reason: 'A package needs recorded material.' };
    }
    if (this.layers.length > 4) return { ok: false, reason: 'Compositor layer limit reached.' };
    return { ok: true };
  }

  /** Start an item. A manual cut while on air closes the current item first. */
  air(item, { via = 'manual' } = {}) {
    const check = this.canAir(item);
    if (!check.ok) {
      this.cuts.push({ t: this.sim.t, itemId: item?.id ?? null, ok: false, reason: check.reason });
      return check;
    }
    if (this.current) this._close('cut');
    const limit = Math.min(item.limit ?? MAX_ITEM_SECONDS[item.kind] ?? 30, MAX_ITEM_SECONDS[item.kind] ?? 30);
    this.current = {
      ...item,
      limit,
      seconds: 0,
      startedAt: this.sim.t,
      startedClock: this.sim.clock,
    };
    this.onAir = true;
    this.transition = TRANSITION_SECONDS;
    this.forcedOffAir = false;
    this.cuts.push({
      t: this.sim.t,
      itemId: this.current.id,
      kind: this.current.kind,
      feedId: this.current.feedId ?? null,
      eventId: this.current.eventId ?? null,
      eventIds: this.current.eventIds ?? [],
      ok: true,
      via,
      onAirAfter: true,
    });
    this.hooks.onStart?.(this.current);
    return { ok: true, item: this.current };
  }

  failCurrent(reason = 'failure') {
    if (!this.current) return null;
    const failed = this.current;
    this._close(reason);
    this.hooks.onItemEnd?.(this.history.at(-1)?.item ?? failed, reason);
    return failed;
  }

  offAir(reason = 'manual') {
    if (!this.onAir) return { ok: false, reason: 'Already off air.' };
    const closed = this.current ? this._close(reason) : null;
    this.onAir = false;
    this.transition = TRANSITION_SECONDS * 0.5;
    this.cuts.push({ t: this.sim.t, itemId: null, ok: true, via: 'off-air', reason, onAirAfter: false });
    this.hooks.onOffAir?.(reason, closed);
    return { ok: true };
  }

  _close(reason) {
    if (!this.current) return null;
    const closed = {
      item: this.current,
      endedAt: this.sim.t,
      reason,
      seconds: this.current.seconds,
    };
    this.history.push(closed);
    this.current = null;
    return closed;
  }

  update(dt) {
    if (this.transition > 0) this.transition = Math.max(0, this.transition - dt);
    if (!this.onAir) return null;

    if (!this.current) {
      // Standing on air with no segment: the channel holds on a standby card.
      return null;
    }

    const billed = this.current.kind === 'studio' ? 0 : dt;
    this.airtime = clamp(this.airtime + billed, 0, this.airBudget + 1);
    this.current.seconds += dt;

    if (this.airtime >= this.airBudget) {
      const closed = this._close('airtime-exhausted');
      this.onAir = false;
      this.forcedOffAir = true;
      this.cuts.push({ t: this.sim.t, itemId: null, ok: true, via: 'off-air', reason: 'airtime-exhausted', onAirAfter: false });
      this.hooks.onAirtimeExhausted?.(closed);
      return { ended: true, reason: 'airtime-exhausted' };
    }

    if (this.current.kind === 'live') {
      const feed = this.sim.feedById(this.current.feedId);
      if (!feed || !feed.available) {
        const lostFeedId = this.current.feedId ?? null;
        const closed = this._close('signal-lost');
        this.cuts.push({
          t: this.sim.t,
          itemId: closed?.item.id ?? null,
          ok: false,
          reason: 'signal-lost',
          feedId: lostFeedId,
        });
        this.hooks.onItemEnd?.(closed.item, 'signal-lost');
        return { ended: true, reason: 'signal-lost' };
      }
    }

    if (this.current.seconds >= this.current.limit) {
      const closed = this._close('duration-limit');
      this.cuts.push({
        t: this.sim.t,
        itemId: closed?.item.id ?? null,
        ok: true,
        via: 'auto',
        reason: 'duration-limit',
      });
      this.hooks.onItemEnd?.(closed.item, 'duration-limit');
      return { ended: true, reason: 'duration-limit', item: closed?.item };
    }

    return { ended: false };
  }

  /** What the broadcast canvas should draw right now. */
  sourceState() {
    if (!this.onAir) {
      return { onAir: false, kind: 'offair', label: 'OFF AIR', title: 'Channel off air' };
    }
    if (!this.current) {
      return { onAir: true, kind: 'standby', label: 'STANDBY', title: 'KBX 9 standby' };
    }
    const item = this.current;
    const feed = item.feedId ? this.sim.feedById(item.feedId) : null;
    return {
      onAir: true,
      kind: item.kind,
      label: item.kind === 'live' ? (feed?.reporterId ? 'LIVE · REPORTER' : 'LIVE · CITY CAMERA') : item.kind.toUpperCase(),
      title: item.title,
      feedId: item.feedId ?? null,
      feedAvailable: feed?.available ?? false,
      reporterName: feed?.reporterName ?? null,
      placeName: feed?.placeName ?? null,
      eventId: item.eventId ?? null,
      eventIds: item.eventIds ?? [],
      claimIds: item.claimIds ?? [],
      seconds: item.seconds,
      limit: item.limit,
      clocks: { started: item.startedClock ?? this.sim.clock, now: this.sim.clock },
    };
  }

  snapshot() {
    return {
      onAir: this.onAir,
      current: this.current
        ? {
            id: this.current.id,
            kind: this.current.kind,
            title: this.current.title,
            subtitle: this.current.subtitle ?? '',
            feedId: this.current.feedId ?? null,
            eventIds: this.current.eventIds ?? [],
            claimIds: this.current.claimIds ?? [],
            seconds: Math.round(this.current.seconds * 10) / 10,
            limit: this.current.limit,
            transition: this.transition,
          }
        : null,
      airtime: Math.round(this.airtime * 10) / 10,
      remaining: Math.round(this.remainingAirtime),
      airBudget: this.airBudget,
      layers: this.layers,
      transitions: this.cuts.slice(-8).reverse(),
      history: this.history.length,
      forcedOffAir: this.forcedOffAir,
    };
  }
}
