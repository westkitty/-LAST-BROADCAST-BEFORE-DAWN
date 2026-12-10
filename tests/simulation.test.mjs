/**
 * Validation suite for the simulation, the desk and the compositor.
 *
 * These tests are deliberately behavioural: they do not assert a preferred
 * editorial outcome. They assert that events are generated independently of the
 * player, that feeds correspond to real camera positions in the city, that
 * reporters physically travel, that claims keep their ground truth, that the
 * audience model reads what actually aired, and that the compositor plays the
 * segments it is given.
 *
 *   node --test tests/simulation.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { Simulation } from '../src/sim/engine.js';
import { NewsDesk } from '../src/desk/desk.js';
import { SESSION, VENUES, VENUE_BY_ID, CITY_CAMERAS } from '../src/sim/world.js';
import { FAMILIES } from '../src/sim/content.js';
import { REPORTER_DEFS } from '../src/sim/reporters.js';
import { SOURCES } from '../src/sim/sources.js';
import { MAX_PACKAGE_CLIPS } from '../src/desk/packages.js';

const SEED = 731_905;

function make(seed = SEED) {
  const sim = new Simulation({ seed });
  sim.attachFrameProvider(() => 'data:image/jpeg;base64,');
  const desk = new NewsDesk({ sim, seed });
  return { sim, desk };
}

/** Advance the world in simulation-sized steps. */
function advance(sim, desk, seconds, step = 0.5) {
  for (let t = 0; t < seconds; t += step) {
    sim.update(step);
    desk?.update(step);
  }
}

function skeleton(sim) {
  return sim.events.map((event) => ({
    id: event.id,
    title: event.title,
    place: event.placeId,
    start: event.start,
    duration: event.duration,
    importance: Math.round(event.importance * 1000),
    claims: event.claims.map((claim) => [claim.id, claim.text, claim.truth]),
    witnesses: event.witnesses.map((witness) => [witness.id, witness.name, witness.role]),
  }));
}

/* ------------------------------------------------------------------------ */
/* world shape and determinism                                              */
/* ------------------------------------------------------------------------ */

test('the district is fully populated', () => {
  const { sim } = make();
  assert.equal(SESSION.duration, 1200, 'session must be twenty minutes');
  assert.equal(VENUES.length, 16);
  assert.equal(REPORTER_DEFS.length, 6);
  assert.equal(CITY_CAMERAS.length, 20);
  assert.equal(SOURCES.length, 6);
  assert.equal(FAMILIES.length, 12);
  assert.equal(sim.events.length, 24);
  assert.ok(sim.activeEvents(0).length >= 1, 'at least one story should already be in progress at 04:12');
  assert.deepEqual(
    Array.from(new Set(sim.events.map((event) => event.family))).sort(),
    FAMILIES.map((family) => family.id).sort(),
    'every recurring family must occur',
  );
});

test('the same seed produces the same city, a different seed does not', () => {
  const a = make(SEED).sim;
  const b = make(SEED).sim;
  const c = make(SEED + 1).sim;
  assert.deepEqual(skeleton(a), skeleton(b));
  assert.notDeepEqual(skeleton(a), skeleton(c));
});

test('the signature moment puts three independent stories on air at once', () => {
  const { sim } = make();
  const signature = sim.events.filter((event) => event.signature);
  assert.equal(signature.length, 3);
  assert.equal(signature[0].start, SESSION.signatureAt);
  const active = sim.events.filter((event) => event.start <= 240 && 240 < event.end);
  assert.ok(active.length >= 3, `only ${active.length} active at the signature moment`);
  assert.equal(new Set(signature.map((event) => event.placeId)).size, 3, 'signature is three separate places');
});

test('event outcomes carry no causal lineage between stories', () => {
  const { sim } = make();
  for (const event of sim.events) {
    assert.deepEqual(event.lineage, [], `${event.id} has lineage`);
  }
});

/* ------------------------------------------------------------------------ */
/* independence from the player                                            */
/* ------------------------------------------------------------------------ */

