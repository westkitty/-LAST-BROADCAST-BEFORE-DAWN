export const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));
export const lerp = (a, b, t) => a + (b - a) * t;
export const invLerp = (a, b, value) => (b === a ? 0 : (value - a) / (b - a));
export const smoothstep = (edge0, edge1, value) => {
  const t = clamp(invLerp(edge0, edge1, value));
  return t * t * (3 - 2 * t);
};
export const damp = (current, target, lambda, dt) => lerp(current, target, 1 - Math.exp(-lambda * dt));
export const distance2d = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

const pad2 = (value) => String(Math.floor(value)).padStart(2, '0');

/** Seconds since midnight -> broadcast clock, e.g. 04:12:07. */
export function formatClock(seconds, { seconds: withSeconds = true } = {}) {
  const total = Math.max(0, Math.floor(seconds % 86400));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return withSeconds ? `${pad2(h)}:${pad2(m)}:${pad2(s)}` : `${pad2(h)}:${pad2(m)}`;
}

/** Seconds -> 12:04 clock style used on lower thirds. */
export function formatClockShort(seconds) {
  return formatClock(seconds, { seconds: false });
}

export function formatDuration(seconds) {
  const value = Math.max(0, Math.round(seconds));
  const m = Math.floor(value / 60);
  const s = value % 60;
  return `${m}:${pad2(s)}`;
}

export function timecode(seconds) {
  const value = Math.max(0, seconds);
  const m = Math.floor(value / 60);
  const s = Math.floor(value % 60);
  const frames = Math.floor((value % 1) * 25);
  return `${pad2(m)}:${pad2(s)}:${pad2(frames)}`;
}

export function percent(value) {
  return `${Math.round(clamp(value / 100) * 100)}%`;
}

export function titleCase(text) {
  return String(text).replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
}

export function plural(count, singular, pluralForm = `${singular}s`) {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

export function seededJitter(rng, amount) {
  return rng.float(-amount, amount);
}

export function once(fn) {
  let used = false;
  let value;
  return (...args) => {
    if (!used) {
      used = true;
      value = fn(...args);
    }
    return value;
  };
}

export function sum(list, mapper = (item) => item) {
  return list.reduce((total, item) => total + mapper(item), 0);
}

export function mean(list, mapper = (item) => item) {
  return list.length ? sum(list, mapper) / list.length : 0;
}

export function unique(list) {
  return Array.from(new Set(list));
}

export function escapeHtml(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function roman(index) {
  const numerals = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
  return numerals[index] ?? String(index + 1);
}

/** Triangular weighting used by the audience model: recent coverage matters more. */
export function freshness(ageSeconds, halfLife = 420) {
  if (ageSeconds <= 0) return 1;
  return Math.max(0, 1 - ageSeconds / halfLife);
}
