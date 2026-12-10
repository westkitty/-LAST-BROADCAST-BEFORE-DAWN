/**
 * Structured witness interviews.
 *
 * An interview is a small state machine: three rounds, each with three
 * question options drawn from a fixed bank. Answers are generated from the
 * event template, the witness persona, and the claims that exist in the world.
 * A witness never invents a fact: every claim that surfaces is one of the
 * event's structured claims, so verification remains meaningful.
 */
import { streamFor } from '../core/rng.js';
import { clamp } from '../core/util.js';

export const PERSONAS = {
  fan: {
    labels: ['Halcyon supporter', 'Season-ticket holder', 'Away supporter'],
    voice: [
      'I have been coming to this ground since I was six.',
      'Nineteen years. Nineteen years of this.',
      'We do not get nights like this, not here.',
    ],
    temper: 'elated',
    reliability: [0.55, 0.85],
    colour: '#7ee0a8',
  },
  steward: {
    labels: ['Match steward', 'Safety steward', 'Turnstile supervisor'],
    voice: [
      'I was on the west concourse when it started.',
      'We train for this, but not for that many people at once.',
      'My job is to keep the stairs clear. Tonight that was not possible.',
    ],
    temper: 'measured',
    reliability: [0.7, 0.95],
    colour: '#9fd7bd',
  },
  commuter: {
    labels: ['Night-shift commuter', 'Bus passenger', 'Rail passenger'],
    voice: [
      'I was trying to get home. That is all.',
      'I have done this journey for eleven years.',
      'Nobody told us anything for twenty minutes.',
    ],
    temper: 'tired',
    reliability: [0.5, 0.8],
    colour: '#8fd0ff',
  },
  driver: {
    labels: ['Tram driver', 'Bus driver', 'Ferry deckhand'],
    voice: [
      'I had a full load behind me. You do not move until you are told.',
      'The radio went to static and stayed there.',
      'I have seen busy nights. This was different.',
    ],
    temper: 'clipped',
    reliability: [0.7, 0.92],
    colour: '#a8c7ef',
  },
  organiser: {
    labels: ['Event organiser', 'Union steward', 'Community coordinator'],
    voice: [
      'We planned this for four months.',
      'The permits were in place. Everything was in place.',
      'I would rather be quoted accurately than quoted kindly.',
    ],
    temper: 'careful',
    reliability: [0.65, 0.9],
    colour: '#ffc46b',
  },
  vendor: {
    labels: ['Market trader', 'Stallholder', 'Fishmonger'],
    voice: [
      'I have had this stall for twenty-two years.',
      'Look at the boards. Then ask me again.',
      'We open at two. There was nothing to open with.',
    ],
    temper: 'wry',
    reliability: [0.55, 0.85],
    colour: '#ff9f7a',
  },
  worker: {
    labels: ['Yard worker', 'Dockworker', 'Shift electrician'],
    voice: [
      'I was on the late shift.',
      'You hear the alarm and you go to the muster point. That is the rule.',
      'Half the yard was already out by the gate.',
    ],
    temper: 'blunt',
    reliability: [0.6, 0.9],
    colour: '#ff9d5c',
  },
  resident: {
    labels: ['Promenade resident', 'Local tenant', 'Neighbour'],
    voice: [
      'I live on the third floor, right above it.',
      'I was awake. I am always awake at this hour.',
      'You can hear the river from my window when it is quiet.',
    ],
    temper: 'open',
    reliability: [0.45, 0.8],
    colour: '#b6e8a4',
  },
  paramedic: {
    labels: ['Paramedic', 'Emergency nurse', 'Ambulance dispatcher'],
    voice: [
      'We had three units on the go.',
      'The bay was stacked. That is the technical term.',
      'I cannot discuss patients. I can tell you what I saw.',
    ],
    temper: 'guarded',
    reliability: [0.75, 0.95],
    colour: '#ff8f8f',
  },
  officer: {
    labels: ['Port police officer', 'Duty sergeant', 'Scene commander'],
    voice: [
      'The gate is closed for a reason.',
      'We will confirm what we can confirm.',
      'I would ask people not to speculate.',
    ],
    temper: 'formal',
    reliability: [0.7, 0.92],
    colour: '#9fb1c8',
  },
  student: {
    labels: ['Tideway student', 'Research assistant', 'Sixth-former'],
    voice: [
      'We were on the roof for the whole flight.',
      'The data is not processed yet, but the flight path is logged.',
      'It was louder than you would think.',
    ],
    temper: 'bright',
    reliability: [0.5, 0.8],
    colour: '#ffb3d9',
  },
  scientist: {
    labels: ['Coastal researcher', 'University oceanographer', 'Field technician'],
    voice: [
      'We have thirty years of readings on that wall.',
      'I would not call it unprecedented. I would call it a record.',
      'The instrument does not care what we expect.',
    ],
    temper: 'precise',
    reliability: [0.75, 0.95],
    colour: '#7fe6ea',
  },
  runner: {
    labels: ['Marathon runner', 'Club athlete', 'Race marshal'],
    voice: [
      'The bridge is the whole race. Everything before it is admin.',
      'I ran through the market at three in the morning and people were out',
      'My legs are done. Ask me anything.',
    ],
    temper: 'breathless',
    reliability: [0.5, 0.8],
    colour: '#c3a8ff',
  },
};