test('player actions cannot alter a single event outcome', () => {
  const control = make().sim;
  const { sim, desk } = make();
  advance(sim, desk, 90);

  const agents = sim.reporters.agents;
  for (const [index, agent] of agents.entries()) {
    const event = sim.activeEventsSnapshot()[index % Math.max(1, sim.activeEventsSnapshot().length)];
    if (event) sim.dispatchReporter(agent.id, event.placeId, event.id);
  }
  const claim = sim.events.flatMap((event) => event.claims)[0];
  sim.requestVerification(claim.id, 'wire');
  sim.resourceRate = 1;
  advance(sim, desk, 400);

  assert.deepEqual(skeleton(sim), skeleton(control), 'the world changed because of the player');
  assert.ok(desk.compositor.airtime === 0, 'no airtime should have been billed without a broadcast');
});

test('rebuilding the same seed while the desk works produces the same broadcast-independent world', () => {
  const runner = (work) => {
    const { sim, desk } = make(77);
    advance(sim, desk, 120);
    work(sim, desk);
    advance(sim, desk, 300);
    return skeleton(sim);
  };
  const idle = runner(() => {});
  const busy = runner((sim, desk) => {
    const feed = sim.feedList().find((entry) => entry.available);
    desk.cutToFeed(feed.id);
    const claim = sim.events[0].claims[0];
    sim.requestVerification(claim.id, 'records');
  });
  assert.deepEqual(idle, busy);
});

/* ------------------------------------------------------------------------ */
/* feeds and correspondence                                                */
/* ------------------------------------------------------------------------ */

test('every camera feed is a real position aimed at its real venue', () => {
  const { sim } = make();
  advance(sim, null, 300);
  const feeds = sim.feedList();
  assert.equal(feeds.length, CITY_CAMERAS.length + REPORTER_DEFS.length);
  for (const feed of feeds) {
    const venue = VENUE_BY_ID.get(feed.placeId);
    assert.ok(venue, `${feed.id} has no venue`);
    assert.equal(feed.pose.position.length, 3);
    assert.ok(feed.pose.position.every(Number.isFinite), `${feed.id} pose is not finite`);
    const distance = Math.hypot(
      feed.pose.target[0] - venue.x,
      feed.pose.target[2] - venue.z,
    );
    assert.ok(distance < 260, `${feed.id} is aimed ${Math.round(distance)}m from its venue`);
    if (feed.kind === 'reporter') {
      const agent = sim.reporters.get(feed.reporterId);
      assert.ok(agent, 'reporter feed without a reporter');
      assert.equal(feed.available, agent.feedAvailable);
    }
  }
});

test('a live cut only credits the story that feed is actually covering', () => {
  const { sim, desk } = make();
  advance(sim, desk, 300);
  const feed = sim.feedList().find((entry) => entry.available && entry.subjectEventId);
  assert.ok(feed, 'no live feed with a subject at 04:17');
  const subject = sim.eventById(feed.subjectEventId);
  assert.ok(subject, 'feed subject is not a real event');

  const result = desk.cutToFeed(feed.id);
  assert.equal(result.ok, true, result.reason);
  advance(sim, desk, 6);
  assert.equal(desk.compositor.current.feedId, feed.id);
  const coverage = desk.coverage.get(subject.id);
  assert.ok(coverage && coverage.airSeconds > 4, 'subject event was not credited with airtime');

  const otherEvents = sim.events.filter((event) => event.id !== subject.id && event.placeId !== subject.placeId);
  for (const event of otherEvents) {
    assert.ok((desk.coverage.get(event.id)?.airSeconds ?? 0) === 0, `${event.id} was credited without being on air`);
  }
});

test('taking a feed that does not exist or is offline is refused', () => {
  const { sim, desk } = make();
  assert.equal(desk.queueLive('cam-nope').ok, false);
  assert.equal(desk.cutToFeed('cam-nope').ok, false);
  const agent = sim.reporters.agents[0];
  const reporterFeed = `cam-rep-${agent.id}`;
  assert.equal(sim.feedById(reporterFeed).available, false, 'a reporter in the newsroom cannot originate');
  assert.equal(desk.queueLive(reporterFeed).ok, false);
});

/* ------------------------------------------------------------------------ */
/* reporters                                                               */
/* ------------------------------------------------------------------------ */

