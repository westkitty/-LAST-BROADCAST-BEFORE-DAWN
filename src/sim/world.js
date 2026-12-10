/**
 * The Meridian Quay district of Calder Bay.
 *
 * Coordinates are metres in the renderer's world space. +x is east, +z is
 * south, +y is up. The newsroom sits on the south bank, raised, looking north
 * across the Lantern River into the district.
 */

export const SESSION = Object.freeze({
  duration: 1200, // twenty minutes of real time
  startClock: 4 * 3600 + 12 * 60, // 04:12:00
  endClock: 4 * 3600 + 32 * 60, // 04:32:00, sunrise
  name: 'Meridian Quay',
  city: 'Calder Bay',
  station: 'KBX 9',
  signatureAt: 240, // 04:16
});

export const NEWSROOM = Object.freeze({
  id: 'broadcast',
  name: 'Broadcast House',
  x: 0,
  y: 52,
  z: 470,
  width: 38,
  depth: 20,
  height: 11,
  studioCamera: { position: [3.4, 1, 8.4], target: [0.4, 1.6, 1.2], fov: 42 },
});

/**
 * kind drives both architecture and the kinds of stories that can happen.
 * cam is a fixed observation post used by the live-feed rig.
 */
export const VENUES = [
  {
    id: 'arena',
    name: 'Halcyon Arena',
    short: 'HALCYON ARENA',
    kind: 'arena',
    x: -170, z: -80, radius: 78,
    accent: '#7ee0a8',
    district: 'north-west',
    blurb: 'A 21,000-seat bowl that has not hosted a cup final in nineteen years.',
    cam: { position: [-108, 34, -6], target: [-170, 10, -80], fov: 46 },
  },
  {
    id: 'plaza',
    name: 'Meridian Plaza',
    short: 'MERIDIAN PLAZA',
    kind: 'plaza',
    x: 30, z: 20, radius: 62,
    accent: '#ffc46b',
    district: 'centre',
    blurb: 'The civic square. Fountain, obelisk, and a permanent stage for gatherings.',
    cam: { position: [72, 22, 74], target: [30, 6, 20], fov: 50 },
  },
  {
    id: 'central',
    name: 'Calder Central',
    short: 'CALDER CENTRAL',
    kind: 'station',
    x: 200, z: -30, radius: 64,
    accent: '#8fd0ff',
    district: 'east',
    blurb: 'The metro interchange. Four platforms, one signal cabin, no spare capacity.',
    cam: { position: [248, 24, 34], target: [198, 6, -32], fov: 48 },
  },
  {
    id: 'market',
    name: 'Vessel Row Market',
    short: 'VESSEL ROW',
    kind: 'market',
    x: 10, z: 170, radius: 54,
    accent: '#ff9f7a',
    district: 'centre-south',
    blurb: 'Covered fish market and night stalls, open until the trams stop.',
    cam: { position: [62, 16, 214], target: [6, 5, 168], fov: 52 },
  },
  {
    id: 'kestrel',
    name: 'Kestrel Tower',
    short: 'KESTREL TOWER',
    kind: 'tower',
    x: -60, z: -210, radius: 34,
    accent: '#9fb4ff',
    district: 'north',
    blurb: 'Insurance and shipping headquarters. Sixty-one floors of glass and rumour.',
    cam: { position: [-104, 42, -150], target: [-62, 76, -212], fov: 44 },
  },
  {
    id: 'hospital',
    name: 'St. Alder Hospital',
    short: 'ST. ALDER',
    kind: 'hospital',
    x: -285, z: 140, radius: 46,
    accent: '#ff8f8f',
    district: 'west',
    blurb: 'The district trauma centre. Ambulance bay on the north side.',
    cam: { position: [-232, 20, 186], target: [-286, 8, 138], fov: 50 },
  },
  {
    id: 'promenade',
    name: 'Quayside Promenade',
    short: 'THE PROMENADE',
    kind: 'promenade',
    x: 120, z: 300, radius: 80,
    accent: '#7fe6ea',
    district: 'riverfront',
    blurb: 'The river walk: lantern posts, benches, and the best view of the bridge.',
    cam: { position: [52, 12, 258], target: [124, 4, 302], fov: 56 },
  },
  {
    id: 'bridge',
    name: 'Lantern Bridge',
    short: 'LANTERN BRIDGE',
    kind: 'bridge',
    x: 330, z: 360, radius: 58,
    accent: '#f0d48a',
    district: 'east-river',
    blurb: 'The old suspension span. Two lanes, two tram tracks, and no redundancy.',
    cam: { position: [372, 18, 300], target: [328, 8, 362], fov: 52 },
  },
  {
    id: 'depot',
    name: 'Northgate Depot',
    short: 'NORTHGATE DEPOT',
    kind: 'depot',
    x: -150, z: -330, radius: 62,
    accent: '#c3a8ff',
    district: 'north',
    blurb: 'Tram sheds and the bus yard. The city wakes up here and nowhere else.',
    cam: { position: [-96, 20, -278], target: [-150, 6, -330], fov: 54 },
  },
  {
    id: 'aurora',
    name: 'Aurora Hall',
    short: 'AURORA HALL',
    kind: 'culture',
    x: 120, z: -190, radius: 40,
    accent: '#ffb3d9',
    district: 'north-east',
    blurb: 'Art-deco concert hall. Marquee lights, velvet, a stubborn pipe organ.',
    cam: { position: [166, 18, -140], target: [120, 8, -190], fov: 50 },
  },
  {
    id: 'foundry',
    name: 'Foundry Yards',
    short: 'FOUNDRY YARDS',
    kind: 'industry',
    x: -330, z: -120, radius: 70,
    accent: '#ff9d5c',
    district: 'west',
    blurb: 'Scrap yards, two gantry cranes, a chimney that never quite stops.',
    cam: { position: [-278, 24, -64], target: [-332, 8, -120], fov: 50 },
  },
  {
    id: 'school',
    name: 'Tideway School',
    short: 'TIDEWAY SCHOOL',
    kind: 'school',
    x: 250, z: -250, radius: 40,
    accent: '#b6e8a4',
    district: 'north-east',
    blurb: 'Comprehensive school and the district science annex.',
    cam: { position: [292, 16, -206], target: [250, 6, -250], fov: 52 },
  },
  {
    id: 'pier',
    name: 'Pier Nine Terminal',
    short: 'PIER NINE',
    kind: 'pier',
    x: 300, z: 326, radius: 54,
    accent: '#8fd9c8',
    district: 'riverfront',
    blurb: 'Ferry terminal. Two berths, one landing stage, a lot of weather.',
    cam: { position: [348, 14, 276], target: [300, 4, 330], fov: 52 },
  },
  {
    id: 'harborgate',
    name: 'Harbor Gate',
    short: 'HARBOR GATE',
    kind: 'checkpoint',
    x: 392, z: 300, radius: 34,
    accent: '#9fb1c8',
    district: 'east-river',
    blurb: 'Port police post and freight checkpoint. One gate up, one gate down.',
    cam: { position: [424, 16, 256], target: [392, 5, 300], fov: 50 },
  },
  {
    id: 'relay',
    name: 'Relay Tower',
    short: 'RELAY TOWER',
    kind: 'relay',
    x: -420, z: 30, radius: 30,
    accent: '#ffd166',
    district: 'west',
    blurb: 'The district mast. Carries every broadcast and emergency band in the quay.',
    cam: { position: [-378, 30, 82], target: [-420, 40, 28], fov: 46 },
  },
  {
    id: 'broadcast',
    name: 'Broadcast House',
    short: 'BROADCAST HOUSE',
    kind: 'newsroom',
    x: NEWSROOM.x, z: NEWSROOM.z, radius: 26,
    accent: '#ffb347',
    district: 'south bank',
    blurb: 'Our building. Independent since 1974, which is both a boast and a warning.',
    cam: { position: [-46, 30, 520], target: [0, 56, 468], fov: 44 },
  },
];