const QUESTION_BANK = {
  what: { label: 'What did you see happen?', kind: 'observe', hint: 'Open account' },
  when: { label: 'When did you first realise something was wrong?', kind: 'timeline', hint: 'Timeline' },
  who: { label: 'Who is in charge on the ground?', kind: 'authority', hint: 'Authority' },
  hurt: { label: 'Is anyone hurt?', kind: 'harm', hint: 'Harm' },
  count: { label: 'How many people are here?', kind: 'numbers', hint: 'Numbers' },
  official: { label: 'What are officials telling you?', kind: 'official', hint: 'Official line' },
  why: { label: 'What do people think caused this?', kind: 'cause', hint: 'Cause' },
  next: { label: 'What happens next?', kind: 'outlook', hint: 'Outlook' },
  feel: { label: 'What is the mood like out there?', kind: 'colour', hint: 'Colour' },
  account: { label: 'Say that again, slower, for our viewers.', kind: 'press', hint: 'Press for detail' },
};

const OPENERS = {
  what: [
    (ctx) => `${ctx.hook}.`,
    (ctx) => `${ctx.persona.voice[0]} ${capitalise(ctx.hook)}.`,
    (ctx) => `${ctx.persona.voice[1]} ${capitalise(ctx.hook)}.`,
  ],
  when: [
    (ctx) => `It was about ${ctx.clockWord}. ${capitalise(ctx.persona.voice[2])}.`,
    () => 'Three minutes, maybe four, before anyone official said anything.',
    (ctx) => `The first I knew was when ${ctx.smallHook}.`,
  ],
  who: [
    (ctx) => ctx.event.family === 'emergency'
      ? 'The fire crews are running it. Everyone else is keeping out of their way.'
      : 'A duty manager, I think. Nobody has introduced themselves.',
    () => 'There are people with radios, but they are not talking to us.',
    () => 'Whoever it is, they are not telling the public.',
  ],
  hurt: [
    () => 'I saw one person sitting down with a blanket. That is all I know.',
    () => 'There are ambulances, but they are not moving fast. That is usually good.',
    (ctx) => ctx.claim('harm') ? null : 'I do not know. I am not going to guess about that.',
  ],
  count: [
    (ctx) => `The whole ${ctx.event.family === 'gathering' ? 'square' : 'street'} is full. Hundreds, easy.`,
    () => 'More than I have ever seen here. I could not put a number on it.',
    (ctx) => ctx.claim('numbers') ? null : 'A few hundred. Maybe more. It is hard to tell from the ground.',
  ],
  official: [
    () => 'They are saying the situation is contained and asking people to stay back.',
    () => 'Nothing yet. We are waiting for a statement like everyone else.',
    (ctx) => ctx.claim('official') ? null : 'I have not heard anything official at all.',
  ],
  why: [
    (ctx) => `People are saying ${ctx.rumour}. I do not know if that is true.`,
    () => 'There are three different stories going round. None of them match.',
    () => 'You would have to ask the people in charge. I am not qualified.',
  ],
  next: [
    () => 'They will reopen when they reopen. That is how this works.',
    () => 'I imagine we will all be here until the sun comes up.',
    () => 'Somebody will have to explain it in the morning.',
  ],
  feel: [
    (ctx) => `${ctx.persona.temper === 'elated' ? 'Joyful' : 'Tense'}. Very ${ctx.persona.temper === 'elated' ? 'joyful' : 'tense'}.`,
    () => 'Quiet, mostly. People are talking in small groups.',
    () => 'You can feel everyone deciding whether to stay or go.',
  ],
  account: [
    (ctx) => `I will say it exactly the way I said it. ${capitalise(ctx.hook)}.`,
    () => 'That is all I have got. I am not adding anything.',
  ],
};