test('reporters travel, arrive, work and can be recalled', () => {
  const { sim, desk } = make();
  advance(sim, desk, 120);
  const story = sim.activeEventsSnapshot()[0];
  const agent = sim.reporters.agents[0];
  const before = agent.energy;

  const dispatch = sim.dispatchReporter(agent.id, story.placeId, story.id);
  assert.equal(dispatch.ok, true, dispatch.reason);
  assert.ok(dispatch.eta > 0);
  assert.equal(agent.state, 'enroute');
  assert.equal(agent.eventId, story.id);
  assert.ok(sim.resources < 100, 'dispatch should spend operating budget');

  advance(sim, desk, dispatch.eta + 4);
  assert.equal(agent.state, 'scene');
  assert.equal(agent.placeId, story.placeId);
  assert.ok(agent.energy < before, 'a shift on scene should cost energy');

  const recall = sim.recallReporter(agent.id);
  assert.equal(recall.ok, true, recall.reason);
  advance(sim, desk, 90);
  assert.notEqual(agent.state, 'scene', 'recalled reporter stayed on scene');
});

test('a witness cannot be interviewed before the crew arrives', () => {
  const { sim } = make();
  advance(sim, null, 140);
  const story = sim.activeEventsSnapshot()[0];
  const agent = sim.reporters.agents[1];
  const witness = sim.eventById(story.id).witnesses[0];
  sim.dispatchReporter(agent.id, story.placeId, story.id);
  const remote = sim.startInterview(agent.id, witness.id);
  assert.equal(remote.ok, false);
  assert.match(remote.reason, /first/i);
});

test('structured dialogue records claims and quotes', () => {
  const { sim, desk } = make();
  advance(sim, desk, 140);
  const story = sim.activeEventsSnapshot()[0];
  const agent = sim.reporters.agents[2];
  const witness = sim.eventById(story.id).witnesses[0];
  const travel = sim.dispatchReporter(agent.id, story.placeId, story.id);
  advance(sim, desk, travel.eta + 2);

  const start = sim.startInterview(agent.id, witness.id);
  assert.equal(start.ok, true, start.reason);
  for (let round = 0; round < 3; round += 1) {
    const option = sim.activeInterview.options[0];
    assert.ok(option, `no question in round ${round}`);
    sim.askInterview(option.id);
  }
  const summary = sim.closeInterview() ?? sim.lastInterviewSummary;
  assert.ok(summary, 'interview did not close');
  assert.ok(summary.claims.length > 0, 'interview surfaced no claims');
  assert.ok(agent.lastQuote, 'no soundbite stored on the reporter');
  assert.ok(sim.quotes.length > 0);
  assert.ok(witness.interviewed);
  for (const claim of summary.claims) {
    const record = sim.claimById(claim.claimId);
    assert.ok(record.heard, 'claim surfaced in interview was not marked heard');
  }
});

/* ------------------------------------------------------------------------ */
/* evidence                                                                */
/* ------------------------------------------------------------------------ */

test('verification changes status, never the ground truth', () => {
  const { sim, desk } = make();
  advance(sim, desk, 80);
  const claim = sim.events[0].claims[0];
  const truth = claim.truth;

  const request = sim.requestVerification(claim.id, 'wire');
  assert.equal(request.ok, true, request.reason);
  assert.ok(sim.verification.active.length <= sim.verification.seats, 'seat limit broken');
  advance(sim, desk, 12);
  assert.equal(claim.truth, truth, 'verification rewrote the record');
  assert.ok(claim.checks.length >= 1, 'no check filed');
  assert.ok(['confirmed', 'refuted', 'partial', 'unconfirmed'].includes(claim.status), claim.status);
  assert.equal(claim.checks[0].sourceName, 'Meridian Wire');
  assert.equal(sim.evidenceSnapshot().find((entry) => entry.claimId === claim.id).checks.length, 1);
});

test('the crew source needs a crew, and the desk runs only two checks at once', () => {
  const { sim } = make();
  const claims = sim.events.flatMap((event) => event.claims).slice(0, 5);
  assert.equal(sim.requestVerification(claims[0].id, 'crew').ok, false, 'crew check without a crew');
  for (const claim of claims) sim.requestVerification(claim.id, 'social');
  assert.ok(sim.verification.active.length <= 2, `ran ${sim.verification.active.length} checks at once`);
  assert.ok(sim.verification.queued.length >= 3, 'excess checks should queue');
});

