/* ReelPlan: what a reel shows, and when. A plan picks the score's sections (reel/folk.js), puts photos in each with
   camera moves and grades, and writes the captions that tell its story. Three ways to get one:

     ReelPlan.JAISALMER          a saved story for the Jaisalmer sample (camera moves checked by eye)
     ReelPlan.auto(photos, o)    no AI: photos go to the sections they suit, a short story template on top
     ReelPlan.fromSpec(json, …)  a model looked at the photos and wrote the story (prompt: ReelPlan.prompt())

   ReelPlan.build(spec, photos, o) turns any of them into the plan reel/film.js draws.
   photos: [{w, h, focus: [x, y], face: [x, y] or null, mean, std, sat, warm, red, skin, blue}] for photo 1..N (stats as index.html stats()).

   The music has a fixed arc, and the story is written to it: a tune keeps stopping on an unresolved note (something
   is missing), the search goes on through the middle sections, a build, ONE beat of silence, then the drop where the
   tune finally carries on (the payoff), then a quiet ending. Captions may tell a lightly made-up story (a narrator, a
   feeling, a small quest); the end card says so. They never invent names or quotes for real people. */
(function () {
  'use strict';
  const LEN = window.Folk.LEN;

  const GRADES = {   // con, sat, warm, tint, lift, gamma, shadows, frame vignette (as in reel/jaisalmer_tale.py)
    morning: { con: 1.06, sat: 1.12, warm: 0.45, lift: 0.03, vig: 0.30 },
    dawn:    { con: 1.0, sat: 0.92, warm: -0.25, lift: 0.05, shadows: [0, 0.02, 0.05], vig: 0.30 },
    bazaar:  { con: 1.12, sat: 1.35, warm: 0.15, vig: 0.22 },
    fort:    { con: 1.12, sat: 1.15, warm: 0.5, vig: 0.30 },
    sadhu:   { con: 1.08, sat: 1.05, warm: 0.35, vig: 0.40 },
    sand:    { con: 1.10, sat: 1.12, warm: 0.7, vig: 0.32 },
    sunset:  { con: 1.15, sat: 1.2, warm: 0.4, vig: 0.38 },
    joy:     { con: 1.15, sat: 1.3, warm: 0.3, vig: 0.22 },
    night:   { con: 1.12, sat: 1.0, warm: -0.15, gamma: 1.12, shadows: [0, 0.015, 0.06], vig: 0.40 },
    soft:    { con: 1.04, sat: 1.05, warm: 0.15, lift: 0.03, vig: 0.30 },
    orig:    { none: true, vig: 0 },   // the photo exactly as it is: no grade, no vignette (build's pure option)
  };

  // which sections a reel uses, by how many different photos it has (fewer photos, shorter reel)
  function sectionsFor(n) {
    if (n >= 18) return ['open', 'walk', 'bazaar', 'fort', 'still', 'sand', 'build', 'drop', 'night'];   // 27 bars, 65 s at 100 BPM
    if (n >= 12) return ['open', 'walk', 'bazaar', 'fort', 'build', 'drop', 'night'];                    // 22 bars, 53 s
    if (n >= 8) return ['open', 'walk', 'bazaar', 'build', 'drop', 'night'];                              // 19 bars, 46 s
    return ['open', 'build', 'drop', 'night'];                                                            // 14 bars, 34 s
  }

  // what each section is for, how many photos and captions it takes (also what the model is told)
  const ROLE = {
    open:   { photos: 1, caps: 2, what: 'the opening: who or what the story is about, and what is missing or wanted. A face or a person works best; its first photo gets a slow push-in, then two close-ups' },
    walk:   { photos: 2, caps: 1, what: 'setting out: a calm, open, early-feeling frame or two' },
    bazaar: { photos: 3, caps: 1, what: 'the busiest, most colourful photos: crowds, markets, food, a party' },
    fort:   { photos: 4, caps: 1, what: 'detail and texture: buildings, close-ups, things that have been there a long time; the tune echoes here' },
    still:  { photos: 1, caps: 1, what: 'a pause: one quiet frame, a person or a calm place; a bell rings' },
    sand:   { photos: 3, caps: 2, what: 'going further: wide, empty, open spaces; the city sounds fall away to wind' },
    build:  { photos: 1, caps: 2, what: 'almost there: ONE photo, shown three times, zooming further in each time; the music builds, then one beat of silence. The best is a sunset, a light, a face turned away. Its second caption is the moment just before the payoff' },
    drop:   { photos: 5, caps: 0, what: 'the payoff, the drop: the most joyful, energetic photos; the big word is shown here, no captions' },
    night:  { photos: 2, caps: 2, what: 'the quiet ending: darker or softer frames; the last caption closes the story' },
  };

  // the saved Jaisalmer reel: the laptop reel's shots, with a story told in the traveller's voice
  const S = (at, p, c0, c1, grade) => ({ at, p, c0, c1, grade });
  const JAISALMER = {
    title: 'The Unfinished Tune', word: 'JAISALMER', place: 'Jaisalmer', mood: 'folk',
    sections: ['open', 'walk', 'bazaar', 'fort', 'still', 'sand', 'build', 'drop', 'night'],
    shots: [
      S([0, 0], 12, [0.40, 0.52, 1.0], [0.40, 0.48, 1.18], 'morning'), S([2, 0], 12, [0.33, 0.58, 2.3], [0.36, 0.56, 2.5], 'morning'), S([3, 0], 12, [0.35, 0.25, 2.6], [0.35, 0.22, 2.9], 'morning'),
      S([4, 0], 14, [0.50, 0.45, 1.0], [0.50, 0.42, 1.15], 'dawn'), S([5, 0], 16, [0.36, 0.55, 1.0], [0.40, 0.40, 1.12], 'morning'),
      S([6, 0], 9, [0.45, 0.50, 1.0], [0.62, 0.50, 1.0], 'bazaar'), S([6, 2], 9, [0.68, 0.32, 2.0], [0.68, 0.38, 2.2], 'bazaar'), S([7, 0], 10, [0.42, 0.50, 1.0], [0.48, 0.50, 1.0], 'bazaar'),
      S([7, 2], 10, [0.43, 0.75, 2.2], [0.40, 0.75, 2.4], 'bazaar'), S([8, 0], 8, [0.50, 0.50, 1.0], [0.52, 0.45, 1.1], 'bazaar'), S([8, 2], 8, [0.53, 0.33, 2.4], [0.53, 0.31, 2.7], 'bazaar'),
      S([9, 0], 4, [0.50, 0.75, 1.6], [0.50, 0.35, 1.6], 'fort'), S([10, 0], 3, [0.72, 0.50, 1.0], [0.72, 0.42, 1.12], 'fort'), S([11, 0], 6, [0.50, 0.55, 1.0], [0.50, 0.42, 1.2], 'fort'),
      S([11, 2], 7, [0.50, 0.50, 1.0], [0.50, 0.42, 1.15], 'fort'), S([12, 0], 13, [0.50, 0.50, 1.0], [0.43, 0.36, 1.65], 'sadhu'),
      S([14, 0], 19, [0.45, 0.50, 1.0], [0.70, 0.50, 1.0], 'sand'), S([15, 0], 20, [0.60, 0.50, 1.0], [0.62, 0.55, 1.35], 'sand'), S([16, 0], 21, [0.58, 0.42, 1.3], [0.63, 0.36, 1.5], 'sand'),
      S([17, 0], 23, [0.55, 0.50, 1.0], [0.55, 0.48, 1.08], 'sunset'), S([18, 0], 23, [0.40, 0.40, 1.9], [0.40, 0.38, 2.1], 'sunset'), S([19, 0], 23, [0.53, 0.38, 2.4], [0.53, 0.36, 3.2], 'sunset'),
      S([20, 0], 22, [0.36, 0.50, 1.0], [0.58, 0.50, 1.0], 'joy'), S([20, 2], 22, [0.44, 0.40, 2.2], [0.44, 0.38, 2.4], 'joy'), S([21, 0], 18, [0.50, 0.50, 1.0], [0.50, 0.45, 1.12], 'sunset'),
      S([21, 2], 17, [0.35, 0.50, 1.0], [0.42, 0.50, 1.0], 'joy'), S([22, 0], 15, [0.28, 0.50, 1.0], [0.30, 0.42, 1.12], 'joy'), S([22, 2], 2, [0.55, 0.50, 1.0], [0.60, 0.45, 1.1], 'joy'),
      S([23, 0], 24, [0.45, 0.42, 1.15], [0.50, 0.40, 1.3], 'night'), S([24, 0], 11, [0.50, 0.45, 1.0], [0.50, 0.42, 1.15], 'night'),
    ],
    captions: [
      { from: [0, 0.1], to: [1, 3.6], text: 'On my first morning in Jaisalmer, a man was playing a tune.' },
      { from: [2, 0.1], to: [3, 3.6], text: 'It stopped halfway. Every time.' },
      { from: [4, 0.1], to: [5, 3.6], text: 'I couldn’t get it out of my head, so I went looking for the rest.' },
      { from: [6, 2.0], to: [8, 3.6], text: 'The bazaar hummed something close. Not quite.' },
      { from: [9, 0.5], to: [11, 3.6], text: 'The fort walls only echoed the half I knew.' },
      { from: [12, 0.5], to: [13, 3.8], text: 'Someone pointed past the city walls.' },
      { from: [14, 0.5], to: [15, 3.6], text: 'Past the cenotaphs of Bada Bagh…' },
      { from: [16, 0.2], to: [16, 3.8], text: '…into the Thar.' },
      { from: [17, 0.3], to: [18, 2.0], text: 'At the edge of the dunes, someone was playing it.' },
      { from: [18, 2.2], to: [19, 2.9], text: 'And this time, it didn’t stop.' },
      { from: [23, 0.3], to: [23, 3.8], text: 'I know how it ends now.' },
      { from: [24, 0.1], to: [24, 3.8], text: 'Some songs you have to travel for.' },
    ],
    end: { bg: { p: 24, grade: 'night', c: [0.5, 0.42, 1.15] } },
  };

  // the saved Apollo 11 reel: no fiction here (real people, real history); the dates and quote are on the record
  const APOLLO = {
    title: 'Eight Days in July', word: 'GIANT LEAP', place: 'Apollo 11', mood: 'calm',
    sub: 'Told with real NASA photos and their dates. The music was made in your browser.',
    sections: [
      { kind: 'open', photos: [1], captions: ['Three astronauts. One job.', 'Land on the Moon, and come home.'] },
      { kind: 'walk', photos: [2, 3], captions: ['July 16, 1969. Launch morning.'] },
      { kind: 'bazaar', photos: [6, 4, 5], captions: ['Crowds came to watch it go.'] },
      { kind: 'fort', photos: [7, 16, 9], captions: ['Earth shrank behind them. Houston watched.'] },
      { kind: 'still', photos: [15], captions: ['Two of them climbed into the Eagle.'] },
      { kind: 'sand', photos: [8, 14], captions: ['It went down on its own…', '…and landed. July 20.'] },
      { kind: 'build', photos: [10], captions: ['Then the hatch opened.', 'One small step…'] },
      { kind: 'drop', photos: [11, 12, 13, 18, 19], captions: [] },
      { kind: 'night', photos: [17, 20], captions: ['July 24: home, in the Pacific.', 'The Moon looks different now.'] },
    ],
  };

  // ---------------------------------------------------------------- choosing photos for sections (no AI)
  const asp = p => p.w / p.h;
  const SCORE = {   // how well a photo suits each section
    open: p => 3 * p.skin + p.std / 90 + 0.2 * p.sat,
    build: p => 2 * (p.warm + p.red) + (p.mean < 150 ? 0.3 : 0) + 0.5 * p.sat,
    drop: p => 2 * p.sat + p.skin + p.mean / 255,
    night: p => 2 * (1 - p.mean / 255),
    bazaar: p => 2.5 * p.sat + 0.5 * p.skin,
    fort: p => p.std / 60 + p.warm - p.skin,
    sand: p => Math.min(2, asp(p)) - p.std / 80 + 0.5 * p.warm,
    walk: p => p.mean / 255 + p.blue,
    still: p => p.skin + (1 - p.sat),
  };
  // a small seeded random number generator: the same seed gives the same cut, a new seed (Remix) a different one
  function rng(seed) { let s = (Math.imul(seed | 0, 2654435761) >>> 0) || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296 } }
  function assign(photos, sections, seed = 0) {
    const all = photos.map((_, i) => i + 1), used = new Set(), out = {}, R = seed ? rng(seed) : null, jit = {};
    const sc = (kind, n) => { const k = kind + n; if (!(k in jit)) jit[k] = R ? 0.55 + 0.9 * R() : 1; return SCORE[kind](photos[n - 1]) * jit[k] };
    const pick = (kind, k) => {
      const ranked = [...all].sort((a, b) => sc(kind, b) - sc(kind, a));
      const got = ranked.filter(n => !used.has(n)).slice(0, k);
      for (const n of ranked) if (got.length < k && !got.includes(n)) got.push(n);   // too few photos: reuse the best fits
      got.forEach(n => used.add(n)); return got;
    };
    // the photos that carry the story are chosen first, then the rest
    const order = ['open', 'build', 'night', 'drop', 'bazaar', 'fort', 'sand', 'walk', 'still'].filter(k => sections.includes(k));
    for (const k of order) out[k] = pick(k, k === 'open' ? 1 : k === 'drop' ? Math.min(5, Math.max(2, photos.length - used.size)) : ROLE[k].photos);
    return out;
  }

  // a short story template that fits any photos: a feeling to find, a search, the payoff on the drop
  const TEMPLATE = {
    open: [p => p ? `${p}. I’d been meaning to come for years.` : 'Some places you carry around for years before you go.', () => 'It never quite matched the picture in my head.'],
    walk: [() => 'So I went to find the real one.'],
    bazaar: [() => 'Loud, bright, everywhere at once. Close.'],
    fort: [() => 'I looked closer. Still not it.'],
    still: [() => 'Then I stopped looking.'],
    sand: [() => 'Further out, it got quiet…', () => '…and quieter.'],
    build: [() => 'And right at the end of the day…', () => 'there it was.'],
    night: [() => 'That was the picture in my head.', p => p ? `Thank you, ${p}.` : 'Now it’s here too.'],
  };
  /* more short stories for any photos (no AI): each fills the same caption slots (open 2, walk 1, bazaar 1, fort 1, still 1,
     sand 2, build 2, night 2; the drop has its big word). Lightly made up; the end card says so. p is the place, if given. */
  const TALES = {
    search: { name: 'The search', title: p => p ? `Finding ${p}` : 'The Picture in My Head', word: 'THERE IT IS', caps: TEMPLATE },
    postcard: { name: 'Postcard', title: p => p ? `Greetings from ${p}` : 'Wish You Were Here', word: 'GREETINGS', caps: {
      open: [p => p ? `Dear you, greetings from ${p}.` : 'Dear you,', () => 'I wish you could see this.'], walk: [() => 'The mornings start slow here.'],
      bazaar: [() => 'Everything is louder than at home.'], fort: [() => 'I keep finding little things to show you.'], still: [() => 'This one made me think of you.'],
      sand: [() => 'I went a little further…', () => '…to find the best view.'], build: [() => 'Saving the best for last…', () => 'here it is.'], night: [() => 'Wish you were here.', () => 'Love, me.'] } },
    countdown: { name: 'Countdown', title: () => 'Things I Didn’t Plan For', word: 'THIS ONE', caps: {   // n: the item's number, counted over the slots this reel has
      open: [() => 'Things I didn’t plan for.', () => 'In order.'], walk: [(p, n) => `${n}. The early start.`], bazaar: [(p, n) => `${n}. The noise and the colour.`],
      fort: [(p, n) => `${n}. Details nobody else noticed.`], still: [(p, n) => `${n}. A minute to myself.`], sand: [(p, n) => `${n}. The long way round…`, () => '…worth it.'],
      build: [(p, n) => `${n}. The light.`, (p, n) => `${n}. This.`], night: [(p, n) => `${n}. Wanting to do it all again.`, () => 'Same time next year?'] } },
    future: { name: 'Note to future me', title: () => 'Note to Future Me', word: 'REMEMBER', caps: {
      open: [() => 'Note to future me:', () => 'remember this one.'], walk: [() => 'Remember how quietly it started.'], bazaar: [() => 'Remember the noise and the crowd.'],
      fort: [() => 'Remember to look closer.'], still: [() => 'Remember to stop sometimes.'], sand: [() => 'Remember going further…', () => '…even when you were tired.'],
      build: [() => 'And remember this moment…', () => 'exactly like this.'], night: [() => 'You were happy here.', p => p ? `Come back to ${p}.` : 'Come back.'] } },
    little: { name: 'The little things', title: () => 'The Little Things', word: 'LITTLE THINGS', caps: {
      open: [() => 'It’s never the big moments.', () => 'It’s the little things.'], walk: [() => 'Slow starts.'], bazaar: [() => 'Too many snacks.'], fort: [() => 'The bits in between.'],
      still: [() => 'Quiet, for a second.'], sand: [() => 'Wandering off…', () => '…on purpose.'], build: [() => 'And then, out of nowhere…', () => 'the best part.'],
      night: [() => 'The little things.', () => 'That’s the whole story.'] } },
    pov: { name: 'POV', title: () => 'POV: Just a Quick Trip', word: 'NO NOTES', caps: {
      open: [() => 'POV: you said', () => '“just a quick one”.'], walk: [() => 'At first: very calm. Very normal.'], bazaar: [() => 'Then: chaos.'], fort: [() => 'Main character moment.'],
      still: [() => 'Pretending to be deep.'], sand: [() => 'Got slightly lost…', () => '…found something better.'], build: [() => 'Then this happened.', () => 'No notes.'],
      night: [() => 'A quick one, they said.', () => 'Already planning the next.'] } },
    trailer: { name: 'Trailer', title: p => p ? `${p}: The Reel` : 'Coming Soon', word: 'NOW SHOWING', caps: {
      open: [() => 'In a world of camera rolls…', () => 'one set of photos…'], walk: [() => '…set out on a journey.'], bazaar: [() => 'There would be crowds.'], fort: [() => 'There would be details.'],
      still: [() => 'There would be silence.'], sand: [() => 'And just when it seemed over…', () => '…'], build: [() => 'it was only the beginning.', () => 'Coming soon.'],
      night: [p => p ? `${p}.` : 'The reel.', () => 'Now showing.'] } },
    thanks: { name: 'Thank you', title: p => p ? `Thank You, ${p}` : 'A Thank You Note', word: 'THANK YOU', caps: {
      open: [p => p ? `Thank you, ${p}.` : 'A thank you note.', () => 'For all of this.'], walk: [() => 'For the slow start.'], bazaar: [() => 'For the noise and the colour.'],
      fort: [() => 'For the things we almost missed.'], still: [() => 'For a quiet minute.'], sand: [() => 'For the long way round…', () => '…and the view at the end.'],
      build: [() => 'For the best part…', () => 'right here.'], night: [() => 'For all of it.', () => 'Thank you.'] } },
  };
  const TALE_ORDER = Object.keys(TALES);
  // dates, for captions that only say what the photos' own dates show
  const WD = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], MO = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const dayOf = p => p.day || (p.t ? new Date(p.t).toISOString().slice(0, 10) : null);
  const dparts = d => { const [y, m, dd] = d.split('-').map(Number); return { y, wd: WD[new Date(Date.UTC(y, m - 1, dd)).getUTCDay()], short: `${dd} ${MO[m - 1]}`, ms: Date.UTC(y, m - 1, dd) } };
  const partOf = h => h == null ? '' : h < 5 ? 'Late at night' : h < 12 ? 'Morning' : h < 17 ? 'Afternoon' : h < 21 ? 'Evening' : 'Night';

  /* the plan with no AI. photos may carry t (ms), day ('YYYY-MM-DD', local) and hour (local) from their EXIF dates.
     - dated photos: the reel follows the order they were taken in, and the captions only say what the dates show
     - lines: the viewer's own words, spread over the caption slots in order
     - otherwise: the short story template above (the end card says it is partly made up)
     seed: 0 for the first cut; Remix passes 1, 2, 3… for different photo picks and a different look. */
  // tale: 'dates', one of TALES, or '' (dated photos start on their dates; Remix moves on through the stories)
  function auto(photos, { place = '', title = '', word = '', lines = null, seed = 0, tale = '' } = {}) {
    const n = photos.length, sections = sectionsFor(n), by = assign(photos, sections, seed), P = place.trim(), T = title.trim();
    let secs = sections.map(k => ({ kind: k, photos: by[k] }));
    const days = [...new Set(photos.map(dayOf).filter(Boolean))].sort(), dated = photos.filter(p => p.t).length >= Math.max(3, n * 0.6);
    if (dated) {   // the same photos, in the order they were taken
      const ord = secs.flatMap(s => s.photos).sort((a, b) => (photos[a - 1].t || Infinity) - (photos[b - 1].t || Infinity));
      let i = 0; secs = secs.map(s => ({ kind: s.kind, photos: s.photos.map(() => ord[i++]) }));
    }
    const look = seed ? ['', 'soft', 'bold'][seed % 3] : '', mood = window.Music ? window.Music.moodFor(photos) : 'folk';
    const L = (lines || []).map(t => String(t).replace(/\s+/g, ' ').trim().slice(0, 90)).filter(Boolean);
    if (L.length) {   // your words, in order: the first line opens, the last one closes, the rest spread between
      const slots = []; secs.forEach((s, i) => { s.captions = new Array(ROLE[s.kind].caps).fill(''); for (let k = 0; k < ROLE[s.kind].caps; k++) slots.push([i, k]) });
      const use = L.slice(0, slots.length);
      use.forEach((t, i) => { const at = use.length === 1 ? 0 : Math.round(i * (slots.length - 1) / (use.length - 1)), [si, k] = slots[at]; secs[si].captions[k] = t });
      return { title: P || T || 'My story', word: (P || word || 'THIS ONE').toUpperCase().slice(0, 14), place: P, mood, look, sections: secs,
               sub: `Told with {n} of your photos, in your own words. The music was made in your browser.` };
    }
    const useDates = dated && days.length && (tale === 'dates' || (!tale && !seed));
    if (useDates) {
      const first = dparts(days[0]), last = dparts(days[days.length - 1]), span = Math.round((last.ms - first.ms) / 864e5) + 1;
      const label = p => { const d = dayOf(p); if (!d) return ''; const q = dparts(d);
        return days.length < 2 ? partOf(p.hour) : span <= 14 ? `Day ${Math.round((q.ms - first.ms) / 864e5) + 1} · ${q.wd}` : `${q.short}${first.y !== last.y ? ' ' + q.y : ''}` };
      const full = `${first.wd}, ${first.short} ${first.y}`, name = P || T;
      let shown = label(photos[secs[0].photos[0] - 1]);
      secs.forEach(s => {
        const caps = ROLE[s.kind].caps; s.captions = new Array(caps).fill('');
        if (s.kind === 'open') { s.captions = [name || full, name ? full : days.length > 1 ? `${span} days` : partOf(photos[s.photos[0] - 1].hour)]; return }
        if (!caps) return;
        const lb = label(photos[s.photos[0] - 1]); if (lb && lb !== shown) { s.captions[0] = lb; shown = lb }
        if (s.kind === 'night') s.captions[1] = `${n} photos${days.length > 1 ? `, ${span} days` : ''}.`;
      });
      return { tale: 'dates', title: name || (days.length > 1 ? `${first.short}${first.y !== last.y ? ' ' + first.y : ''} – ${last.short} ${last.y}` : full), word: (P || word || (days.length > 1 ? `${span} DAYS` : 'THAT DAY')).toUpperCase().slice(0, 14),
               place: P, mood, look, sections: secs, sub: `Told with {n} of your photos, in the order they were taken. The music was made in your browser.` };
    }
    const id = TALES[tale] ? tale : TALE_ORDER[((dated ? seed - 1 : seed) % TALE_ORDER.length + TALE_ORDER.length) % TALE_ORDER.length], tl = TALES[id];
    return {
      tale: id, title: tl.title(P) || T, word: (P && id === 'search' ? P : tl.word).toUpperCase().slice(0, 14), place: P, mood, look,
      sections: (() => { let n = 0; return secs.map(s => ({ ...s, captions: (tl.caps[s.kind] || []).map(f => f(P, f.length > 1 ? ++n : n)) })) })(),
    };
  }

  // ---------------------------------------------------------------- the model writes the story
  function prompt(n, { place = '', labels = '', pure = false } = {}) {
    const sections = sectionsFor(n);
    if (pure) return promptPure(n, sections, { place, labels });
    return `You are writing and directing a short Instagram reel made from a photo archive. Attached is ONE contact sheet: ${n} photos, numbered in yellow.${place ? ` The owner says they are from: ${place.slice(0, 40)}.` : ''}${labels ? ` ${labels}` : ''}

The reel is cut to music written in code, with a fixed arc: a tune keeps stopping on an unresolved note, as if something is missing; the search goes on through the middle; the music builds; ONE beat of silence; then the drop, where the tune finally carries on with the whole band (the payoff); then a quiet ending. Write ONE connected story that follows this arc: something wanted or missing at the start, a search, the payoff on the drop, a closing line. Each caption should lead into the next, so the photos feel connected. A little fiction is welcome (a narrator, a feeling, a small quest), but keep it believable for these photos: nothing the photos contradict, no names for people, no words put in the mouths of real people, no made-up facts about real events.

The reel's sections, in this order (all of them, no others):
${sections.map(k => `- ${k} (${LEN[k]} bars): ${ROLE[k].what}. Photos: ${ROLE[k].photos}. Captions: ${ROLE[k].caps}.`).join('\n')}

Also write the music, in "music":
- "mood": folk (heritage, markets, villages, travel with a past), calm (family, nostalgia, nature, quiet moments, history), pop (friends, trips, parties, bright days), edm (sports, nightlife, festivals, big energy), lofi (evenings in, cafes, rainy days, city walks), acoustic (outdoors, road trips, family, small happy moments) or cinematic (mountains, big journeys, milestones, finish lines). Pick what suits these photos and this story.
- "key": a note name such as "D" or "F#"; "scale": major, minor, dorian, mixolydian, phrygian, harmonic minor or bhairav.
- "motif": the tune, as [[degree, beats], ...] adding up to exactly 8 beats. It is the phrase that keeps stopping short, so it must NOT end on degree 0 or 7.
- "resolve": the same tune finally finished, 12 beats, ending on degree 7. It plays on the drop, so make it sound like the obvious answer to the motif (start like it, then go home).
Degrees: 0 is the key note, 1 to 6 the scale steps above it, 7 the octave, negative numbers below. Beats: 0.25 to 4. Keep it singable: mostly steps, a few leaps, a clear rhythm.

Rules: pick the photos that suit each section; use a photo only once if you can. Captions: first person or close third person, at most 10 words each, plain and specific to what is in the photos; no hashtags or emoji. "word" is ONE big word shown on the drop (a place or the story's theme, max 12 letters). "title" is the story's title for the end card (2-5 words).
Reply with ONLY JSON: {"title":"","word":"","logline":"one sentence","music":{"mood":"","key":"","scale":"","motif":[[0,1]],"resolve":[[0,1]]},"sections":[{"kind":"open","photos":[1],"captions":["",""]}]}`;
  }
  /* the reel with original photos (the claude.ai version): no captions, no words over the photos, no colour edits. The model
     picks the photos, their order and a crop for each, and writes the music; the page only moves a 9:16 window over each photo. */
  function promptPure(n, sections, { place = '', labels = '' } = {}) {
    return `You are directing a short Instagram reel made from a photo archive. Attached is ONE contact sheet: ${n} photos, numbered in yellow.${place ? ` The owner says they are from: ${place.slice(0, 40)}.` : ''}${labels ? ` ${labels}` : ''}

The photos stay exactly as they are: no filters, no colour edits, no captions, no words over them. Tell the story only with which photos you pick, their order, how each one is cropped, and the music you write. The reel is a 9:16 vertical frame; the page moves that frame slowly over each photo (pans, push-ins, close-ups) on the beat of your music.

The music has a fixed arc: a tune keeps stopping on an unresolved note, as if something is missing; the search goes on through the middle; the music builds; ONE beat of silence; then the drop, where the tune finally carries on with the whole band (the payoff); then a quiet ending. Order the photos so they follow that arc.

The reel's sections, in this order (all of them, no others):
${sections.map(k => `- ${k} (${LEN[k]} bars): ${ROLE[k].what.replace('; the big word is shown here, no captions', '').replace(/\. Its second caption is.*$/, '')}. Photos: ${ROLE[k].photos}.`).join('\n')}

Crops, in "crops": for every photo you use, {"photo": number, "x": 0..1, "y": 0..1, "zoom": 1..2.5}. x and y are the centre of what matters in that photo (0,0 is its top left), measured on the photo itself; zoom is how tight its close-ups go (1 shows as much of the photo as a 9:16 frame can, 2 is twice as close). Put the centre on a face, a subject or the strongest shape, never on empty sky or the photo's edge unless that is the point. Use a low zoom for wide, busy or soft photos.

Music, in "music":
- "mood": folk (heritage, markets, villages, travel with a past), calm (family, nostalgia, nature, quiet moments, history), pop (friends, trips, parties, bright days), edm (sports, nightlife, festivals, big energy), lofi (evenings in, cafes, rainy days, city walks), acoustic (outdoors, road trips, family, small happy moments) or cinematic (mountains, big journeys, milestones, finish lines).
- "bpm": the tempo, 72 to 130.
- "key": a note name such as "D" or "F#"; "scale": major, minor, dorian, mixolydian, phrygian, harmonic minor or bhairav.
- "motif": the tune, as [[degree, beats], ...] adding up to exactly 8 beats. It is the phrase that keeps stopping short, so it must NOT end on degree 0 or 7.
- "resolve": the same tune finally finished, 12 beats, ending on degree 7. It plays on the drop: the obvious answer to the motif (start like it, then go home).
- "home": the quiet ending, 8 beats, ending on degree 0 or 7.
Degrees: 0 is the key note, 1 to 6 the scale steps above it, 7 the octave, negative numbers below. Beats: 0.25 to 4. Keep it singable: mostly steps, a few leaps, a clear rhythm.

Rules: pick the photos that suit each section; use a photo only once if you can. "title" is the reel's title for the end card and the file name (2-5 words, nothing the photos do not show, no names for people).
Reply with ONLY JSON: {"title":"","logline":"one sentence on how the photos are ordered","music":{"mood":"","bpm":100,"key":"","scale":"","motif":[[0,1]],"resolve":[[0,1]],"home":[[0,1]]},"sections":[{"kind":"open","photos":[1]}],"crops":[{"photo":1,"x":0.5,"y":0.5,"zoom":1.5}]}`;
  }
  function fromSpec(j, n, { place = '' } = {}) {
    const want = sectionsFor(n), got = Array.isArray(j.sections) ? j.sections : [], str = (s, m) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, m);
    const sections = want.map(k => {
      const s = got.find(x => x && x.kind === k) || {}, ph = (s.photos || []).map(Number).filter(v => Number.isInteger(v) && v >= 1 && v <= n);
      return { kind: k, photos: ph, captions: (s.captions || []).map(c => str(c, 90)).filter(Boolean).slice(0, ROLE[k].caps) };
    });
    if (sections.filter(s => s.photos.length).length < want.length - 1) throw new Error('the plan left out too many sections');
    const mu = j.music && typeof j.music === 'object' ? j.music : {}, M = window.Music;
    const mood = M && M.MOODS[mu.mood] ? mu.mood : null, tune = mu.motif || mu.key || mu.scale ? { key: str(mu.key, 3), scale: str(mu.scale, 20).toLowerCase(), motif: mu.motif, resolve: mu.resolve, home: mu.home } : null;
    const bpm = isFinite(+mu.bpm) && +mu.bpm > 0 ? Math.round(clamp(+mu.bpm, 70, 132)) : null;
    // the model's crops: the centre of what matters in each photo and how close its close-ups go
    const crops = {}; for (const c of Array.isArray(j.crops) ? j.crops : []) { const p = Number(c && c.photo);
      if (Number.isInteger(p) && p >= 1 && p <= n && isFinite(+c.x) && isFinite(+c.y)) crops[p] = { x: clamp(+c.x, 0, 1), y: clamp(+c.y, 0, 1), zoom: clamp(+c.zoom || 1.6, 1, 2.8) } }
    return { title: str(j.title, 40) || 'A Story', word: str(j.word, 14).toUpperCase() || (place || 'THIS').toUpperCase(), place, logline: str(j.logline, 200), mood, tune, bpm, crops, model: true, sections };
  }

  // ---------------------------------------------------------------- spec -> shots and captions on the beat
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  function zmax(p) { const ch = p.w / p.h > 9 / 16 ? p.h : p.w * 16 / 9; return clamp(ch / 720, 1.05, 2.8) }   // don't zoom past the photo's resolution
  function moves(p, kind, k, crop, pan = 0.18) {   // camera moves: wide (pan or push), close, closer, tilt, slow push-in; pan: how far a wide photo's frame travels
    if (crop) return cropMoves(p, kind, k, crop);
    const [fx, fy] = (kind === 'close' || kind === 'closer') && p.face && p.skin > 0.06 ? p.face : p.focus || [0.5, 0.5], zm = zmax(p), z = v => Math.min(zm, v), land = asp(p) > 1.2;   // close-ups go to a face if there is one (sand and wood pass for skin, so only with real skin in the frame)
    // a wide photo fills the 9:16 frame and the frame travels across it (left to right, then right to left), so nothing is
    // shown small on a blurred copy and most of the photo is seen; close-ups stay gentle (a wide photo's 9:16 window is already close)
    const sweep = zz => k % 2 ? [[clamp(fx + pan, 0, 1), fy, 1], [clamp(fx - pan, 0, 1), fy, zz]] : [[clamp(fx - pan, 0, 1), fy, 1], [clamp(fx + pan, 0, 1), fy, zz]];
    if (kind === 'wide') return land ? sweep(z(1.04)) : [[fx, fy, 1], [fx, fy - 0.03, z(1.12)]];
    if (kind === 'close') return land ? [[fx, fy, 1], [fx, fy - 0.02, z(1.1)]] : [[fx, fy, z(1.45)], [fx, fy - 0.02, z(1.6)]];
    if (kind === 'closer') return land ? [[fx, fy - 0.02, z(1.15)], [fx, fy - 0.03, z(1.3)]] : [[fx, fy - 0.03, z(1.75)], [fx, fy - 0.04, z(2.0)]];
    if (kind === 'tilt') { if (land) return sweep(1); const t = z(1.3); return [[fx, 0.7, t], [fx, 0.4, t]] }
    return land ? [[clamp(fx + (k % 2 ? pan : -pan), 0, 1), fy, 1], [fx, fy, z(1.15)]] : [[0.5, 0.5, 1], [fx, fy, z(1.3)]];   // push: travel to the subject, moving in
  }
  // the same moves around a crop a model chose: its centre, and its zoom for the close-ups (wide shots stay near the whole frame)
  function cropMoves(p, kind, k, { x, y, zoom }) {
    const zm = zmax(p), z = v => Math.max(1, Math.min(zm, v)), Z = z(zoom), land = asp(p) > 1.2;
    if (kind === 'wide') return land ? (k % 2 ? [[clamp(x + 0.12, 0, 1), y, 1], [clamp(x - 0.04, 0, 1), y, z(1.08)]] : [[clamp(x - 0.12, 0, 1), y, 1], [clamp(x + 0.04, 0, 1), y, z(1.08)]]) : [[x, y, 1], [x, y, z(Math.min(1.2, Z))]];
    if (kind === 'close') return [[x, y, z(Z * 0.9)], [x, y, Z]];
    if (kind === 'closer') return [[x, y, Z], [x, y, z(Z * 1.2)]];
    if (kind === 'tilt') { const t = z(Math.min(1.6, Z)); return [[x, clamp(y + 0.25, 0, 1), t], [x, clamp(y - 0.1, 0, 1), t]] }
    return [[0.5, 0.5, 1], [x, y, Z]];   // push
  }
  // shots in each section: [bar offset, which of the section's photos, camera move]
  const SHOTS = {
    open: [[0, 0, 'wide'], [2, 0, 'close'], [3, 0, 'closer']],
    walk: [[0, 0, 'wide'], [1, 1, 'wide']],
    bazaar: [[0, 0, 'wide'], [0.5, 0, 'close'], [1, 1, 'wide'], [1.5, 1, 'close'], [2, 2, 'wide'], [2.5, 2, 'close']],
    fort: [[0, 0, 'tilt'], [1, 1, 'wide'], [2, 2, 'push'], [2.5, 3, 'wide']],
    still: [[0, 0, 'push']],
    sand: [[0.5, 0, 'wide'], [1.5, 1, 'push'], [2.5, 2, 'close']],
    build: [[0, 0, 'wide'], [1, 0, 'close'], [2, 0, 'closer']],
    drop: [[0, 0, 'wide'], [0.5, 0, 'close'], [1, 1, 'wide'], [1.5, 2, 'wide'], [2, 3, 'wide'], [2.5, 4, 'wide']],
    night: [[0, 0, 'push'], [1, 1, 'push']],
  };
  const CAPS = {   // caption slots in each section: [from bar, beat], [to bar, beat]
    open: [[[0, 0.1], [1, 3.6]], [[2, 0.1], [3, 3.6]]], walk: [[[0, 0.1], [1, 3.6]]], bazaar: [[[0, 2.0], [2, 3.6]]], fort: [[[0, 0.5], [2, 3.6]]],
    still: [[[0, 0.5], [1, 1.8]]], sand: [[[0.5, 0.5], [1.5, 3.6]], [[2.5, 0.2], [2.5, 3.8]]], build: [[[0, 0.3], [1, 2.0]], [[1, 2.2], [2, 2.9]]],
    night: [[[0, 0.3], [0, 3.8]], [[1, 0.1], [1, 3.8]]],
  };
  const GRADE_OF = { open: 'morning', walk: 'soft', bazaar: 'bazaar', fort: 'fort', still: 'sadhu', sand: 'sand', build: 'sunset', drop: 'joy' };

  /* the cut: how often the picture changes. story: the shots above. beat: a new photo on every beat in the busy parts and
     every two beats elsewhere, walking through all the photos, with fewer words. slow: one photo a bar, slow moves.
     The build keeps its three zooms in every cut: it is what the silent beat and the drop hang on. */
  const CUTS = { story: 'Normal', beat: 'Fast cuts', slow: 'Slow' };
  function cutShots(kind, bars, cut) {
    if (cut === 'story' || kind === 'build' || !CUTS[cut]) return SHOTS[kind];
    const step = cut === 'slow' ? 1 : ['bazaar', 'drop', 'walk'].includes(kind) ? 0.25 : 0.5, out = [];
    for (let o = 0, j = 0; o < bars - 1e-9; o += step, j++) out.push([o, j, cut === 'slow' ? (j % 2 ? 'wide' : 'push') : (j % 3 === 2 ? 'close' : 'wide')]);
    return out;
  }
  /* pure: the photos as they are (the claude.ai version): no grades, vignettes or flashes, no captions or big word,
     and a plain end card with the title and the credits */
  function build(spec, photos, { credit = '', cut = 'story', pure = false } = {}) {
    const lay = window.Folk.layout(spec.sections.map(s => typeof s === 'string' ? s : s.kind)), total = lay.reduce((a, s) => a + s.bars, 0);
    const kinds = lay.map(s => s.kind), endAt = total - 2, bar = (b, beat) => [Math.floor(b + 1e-9), beat + (b - Math.floor(b + 1e-9)) * 4];
    let shots, captions;
    if (spec.shots) { shots = spec.shots; captions = spec.captions }
    else {
      shots = []; captions = [];
      // the beat cut walks through every photo: the plan's own picks in order first, then the rest
      const timed = photos.filter(p => p.t).length >= photos.length * 0.6;   // dated photos: every one of them, in the order they were taken
      const pool = timed ? photos.map((_, i) => i + 1).sort((a, b) => (photos[a - 1].t || Infinity) - (photos[b - 1].t || Infinity))
        : [...new Set([...spec.sections.flatMap(s => s.photos || []), ...photos.map((_, i) => i + 1)])]; let k = 0;
      lay.forEach((L, i) => {
        const s = spec.sections[i], ph = s.photos.length ? s.photos : [1 + (i % photos.length)];
        for (const [off, j, mv] of cutShots(L.kind, L.bars, cut)) {
          const p = cut === 'beat' && L.kind !== 'build' ? pool[k++ % pool.length] : ph[j % ph.length], info = photos[p - 1], [c0, c1] = moves(info, mv, shots.length, spec.crops && spec.crops[p], cut === 'beat' ? 0.07 : 0.18);
          const g0 = L.kind === 'night' ? (info.mean < 95 ? 'night' : 'dawn') : GRADE_OF[L.kind];
          const grade = spec.look === 'soft' && L.kind !== 'night' ? (L.kind === 'drop' || L.kind === 'build' ? 'sunset' : 'soft') : spec.look === 'bold' && L.kind !== 'night' ? (L.kind === 'build' ? 'sunset' : 'joy') : g0;
          shots.push({ at: bar(L.bar + off, 0), p, c0, c1, grade });
        }
        if (cut !== 'beat' || ['open', 'build', 'night'].includes(L.kind)) (CAPS[L.kind] || []).forEach(([a, b], k) => { const t = s.captions && s.captions[k]; if (t) captions.push({ from: bar(L.bar + a[0], a[1]), to: bar(L.bar + b[0], b[1]), text: t }) });
      });
      shots = shots.filter(s => s.at[0] + s.at[1] / 4 < endAt);
    }
    const drop = lay.find(s => s.kind === 'drop'), last = shots[shots.length - 1];
    const used = new Set(shots.map(s => s.p)).size;
    if (pure) return {
      sections: kinds, mood: spec.mood || null, tune: spec.tune || null, bpm: spec.bpm || null, grades: GRADES, pure: true, captions: [], title: null,
      shots: shots.map(s => ({ ...s, grade: 'orig' })),
      end: { at: endAt, plain: true, bg: { p: last.p, grade: 'orig', c: [0.5, 0.5, 1] }, title: spec.title.toUpperCase(),
             sub: `${used} real photos, not edited.${spec.model ? ' Claude chose them, their order and their crops.' : ''} The music was made in your browser.`, credit },
    };
    return {
      sections: kinds, mood: spec.mood || null, tune: spec.tune || null, grades: GRADES, shots, captions,
      title: drop ? { from: [drop.bar, 0.02], to: [drop.bar + 1, 0], text: spec.word } : null,
      end: { at: endAt, bg: (spec.end && spec.end.bg) || { p: last.p, grade: last.grade, c: [0.5, 0.45, 1.1] }, title: spec.title.toUpperCase(),
             sub: spec.sub ? spec.sub.replace('{n}', used) : `A story told with ${used} real photos. The story is partly made up; the music was made in your browser.`, credit },
    };
  }

  window.ReelPlan = { CUTS, TALES, GRADES, JAISALMER, APOLLO, ROLE, sectionsFor, assign, auto, prompt, fromSpec, build };
})();
