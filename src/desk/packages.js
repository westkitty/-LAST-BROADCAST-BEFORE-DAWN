/**
 * News package assembly.
 *
 * A package is made from recorded clips and the claims a producer chooses to
 * stand behind. Its scores are computed from what is actually in it, so two
 * packages built from the same footage can genuinely differ.
 */
import { clamp, freshness, mean } from '../core/util.js';
import { packageScript } from '../sim/compose.js';
import { VENUE_BY_ID } from '../sim/world.js';

export const MAX_PACKAGE_CLIPS = 4;
export const MAX_PACKAGE_CLAIMS = 4;
export const PACKAGE_BASE_SECONDS = 8;
export const PACKAGE_SECONDS_PER_CLIP = 5;
export const PACKAGE_SECONDS_PER_CLAIM = 2;
export const MAX_PACKAGE_SECONDS = 36;

export function claimScore(status) {
  switch (status) {
    case 'confirmed':
      return 1;
    case 'partial':
      return 0.72;
    case 'refuted':
      return 0.05;
    case 'disputed':
      return 0.35;
    case 'unconfirmed':
      return 0.46;
    case 'reported':
      return 0.42;
    default:
      return 0.3;
  }
}

export function packageDuration(clips, claims) {
  return Math.min(
    MAX_PACKAGE_SECONDS,
    PACKAGE_BASE_SECONDS + clips.length * PACKAGE_SECONDS_PER_CLIP + claims.length * PACKAGE_SECONDS_PER_CLAIM,
  );
}

export function assemblePackage({ sim, desk, clipIds = [], claimIds = [], title = '', now = sim.t }) {
  const uniqueClipIds = Array.from(new Set(clipIds));
  if (uniqueClipIds.length === 0) return { ok: false, reason: 'Select at least one recorded clip.' };
  if (uniqueClipIds.length > MAX_PACKAGE_CLIPS) {
    return { ok: false, reason: `A package can carry at most ${MAX_PACKAGE_CLIPS} clips.` };
  }
  const clips = uniqueClipIds.map((id) => sim.recorder.byId(id));
  if (clips.some((clip) => !clip)) return { ok: false, reason: 'One of those clips is no longer in the rack.' };

  const uniqueClaimIds = Array.from(new Set(claimIds)).slice(0, MAX_PACKAGE_CLAIMS);
  const claims = uniqueClaimIds.map((id) => sim.claimById(id)).filter(Boolean);

  const eventIds = Array.from(new Set(clips.map((clip) => clip.eventId)));
  const events = eventIds.map((id) => sim.eventById(id)).filter(Boolean);
  if (!events.length) return { ok: false, reason: 'Those clips are not tied to a story.' };
  const primary = events.reduce((best, event) => (event.importance > best.importance ? event : best), events[0]);

  const phases = new Set(clips.map((clip) => clip.phase));
  const places = new Set(clips.map((clip) => clip.placeId));
  const hasReporter = clips.some((clip) => clip.reporterId);
  const stageCoverage = clamp(phases.size / 3, 0, 1);

  const completeness = clamp(
    stageCoverage * 0.6 +
      (places.size > 1 ? 0.15 : 0.05) +
      (hasReporter ? 0.2 : 0) +
      (clips.length >= 2 ? 0.05 : 0),
    0,
    1,
  );

  const accuracy = claims.length
    ? mean(claims, (claim) => claimScore(claim.status ?? 'reported'))
    : 0.32;

  const relevance = clamp(
    (primary.interest ?? 0.6) *
      (0.55 + 0.45 * freshness(now - primary.start, 900)) *
      (1 + Math.min(0.12, (places.size - 1) * 0.05)),
    0,
    1,
  );

  const quality = 100 * (completeness * 0.4 + accuracy * 0.36 + relevance * 0.24);
  const duration = packageDuration(clips, claims);
  const id = `pkg-${desk ? desk.nextPackageNumber() : Date.now().toString(36)}`;

  const resolvedTitle =
    title.trim() ||
    `${primary.title} — ${clips.length} clips from ${VENUE_BY_ID.get(clips[0].placeId)?.name ?? 'the district'}`;

  const script = packageScript({
    sim,
    event: primary,
    clips,
    claims: claims.map((claim) => ({ ...claim, status: claim.status ?? 'reported' })),
    title: resolvedTitle,
  });

  const quotes = sim.quotes
    .filter((quote) => eventIds.includes(quote.eventId))
    .slice(0, 2)
    .map((quote) => ({ text: quote.text, witnessName: quote.witnessName, reporterName: quote.reporterName }));

  if (sim.recorder.pin) sim.recorder.pin(clips.map((clip) => clip.id));

  const pkg = {
    id,
    title: resolvedTitle,
    eventId: primary.id,
    eventIds,
    clipIds: clips.map((clip) => clip.id),
    claimIds: claims.map((claim) => claim.id),
    claims: claims.map((claim) => ({
      id: claim.id,
      text: claim.text,
      status: claim.status ?? 'reported',
      truth: claim.truth,
      eventId: claim.eventId,
    })),
    clips: clips.map((clip) => ({
      id: clip.id,
      caption: clip.caption,
      phase: clip.phase,
      placeId: clip.placeId,
      clockLabel: clip.clockLabel,
      thumb: clip.thumb,
      frames: clip.frames.length,
    })),
    placeId: primary.placeId,
    primaryPlaceName: VENUE_BY_ID.get(primary.placeId)?.name ?? '',
    places: Array.from(places),
    duration,
    scores: {
      completeness: Math.round(completeness * 100),
      accuracy: Math.round(accuracy * 100),
      relevance: Math.round(relevance * 100),
      quality: Math.round(quality),
    },
    script,
    quotes,
    createdAt: now,
    clockLabel: clips[0]?.clockLabel ?? '',
  };
  return { ok: true, pkg };
}

export function packageSummary(pkg) {
  return `${pkg.clips.length} clips · ${pkg.claims.length} fact lines · ${Math.round(pkg.duration)}s · quality ${pkg.scores.quality}`;
}