test('an aired claim is audited against its immutable truth', () => {
  const { sim, desk } = make();
  advance(sim, desk, 200);
  const event = sim.activeEventsSnapshot()[0];
  const claim = sim.eventById(event.id).claims[0];
  const feed = sim.feedList().find((entry) => entry.available && entry.subjectEventId === event.id);
  assert.ok(feed, 'no camera on the story');
  const cut = desk.cutToFeed(feed.id, { claimIds: [claim.id] });
  assert.equal(cut.ok, true, cut.reason);
  advance(sim, desk, 2);
  const audit = desk.airedClaims.find((entry) => entry.claimId === claim.id);
  assert.ok(audit, 'aired claim was not recorded');
  assert.equal(audit.truth, claim.truth);
  assert.equal(claim.airedCount, 1);
});

test('only a refuted, already-aired claim can be corrected on air', () => {
  const { sim, desk } = make();
  advance(sim, desk, 120);
  const claim = sim.events.flatMap((event) => event.claims).find((entry) => entry.truth === 'false');
  assert.ok(claim, 'no false claim in the city');
  const early = desk.issueCorrection(claim.id);
  assert.equal(early.ok, false);

  claim.status = 'refuted';
  const unaired = desk.issueCorrection(claim.id);
  assert.equal(unaired.ok, false, 'cannot correct something never aired');

  const event = sim.eventById(claim.eventId);
  const feed = sim.feedList().find((entry) => entry.available && entry.eventIds.includes(event.id));
  if (feed) {
    desk.cutToFeed(feed.id, { claimIds: [claim.id] });
    advance(sim, desk, 2);
    const correction = desk.issueCorrection(claim.id);
    assert.equal(correction.ok, true, correction.reason);
    assert.equal(correction.item.kind, 'correction');
    assert.equal(desk.audience.corrections, 1);
  }
});

/* ------------------------------------------------------------------------ */
/* packages                                                               */
/* ------------------------------------------------------------------------ */

test('packages are assembled from real recorded clips and air as tape', () => {
  const { sim, desk } = make();
  advance(sim, desk, 420);
  let event = null;
  let clips = [];
  for (const candidate of sim.events) {
    const found = sim.recorder.forEvent(candidate.id);
    if (found.length >= 2) {
      event = candidate;
      clips = found;
      break;
    }
  }
  assert.ok(event, 'no story accumulated recorded material');

  const packageClips = clips.slice(0, MAX_PACKAGE_CLIPS).map((clip) => clip.id);
  const claimIds = event.claims.filter((claim) => claim.status === 'confirmed').slice(0, 2).map((claim) => claim.id);
  const built = desk.craftPackage({ clipIds: packageClips, claimIds, title: 'Night desk package' });
  assert.equal(built.ok, true, built.reason);
  assert.equal(built.pkg.clipIds.length, packageClips.length);
  assert.equal(built.pkg.eventIds[0], event.id);
  assert.ok(built.pkg.scores.quality > 0 && built.pkg.scores.quality <= 100);
  assert.ok(built.pkg.script.length >= 3, 'package has no generated script');
  assert.equal(desk.rundown.length, 1);

  const air = desk.airNext();
  assert.equal(air.ok, true, air.reason);
  assert.equal(desk.compositor.current.kind, 'package');
  assert.deepEqual(desk.compositor.current.clipIds, packageClips);
  advance(sim, desk, 5);
  assert.ok(desk.coverage.get(event.id).packageSeconds > 4);
});

test('a package cannot be built without recorded material', () => {
  const { desk } = make();
  const empty = desk.craftPackage({ clipIds: [], claimIds: [] });
  assert.equal(empty.ok, false);
  const missing = desk.craftPackage({ clipIds: ['clip-nope'] });
  assert.equal(missing.ok, false);
});

/* ------------------------------------------------------------------------ */
/* rundown, playback and airtime                                           */
/* ------------------------------------------------------------------------ */