export const VENUE_BY_ID = new Map(VENUES.map((venue) => [venue.id, venue]));

/** Additional fixed camera posts for venues that merit a second angle. */
const EXTRA_CAMERAS = [
  {
    id: 'cam-arena-pitch',
    label: 'ARENA · PITCH',
    placeId: 'arena',
    quality: 0.92,
    position: [-170, 16, -40],
    target: [-170, 8, -86],
    fov: 54,
    handheld: 0,
    note: 'Fixed camera, west touchline',
  },
  {
    id: 'cam-plaza-fountain',
    label: 'PLAZA · FOUNTAIN',
    placeId: 'plaza',
    quality: 0.88,
    position: [18, 9, 46],
    target: [32, 5, 18],
    fov: 58,
    handheld: 0,
    note: 'Fixed camera, south steps',
  },
  {
    id: 'cam-bridge-deck',
    label: 'BRIDGE · DECK',
    placeId: 'bridge',
    quality: 0.8,
    position: [318, 12, 392],
    target: [332, 7, 352],
    fov: 60,
    handheld: 0,
    note: 'Traffic camera, deck level',
  },
  {
    id: 'cam-promenade-east',
    label: 'PROMENADE · EAST',
    placeId: 'promenade',
    quality: 0.83,
    position: [190, 9, 330],
    target: [110, 4, 292],
    fov: 58,
    handheld: 0,
    note: 'River walk camera, east rail',
  },
];

