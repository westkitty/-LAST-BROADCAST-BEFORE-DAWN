/**
 * Event families and template copy.
 *
 * Each family recurs through a session. Templates describe ground truth: the
 * stages a story passes through on its own clock and the claims that exist in
 * the world. Claims carry a truth value that never changes when the player
 * reports, verifies or ignores them. Everything is pre-written; no external
 * model or service is involved.
 */

export const FAMILIES = [
  {
    id: 'sport',
    label: 'Sport',
    color: '#7ee0a8',
    icon: '▲',
    interest: 0.96,
    beat: 'sport',
    templates: [
      {
        id: 'cup-final',
        titles: [
          'Halcyon Halos win the Meridian Cup',
          'Meridian Cup settled after extra time',
          'Halos end nineteen years of waiting',
        ],
        short: 'the cup final',
        importance: 0.94,
        interest: 0.97,
        duration: 320,
        places: ['arena'],
        stages: [
          { at: 0, phase: 'build', label: 'Final minutes, one goal apart', crowd: 0.72, flare: 0.55, traffic: 0.35 },
          { at: 0.22, phase: 'peak', label: 'The cup is lifted', crowd: 0.98, flare: 1, traffic: 0.5 },
          { at: 0.55, phase: 'after', label: 'Supporters spill onto the concourse', crowd: 0.86, flare: 0.7, traffic: 0.72 },
          { at: 0.82, phase: 'fade', label: 'Stewards clear the terraces', crowd: 0.34, flare: 0.18, traffic: 0.3 },
        ],
        claims: [
          { key: 'score', text: 'Halcyon Halos beat Northgate Athletic 3-2 after extra time.', truth: 'true', difficulty: 1 },
          { key: 'goal', text: 'The winning goal came in the 118th minute from a corner.', truth: 'true', difficulty: 2 },
          { key: 'attendance', text: 'Around 18,000 supporters were inside the arena for the final.', truth: 'partial', difficulty: 2 },
          { key: 'stewards', text: 'Two stewards were taken to hospital with hypothermia.', truth: 'false', difficulty: 3 },
        ],
        hooks: [
          'the whole west terrace was already on its feet before the whistle went',
          'you could feel the noise through the concourse concrete',
          'people were crying on the stairs, grown adults',
        ],
        witnesses: ['fan', 'steward', 'fan'],
      },
      {
        id: 'night-marathon',
        titles: [
          'Night marathon closes the riverfront',
          'Record field sets off from the promenade',
          'Marathon leaders reach Lantern Bridge',
        ],
        short: 'the night marathon',
        importance: 0.58,
        interest: 0.7,
        duration: 280,
        places: ['promenade', 'bridge'],
        stages: [
          { at: 0, phase: 'build', label: 'The elite field crosses the start mat', crowd: 0.55, traffic: 0.5 },
          { at: 0.35, phase: 'peak', label: 'Leaders reach the bridge incline', crowd: 0.78, traffic: 0.8 },
          { at: 0.7, phase: 'after', label: 'Back markers still coming through', crowd: 0.5, traffic: 0.6 },
          { at: 0.9, phase: 'fade', label: 'Barriers come down', crowd: 0.18, traffic: 0.25 },
        ],
        claims: [
          { key: 'winner', text: 'Sefa Ilori won the night marathon in 2:11:04.', truth: 'true', difficulty: 1 },
          { key: 'field', text: 'A record 12,000 runners registered for the race.', truth: 'partial', difficulty: 3 },
          { key: 'bridge', text: 'The bridge was closed to all traffic for the race.', truth: 'false', difficulty: 2 },
        ],
        hooks: [
          'the lead runners came past like they were floating',
          'the barriers went up while the stalls were still open',
        ],
        witnesses: ['runner', 'resident', 'organiser'],
      },
    ],
  },
  {
    id: 'gathering',
    label: 'Public gathering',
    color: '#ffc46b',
    icon: '◍',
    interest: 0.84,
    beat: 'general',
    templates: [
      {
        id: 'lantern-festival',
        titles: [
          'Lantern festival fills Meridian Plaza',
          'Thousands gather for the first lantern night since 2019',
          'Plaza celebration runs past four in the morning',
        ],
        short: 'the lantern festival',
        importance: 0.78,
        interest: 0.86,
        duration: 300,
        places: ['plaza', 'promenade'],
        stages: [
          { at: 0, phase: 'build', label: 'The plaza begins to fill', crowd: 0.5, flare: 0.35, lights: 0.4 },
          { at: 0.3, phase: 'peak', label: 'Lanterns released over the fountain', crowd: 0.97, flare: 0.8, lights: 1 },
          { at: 0.62, phase: 'after', label: 'Bands play on the south steps', crowd: 0.8, flare: 0.5, lights: 0.6 },
          { at: 0.85, phase: 'fade', label: 'The crowd thins toward the trams', crowd: 0.32, flare: 0.2, lights: 0.2 },
        ],
        claims: [
          { key: 'crowd', text: 'About 4,000 people are in Meridian Plaza for the festival.', truth: 'partial', difficulty: 2 },
          { key: 'release', text: 'Organisers released the lanterns early because of the wind.', truth: 'true', difficulty: 2 },
          { key: 'cancel', text: 'The council has cancelled next year\'s lantern festival.', truth: 'false', difficulty: 1 },
          { key: 'stage', text: 'Three local bands are playing the south steps until dawn.', truth: 'true', difficulty: 1 },
        ],
        hooks: [
          'the lanterns went up all at once, the whole square just tilted its head back',
          'we had to let them go early, the wind was taking them sideways',
          'my daughter has never seen the plaza this full',
        ],
        witnesses: ['organiser', 'resident', 'vendor'],
      },
      {
        id: 'harbor-vigil',
        titles: [
          'Candlelight vigil held on the promenade',
          'Families gather to remember the harbor fire',
          'Silent vigil ends with a minute of bell-ringing',
        ],
        short: 'the harbor vigil',
        importance: 0.56,
        interest: 0.6,
        duration: 240,
        places: ['promenade', 'harborgate'],
        stages: [
          { at: 0, phase: 'build', label: 'Families arrive with candles', crowd: 0.4, lights: 0.3 },
          { at: 0.4, phase: 'peak', label: 'The minute of silence', crowd: 0.7, lights: 0.6 },
          { at: 0.75, phase: 'after', label: 'Names read from the steps', crowd: 0.45, lights: 0.4 },
          { at: 0.92, phase: 'fade', label: 'Candles left on the rail', crowd: 0.14, lights: 0.2 },
        ],
        claims: [
          { key: 'attendance', text: 'Around 600 people attended the vigil.', truth: 'true', difficulty: 2 },
          { key: 'organiser', text: 'The vigil was organised by the harbour families group.', truth: 'true', difficulty: 1 },
          { key: 'fund', text: 'The port authority has pledged a compensation fund.', truth: 'false', difficulty: 3 },
        ],
        hooks: [
          'nobody was talking, you could hear the river',
          'they read all eleven names, slowly',
        ],
        witnesses: ['resident', 'organiser', 'worker'],
      },
    ],
  },
  {
    id: 'transit',
    label: 'Transport',
    color: '#8fd0ff',
    icon: '⇄',
    interest: 0.9,
    beat: 'transport',
    templates: [
      {
        id: 'signal-fault',
        titles: [
          'Signal fault halts metro through Calder Central',
          'Metro suspended: thousands stranded at Central',
          'One signal cabin takes the whole line down',
        ],
        short: 'the signal failure',
        importance: 0.88,
        interest: 0.9,
        duration: 330,
        places: ['central', 'bridge'],
        stages: [
          { at: 0, phase: 'build', label: 'Trains held at the platform ends', crowd: 0.45, traffic: 0.55, alarm: 0.2 },
          { at: 0.25, phase: 'peak', label: 'Concourse fills, replacement buses called', crowd: 0.9, traffic: 0.9, alarm: 0.35 },
          { at: 0.6, phase: 'after', label: 'Single-line working restored', crowd: 0.65, traffic: 0.6 },
          { at: 0.85, phase: 'fade', label: 'Queues ease on the eastbound platform', crowd: 0.28, traffic: 0.3 },
        ],
        claims: [
          { key: 'halt', text: 'A signalling failure has halted metro services through Calder Central.', truth: 'true', difficulty: 1 },
          { key: 'delayed', text: 'Around 6,000 passengers have been delayed.', truth: 'partial', difficulty: 3 },
          { key: 'theft', text: 'The fault was caused by cable theft on the eastbound line.', truth: 'false', difficulty: 2 },
          { key: 'relay', text: 'The failure followed a power dip at the Relay Tower.', truth: 'true', difficulty: 3 },
        ],
        hooks: [
          'the signal board went dark all at once, every light',
          'we were stuck between the bridge and Central for twenty minutes',
          'they told us to get replacement buses, but there were none',
        ],
        witnesses: ['commuter', 'driver', 'commuter'],
      },
      {
        id: 'bridge-jam',
        titles: [
          'Lantern Bridge jammed after span warning',
          'Bridge traffic backed up to the pier',
          'Tram and freight collide in slow motion on the bridge',
        ],
        short: 'the bridge jam',
        importance: 0.66,
        interest: 0.72,
        duration: 260,
        places: ['bridge', 'pier', 'harborgate'],
        stages: [
          { at: 0, phase: 'build', label: 'A span warning stops the tram', crowd: 0.2, traffic: 0.7, alarm: 0.25 },
          { at: 0.3, phase: 'peak', label: 'Traffic backed up both directions', crowd: 0.35, traffic: 1, alarm: 0.3 },
          { at: 0.65, phase: 'after', label: 'Trams moving one at a time', crowd: 0.3, traffic: 0.65 },
          { at: 0.9, phase: 'fade', label: 'Bridge clears', crowd: 0.1, traffic: 0.25 },
        ],
        claims: [
          { key: 'warning', text: 'A span warning stopped a tram on Lantern Bridge for forty minutes.', truth: 'true', difficulty: 1 },
          { key: 'freight', text: 'A freight lorry struck the bridge deck before the warning.', truth: 'false', difficulty: 2 },
          { key: 'traffic', text: 'Traffic backed up as far as Pier Nine.', truth: 'true', difficulty: 2 },
        ],
        hooks: [
          'the tram just stopped dead in the middle of the span',
          'the lorry drivers were turning around on the approach',
        ],
        witnesses: ['driver', 'commuter', 'worker'],
      },
    ],
  },
  {
    id: 'protest',
    label: 'Protest',
    color: '#ff8f8f',
    icon: '✕',
    interest: 0.66,
    beat: 'general',
    templates: [
      {
        id: 'rent-march',
        titles: [
          'Rent march blocks Vessel Row',
          'Tenants march on the market',
          'March stops at the plaza steps',
        ],
        short: 'the rent march',
        importance: 0.64,
        interest: 0.68,
        duration: 300,
        places: ['market', 'plaza'],
        stages: [
          { at: 0, phase: 'build', label: 'Marchers gather outside the market', crowd: 0.45, traffic: 0.3 },
          { at: 0.25, phase: 'peak', label: 'The march reaches the plaza steps', crowd: 0.82, traffic: 0.55 },
          { at: 0.6, phase: 'after', label: 'Speeches, then a slow dispersal', crowd: 0.6, traffic: 0.4 },
          { at: 0.88, phase: 'fade', label: 'Roads reopen', crowd: 0.18, traffic: 0.2 },
        ],
        claims: [
          { key: 'block', text: 'Several hundred marchers have blocked Vessel Row.', truth: 'true', difficulty: 1 },
          { key: 'union', text: 'The march was organised by the Quay Tenants Union.', truth: 'true', difficulty: 1 },
          { key: 'arrests', text: 'Police made forty arrests at the plaza.', truth: 'false', difficulty: 2 },
          { key: 'freeze', text: 'The council has agreed to freeze rents for a year.', truth: 'false', difficulty: 3 },
        ],
        hooks: [
          'we walked three streets and nobody tried to stop us',
          'the whole market shut its shutters as we went past',
        ],
        witnesses: ['organiser', 'vendor', 'resident'],
      },
      {
        id: 'harbor-picket',
        titles: [
          'Dockworkers picket Harbor Gate',
          'Night shift stops at the port',
          'A picket line, two gates, no lorries',
        ],
        short: 'the harbor picket',
        importance: 0.52,
        interest: 0.54,
        duration: 280,
        places: ['harborgate', 'pier'],
        stages: [
          { at: 0, phase: 'build', label: 'Pickets form at the gate', crowd: 0.3, traffic: 0.2 },
          { at: 0.3, phase: 'peak', label: 'The night shift joins the line', crowd: 0.6, traffic: 0.45 },
          { at: 0.65, phase: 'after', label: 'Talks continue in the port office', crowd: 0.35, traffic: 0.3 },
          { at: 0.9, phase: 'fade', label: 'Line thins before dawn', crowd: 0.12, traffic: 0.15 },
        ],
        claims: [
          { key: 'shift', text: 'The night shift has stopped work at Harbor Gate.', truth: 'true', difficulty: 1 },
          { key: 'count', text: 'Around 140 workers are on the picket line.', truth: 'partial', difficulty: 2 },
          { key: 'week', text: 'The port will stay closed for a week.', truth: 'false', difficulty: 2 },
        ],
        hooks: [
          'no lorries, no forklifts, nothing moved all night',
          'we are not going anywhere until somebody talks to us',
        ],
        witnesses: ['worker', 'organiser', 'officer'],
      },
    ],
  },
  {
    id: 'weather',
    label: 'Weather',
    color: '#7fe6ea',
    icon: '☂',
    interest: 0.82,
    beat: 'weather',
    templates: [
      {
        id: 'river-squall',
        titles: [
          'Squall cuts power along the promenade',
          'Storm hits the riverfront before dawn',
          'A forty-minute squall, then silence',
        ],
        short: 'the squall',
        importance: 0.72,
        interest: 0.84,
        duration: 260,
        places: ['promenade', 'pier', 'bridge'],
        stages: [
          { at: 0, phase: 'build', label: 'The river turns white', crowd: 0.25, traffic: 0.5, alarm: 0.15, water: 0.3 },
          { at: 0.25, phase: 'peak', label: 'Power out along the river walk', crowd: 0.4, traffic: 0.8, alarm: 0.4, water: 0.8 },
          { at: 0.55, phase: 'after', label: 'Crews restore the pier lights', crowd: 0.3, traffic: 0.5, water: 0.5 },
          { at: 0.85, phase: 'fade', label: 'The sky clears to the west', crowd: 0.12, traffic: 0.25, water: 0.2 },
        ],
        claims: [
          { key: 'gusts', text: 'Gusts reached 90 kilometres an hour on the promenade.', truth: 'partial', difficulty: 3 },
          { key: 'ferry', text: 'The squall suspended ferry sailings from Pier Nine.', truth: 'true', difficulty: 1 },
          { key: 'power', text: 'Power is out along three kilometres of the river walk.', truth: 'true', difficulty: 2 },
          { key: 'injury', text: 'A cyclist was seriously injured by a falling lamppost.', truth: 'false', difficulty: 2 },
        ],
        hooks: [
          'the river came up over the rail, straight over',
          'all the lamps went out and then the wind got louder',
        ],
        witnesses: ['resident', 'worker', 'organiser'],
      },
      {
        id: 'fog-bank',
        titles: [
          'Fog closes the river to ferries',
          'Visibility drops to eighty metres at the pier',
          'Fog bank rolls in from the estuary',
        ],
        short: 'the fog',
        importance: 0.5,
        interest: 0.6,
        duration: 300,
        places: ['pier', 'bridge', 'promenade'],
        stages: [
          { at: 0, phase: 'build', label: 'Fog reaches the ferry berths', crowd: 0.2, traffic: 0.35 },
          { at: 0.3, phase: 'peak', label: 'Bridge traffic restricted to walking pace', crowd: 0.3, traffic: 0.7 },
          { at: 0.6, phase: 'after', label: 'First ferries test the channel', crowd: 0.25, traffic: 0.5 },
          { at: 0.88, phase: 'fade', label: 'Fog lifts off the water', crowd: 0.08, traffic: 0.2 },
        ],
        claims: [
          { key: 'visibility', text: 'Visibility fell to eighty metres at Pier Nine.', truth: 'true', difficulty: 2 },
          { key: 'ferries', text: 'All ferry sailings were suspended for two hours.', truth: 'true', difficulty: 1 },
          { key: 'bridge', text: 'The bridge was closed to all traffic.', truth: 'false', difficulty: 1 },
        ],
        hooks: [
          'you could not see the far end of the pier',
          'the ferry sounded its horn every thirty seconds',
        ],
        witnesses: ['commuter', 'worker', 'resident'],
      },
    ],
  },
  {
    id: 'commerce',
    label: 'Business',
    color: '#ffb3d9',
    icon: '◈',
    interest: 0.6,
    beat: 'business',
    templates: [
      {
        id: 'fish-shock',
        titles: [
          'Fish prices spike at Vessel Row',
          'Poor landing sends market prices up',
          'Vessel Row traders warn of empty stalls',
        ],
        short: 'the price spike',
        importance: 0.48,
        interest: 0.58,
        duration: 240,
        places: ['market', 'pier'],
        stages: [
          { at: 0, phase: 'build', label: 'Boards go up at the auction', crowd: 0.25, traffic: 0.25 },
          { at: 0.35, phase: 'peak', label: 'Prices settle at twice the overnight rate', crowd: 0.45, traffic: 0.35 },
          { at: 0.7, phase: 'after', label: 'Traders argue with wholesalers', crowd: 0.3, traffic: 0.2 },
          { at: 0.92, phase: 'fade', label: 'The market empties', crowd: 0.1, traffic: 0.12 },
        ],
        claims: [
          { key: 'prices', text: 'Overnight fish prices at Vessel Row have roughly doubled.', truth: 'true', difficulty: 1 },
          { key: 'stalls', text: 'About 40 per cent of stalls are shut for the morning.', truth: 'partial', difficulty: 2 },
          { key: 'ferry', text: 'Wholesalers say the ferry strike caused the shortage.', truth: 'false', difficulty: 2 },
        ],
        hooks: [
          'the boards changed twice before five o clock',
          'no boats came in, so no fish came in',
        ],
        witnesses: ['vendor', 'worker', 'resident'],
      },
      {
        id: 'kestrel-layoffs',
        titles: [
          'Kestrel Tower announces night-shift layoffs',
          'Nine hundred jobs go at the tower',
          'Staff leave Kestrel with boxes at four in the morning',
        ],
        short: 'the layoffs',
        importance: 0.7,
        interest: 0.76,
        duration: 280,
        places: ['kestrel', 'plaza'],
        stages: [
          { at: 0, phase: 'build', label: 'Staff called into the atrium', crowd: 0.3, traffic: 0.2 },
          { at: 0.3, phase: 'peak', label: 'Staff leave with boxes', crowd: 0.55, traffic: 0.35 },
          { at: 0.65, phase: 'after', label: 'Union representatives speak outside', crowd: 0.45, traffic: 0.3 },
          { at: 0.9, phase: 'fade', label: 'The atrium lights go off floor by floor', crowd: 0.12, traffic: 0.15 },
        ],
        claims: [
          { key: 'jobs', text: 'Nine hundred night-shift jobs are going at Kestrel Tower.', truth: 'partial', difficulty: 2 },
          { key: 'shares', text: 'Kestrel shares fell six per cent after the announcement.', truth: 'true', difficulty: 2 },
          { key: 'sale', text: 'The tower has been sold to a Singapore fund.', truth: 'false', difficulty: 3 },
          { key: 'union', text: 'The union is demanding a ninety-day consultation.', truth: 'true', difficulty: 1 },
        ],
        hooks: [
          'they gave people forty minutes to clear their desks',
          'the lights went off floor by floor, you could watch it',
        ],
        witnesses: ['worker', 'resident', 'organiser'],
      },
    ],
  },
  {
    id: 'emergency',
    label: 'Emergency',
    color: '#ff9d5c',
    icon: '⚠',
    interest: 0.92,
    beat: 'emergency',
    templates: [
      {
        id: 'foundry-fire',
        titles: [
          'Scrap fire at Foundry Yards',
          'Six crews fight fire in the scrap yard',
          'Smoke drifts over St. Alder as fire burns',
        ],
        short: 'the foundry fire',
        importance: 0.84,
        interest: 0.9,
        duration: 320,
        places: ['foundry', 'hospital'],
        stages: [
          { at: 0, phase: 'build', label: 'Smoke seen from the gantry crane', crowd: 0.2, smoke: 0.4, alarm: 0.3, traffic: 0.35 },
          { at: 0.22, phase: 'peak', label: 'Six crews on scene, yard evacuated', crowd: 0.4, smoke: 1, alarm: 0.8, traffic: 0.7 },
          { at: 0.55, phase: 'after', label: 'Fire under control, damping down', crowd: 0.3, smoke: 0.7, alarm: 0.5, traffic: 0.5 },
          { at: 0.85, phase: 'fade', label: 'Crews hand over to the yard owner', crowd: 0.12, smoke: 0.3, alarm: 0.2, traffic: 0.2 },
        ],
        claims: [
          { key: 'crews', text: 'Six fire crews are working the scrap yard fire.', truth: 'true', difficulty: 1 },
          { key: 'control', text: 'The fire is under control and no one is unaccounted for.', truth: 'partial', difficulty: 2 },
          { key: 'missing', text: 'Two yard workers are missing in the fire.', truth: 'false', difficulty: 3 },
          { key: 'smoke', text: 'Smoke is drifting east over St. Alder Hospital.', truth: 'true', difficulty: 2 },
        ],
        hooks: [
          'the smoke went up like a wall, orange underneath',
          'you could smell it at the hospital, two kilometres away',
        ],
        witnesses: ['worker', 'officer', 'resident'],
      },
      {
        id: 'hospital-surge',
        titles: [
          'St. Alder emergency department at capacity',
          'Hospital diverts ambulances after school leak',
          'Fourteen treated after heating leak at Tideway',
        ],
        short: 'the hospital surge',
        importance: 0.7,
        interest: 0.78,
        duration: 280,
        places: ['hospital', 'school'],
        stages: [
          { at: 0, phase: 'build', label: 'Ambulances queue at the bay', crowd: 0.3, alarm: 0.3, traffic: 0.4 },
          { at: 0.3, phase: 'peak', label: 'Department at capacity, ambulances diverted', crowd: 0.5, alarm: 0.55, traffic: 0.65 },
          { at: 0.65, phase: 'after', label: 'Ventilation work begins at the school', crowd: 0.35, alarm: 0.35, traffic: 0.4 },
          { at: 0.9, phase: 'fade', label: 'The bay quietens', crowd: 0.12, alarm: 0.15, traffic: 0.2 },
        ],
        claims: [
          { key: 'treated', text: 'Fourteen people were treated after a heating leak at Tideway School.', truth: 'true', difficulty: 2 },
          { key: 'divert', text: 'St. Alder is diverting ambulances to Calder North.', truth: 'true', difficulty: 1 },
          { key: 'contractor', text: 'The leak was caused by a contractor cutting a pipe.', truth: 'partial', difficulty: 3 },
          { key: 'school', text: 'Tideway School will reopen at nine this morning.', truth: 'false', difficulty: 2 },
        ],
        hooks: [
          'they brought the children out in blankets, all of them',
          'the ambulances were stacked three deep at the bay',
        ],
        witnesses: ['paramedic', 'student', 'officer'],
      },
    ],
  },
  {
    id: 'culture',
    label: 'Culture',
    color: '#ffb3d9',
    icon: '✦',
    interest: 0.58,
    beat: 'culture',
    templates: [
      {
        id: 'aurora-premiere',
        titles: [
          'Aurora Hall premiere draws a midnight queue',
          'The city gets its own film premiere',
          'Marquee lights on at Aurora Hall',
        ],
        short: 'the premiere',
        importance: 0.5,
        interest: 0.62,
        duration: 240,
        places: ['aurora', 'plaza'],
        stages: [
          { at: 0, phase: 'build', label: 'The queue reaches the tram stop', crowd: 0.45, flare: 0.4, lights: 0.5 },
          { at: 0.3, phase: 'peak', label: 'Cast arrive under the marquee', crowd: 0.8, flare: 0.7, lights: 0.9 },
          { at: 0.65, phase: 'after', label: 'Screenings begin', crowd: 0.4, flare: 0.3, lights: 0.5 },
          { at: 0.9, phase: 'fade', label: 'The queue thins', crowd: 0.12, flare: 0.1, lights: 0.2 },
        ],
        claims: [
          { key: 'proceeds', text: 'Proceeds from the premiere go to the harbour families fund.', truth: 'true', difficulty: 2 },
          { key: 'cast', text: 'The film\'s lead actor attended the premiere in person.', truth: 'partial', difficulty: 2 },
          { key: 'sold', text: 'All 900 seats at Aurora Hall sold out in a day.', truth: 'true', difficulty: 1 },
        ],
        hooks: [
          'the queue went round the corner and down to the tram stop',
          'when the lights came up everybody cheered',
        ],
        witnesses: ['resident', 'student', 'organiser'],
      },
      {
        id: 'mural-unveiling',
        titles: [
          'Mural unveiled on the market wall',
          'Thirty metres of paint, and one argument',
          'Vessel Row artists finish the night mural',
        ],
        short: 'the mural',
        importance: 0.4,
        interest: 0.46,
        duration: 220,
        places: ['market', 'plaza'],
        stages: [
          { at: 0, phase: 'build', label: 'Scaffolding comes down', crowd: 0.3, flare: 0.2, lights: 0.3 },
          { at: 0.35, phase: 'peak', label: 'The mural is lit for the first time', crowd: 0.55, flare: 0.35, lights: 0.6 },
          { at: 0.7, phase: 'after', label: 'Traders debate the subject matter', crowd: 0.3, flare: 0.15, lights: 0.4 },
          { at: 0.9, phase: 'fade', label: 'Lights off', crowd: 0.1, flare: 0.05, lights: 0.15 },
        ],
        claims: [
          { key: 'length', text: 'The new market mural is thirty metres long.', truth: 'true', difficulty: 1 },
          { key: 'commission', text: 'The artist was commissioned by the traders association, not the council.', truth: 'true', difficulty: 3 },
          { key: 'painted', text: 'The mural will be painted over before the summer.', truth: 'false', difficulty: 2 },
        ],
        hooks: [
          'they lit it from below and the whole wall changed colour',
          'half the traders love it, the other half want it gone',
        ],
        witnesses: ['vendor', 'organiser', 'resident'],
      },
    ],
  },
  {
    id: 'infrastructure',
    label: 'Infrastructure',
    color: '#ffd166',
    icon: '⌁',
    interest: 0.74,
    beat: 'general',
    templates: [
      {
        id: 'relay-outage',
        titles: [
          'Relay Tower fault takes district radio down',
          'Power dip knocks out the relay mast',
          'Backup power fails at the transmitter',
        ],
        short: 'the relay outage',
        importance: 0.66,
        interest: 0.76,
        duration: 280,
        places: ['relay', 'central', 'foundry'],
        stages: [
          { at: 0, phase: 'build', label: 'The mast light goes out', crowd: 0.15, traffic: 0.3, lights: 0.4 },
          { at: 0.25, phase: 'peak', label: 'Radio and tram signals degraded', crowd: 0.3, traffic: 0.7, alarm: 0.3, lights: 0.9 },
          { at: 0.6, phase: 'after', label: 'Engineers reach the base station', crowd: 0.25, traffic: 0.5, lights: 0.5 },
          { at: 0.88, phase: 'fade', label: 'Signal restored', crowd: 0.08, traffic: 0.25, lights: 0.2 },
        ],
        claims: [
          { key: 'outage', text: 'A relay fault has knocked out district radio and tram signalling.', truth: 'true', difficulty: 1 },
          { key: 'started', text: 'The fault began at 03:40 and was logged by the night engineer.', truth: 'true', difficulty: 2 },
          { key: 'backup', text: 'The mast\'s backup generator failed to start.', truth: 'partial', difficulty: 3 },
          { key: 'sabotage', text: 'Engineers suspect the mast was deliberately damaged.', truth: 'false', difficulty: 2 },
        ],
        hooks: [
          'every radio in the depot went to static at the same time',
          'the mast light has been out for half an hour',
        ],
        witnesses: ['worker', 'driver', 'resident'],
      },
      {
        id: 'water-main',
        titles: [
          'Burst main floods the promenade',
          'Water pours across the river walk',
          'Two hundred homes without water before dawn',
        ],
        short: 'the burst main',
        importance: 0.6,
        interest: 0.7,
        duration: 260,
        places: ['promenade', 'market'],
        stages: [
          { at: 0, phase: 'build', label: 'Water surfaces at the promenade kerb', crowd: 0.15, water: 0.5, traffic: 0.35, alarm: 0.2 },
          { at: 0.3, phase: 'peak', label: 'The walk floods to the lamp line', crowd: 0.3, water: 1, traffic: 0.6, alarm: 0.35 },
          { at: 0.65, phase: 'after', label: 'Valves closed, pumps arrive', crowd: 0.25, water: 0.7, traffic: 0.45 },
          { at: 0.9, phase: 'fade', label: 'Water recedes', crowd: 0.1, water: 0.3, traffic: 0.2 },
        ],
        claims: [
          { key: 'main', text: 'A water main has burst under the promenade.', truth: 'true', difficulty: 1 },
          { key: 'homes', text: 'About two hundred homes are without water.', truth: 'true', difficulty: 2 },
          { key: 'collapse', text: 'A section of the river walk has collapsed into the river.', truth: 'false', difficulty: 2 },
          { key: 'valves', text: 'Engineers have closed two valves on the east trunk.', truth: 'true', difficulty: 3 },
        ],
        hooks: [
          'there was water coming up through the paving, proper fountains',
          'the lamps were reflecting in it like a second river',
        ],
        witnesses: ['resident', 'worker', 'officer'],
      },
    ],
  },
  {
    id: 'civic',
    label: 'Civic',
    color: '#9fb4ff',
    icon: '§',
    interest: 0.64,
    beat: 'civic',
    templates: [
      {
        id: 'council-vote',
        titles: [
          'Council passes transit funding after night session',
          'Seven-four vote ends the transit fight',
          'Transit budget passes at the plaza',
        ],
        short: 'the council vote',
        importance: 0.62,
        interest: 0.66,
        duration: 260,
        places: ['plaza', 'central'],
        stages: [
          { at: 0, phase: 'build', label: 'Members return to the chamber', crowd: 0.2, lights: 0.2 },
          { at: 0.3, phase: 'peak', label: 'The vote is carried seven to four', crowd: 0.35, lights: 0.35 },
          { at: 0.65, phase: 'after', label: 'Briefings in the plaza', crowd: 0.45, lights: 0.3 },
          { at: 0.9, phase: 'fade', label: 'The chamber empties', crowd: 0.12, lights: 0.15 },
        ],
        claims: [
          { key: 'vote', text: 'The council voted seven to four to pass the transit budget.', truth: 'true', difficulty: 1 },
          { key: 'funding', text: 'Transit funding rises by twelve per cent under the plan.', truth: 'partial', difficulty: 3 },
          { key: 'mayor', text: 'The mayor abstained on the final vote.', truth: 'false', difficulty: 2 },
          { key: 'bridge', text: 'The plan includes money for Lantern Bridge repairs.', truth: 'true', difficulty: 1 },
        ],
        hooks: [
          'you could hear the chamber through the corridor doors',
          'seven to four, and then everyone went outside to argue again',
        ],
        witnesses: ['resident', 'organiser', 'officer'],
      },
      {
        id: 'police-briefing',
        titles: [
          'Police brief on harbor freight thefts',
          'Eleven arrests after cargo investigation',
          'Harbor Gate briefing: no gang, just loose paperwork',
        ],
        short: 'the police briefing',
        importance: 0.5,
        interest: 0.56,
        duration: 240,
        places: ['harborgate', 'depot'],
        stages: [
          { at: 0, phase: 'build', label: 'Officers gather at the gate office', crowd: 0.2, alarm: 0.2, traffic: 0.25 },
          { at: 0.3, phase: 'peak', label: 'The briefing begins', crowd: 0.3, alarm: 0.3, traffic: 0.3 },
          { at: 0.65, phase: 'after', label: 'Questions, then a walk of the yard', crowd: 0.25, alarm: 0.2, traffic: 0.25 },
          { at: 0.9, phase: 'fade', label: 'Gate reopens fully', crowd: 0.08, alarm: 0.1, traffic: 0.15 },
        ],
        claims: [
          { key: 'arrests', text: 'Police have made eleven arrests over cargo thefts at the port.', truth: 'true', difficulty: 1 },
          { key: 'value', text: 'The stolen cargo is worth about two million.', truth: 'true', difficulty: 2 },
          { key: 'gang', text: 'Detectives say a single gang is operating from Northgate Depot.', truth: 'false', difficulty: 3 },
        ],
        hooks: [
          'the gate stayed shut the whole time they were talking',
          'they would not say where the cargo ended up',
        ],
        witnesses: ['officer', 'worker', 'resident'],
      },
    ],
  },
  {
    id: 'science',
    label: 'Science',
    color: '#b6e8a4',
    icon: '◇',
    interest: 0.52,
    beat: 'science',
    templates: [
      {
        id: 'record-tide',
        titles: [
          'Record tide measured on the promenade',
          'Highest tide since 1998, say researchers',
          'University team takes a record reading',
        ],
        short: 'the tide study',
        importance: 0.44,
        interest: 0.5,
        duration: 240,
        places: ['promenade', 'pier'],
        stages: [
          { at: 0, phase: 'build', label: 'Researchers set the gauge', crowd: 0.15, water: 0.4 },
          { at: 0.35, phase: 'peak', label: 'Reading passes the 1998 mark', crowd: 0.28, water: 0.8, lights: 0.3 },
          { at: 0.7, phase: 'after', label: 'Samples taken from the flood line', crowd: 0.2, water: 0.5 },
          { at: 0.9, phase: 'fade', label: 'Equipment packed away', crowd: 0.06, water: 0.25 },
        ],
        claims: [
          { key: 'record', text: 'The tide reading on the promenade is the highest since 1998.', truth: 'true', difficulty: 2 },
          { key: 'team', text: 'The reading was taken by a Calder University team.', truth: 'true', difficulty: 1 },
          { key: 'flood', text: 'Forecasters predict flooding across the district by dawn.', truth: 'false', difficulty: 3 },
        ],
        hooks: [
          'the water came to the second highest mark on the gauge',
          'we have been measuring this wall for thirty years',
        ],
        witnesses: ['scientist', 'resident', 'officer'],
      },
      {
        id: 'drone-study',
        titles: [
          'Drone swarm maps the district air',
          'Tideway School flies forty drones over the quay',
          'Air-quality study finishes before dawn',
        ],
        short: 'the drone study',
        importance: 0.38,
        interest: 0.48,
        duration: 220,
        places: ['school', 'plaza', 'relay'],
        stages: [
          { at: 0, phase: 'build', label: 'Drones lifted from the school roof', crowd: 0.2, lights: 0.4 },
          { at: 0.3, phase: 'peak', label: 'The swarm crosses the plaza', crowd: 0.35, lights: 0.7 },
          { at: 0.65, phase: 'after', label: 'Data downlinked at the relay', crowd: 0.25, lights: 0.4 },
          { at: 0.9, phase: 'fade', label: 'Last drone lands', crowd: 0.1, lights: 0.2 },
        ],
        claims: [
          { key: 'count', text: 'Forty drones are taking part in the air-quality study.', truth: 'true', difficulty: 1 },
          { key: 'fund', text: 'The study is part-funded by the port authority.', truth: 'partial', difficulty: 2 },
          { key: 'published', text: 'The results will be published tomorrow morning.', truth: 'false', difficulty: 2 },
        ],
        hooks: [
          'they came over the roof in a line, then spread out over the plaza',
          'the whole study took six hours and nobody noticed until now',
        ],
        witnesses: ['student', 'scientist', 'resident'],
      },
    ],
  },
  {
    id: 'oddity',
    label: 'Oddity',
    color: '#c3a8ff',
    icon: '?',
    interest: 0.86,
    beat: 'general',
    templates: [
      {
        id: 'stranded-whale',
        titles: [
          'Juvenile whale stranded at Pier Nine',
          'Rescuers work the shallows with slings and boats',
          'A whale, a ferry berth, and a very long night',
        ],
        short: 'the stranded whale',
        importance: 0.76,
        interest: 0.9,
        duration: 300,
        places: ['pier', 'promenade', 'harborgate'],
        stages: [
          { at: 0, phase: 'build', label: 'Something large in the shallows', crowd: 0.25, water: 0.4, alarm: 0.2, lights: 0.3 },
          { at: 0.28, phase: 'peak', label: 'Rescue boats take the strain', crowd: 0.7, water: 0.7, alarm: 0.4, lights: 0.7 },
          { at: 0.62, phase: 'after', label: 'The whale is guided off the shoal', crowd: 0.55, water: 0.5, lights: 0.5 },
          { at: 0.88, phase: 'fade', label: 'Rescuers leave the berth', crowd: 0.15, water: 0.25, lights: 0.2 },
        ],
        claims: [
          { key: 'alive', text: 'The stranded whale at Pier Nine is alive.', truth: 'true', difficulty: 1 },
          { key: 'species', text: 'Rescuers identified the whale as a humpback.', truth: 'false', difficulty: 2 },
          { key: 'rescue', text: 'Rescuers are using boats and slings to move the animal.', truth: 'true', difficulty: 1 },
          { key: 'ferry', text: 'Ferry sailings from Pier Nine were suspended during the rescue.', truth: 'true', difficulty: 2 },
        ],
        hooks: [
          'it was breathing, you could hear it over the water',
          'the rescue boats were holding it steady for an hour',
        ],
        witnesses: ['worker', 'scientist', 'resident'],
      },
      {
        id: 'depot-lights',
        titles: [
          'Lights over Northgate Depot remain unexplained',
          'Forty callers report lights above the tram yard',
          'Depot lights: drones, or something else?',
        ],
        short: 'the depot lights',
        importance: 0.46,
        interest: 0.7,
        duration: 220,
        places: ['depot', 'relay', 'school'],
        stages: [
          { at: 0, phase: 'build', label: 'Callers report a formation of lights', crowd: 0.25, lights: 0.8, alarm: 0.15 },
          { at: 0.3, phase: 'peak', label: 'The lights hold station over the sheds', crowd: 0.45, lights: 1, alarm: 0.2 },
          { at: 0.65, phase: 'after', label: 'Lights break formation and leave', crowd: 0.3, lights: 0.6 },
          { at: 0.9, phase: 'fade', label: 'The yard returns to normal', crowd: 0.1, lights: 0.2 },
        ],
        claims: [
          { key: 'witnesses', text: 'Around forty people have reported lights above Northgate Depot.', truth: 'true', difficulty: 2 },
          { key: 'drones', text: 'The lights were a formation of survey drones from Tideway School.', truth: 'partial', difficulty: 3 },
          { key: 'evacuated', text: 'The depot was evacuated for an hour.', truth: 'false', difficulty: 2 },
        ],
        hooks: [
          'they moved together, all of them, like they were on a rail',
          'the depot lights were on but nobody was out there',
        ],
        witnesses: ['worker', 'student', 'resident'],
      },
    ],
  },
];

export const FAMILY_BY_ID = new Map(FAMILIES.map((family) => [family.id, family]));
export const TEMPLATE_BY_ID = new Map();
for (const family of FAMILIES) {
  for (const template of family.templates) {
    TEMPLATE_BY_ID.set(template.id, { ...template, familyId: family.id });
  }
}

export function templatesForFamily(familyId) {
  return FAMILY_BY_ID.get(familyId)?.templates ?? [];
}

export function totalTemplateCount() {
  return FAMILIES.reduce((count, family) => count + family.templates.length, 0);
}

export const SIGNATURE = Object.freeze({
  sport: 'cup-final',
  gathering: 'lantern-festival',
  transit: 'signal-fault',
});

export const PHASE_ORDER = ['build', 'peak', 'after', 'fade'];

export const PHASE_LABEL = {
  build: 'DEVELOPING',
  peak: 'BREAKING',
  after: 'ONGOING',
  fade: 'WINDING DOWN',
};