test('the rundown plays in order and auto-roll advances it', () => {
  const { sim, desk } = make();
  advance(sim, desk, 260);
  const feeds = sim.feedList().filter((feed) => feed.available && feed.subjectEventId).slice(0, 2);
  assert.equal(feeds.length, 2);
  assert.equal(desk.queueLive(feeds[0].id).ok, true);
  assert.equal(desk.queueLive(feeds[1].id).ok, true);
  assert.equal(desk.rundown.length, 2);

  const first = desk.airNext();
  assert.equal(first.ok, true);
  assert.equal(desk.compositor.current.feedId, feeds[0].id);
  assert.equal(desk.rundown.length, 1);

  // Live limit is 90 seconds; auto-roll should pull the queued second feed.
  advance(sim, desk, 92);
  assert.ok(desk.compositor.onAir, 'channel should still be originating');
  if (desk.rundown.length === 0) {
    assert.equal(desk.compositor.current?.feedId, feeds[1].id, 'auto-roll did not take the next segment');
  }
});

test('a lost signal falls back to the studio card', () => {
  const { sim, desk } = make();
  advance(sim, desk, 200);
  const story = sim.activeEventsSnapshot()[0];
  const agent = sim.reporters.agents[0];
  const travel = sim.dispatchReporter(agent.id, story.placeId, story.id);
  advance(sim, desk, travel.eta + 2);
  const feedId = `cam-rep-${agent.id}`;
  assert.equal(desk.cutToFeed(feedId).ok, true);
  sim.recallReporter(agent.id);
  advance(sim, desk, 2);
  assert.equal(desk.compositor.current?.kind, 'studio', 'no fallback to studio');
  assert.match(desk.compositor.current.title, /SIGNAL LOST/);
});

test('airtime is finite and exhaustion forces the channel off air', () => {
  const { sim, desk } = make();
  advance(sim, desk, 240);
  const feed = sim.feedList().find((entry) => entry.available && entry.subjectEventId);
  desk.cutToFeed(feed.id);
  desk.compositor.airtime = desk.compositor.airBudget - 1;
  advance(sim, desk, 4);
  assert.equal(desk.onAir, false, 'airtime exhaustion should drop the channel');
  assert.equal(desk.compositor.forcedOffAir, true);
  assert.equal(desk.airtimeRemaining, 0);
});

/* ------------------------------------------------------------------------ */
/* audience                                                                */
/* ------------------------------------------------------------------------ */

test('audience confidence is bounded and derived from the broadcast', () => {
  const { sim, desk } = make();
  advance(sim, desk, 180);
  const before = desk.audience.snapshot();
  assert.ok(before.confidence >= 0 && before.confidence <= 100);
  assert.ok(before.accuracy >= 52 && before.accuracy <= 55, `unexpected baseline accuracy ${before.accuracy}`);

  const story = sim.activeEventsSnapshot()[0];
  const feed = sim.feedList().find((entry) => entry.available && entry.subjectEventId === story.id);
  desk.cutToFeed(feed.id);
  advance(sim, desk, 60);

  const after = desk.audience.snapshot();
  assert.ok(after.completeness > 0, 'airing a story should raise completeness');
  assert.ok(after.history.length >= 5, 'audience history should sample every four seconds');
  const expected = after.accuracy * 0.34 + after.completeness * 0.28 + after.relevance * 0.24 + after.trust * 0.14;
  assert.ok(Math.abs(after.confidence - expected) < 12, 'confidence is not following its components');
  for (const value of [after.accuracy, after.completeness, after.relevance, after.trust]) {
    assert.ok(value >= 0 && value <= 100, 'audience metric out of range');
  }
});

test('airing a known false claim costs trust; a correction returns some', () => {
  const { sim, desk } = make();
  advance(sim, desk, 120);
  const claim = sim.events.flatMap((event) => event.claims).find((entry) => entry.truth === 'false');
  claim.status = 'refuted';
  const before = desk.audience.trust;
  desk.audience.applyAiredClaim(claim, { at: sim.t, itemId: 'test', kind: 'live', truth: claim.truth });
  const after = desk.audience.trust;
  assert.ok(after < before, `trust should fall, went ${before} -> ${after}`);
  desk.audience.applyCorrection(claim);
  assert.ok(desk.audience.trust > after, 'correction should claw back trust');
  assert.equal(desk.audience.corrections, 1);
});

