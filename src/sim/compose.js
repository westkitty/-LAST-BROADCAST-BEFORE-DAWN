/**
 * Original copy generation.
 *
 * Captions, lower thirds, studio intros, package scripts and audience
 * commentary are composed from event templates and structured facts. There is
 * no network call and no generative service anywhere in this project.
 */
import { streamFor } from '../core/rng.js';
import { clamp, formatClock, formatClockShort } from '../core/util.js';
import { VENUE_BY_ID } from './world.js';
import { FAMILY_BY_ID, PHASE_LABEL } from './content.js';

const CONTINUITY = [
  'We are staying with this story.',
  'We will bring you the next development as it happens.',
  'Our crew remains at the scene.',
  'We are not going to speculate beyond what we can confirm.',
];

export function slugFor(event) {
  return FAMILY_BY_ID.get(event.family)?.label?.toUpperCase() ?? 'NEWS';
}

export function venueOf(event) {
  return VENUE_BY_ID.get(event.placeId);
}

export function headlineFor(event, { stage = null, seed = 0, variant = 0 } = {}) {
  const rng = streamFor(seed, 'headline', event.id, event.stageIndex ?? 0, variant);
  const titles = event.titles ?? [event.title];
  const base = variant === 0 ? event.title : titles[(rng.int(0, titles.length - 1))];
  const currentStage = stage ?? event.stages?.[event.stageIndex ?? 0];
  if (currentStage?.phase === 'build' && event.family !== 'sport') {
    return rng.chance(0.5) ? `Developing: ${base}` : base;
  }
  return base;
}

export function phaseWord(event) {
  const stage = event.stages?.[event.stageIndex ?? 0];
  return PHASE_LABEL[stage?.phase] ?? 'DEVELOPING';
}

export function statusChip(event) {
  const stage = event.stages?.[event.stageIndex ?? 0];
  return {
    label: PHASE_LABEL[stage?.phase] ?? 'DEVELOPING',
    phase: stage?.phase ?? 'build',
    stageLabel: stage?.label ?? '',
  };
}

export function scannerLine(event, { clock = 0 } = {}) {
  const venue = venueOf(event);
  const rng = streamFor(event.id, 'scanner', event.stageIndex ?? 0);
  const openings = [
    'Scanner traffic',
    'Crew call',
    'Tip line',
    'Assignment desk',
    'Wire flag',
  ];
  const time = formatClock(event.startClock + clock, { seconds: false });
  return `${openings[rng.int(0, openings.length - 1)]} ${time} · ${venue?.short ?? 'DISTRICT'} — ${event.title}.`;
}

export function tickerFor(event, { seed = 0 } = {}) {
  const venue = venueOf(event);
  const rng = streamFor(seed, 'ticker', event.id, event.stageIndex ?? 0);
  const claim = event.claims?.[rng.int(0, Math.max(0, event.claims.length - 1))];
  const verified = claim?.status === 'confirmed' ? 'VERIFIED' : 'UNCONFIRMED';
  const pieces = [
    `${venue?.short ?? 'DISTRICT'}: ${event.title}.`,
    claim ? `${verified} — ${claim.text}` : null,
    tickerContinuity(event, rng),
  ].filter(Boolean);
  return pieces.join('  ///  ');
}

function tickerContinuity(event, rng) {
  const family = FAMILY_BY_ID.get(event.family);
  return rng.pick([
    `KBX 9 crews covering ${family?.label?.toLowerCase() ?? 'the district'}.`,
    `Follow live on KBX 9.`,
    `More from ${VENUE_BY_ID.get(event.placeId)?.name ?? 'the district'} as it develops.`,
  ]);
}

export function lowerThirdFor({ event, feed, sim, clock, item, claims = [] }) {
  const venue = venueOf(event);
  const seed = sim?.seed ?? 0;
  const rng = streamFor(seed, 'lowerthird', event?.id ?? 'studio', feed?.id ?? item?.id ?? 'x');
  const status = event ? statusChip(event) : { label: 'LIVE', stageLabel: 'Studio' };
  let line1;
  if (event) {
    line1 = event.title;
  } else if (item?.kind === 'studio') {
    line1 = 'The last broadcast before dawn';
  } else {
    line1 = 'Calder Bay overnight';
  }
  let line2;
  if (feed?.reporterName) {
    line2 = `${feed.reporterName} · ${venue?.name ?? 'Meridian Quay'}`;
  } else if (feed) {
    line2 = `${venue?.name ?? 'Meridian Quay'} · fixed camera`;
  } else if (item?.kind === 'package') {
    line2 = item.title;
  } else {
    line2 = 'KBX 9 Newsdesk · Calder Bay';
  }
  const fact = claims[0]?.text ?? event?.claims?.[0]?.text ?? null;
  return {
    line1,
    line2,
    fact,
    tag: status.label,
    clock: formatClock(clock ?? 0, { seconds: false }),
    accent: FAMILY_BY_ID.get(event?.family)?.color ?? '#ffb347',
    detail: event ? `${venue?.name ?? ''} · ${status.stageLabel}` : rng.pick(CONTINUITY),
  };
}