function capitalise(text) {
  if (!text) return '';
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function clockWord(rng) {
  return rng.pick(['two', 'three', 'four', 'half past three', 'a quarter to four']);
}

function claimFraming(rng, persona) {
  return rng.pick([
    `One thing I am sure of: "${'{claim}'}"`,
    `What I heard was: "${'{claim}'}"`,
    `They are saying "${'{claim}'}" and I have no reason to doubt it.`,
    `${persona.temper === 'formal' ? 'The line I have been given is' : 'This is what I was told'}: "${'{claim}'}"`,
  ]);
}

export class Interview {
  constructor({ sim, witness, reporter }) {
    this.sim = sim;
    this.witness = witness;
    this.reporter = reporter;
    this.persona = PERSONAS[witness.archetype] ?? PERSONAS.resident;
    this.event = sim.eventById(witness.eventId);
    this.round = 0;
    this.maxRounds = 3;
    this.trust = clamp(witness.startingTrust ?? 0.62);
    this.pressure = 0;
    this.history = [];
    this.revealed = [];
    this.closed = false;
    this.rng = streamFor(sim.seed, 'interview', witness.id);
    this.clockWord = clockWord(this.rng);
    this.options = this.buildOptions();
  }

  buildOptions() {
    const rng = streamFor(this.sim.seed, 'options', this.witness.id, this.round);
    const bank =
      this.round === 0
        ? ['what', 'when', 'who', 'feel']
        : this.round === 1
          ? ['hurt', 'count', 'official', 'why']
          : ['next', 'account', 'feel', 'who'];
    const chosen = [];
    const primary = this.round === 0 ? 'what' : this.round === 1 ? rng.pick(['hurt', 'count', 'official']) : 'next';
    chosen.push(primary);
    for (const key of rng.shuffle(bank)) {
      if (chosen.length >= 3) break;
      if (!chosen.includes(key)) chosen.push(key);
    }
    return chosen.map((key) => ({ id: key, ...QUESTION_BANK[key] }));
  }

  claim(kind) {
    const claims = this.event?.claims ?? [];
    if (kind === 'harm') return claims.find((claim) => /hurt|injur|treated|casualt/i.test(claim.text));
    if (kind === 'numbers') return claims.find((claim) => /\d/.test(claim.text) && /thousand|hundred|people|runner|seat|worker|arrest/i.test(claim.text));
    if (kind === 'official') return claims.find((claim) => /council|police|official|authority|committee|rescue/i.test(claim.text));
    return null;
  }

  nextClaim() {
    const claims = this.event?.claims ?? [];
    const unrevealed = claims.filter((claim) => !this.revealed.some((entry) => entry.claimId === claim.id));
    if (!unrevealed.length) return null;
    // Witnesses lead with the claim that matches their role, then the rest.
    const rng = streamFor(this.sim.seed, 'claimpick', this.witness.id, this.revealed.length);
    return rng.pick(unrevealed);
  }

  makeContext() {
    const event = this.event;
    const hook = event?.hooks?.[this.witness.index % (event.hooks?.length || 1)] ?? 'it all happened very fast';
    return {
      hook,
      smallHook: hook.split(',')[0],
      persona: this.persona,
      event,
      clockWord: this.clockWord,
      rumour: event?.claims?.find((claim) => claim.truth === 'false')?.text?.replace(/\.$/, '').toLowerCase()
        ?? 'something about the wiring',
      claim: (kind) => this.claim(kind),
    };
  }

  ask(optionId) {
    if (this.closed) return null;
    const option = this.options.find((entry) => entry.id === optionId) ?? this.options[0];
    const rng = streamFor(this.sim.seed, 'answer', this.witness.id, this.round, optionId);
    const ctx = this.makeContext();
    const builders = OPENERS[option.id] ?? OPENERS.what;
    let text = builders[Math.floor(rng.next() * builders.length)](ctx);
    let claim = null;

    if (!text) {
      claim = this.claim(option.id === 'count' ? 'numbers' : option.id === 'hurt' ? 'harm' : 'official');
      text = claim ? `I will tell you what I know. "${claim.text}"` : 'I do not know anything about that.';
    }

    const wantsClaim =
      option.id !== 'feel' ||
      this.revealed.length === 0 ||
      rng.chance(0.35);
    if (wantsClaim && this.trust > 0.22) {
      const candidate = this.nextClaim();
      if (candidate && candidate.id !== claim?.id) {
        claim = candidate;
        const framing = claimFraming(rng, this.persona).replace('{claim}', candidate.text);
        text = `${text} ${framing}`;
      }
    }

    if (option.id === 'account') {
      this.pressure += 1;
      this.trust = clamp(this.trust - 0.12);
    } else if (option.kind === 'harm' || option.kind === 'numbers') {
      this.trust = clamp(this.trust - 0.02);
    } else {
      this.trust = clamp(this.trust + 0.06);
    }

    if (claim && !this.revealed.some((entry) => entry.claimId === claim.id)) {
      this.revealed.push({
        claimId: claim.id,
        text: claim.text,
        truth: claim.truth,
        round: this.round,
        question: option.label,
      });
      this.sim.noteClaimHeard(claim.id, `Witness: ${this.witness.name}`, this.reporter?.name);
    }

    const entry = {
      question: option.label,
      answer: text,
      claimId: claim?.id ?? null,
      trust: this.trust,
      round: this.round,
    };
    this.history.push(entry);
    this.round += 1;
    if (this.round >= this.maxRounds || this.trust <= 0.18 || this.pressure >= 3) {
      this.closed = true;
    }
    this.options = this.buildOptions();
    return {
      ...entry,
      options: this.options,
      closed: this.closed,
      soundbite: claim ? claim.text : text,
      rapport: this.trust,
    };
  }

  wrap() {
    this.closed = true;
    return {
      witness: this.witness,
      transcript: this.history,
      rapport: this.trust,
      claims: this.revealed,
      soundbite: this.revealed.at(-1)?.text ?? this.history.at(-1)?.answer ?? null,
    };
  }
}

export function describePersona(archetype) {
  const persona = PERSONAS[archetype] ?? PERSONAS.resident;
  return {
    label: persona.labels[0],
    colour: persona.colour,
    temper: persona.temper,
  };
}