test('frame-scoped queries are reused within a tick and cleared on the next', () => {
  const { sim } = make();
  const feeds = sim.feedList();
  assert.equal(sim.feedList(), feeds, 'feedList rebuilt inside one tick');
  const active = sim.activeEvents();
  assert.equal(sim.activeEvents(), active, 'activeEvents rebuilt inside one tick');
  const plaza = sim.venueActivity('plaza');
  assert.equal(sim.venueActivity('plaza'), plaza, 'venueActivity rebuilt inside one tick');
  sim.update(0.5);
  assert.notEqual(sim.feedList(), feeds, 'feedList survived a simulation tick');
  assert.notEqual(sim.venueActivity('plaza'), plaza, 'venueActivity survived a simulation tick');
});

/* ------------------------------------------------------------------------ */
/* full session                                                            */
/* ------------------------------------------------------------------------ */

test('a twenty-minute session ends with the city still independent', () => {
  const { sim, desk } = make();
  const control = make().sim;
  advance(sim, desk, SESSION.duration + 5);
  assert.equal(sim.ended, true);
  assert.equal(sim.t, SESSION.duration);
  assert.equal(sim.clockLabel, '04:32:00');
  assert.deepEqual(skeleton(sim), skeleton(control));
  const summary = sim.summary();
  assert.equal(summary.events.length, 24);
  assert.equal(summary.families.length, 12);
  assert.ok(summary.families.every((family) => family.events === 2));
  assert.ok(summary.reporters.length === 6);
  assert.ok(summary.feeds === 26);
  assert.ok(summary.concurrentPeak >= 3, 'signature concurrency was never observed');
  assert.ok(desk.summary().coverage.length === 24);
});


/* ------------------------------------------------------------------------ */
/* crew routing, dispatch economics and desk accounting                    */
/* ------------------------------------------------------------------------ */

test('a crew reassigned from a scene keeps its route instead of snapping home', () => {
  const { sim } = make();
  const agent = sim.reporters.get('raman');
  sim.dispatchReporter('raman', 'plaza');
  for (let i = 0; i < 400 && agent.state !== 'scene'; i += 1) sim.update(0.5);
  assert.equal(agent.state, 'scene');
  const fromX = agent.x;
  const fromZ = agent.z;
  const result = sim.dispatchReporter('raman', 'arena');
  assert.equal(result.ok, true);
  sim.update(0.1);
  assert.equal(agent.state, 'enroute');
  const moved = Math.hypot(agent.x - fromX, agent.z - fromZ);
  assert.ok(moved < 25, `crew teleported ${moved.toFixed(1)}m in one tick`);
  const toBase = Math.hypot(agent.x - 0, agent.z - 470);
  assert.ok(toBase > 150, `crew jumped back to Broadcast House (${toBase.toFixed(1)}m away)`);
});

test('recalling a crew mid-journey takes real time and keeps them on the map', () => {
  const { sim } = make();
  const agent = sim.reporters.get('raman');
  sim.dispatchReporter('raman', 'plaza');
  for (let i = 0; i < 6; i += 1) sim.update(0.5);
  const fromX = agent.x;
  const fromZ = agent.z;
  const recalled = sim.recallReporter('raman');
  assert.equal(recalled.ok, true);
  assert.ok(recalled.eta > 5, `recall ETA was ${recalled.eta}s`);
  sim.update(0.1);
  assert.equal(agent.state, 'returning');
  assert.ok(agent.remaining(sim.t) > 0, 'crew arrived home instantly');
  assert.ok(Math.hypot(agent.x - fromX, agent.z - fromZ) < 25, 'crew teleported on recall');
});

test('dispatch cost follows the speed-adjusted ETA', () => {
  const { sim } = make();
  const slow = sim.reporters.get('okafor');
  const fast = sim.reporters.get('raman');
  const slowCost = sim.dispatchCost('okafor', 'arena');
  const fastCost = sim.dispatchCost('raman', 'arena');
  assert.ok(slowCost >= fastCost, `slow crew quoted ${slowCost}, fast ${fastCost}`);
  assert.equal(slowCost, 4 + Math.round(slow.etaTo('arena', sim.t) / 10));
  assert.equal(fastCost, 4 + Math.round(fast.etaTo('arena', sim.t) / 10));
});

test('bestFor ranks the strongest crew first', () => {
  const { sim } = make();
  const event = sim.events.find((entry) => entry.placeId === 'plaza');
  const scores = sim.reporters.agents
    .map((agent) => ({ short: agent.short, score: sim.reporters.score(agent, 'plaza', event) }))
    .sort((a, b) => b.score - a.score);
  assert.equal(sim.reporters.bestFor('plaza', event).short, scores[0].short);
});