/** One fixed city camera per venue, plus the additional angles above. */
export const CITY_CAMERAS = [
  ...VENUES.map((venue) => ({
    id: `cam-${venue.id}`,
    label: `${venue.short} · FIXED`,
    placeId: venue.id,
    quality: venue.id === 'arena' || venue.id === 'plaza' ? 0.86 : 0.74,
    position: venue.cam.position.slice(),
    target: venue.cam.target.slice(),
    fov: venue.cam.fov,
    handheld: 0,
    note: `Fixed camera at ${venue.name}`,
  })),
  ...EXTRA_CAMERAS,
];

export const CAMERA_BY_ID = new Map(CITY_CAMERAS.map((camera) => [camera.id, camera]));

export const REPORTER_BASE = {
  placeId: 'broadcast',
  x: NEWSROOM.x + 8,
  z: NEWSROOM.z - 4,
  y: NEWSROOM.y,
};

/**
 * Street network used for travel times. Every venue links to its three
 * nearest neighbours; the newsroom links to the riverfront. Travel is a
 * shortest-path over those links with a road factor, so a dispatch across
 * the district takes noticeably longer than a hop next door.
 */
const ROAD_SPEED = 34; // metres per second of sim time at full speed
const ROAD_FACTOR = 1.28;

function buildGraph() {
  const nodes = new Map(VENUES.map((venue) => [venue.id, []]));
  const link = (a, b) => {
    const va = VENUE_BY_ID.get(a);
    const vb = VENUE_BY_ID.get(b);
    if (!va || !vb) return;
    const seconds = (Math.hypot(va.x - vb.x, va.z - vb.z) / ROAD_SPEED) * ROAD_FACTOR;
    nodes.get(a).push({ to: b, seconds });
    nodes.get(b).push({ to: a, seconds });
  };
  for (const venue of VENUES) {
    const nearest = VENUES.filter((other) => other.id !== venue.id)
      .map((other) => ({ id: other.id, d: Math.hypot(other.x - venue.x, other.z - venue.z) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, 3);
    for (const entry of nearest) link(venue.id, entry.id);
  }
  // Explicit arterials keep the geography legible.
  link('broadcast', 'promenade');
  link('broadcast', 'bridge');
  link('promenade', 'plaza');
  link('promenade', 'market');
  link('pier', 'bridge');
  link('pier', 'promenade');
  link('harborgate', 'pier');
  link('central', 'bridge');
  link('central', 'market');
  link('plaza', 'market');
  link('plaza', 'arena');
  link('arena', 'kestrel');
  link('kestrel', 'depot');
  link('foundry', 'hospital');
  link('foundry', 'relay');
  link('relay', 'hospital');
  link('depot', 'kestrel');
  link('aurora', 'central');
  link('school', 'aurora');
  link('hospital', 'promenade');
  return nodes;
}

export const STREET_GRAPH = buildGraph();

export function travelSeconds(fromId, toId) {
  if (fromId === toId) return 0;
  const start = STREET_GRAPH.get(fromId);
  if (!start || !STREET_GRAPH.has(toId)) return null;
  const distances = new Map(VENUES.map((venue) => [venue.id, Infinity]));
  const visited = new Set();
  distances.set(fromId, 12); // crew call + vehicle pull-out
  while (visited.size < VENUES.length) {
    let current = null;
    let best = Infinity;
    for (const [id, seconds] of distances) {
      if (!visited.has(id) && seconds < best) {
        best = seconds;
        current = id;
      }
    }
    if (current === null) break;
    visited.add(current);
    if (current === toId) break;
    for (const edge of STREET_GRAPH.get(current) ?? []) {
      const candidate = best + edge.seconds;
      if (candidate < (distances.get(edge.to) ?? Infinity)) {
        distances.set(edge.to, candidate);
      }
    }
  }
  const value = distances.get(toId);
  return Number.isFinite(value) ? Math.max(8, Math.min(95, Math.round(value))) : null;
}

/** Voyage in the opposite direction has the same cost. */
export function assertGraphSymmetry() {
  for (const venue of VENUES) {
    for (const other of VENUES) {
      const a = travelSeconds(venue.id, other.id);
      const b = travelSeconds(other.id, venue.id);
      if (a !== b) return false;
    }
  }
  return true;
}

export function venuePosition(placeId) {
  const venue = VENUE_BY_ID.get(placeId);
  return venue ? { x: venue.x, z: venue.z } : null;
}

export function venueLabel(placeId) {
  return VENUE_BY_ID.get(placeId)?.name ?? 'Unknown location';
}

/** Anchor points for the renderer's street-level walk-ins. */
export function venueApproach(placeId) {
  const venue = VENUE_BY_ID.get(placeId);
  if (!venue) return null;
  const angle = Math.atan2(venue.z, venue.x) + 0.6;
  return {
    x: venue.x + Math.cos(angle) * (venue.radius * 0.55),
    z: venue.z + Math.sin(angle) * (venue.radius * 0.55),
    angle,
  };
}
