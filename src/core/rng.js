/**
 * Deterministic random helpers.
 *
 * Every stream in the simulation is derived from (seed, label) so that a
 * session can be replayed exactly. Nothing here touches a global RNG: the
 * global Math.random is never used by simulation code.
 */

export function hashString(value) {
  const text = String(value);
  let hash = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  hash ^= hash >>> 16;
  return hash >>> 0;
}

export function mulberry32(seed) {
  let state = seed >>> 0;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Rng {
  constructor(seed = 1) {
    this.seed = typeof seed === 'number' ? seed >>> 0 : hashString(seed);
    this._next = mulberry32(this.seed);
  }

  next() {
    return this._next();
  }

  float(min = 0, max = 1) {
    return min + (max - min) * this._next();
  }

  int(min, max) {
    if (max < min) [min, max] = [max, min];
    return Math.floor(this.float(min, max + 1));
  }

  chance(probability) {
    return this._next() < probability;
  }

  pick(list) {
    if (!list || list.length === 0) return undefined;
    return list[Math.floor(this._next() * list.length)];
  }

  pickWeighted(entries, weightOf = (entry) => entry.weight ?? 1) {
    let total = 0;
    for (const entry of entries) total += Math.max(0, weightOf(entry));
    if (total <= 0) return entries[0];
    let roll = this._next() * total;
    for (const entry of entries) {
      roll -= Math.max(0, weightOf(entry));
      if (roll <= 0) return entry;
    }
    return entries[entries.length - 1];
  }

  shuffle(list) {
    const copy = list.slice();
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(this._next() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  /** A new independent stream labelled from this stream's seed. */
  fork(label) {
    return new Rng(hashString(`${this.seed}:${label}`));
  }

  sample(list, count) {
    return this.shuffle(list).slice(0, Math.max(0, Math.min(count, list.length)));
  }
}

const streamCache = new Map();

/** Named deterministic stream: rngFor('schedule', seed) is stable across reloads. */
export function rngFor(...parts) {
  const key = parts.map((part) => String(part)).join('|');
  if (!streamCache.has(key)) {
    streamCache.set(key, new Rng(hashString(key)));
  }
  return streamCache.get(key);
}

/** A fresh (uncached) stream for consumers that need their own cursor. */
export function streamFor(...parts) {
  return new Rng(hashString(parts.map((part) => String(part)).join('|')));
}

export function pickSeeded(seed, label, list) {
  if (!list || !list.length) return undefined;
  return list[hashString(`${seed}:${label}`) % list.length];
}