test('a full rundown cannot charge for or create an unqueued package', () => {
  const { sim, desk } = make();
  const event = sim.events[0];
  sim.recorder.clips.push({
    id: 'clip-test',
    eventId: event.id,
    placeId: event.placeId,
    phase: event.stages[0].phase,
    reporterId: null,
    reporterName: null,
    caption: 'Test clip',
    clockLabel: '04:12:00',
    frames: [],
    quality: 0.8,
  });
  for (let i = 0; i < 10; i += 1) desk.queueStudio();
  const before = sim.resources;
  const result = desk.craftPackage({ clipIds: ['clip-test'], claimIds: [] });
  assert.equal(result.ok, false);
  assert.equal(sim.resources, before, 'ops were spent on a package that never queued');
  assert.equal(desk.packages.length, 0, 'orphan package was recorded');
});

test('package editing cannot be bought with an empty budget', () => {
  const { sim, desk } = make();
  const event = sim.events[0];
  sim.recorder.clips.push({
    id: 'clip-free',
    eventId: event.id,
    placeId: event.placeId,
    phase: event.stages[0].phase,
    reporterId: null,
    reporterName: null,
    caption: 'Test clip',
    clockLabel: '04:12:00',
    frames: [],
    quality: 0.8,
  });
  sim.resources = 0;
  const result = desk.craftPackage({ clipIds: ['clip-free'], claimIds: [] });
  assert.equal(result.ok, false);
  assert.equal(desk.packages.length, 0);
});

test('a correction while off air actually cuts to air', () => {
  const { sim, desk } = make();
  const feed = sim.feedList().find((entry) => entry.available && entry.subjectEventId);
  assert.ok(feed, 'no live feed at the cold open');
  const claim = sim.eventById(feed.subjectEventId).claims[0];
  claim.status = 'refuted';
  const cut = desk.cutToFeed(feed.id, { claimIds: [claim.id] });
  assert.equal(cut.ok, true);
  desk.offAir();
  assert.equal(desk.onAir, false);
  const correction = desk.issueCorrection(claim.id);
  assert.equal(correction.ok, true);
  assert.equal(desk.onAir, true, 'correction was queued instead of aired');
  assert.equal(desk.compositor.current.kind, 'correction');
});

test('verification history never forgets a working request', () => {
  const { sim } = make();
  const verification = sim.verification;
  verification.requests = [];
  for (let i = 0; i < 90; i += 1) {
    verification.requests.push({
      id: `old-${i}`,
      status: 'complete',
      resolveAt: -100,
      startedAt: -100,
      duration: 1,
    });
  }
  const running = {
    id: 'running', status: 'running', resolveAt: 1e9, startedAt: 0, duration: 10,
  };
  const queued = {
    id: 'queued', status: 'queued', resolveAt: null, startedAt: null, duration: 10,
  };
  verification.requests.push(running, queued);
  verification.update(0);
  assert.ok(verification.requests.includes(running), 'running request was pruned');
  assert.ok(verification.requests.includes(queued), 'queued request was pruned');
  assert.ok(verification.requests.length <= 82, 'history was not bounded');
});

test('a clip frame can receive its JPEG after the simulation tick', () => {
  const { sim } = make();
  const slots = [];
  sim.attachFrameProvider(() => {
    const slot = { image: null, resolve: null };
    slots.push(slot);
    return slot;
  });
  const feed = sim.feedList().find((entry) => entry.available && entry.subjectEventId);
  const event = sim.eventById(feed.subjectEventId);
  const clip = sim.recorder.startClip(feed, event, sim.t);
  assert.equal(clip.id, 'clip-1', 'clip ids should be one-based');
  assert.equal(clip.frames.length, 1);
  assert.equal(clip.frames[0].image, null, 'frame invented an image before encoding');
  assert.equal(clip.frames[0].pending, true, 'frame should be pending');
  assert.equal(typeof slots[0].resolve, 'function', 'slot has no resolver');
  slots[0].resolve('data:image/jpeg;base64,AAAA');
  assert.equal(clip.frames[0].image, 'data:image/jpeg;base64,AAAA');
  assert.equal(clip.frames[0].pending, false);
  assert.equal(clip.thumb, 'data:image/jpeg;base64,AAAA');
});