export function studioIntro({ event, sim, clock, reporterName }) {
  const venue = venueOf(event);
  const rng = streamFor(sim?.seed ?? 0, 'studio-intro', event?.id ?? 'standby');
  const openings = [
    `Good morning. It is ${formatClockShort(clock)} in Calder Bay.`,
    `It is ${formatClockShort(clock)}. We are live.`,
    `Welcome back. It is ${formatClockShort(clock)} on the quay.`,
  ];
  const opener = openings[rng.int(0, openings.length - 1)];
  if (!event) return `${opener} We are watching the district and we will bring you what we can confirm.`;
  const who = reporterName ? `${reporterName} is at ${venue?.name ?? 'the scene'}.` : `We are following this from the desk.`;
  return `${opener} Our top story: ${event.title}. ${who}`;
}

export function studioOutro({ event, seed = 0 }) {
  const rng = streamFor(seed, 'studio-outro', event?.id ?? 'standby');
  return rng.pick(CONTINUITY);
}

export function clipCaption({ event, feed, clock, sim }) {
  const venue = VENUE_BY_ID.get(feed?.placeId ?? event?.placeId);
  return `${venue?.short ?? 'DISTRICT'} · ${formatClock(clock, { seconds: false })} · ${statusChip(event).stageLabel}`;
}

export function packageScript({ sim, event, clips = [], claims = [], title }) {
  const rng = streamFor(sim?.seed ?? 0, 'package-script', event?.id ?? 'multi', clips.length);
  const venueNames = Array.from(new Set(clips.map((clip) => VENUE_BY_ID.get(clip.placeId)?.name).filter(Boolean)));
  const lines = [];
  lines.push({
    role: 'anchor',
    text: title
      ? `${title}.`
      : `${event?.title ?? 'Overnight in Meridian Quay'}.`,
  });
  if (venueNames.length) {
    lines.push({
      role: 'anchor',
      text: `Our crews have been at ${venueNames.join(', ')} through the night.`,
    });
  }
  for (const clip of clips.slice(0, 4)) {
    lines.push({
      role: 'package',
      text: clip.caption ?? `Pictures from ${VENUE_BY_ID.get(clip.placeId)?.name ?? 'the district'}.`,
      clipId: clip.id,
      clock: clip.clock,
    });
  }
  const usable = claims.slice(0, 4);
  for (const claim of usable) {
    const tag = claim.status === 'confirmed' ? 'Confirmed' : claim.status === 'refuted' ? 'Refuted on air' : 'Reported';
    lines.push({ role: 'fact', text: `${tag}: ${claim.text}`, claimId: claim.id });
  }
  lines.push({
    role: 'anchor',
    text: rng.pick([
      'We will keep asking the questions through the morning.',
      'That is what we know at this hour. We will correct anything that changes.',
      'The district is still waking up. We will be here for it.',
    ]),
  });
  return lines;
}

export function studioCopyForPackage({ sim, pkg }) {
  const rng = streamFor(sim?.seed ?? 0, 'package-lead', pkg.id);
  const claim = pkg.claims?.[0];
  const venue = VENUE_BY_ID.get(pkg.placeId);
  const lead = rng.pick([
    `We have been assembling this next report from ${venue?.name ?? 'the district'}.`,
    `Here is what our crews recorded earlier.`,
    `This next piece is recorded. Our reporter is still on the ground.`,
  ]);
  return claim ? `${lead} ${claim.text}` : lead;
}

export function verificationLine({ source, claim, verdict }) {
  const sourceName = source?.name ?? 'the source';
  switch (verdict) {
    case 'confirmed':
      return `${sourceName} confirms: ${claim.text}`;
    case 'refuted':
      return `${sourceName} contradicts that: ${claim.text}`;
    case 'partial':
      return `${sourceName} has it only partly right: ${claim.text}`;
    default:
      return `${sourceName} could not stand that up: ${claim.text}`;
  }
}

export function audienceCommentary(score, previous = score) {
  const rising = score >= previous;
  const tier = score >= 82 ? 'strong' : score >= 66 ? 'steady' : score >= 48 ? 'restless' : 'falling away';
  if (tier === 'strong') {
    return rising
      ? 'Calls are backing the desk. The audience is staying with us.'
      : 'Still strong, but the phones have cooled since the last segment.';
  }
  if (tier === 'steady') {
    return rising
      ? 'The audience is coming with us. No one has switched over yet.'
      : 'Holding, but the reaction line is drifting down.';
  }
  if (tier === 'restless') {
    return rising
      ? 'That landed better than the last block. Some of them are back.'
      : 'People are starting to look for a different channel.';
  }
  return 'We are losing them. Something has to change on air.';
}

export function correctionCopy(claim) {
  return `Correction. Earlier we reported: "${claim.text}" That claim does not stand. We are withdrawing it.`;
}

export function dispatchLine({ reporter, place, eta, sim }) {
  return `${reporter.name} dispatched to ${place.name}. ETA ${Math.max(1, Math.ceil(eta / 60))} min, camera crew moving.`;
}

export function arrivalLine({ reporter, place }) {
  return `${reporter.name} is on scene at ${place.name}.`;
}

export function interviewPrompt({ witness }) {
  return `${witness.name}, ${witness.role}, ${witness.age}. Witness at ${VENUE_BY_ID.get(witness.placeId)?.name ?? 'the scene'}.`;
}

export function claimSummary(claim) {
  const status = claim.status ?? 'reported';
  return {
    text: claim.text,
    status,
    label: status.toUpperCase(),
  };
}

export function scoreBand(score) {
  return clamp(Math.round(score), 0, 100);
}
