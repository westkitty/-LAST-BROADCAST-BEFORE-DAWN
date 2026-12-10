/**
 * Rolling clip recorder.
 *
 * Each available camera continuously files short clips whenever a notable
 * event is in front of it. Frames are supplied by the render layer (a tiny
 * JPEG snapshot of the cached feed) and are optional: the recorder, the
 * package builder and the broadcast compositor all work without a GPU, which
 * keeps the simulation testable in Node.
 */
import { clipCaption } from './compose.js';
import { formatClock } from '../core/util.js';

export const CLIP_SECONDS = 14;
export const FRAMES_PER_CLIP = 6;
export const MAX_CLIPS = 36;
export const MIN_IMPORTANCE = 0.33;

export class ClipRecorder {
  constructor({ sim }) {
    this.sim = sim;
    this.clips = [];
    this.active = new Map();
    this.done = new Set();
    this.nextId = 1;
    this.provider = null;
    this.captures = 0;
    this.pinned = new Set();
    this.pinCounts = new Map();
  }

  /** Packages keep their source clips even after the rolling rack rolls over. */
  pin(ids = []) {
    for (const id of ids) {
      const count = (this.pinCounts.get(id) ?? 0) + 1;
      this.pinCounts.set(id, count);
      this.pinned.add(id);
    }
  }

  /** Release one hold per package; clips shared by two packages survive one. */
  release(ids = []) {
    for (const id of ids) {
      const count = (this.pinCounts.get(id) ?? 0) - 1;
      if (count > 0) this.pinCounts.set(id, count);
      else {
        this.pinCounts.delete(id);
        this.pinned.delete(id);
      }
    }
  }

  attachProvider(provider) {
    this.provider = provider;
  }

  key(feedId, eventId) {
    return `${feedId}::${eventId}`;
  }

  update(now, feeds) {
    for (const clip of this.clips) {
      if (!clip.complete && now >= clip.endsAt) {
        clip.complete = true;
      }
    }
    // Close clips whose event has moved on or whose feed stopped being available.
    for (const [key, clip] of this.active) {
      const feed = feeds.find((entry) => entry.id === clip.feedId);
      if (!feed || !feed.available || feed.subjectEventId !== clip.eventId) {
        clip.complete = true;
        this.active.delete(key);
        this.done.add(key);
      }
    }

    for (const feed of feeds) {
      if (!feed.available || !feed.subjectEventId) continue;
      const event = this.sim.eventById(feed.subjectEventId);
      if (!event) continue;
      if (event.importance < MIN_IMPORTANCE) continue;
      const key = this.key(feed.id, event.id);
      if (this.done.has(key) || this.active.has(key)) continue;
      const clip = this.startClip(feed, event, now);
      if (clip) this.active.set(key, clip);
    }

    for (const [key, clip] of this.active) {
      if (now - clip.lastFrameAt >= CLIP_SECONDS / FRAMES_PER_CLIP) {
        this.captureFrame(clip, now);
      }
      if (clip.complete) {
        this.active.delete(key);
        this.done.add(key);
      }
    }

    this.prune();
  }

  startClip(feed, event, now) {
    if (!feed.subjectEventId) return null;
    const clip = {
      id: `clip-${this.nextId++}`,
      feedId: feed.id,
      feedLabel: feed.label,
      placeId: feed.placeId,
      placeName: feed.placeName,
      eventId: event.id,
      eventTitle: event.title,
      family: event.family,
      phase: feed.phase ?? 'build',
      stageLabel: feed.stageLabel ?? '',
      startedAt: now,
      endsAt: now + CLIP_SECONDS,
      clock: this.sim.clock,
      clockLabel: formatClock(this.sim.clock),
      caption: clipCaption({ event, feed, clock: this.sim.clock, sim: this.sim }),
      reporterId: feed.reporterId ?? null,
      reporterName: feed.reporterName ?? null,
      frames: [],
      thumb: null,
      complete: false,
      lastFrameAt: -Infinity,
      quality: feed.quality ?? 0.7,
    };
    this.clips.push(clip);
    this.captureFrame(clip, now);
    return clip;
  }

  captureFrame(clip, now) {
    clip.lastFrameAt = now;
    if (clip.frames.length >= FRAMES_PER_CLIP) return;
    let image = null;
    if (this.provider) {
      try {
        image = this.provider(clip.feedId);
      } catch {
        image = null;
      }
    }
    const frame = {
      t: now,
      offset: now - clip.startedAt,
      clock: formatClock(this.sim.clock),
      image: typeof image === 'string' ? image : null,
      pending: false,
    };
    // The render layer can return a slot and fill in the JPEG later, keeping
    // synchronous encoding out of the simulation tick.
    if (image && typeof image === 'object') {
      frame.pending = true;
      image.resolve = (url) => {
        frame.pending = false;
        frame.image = url ?? null;
        if (url) {
          clip.thumb = url;
          this.captures += 1;
        }
      };
    }
    clip.frames.push(frame);
    if (frame.image) {
      clip.thumb = frame.image;
      this.captures += 1;
    }
  }

  prune() {
    if (this.clips.length <= MAX_CLIPS) return;
    // Never drop clips that are currently recording.
    const activeIds = new Set([...this.active.values()].map((clip) => clip.id));
    const removable = this.clips.filter((clip) => !activeIds.has(clip.id) && !this.pinned.has(clip.id));
    const over = this.clips.length - MAX_CLIPS;
    const dropIds = new Set(removable.slice(0, over).map((clip) => clip.id));
    this.clips = this.clips.filter((clip) => !dropIds.has(clip.id));
  }

  forEvent(eventId) {
    return this.clips.filter((clip) => clip.eventId === eventId);
  }

  recent(limit = 12) {
    return this.clips.slice(-limit).reverse();
  }

  byId(id) {
    return this.clips.find((clip) => clip.id === id) ?? null;
  }

  snapshot() {
    return this.clips.slice(-18).reverse().map((clip) => ({
      id: clip.id,
      feedId: clip.feedId,
      eventId: clip.eventId,
      eventTitle: clip.eventTitle,
      placeName: clip.placeName,
      caption: clip.caption,
      clockLabel: clip.clockLabel,
      frames: clip.frames.length,
      thumb: clip.thumb,
      complete: clip.complete,
      reporterName: clip.reporterName,
    }));
  }
}