test('a lost signal records the feed that was lost', () => {
  const { sim, desk } = make();
  const feed = sim.feedList().find((entry) => entry.available);
  assert.ok(feed, 'no available feed');
  const cut = desk.cutToFeed(feed.id);
  assert.equal(cut.ok, true);
  const original = sim.feedById.bind(sim);
  sim.feedById = (id) => (id === feed.id ? null : original(id));
  sim.update(0.5);
  desk.update(0.5);
  const lost = desk.compositor.cuts.filter((entry) => entry.reason === 'signal-lost').at(-1);
  assert.ok(lost, 'signal loss was not recorded');
  assert.equal(lost.feedId, feed.id, 'lost feed id was dropped');
  desk.offAir();
});

test('cutting with a different claim set does not mutate the stored package', () => {
  const { sim, desk } = make();
  const pkg = {
    id: 'pkg-test',
    clipIds: ['clip-fake'],
    eventId: null,
    eventIds: [],
    claimIds: ['original'],
    title: 'Test package',
    clips: [],
    clockLabel: '04:00:00',
    duration: 20,
  };
  const result = desk.cutToPackage(pkg, { claimIds: ['replacement'] });
  assert.equal(result.ok, true);
  assert.deepEqual(pkg.claimIds, ['original'], 'stored package was mutated');
  desk.offAir();
});

test('disposing the desk releases every queued clip hold', () => {
  const { sim, desk } = make();
  sim.recorder.pin(['clip-hold']);
  desk.rundown.push({
    id: 'seg-test', kind: 'package', clipIds: ['clip-hold'], clipsReleased: false,
  });
  desk.dispose();
  assert.equal(sim.recorder.pinned.has('clip-hold'), false, 'clip hold leaked');
});

test('verification request ids start at v1', () => {
  const { sim } = make();
  const claim = sim.events[0].claims[0];
  const source = SOURCES.find((entry) => !entry.requiresScene) ?? SOURCES[0];
  const result = sim.requestVerification(claim.id, source.id);
  assert.equal(result.ok, true, result.reason);
  assert.equal(result.request.id, 'v1');
});

test('an exhausted crew recovers before walking home', () => {
  const { sim } = make();
  const agent = sim.reporters.get('raman');
  agent.state = 'scene';
  agent.placeId = 'plaza';
  agent.energy = 10;
  sim.update(0.1);
  assert.equal(agent.state, 'exhausted');
  assert.equal(sim.dispatchReporter('raman', 'arena').ok, false, 'exhausted crew accepted a dispatch');
  for (let i = 0; i < 200 && agent.state === 'exhausted'; i += 1) sim.update(0.5);
  assert.equal(agent.state, 'returning', 'crew never recovered');
});

test('a failed uplink falls back and then resumes the rundown', () => {
  const { sim, desk } = make();
  const feed = sim.feedList().find((entry) => entry.available);
  assert.equal(desk.cutToFeed(feed.id).ok, true);
  desk.queueStudio({ title: 'Backup studio' });
  sim.resources = 0;
  for (let i = 0; i < 8; i += 1) { sim.update(0.5); desk.update(0.5); }
  const fallback = desk.compositor.current;
  assert.ok(fallback, 'no fallback segment');
  assert.equal(fallback.kind, 'studio');
  const fallbackId = fallback.id;
  for (let i = 0; i < 120 && desk.compositor.current?.id === fallbackId; i += 1) {
    sim.resources = Math.max(sim.resources, 1);
    sim.update(0.5);
    desk.update(0.5);
  }
  assert.notEqual(desk.compositor.current?.id, fallbackId, 'rundown stalled after the uplink failure');
});

test('clip holds are reference counted and released', () => {
  const { sim } = make();
  const recorder = sim.recorder;
  recorder.pin(['clip-a', 'clip-b']);
  recorder.pin(['clip-a']);
  assert.equal(recorder.pinned.has('clip-a'), true);
  recorder.release(['clip-a']);
  assert.equal(recorder.pinned.has('clip-a'), true, 'shared hold was released too early');
  recorder.release(['clip-a', 'clip-b']);
  assert.equal(recorder.pinned.has('clip-a'), false);
  assert.equal(recorder.pinned.has('clip-b'), false);
});
