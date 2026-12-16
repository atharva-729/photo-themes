/* Music: the moods a reel can have and the tune it plays. Every mood keeps the same sections and bar lengths as the
   folk score (reel/folk.js), so the pictures, captions, the silent beat and the drop line up whatever the music.

     folk   Rajasthani folk: tanpura, fiddle, algoza, dholak, khartal, nagara (reel/folk.js)        100 BPM
     calm   piano, strings, glockenspiel, brushed drums                                            84 BPM
     pop    plucks, claps, four-on-the-floor, bass, a bright lead                                  116 BPM
     edm    the same band with supersaw chords pumping to the kick, a sub, a riser and an impact   124 BPM
     lofi   dusty electric keys, vinyl crackle, a swung boom-bap beat, a sub                        80 BPM
     acoustic  strummed guitar (plucked strings), stomps, claps, shaker, glockenspiel, a whistle    96 BPM
     cinematic strings, a piano ostinato, big kettle drums, a horn line                             86 BPM

   TRACKS is the library: named tracks, each a style, a tempo and a tune, all cut to the same sections. trackFor(photos, k)
   picks one for a set of photos (k > 0 walks on through the library, for Remix).

   A tune: {key: 'D', scale: 'minor', motif: [[degree, beats], ...] (8 beats, the phrase that keeps stopping short),
   resolve: [[degree, beats], ...] (12 beats, the same idea finally finished, on the drop), home (optional, 8 beats)}.
   Degrees count steps of the scale from the key note: 0 is the key note, 7 the octave above, negative below.
   Music.score(sections, {mood, tune, onStep}) -> the same result as Folk.score(). */
(function () {
  'use strict';
  const S = window.Synth, SR = S.SR;
  const MOODS = { folk: { label: 'Folk', bpm: 100 }, calm: { label: 'Calm', bpm: 84 }, pop: { label: 'Pop', bpm: 116 }, edm: { label: 'EDM', bpm: 124 },
                  lofi: { label: 'Lo-fi', bpm: 80 }, acoustic: { label: 'Acoustic', bpm: 96 }, cinematic: { label: 'Cinematic', bpm: 86 } };
  const SCALES = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10], dorian: [0, 2, 3, 5, 7, 9, 10], mixolydian: [0, 2, 4, 5, 7, 9, 10],
                   phrygian: [0, 1, 3, 5, 7, 8, 10], 'harmonic minor': [0, 2, 3, 5, 7, 8, 11], bhairav: [0, 1, 4, 5, 7, 8, 11] };
  const KEYS = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };
  const HOME = [[2, 1], [1, 1], [-1, 1], [1, 1], [0, 4]];
  const DEFAULT = {
    folk: { key: 'D', scale: 'bhairav', motif: [[4, 2], [5, 1], [4, 1], [3, 1], [2, 1], [1, 2]], motif2: [[3, 1], [4, 1], [5, 1], [4, 1], [3, 1], [2, 1], [1, 2]],
            resolve: [[2, 1], [3, 1], [4, 1], [5, 1], [6, 1], [7, 3], [5, 0.5], [6, 0.5], [7, 1], [8, 1], [7, 1]], home: HOME },
    calm: { key: 'F', scale: 'major', motif: [[4, 1.5], [3, 0.5], [2, 1], [4, 1], [3, 2], [1, 2]], resolve: [[2, 1], [3, 1], [4, 2], [5, 1], [4, 1], [6, 2], [7, 4]], home: HOME },
    pop: { key: 'A', scale: 'major', motif: [[0, 0.5], [2, 0.5], [4, 1], [5, 0.5], [4, 0.5], [2, 1], [3, 1], [1, 3]],
           resolve: [[2, 0.5], [3, 0.5], [4, 1], [4, 0.5], [5, 0.5], [4, 1], [7, 1.5], [6, 0.5], [7, 2], [4, 1], [7, 3]], home: HOME },
    lofi: { key: 'Bb', scale: 'dorian', motif: [[4, 1], [2, 0.5], [3, 0.5], [1, 1], [2, 1], [4, 1.5], [3, 0.5], [1, 2]], resolve: [[4, 1], [2, 0.5], [3, 0.5], [4, 1], [5, 1], [6, 1.5], [5, 0.5], [4, 1], [6, 1], [7, 4]], home: HOME },
    acoustic: { key: 'G', scale: 'major', motif: [[0, 1], [2, 1], [4, 1.5], [2, 0.5], [3, 1], [2, 1], [1, 2]], resolve: [[0, 1], [2, 1], [4, 1.5], [2, 0.5], [4, 1], [5, 1], [6, 1], [7, 1], [7, 4]], home: HOME },
    cinematic: { key: 'C', scale: 'minor', motif: [[0, 2], [2, 1], [3, 1], [4, 2], [3, 1], [1, 1]], resolve: [[0, 1], [2, 1], [3, 1], [4, 2], [5, 1], [6, 2], [7, 4]], home: HOME },
    edm: { key: 'F', scale: 'minor', motif: [[0, 1], [2, 1], [4, 1], [3, 0.5], [2, 0.5], [1, 4]], resolve: [[4, 1], [3, 0.5], [4, 0.5], [6, 1], [7, 1], [6, 0.5], [4, 0.5], [2, 1], [4, 2], [7, 4]], home: HOME },
  };
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  // a phrase made safe to play: whole degrees in range, lengths in quarter beats, exactly `total` beats long
  function fit(list, total, { open = false, close = false } = {}) {
    if (!Array.isArray(list)) return null;
    const notes = list.map(x => Array.isArray(x) ? [Math.round(clamp(+x[0], -4, 10)), clamp(Math.round((+x[1] || 1) * 4) / 4, 0.25, 4)] : null).filter(x => x && isFinite(x[0]));
    const out = []; let acc = 0;
    for (const [d, l] of notes) { if (acc >= total - 1e-9) break; const L = Math.min(l, total - acc); out.push([d, L]); acc += L }
    if (out.length < 3) return null;
    if (acc < total) out[out.length - 1][1] += total - acc;
    const last = out[out.length - 1];
    if (open && (last[0] % 7 === 0)) last[0] = last[0] + 1;                 // the motif must not land home: that is the point
    if (close && last[0] !== 7 && last[0] !== 0) { if (last[1] >= 2) { last[1] -= 1; out.push([7, 1]) } else last[0] = 7 }   // the answer must
    return out;
  }
  function tuneOf(t, mood) {
    const d = DEFAULT[mood] || DEFAULT.folk, u = t || {};
    const scale = SCALES[String(u.scale || '').toLowerCase()] ? String(u.scale).toLowerCase() : d.scale, key = KEYS[u.key] !== undefined ? u.key : d.key;
    const motif = fit(u.motif, 8, { open: true }) || d.motif, resolve = fit(u.resolve, 12, { close: true }) || d.resolve, home = fit(u.home, 8, { close: true }) || d.home;
    const custom = motif !== d.motif || scale !== d.scale || key !== d.key;
    let sa = 261.63 * Math.pow(2, KEYS[key] / 12); if (sa > 330) sa /= 2;
    const steps = SCALES[scale], semi = deg => { const n = steps.length, o = Math.floor(deg / n); return 12 * o + steps[((deg % n) + n) % n] };
    const notes = list => { let t0 = 0; return list.map(([dg, l]) => { const r = [t0, semi(dg), l]; t0 += l; return r }) };   // [startBeat, semitones, beats], as Synth.phrase wants
    // the busy part's tune: the motif twice as fast, three times, the middle one a step higher
    const fast = []; for (let r = 0; r < 3; r++) motif.forEach(([dg, l]) => fast.push([dg + (r === 1 ? 1 : 0), l / 2]));
    const minorish = steps[2] === 3, prog = minorish ? [0, 5, 2, 6] : [0, 4, 5, 3];
    return { key, scale, sa, steps, semi, notes, motif, motif2: custom ? motif : (d.motif2 || motif), resolve, home, fast, custom, prog,
             chord: (bar, oct = 1) => [0, 2, 4].map(k => sa * oct * Math.pow(2, semi(prog[((Math.floor(bar) % 4) + 4) % 4] + k) / 12)),   // sections can start mid-bar
             root: (bar, oct = 0.25) => sa * oct * Math.pow(2, semi(prog[((Math.floor(bar) % 4) + 4) % 4]) / 12) };
  }

  // the frame every non-folk arrangement fills in; returns what Folk.score() returns
  async function run(sections, { bpm, seed = 7, onStep }, parts) {
    S.reseed(seed);
    const B = 60 / bpm, at = (b, beat = 0) => (b * 4 + beat) * B, secs = window.Folk.layout(sections), total = secs.reduce((a, s) => a + s.bars, 0), END = at(total);
    const ctx = { B, at, END, total, secs, mix: new S.Mix(END + 1), hits: [], gate: null, drop: null };
    const steps = secs.length + 3; let done = 0;
    const step = async what => { if (onStep) { onStep(what, done++, steps); await new Promise(r => { let d = false; const f = () => { if (!d) { d = true; setTimeout(r, 0) } }; requestAnimationFrame(f); setTimeout(f, 60) }) } };
    await step('tanpura'); if (parts.bed) parts.bed(ctx);
    for (let i = 0; i < secs.length; i++) { await step(secs[i].kind); const f = parts[secs[i].kind]; if (f) f(ctx, secs[i].bar, secs[i + 1]) }
    await step('reverb');
    if (ctx.gate) ctx.mix.gate(ctx.gate[0], ctx.gate[1]);
    let out = await ctx.mix.render(); const n = Math.floor(END * SR); out = { L: out.L.slice(0, n), R: out.R.slice(0, n) };
    const fz = Math.floor(2.5 * SR); for (let i = 0; i < fz; i++) { const g = 1 - i / (fz - 1); out.L[n - fz + i] *= g; out.R[n - fz + i] *= g }
    await step('master');
    const ds = secs.find(s => s.kind === 'drop'); out = S.master(out, ds ? [Math.floor(at(ds.bar) * SR), Math.floor(at(ds.bar + 3) * SR)] : null);
    return { ...out, beat: B, bpm, end: END, gate: ctx.gate, drop: ctx.drop, hits: ctx.hits, starts: Object.fromEntries(secs.map(s => [s.kind, at(s.bar)])), at };
  }
  const dropHits = (c, b0) => { c.drop = c.at(b0); c.hits.push(...[0, 0.5, 1, 1.5, 2, 2.5].map(x => [c.at(b0 + x), [130, 40, 50, 35, 35, 35][x * 2]]), [c.at(b0 + 3), 60]) };
  const silentBeat = (c, b0) => { c.gate = [c.at(b0 + 2, 3), c.at(b0 + 3)] };
  function accelerate(c, t0, beats, hit) {   // hits that speed up: half beats, quarter beats, eighths
    for (let t = t0, k = 0; t < t0 + beats * c.B - 1e-6; k++) { const p = (t - t0) / (beats * c.B); hit(t, p, k); t += p < 0.34 ? c.B / 2 : p < 0.67 ? c.B / 4 : c.B / 8 }
  }
  // note-by-note instruments (piano, pluck): one sound per note, held for its length plus a tail
  function notesAt(c, T, list, t0, sound, g, { pan = 0, verb = 0.3, oct = 1, tail = 0.8, fx } = {}) {
    for (const [s, m, l] of T.notes(list)) { let x = sound(T.sa * oct * Math.pow(2, m / 12), Math.min(4, l * c.B + tail)); if (fx) x = fx(x); c.mix.add(t0 + s * c.B, x, g, pan, verb) }
  }
  const legato = (c, T, list, t0, g, { oct = 1, hang = null, cut = 3200, pan = 0, verb = 0.3, fx } = {}) => {
    const p = S.phrase(T.notes(list), c.B, T.sa * oct, { glide: 0.05, hang }); let x = S.sawLead(p, cut); if (fx) x = fx(x); c.mix.add(t0, x, g, pan, verb);
  };
  const chords = (c, T, b0, bars, g, o = {}) => { for (let k = 0; k < bars; k++) c.mix.add(c.at(b0 + k), S.pad(T.chord(b0 + k, o.oct || 1), c.at(1) + 0.8, o), g, 0, o.verb ?? 0.4) };
  const shimmer = (c, T, b0) => { for (let k = 0; k < 2; k++) c.mix.add(c.at(b0 + k), S.bell(T.sa * 2 * Math.pow(2, T.semi(4 * k) / 12), 4), 0.12, 0.2, 0.6) };

  // ---------------------------------------------------------------- calm: piano and strings
  function calm(T) {
    const pno = (f, d) => S.piano(f, d), arp = (c, b0, bars, g, step = 0.5) => {
      for (let k = 0; k < bars; k++) { const ch = T.chord(b0 + k, 1), seq = [ch[0], ch[1], ch[2], ch[0] * 2, ch[2], ch[1]]; for (let j = 0; j < 4 / step; j++) c.mix.add(c.at(b0 + k, j * step), pno(seq[j % seq.length], 1.6), g, (j % 2 ? 0.25 : -0.25), 0.35) }
    };
    const brush = (c, b0, bars, g = 0.18) => { for (let k = 0; k < bars; k++) { c.mix.add(c.at(b0 + k, 0), S.kick(0.5), g * 1.6, 0, 0.1); c.mix.add(c.at(b0 + k, 2), S.kick(0.4), g * 1.2, 0, 0.1); [1, 3].forEach(b => c.mix.add(c.at(b0 + k, b), S.snare(0.5, 0.6), g, 0.1, 0.25)); for (let j = 0; j < 8; j++) c.mix.add(c.at(b0 + k, j / 2), S.shaker(j % 2 ? 0.6 : 1), g * 0.9, 0.3, 0.1) } };
    return {
      open(c, b0) { chords(c, T, b0, 4, 0.10, { cut: 1100, attack: 1.4 }); notesAt(c, T, T.motif, c.at(b0), pno, 0.3, { pan: -0.05 }); notesAt(c, T, T.motif2, c.at(b0 + 2), pno, 0.28, { tail: 2.4 }) },
      walk(c, b0) { chords(c, T, b0, 2, 0.09, { cut: 1300 }); arp(c, b0, 2, 0.16); for (let j = 0; j < 16; j++) c.mix.add(c.at(b0, j / 2), S.shaker(j % 2 ? 0.5 : 0.8), 0.12, 0.3, 0.1) },
      bazaar(c, b0) { chords(c, T, b0, 3, 0.10, { cut: 1600 }); arp(c, b0, 3, 0.12, 0.25); brush(c, b0, 3, 0.16); for (let k = 0; k < 3; k++) { c.mix.add(c.at(b0 + k), S.sub(T.root(b0 + k), 1.6), 0.3, 0, 0.05); c.mix.add(c.at(b0 + k, 2), S.sub(T.root(b0 + k), 1.4), 0.22, 0, 0.05) }
        notesAt(c, T, T.fast, c.at(b0), (f, d) => S.bell(f, Math.min(2, d)), 0.16, { oct: 2, pan: 0.2, verb: 0.35, tail: 0.5 }) },
      fort(c, b0) { chords(c, T, b0, 3, 0.11, { cut: 800, oct: 0.5 }); for (let k = 0; k < 3; k++) c.mix.add(c.at(b0 + k), S.sub(T.root(b0 + k, 0.5), 2.2), 0.35, 0, 0.3);
        notesAt(c, T, T.motif, c.at(b0), pno, 0.26, { verb: 0.5, fx: x => S.echo(x, c.B * 0.75, 0.45, 4) }); notesAt(c, T, T.motif.slice(-3).map((n, i, a) => i === a.length - 1 ? [n[0], 2] : n), c.at(b0 + 2), pno, 0.16, { verb: 0.6, fx: x => S.echo(x, c.B * 0.75, 0.45, 3) }) },
      still(c, b0) { c.mix.add(c.at(b0), S.bell(T.sa * 2, 6), 0.4, 0.1, 0.5); c.mix.add(c.at(b0 + 1), S.bell(T.sa * 1.5, 5), 0.25, -0.1, 0.5); chords(c, T, b0, 2, 0.07, { cut: 900, attack: 1.5 }) },
      sand(c, b0, next) { const until = next && next.kind === 'build' ? c.at(next.bar + 2, 3) : c.at(b0 + 4), d = until - c.at(b0), w = S.wind(d, 1);
        for (let j = 0; j < w.length; j++) { const t = j / SR; w[j] *= t < 3 ? t / 3 : t > d - 4 ? 1 - 0.85 * (t - (d - 4)) / 4 : 1 } c.mix.add(c.at(b0), w, 0.6, 0, 0.05);
        chords(c, T, b0, 4, 0.06, { cut: 700, attack: 2 }); [0.5, 1.5, 2.5].forEach(b => c.mix.add(c.at(b0 + b), S.kick(0.5), 0.2, 0, 0.2));
        notesAt(c, T, T.motif.slice(0, 3), c.at(b0 + 2.5, 0.5), pno, 0.1, { verb: 1.1, pan: 0.4, oct: 2 }) },
      build(c, b0) { notesAt(c, T, T.motif, c.at(b0), pno, 0.36); notesAt(c, T, T.motif.slice(-3), c.at(b0 + 2), pno, 0.4, { oct: 1 });
        for (let k = 0; k < 3; k++) c.mix.add(c.at(b0 + k), S.pad(T.chord(b0 + k, 1), c.at(1) + 0.6, { cut: 900 + 700 * k }), 0.08 + 0.05 * k, 0, 0.4);
        c.mix.add(c.at(b0 + 1), S.riser(c.at(1.75) - c.at(0)), 0.12, 0, 0.3);
        accelerate(c, c.at(b0 + 2), 3, (t, p, k) => c.mix.add(t, k % 2 ? S.snare(0.4 + 0.5 * p, 0.5) : S.kick(0.3 + 0.6 * p), 0.25, 0, 0.2)); silentBeat(c, b0) },
      drop(c, b0) { dropHits(c, b0); c.mix.add(c.at(b0), S.impact(1), 0.45, 0, 0.4);
        notesAt(c, T, T.resolve, c.at(b0), pno, 0.6, { pan: -0.1 }); notesAt(c, T, T.resolve, c.at(b0), pno, 0.3, { oct: 2, pan: 0.15 });
        notesAt(c, T, T.resolve, c.at(b0), (f, d) => S.bell(f, Math.min(2.5, d)), 0.1, { oct: 2, pan: 0.3, verb: 0.4 });
        chords(c, T, b0, 3, 0.16, { cut: 2400, attack: 0.3 }); brush(c, b0, 3, 0.24);
        for (let k = 0; k < 3; k++) [0, 2].forEach(b => c.mix.add(c.at(b0 + k, b), S.sub(T.root(b0 + k), 1.5), 0.38, 0, 0.05));
        c.mix.add(c.at(b0 + 3), S.kick(1), 0.4, 0, 0.3); c.mix.add(c.at(b0 + 3), S.impact(0.6), 0.25, 0, 0.5) },
      night(c, b0) { chords(c, T, b0, 4, 0.07, { cut: 900, attack: 1.5 }); notesAt(c, T, T.home, c.at(b0), pno, 0.28, { tail: 3.5 }); c.mix.add(c.at(b0 + 2), S.bell(T.sa * 2, 6), 0.15, 0.15, 0.6) },
    };
  }

  // ---------------------------------------------------------------- pop and edm: drums, bass, plucks, a lead
  function band(T, edm) {
    const pl = (f, d) => S.synthPluck(f, Math.min(1, d), edm ? 2200 : 3000);
    const drums = (c, b0, bars, { kick = 'four', clap = true, hats = 8, open = false, g = 1 } = {}) => {
      for (let k = 0; k < bars; k++) {
        for (let b = 0; b < 4; b++) { if (kick === 'four' || (kick === 'two' && b % 2 === 0) || (kick === 'one' && b === 0)) c.mix.add(c.at(b0 + k, b), S.kick(1), 0.55 * g, 0, 0.05) }
        if (clap) [1, 3].forEach(b => { if (kick !== 'one' || b === 3) c.mix.add(c.at(b0 + k, kick === 'one' ? 2 : b), S.clap(1), 0.32 * g, 0.05, 0.2) });
        for (let j = 0; j < hats; j++) { const off = j * 4 / hats, ac = (j * 4 / hats) % 1 === 0.5; c.mix.add(c.at(b0 + k, off), S.hat(ac ? 1 : 0.55, open && ac), 0.2 * g, 0.3, 0.1) }
      }
    };
    const bass = (c, b0, bars, g = 0.35, pattern = [0, 0.5, 1.5, 2, 2.5, 3.5]) => {
      for (let k = 0; k < bars; k++) for (const b of pattern) { const f = T.root(b0 + k); c.mix.add(c.at(b0 + k, b), edm ? S.sub(f, c.B * 0.9) : S.synthPluck(f, c.B * 0.9, 700), edm ? g * 0.9 : g * 1.4, 0, 0.02) }
    };
    const pump = (c, b0, bars, g, cut) => {   // edm chords that duck under every kick
      for (let k = 0; k < bars; k++) { const p = S.pad([...T.chord(b0 + k, 1), T.chord(b0 + k, 2)[0]], c.at(1) + 0.3, { cut, attack: 0.02, release: 0.25, detune: 0.012 }), n = p.L.length;
        for (let i = 0; i < n; i++) { const t = (i / SR) % c.B, d = 1 - 0.8 * Math.exp(-t / 0.11) * Math.min(1, t / 0.004 + 0.0001) ; p.L[i] *= d; p.R[i] *= d } c.mix.add(c.at(b0 + k), p, g, 0, 0.3) }
    };
    const stabs = (c, b0, bars, g) => { for (let k = 0; k < bars; k++) for (const b of [0.5, 1.5, 2.5, 3.5]) T.chord(b0 + k, 2).forEach((f, i) => c.mix.add(c.at(b0 + k, b), S.synthPluck(f, 0.3, 3500), g, (i - 1) * 0.35, 0.25)) };
    return {
      open(c, b0) { chords(c, T, b0, 4, 0.08, { cut: 900, attack: 1.2 }); notesAt(c, T, T.motif, c.at(b0), pl, 0.42, { pan: -0.05, verb: 0.35 }); notesAt(c, T, T.motif2, c.at(b0 + 2), pl, 0.4, { tail: 1.5, verb: 0.4 });
        for (let j = 0; j < 16; j++) c.mix.add(c.at(b0 + 2, j / 2), S.hat(j % 2 ? 0.8 : 0.4), 0.08, 0.3, 0.1) },
      walk(c, b0) { chords(c, T, b0, 2, 0.08, { cut: 1200 }); drums(c, b0, 2, { kick: 'two', clap: false, hats: 8, g: 0.8 }); bass(c, b0, 2, 0.3, [0, 1.5, 2, 3.5]);
        for (let k = 0; k < 2; k++) { const ch = T.chord(b0 + k, 2); for (let j = 0; j < 8; j++) c.mix.add(c.at(b0 + k, j / 2), pl(ch[j % 3], 0.4), 0.14, j % 2 ? 0.3 : -0.3, 0.3) } },
      bazaar(c, b0) { chords(c, T, b0, 3, 0.08, { cut: 1600 }); drums(c, b0, 3, { kick: 'four', hats: 16 }); bass(c, b0, 3); notesAt(c, T, T.fast, c.at(b0), pl, 0.3, { oct: 2, pan: 0.15, tail: 0.2 });
        if (!edm) stabs(c, b0, 3, 0.05) },
      fort(c, b0) { chords(c, T, b0, 3, 0.10, { cut: 700, oct: 0.5 }); drums(c, b0, 3, { kick: 'one', hats: 4, g: 0.9 }); for (let k = 0; k < 3; k++) c.mix.add(c.at(b0 + k), S.sub(T.root(b0 + k, 0.25), 2.2), 0.3, 0, 0.2);
        legato(c, T, T.motif, c.at(b0), 0.16, { hang: 1, cut: 2200, verb: 0.5, fx: x => S.echo(x, c.B * 0.75, 0.45, 4) }) },
      still(c, b0) { c.mix.add(c.at(b0), S.bell(T.sa * 2, 6), 0.35, 0.1, 0.5); c.mix.add(c.at(b0 + 1), S.bell(T.sa * 1.5, 5), 0.22, -0.1, 0.5); chords(c, T, b0, 2, 0.06, { cut: 800, attack: 1.5 }) },
      sand(c, b0, next) { const until = next && next.kind === 'build' ? c.at(next.bar + 2, 3) : c.at(b0 + 4), d = until - c.at(b0), w = S.wind(d, 1);
        for (let j = 0; j < w.length; j++) { const t = j / SR; w[j] *= t < 3 ? t / 3 : t > d - 4 ? 1 - 0.85 * (t - (d - 4)) / 4 : 1 } c.mix.add(c.at(b0), w, 0.5, 0, 0.05);
        chords(c, T, b0, 4, 0.06, { cut: 600, attack: 2 }); [0.5, 1.5, 2.5].forEach(b => { c.mix.add(c.at(b0 + b), S.kick(0.8), 0.3, 0, 0.1); c.mix.add(c.at(b0 + b, 0.4), S.kick(0.5), 0.18, 0, 0.1) });
        notesAt(c, T, T.motif.slice(0, 3), c.at(b0 + 2.5, 0.5), pl, 0.08, { verb: 1.1, pan: 0.4, oct: 2 }) },
      build(c, b0) { legato(c, T, T.motif, c.at(b0), 0.2, { cut: 2600 }); legato(c, T, T.motif.slice(-3), c.at(b0 + 2), 0.22, { cut: 3000 });
        drums(c, b0, 2, { kick: 'four', clap: false, hats: 8, g: 0.8 }); bass(c, b0, 2, 0.28, [0, 1, 2, 3]);
        c.mix.add(c.at(b0 + 1), S.riser(c.at(1.75)), 0.2, 0, 0.3); for (let k = 0; k < 3; k++) c.mix.add(c.at(b0 + k), S.pad(T.chord(b0 + k), c.at(1) + 0.4, { cut: 800 + 900 * k }), 0.07 + 0.04 * k, 0, 0.3);
        accelerate(c, c.at(b0 + 2), 3, (t, p) => c.mix.add(t, S.snare(0.5 + 0.6 * p, 0.6), 0.22 + 0.15 * p, 0, 0.2)); silentBeat(c, b0) },
      drop(c, b0) { dropHits(c, b0); c.mix.add(c.at(b0), S.impact(1), 0.5, 0, 0.4); drums(c, b0, 3, { kick: 'four', hats: 8, open: true, g: 1.05 }); bass(c, b0, 3, 0.4);
        if (edm) { pump(c, b0, 3, 0.2, 3000); legato(c, T, T.resolve, c.at(b0), 0.26, { cut: 4200, oct: 2, hang: 0.5 }) }
        else { chords(c, T, b0, 3, 0.1, { cut: 2600, attack: 0.05 }); stabs(c, b0, 3, 0.07); notesAt(c, T, T.resolve, c.at(b0), pl, 0.38, { oct: 2, tail: 0.3 }); legato(c, T, T.resolve, c.at(b0), 0.12, { cut: 3600, oct: 1, hang: 0.5 }) }
        notesAt(c, T, T.resolve, c.at(b0), (f, d) => S.bell(f, Math.min(2, d)), 0.08, { oct: 2, pan: 0.3, verb: 0.4 });
        c.mix.add(c.at(b0 + 3), S.kick(1), 0.5, 0, 0.2); c.mix.add(c.at(b0 + 3), S.impact(0.6), 0.3, 0, 0.5) },
      night(c, b0) { chords(c, T, b0, 4, 0.07, { cut: 800, attack: 1.5 }); notesAt(c, T, T.home, c.at(b0), (f, d) => S.piano(f, d), 0.26, { tail: 3.5 }); c.mix.add(c.at(b0 + 2), S.bell(T.sa * 2, 6), 0.12, 0.15, 0.6) },
    };
  }


  // ---------------------------------------------------------------- lofi: dusty keys, vinyl, a lazy swung beat
  function lofi(T) {
    const keys = (f, d) => { const y = S.lp(S.piano(f, d), 1700), n = y.length; for (let i = 0; i < n; i++) y[i] *= 1 + 0.16 * Math.sin(2 * Math.PI * 4.6 * i / SR); return y };
    const comp = (c, b0, bars, g, oct = 1) => { for (let k = 0; k < bars; k++) T.chord(b0 + k, oct).forEach((f, i) => c.mix.add(c.at(b0 + k) + i * 0.025, keys(f, c.at(1) + 0.4), g, (i - 1) * 0.3, 0.3)) };
    const kit = (c, b0, bars, g = 1, { snare = true, hats = true } = {}) => {
      for (let k = 0; k < bars; k++) {
        [0, 2.5].forEach(b => c.mix.add(c.at(b0 + k, b), S.kick(0.9), 0.5 * g, 0, 0.05)); if (k % 2) c.mix.add(c.at(b0 + k, 1.75), S.kick(0.5), 0.25 * g, 0, 0.05);
        if (snare) [1, 3].forEach(b => c.mix.add(c.at(b0 + k, b + 0.03), S.lp(S.snare(0.7, 0.8), 4200), 0.3 * g, 0.05, 0.25));
        if (hats) for (let j = 0; j < 8; j++) c.mix.add(c.at(b0 + k, j / 2 + (j % 2 ? 0.09 : 0)), S.lp(S.hat(j % 2 ? 0.5 : 0.9), 8000), 0.13 * g, 0.3, 0.1);
      }
    };
    const bass = (c, b0, bars, g = 0.34) => { for (let k = 0; k < bars; k++) [[0, 1.6], [2.5, 1.2]].forEach(([b, d]) => c.mix.add(c.at(b0 + k, b), S.sub(T.root(b0 + k), d * c.B), g, 0, 0.03)) };
    return {
      bed(c) {   // the record under everything: hiss and the odd crackle
        const n = Math.floor(c.END * SR), y = S.mul(S.hp(S.noise(n), 2500), 0.012), r = S.RNG(41);
        for (let k = 0, m = Math.floor(c.END * 7); k < m; k++) { const i = Math.floor(r.u() * (n - 60)), a = (r.u() < 0.5 ? -1 : 1) * (0.15 + 0.6 * r.u()); for (let j = 0; j < 50; j++) y[i + j] += a * Math.exp(-j / 6) }
        c.mix.add(0, S.lp(y, 7000), 0.5, 0, 0);
      },
      open(c, b0) { comp(c, b0, 4, 0.1); notesAt(c, T, T.motif, c.at(b0), keys, 0.25, { pan: -0.05, verb: 0.35 }); notesAt(c, T, T.motif2, c.at(b0 + 2), keys, 0.23, { tail: 1.6 }) },
      walk(c, b0) { comp(c, b0, 2, 0.16); kit(c, b0, 2, 0.8, { snare: false }); bass(c, b0, 2, 0.28) },
      bazaar(c, b0) { comp(c, b0, 3, 0.15); kit(c, b0, 3); bass(c, b0, 3); notesAt(c, T, T.fast, c.at(b0), keys, 0.2, { oct: 2, pan: 0.2, tail: 0.4 }) },
      fort(c, b0) { comp(c, b0, 3, 0.14, 0.5); kit(c, b0, 3, 0.7, { snare: false }); notesAt(c, T, T.motif, c.at(b0), keys, 0.3, { verb: 0.5, fx: x => S.echo(x, c.B * 0.75, 0.45, 4) }) },
      still(c, b0) { c.mix.add(c.at(b0), S.bell(T.sa * 2, 5), 0.25, 0.1, 0.5); comp(c, b0, 1, 0.12) },
      sand(c, b0, next) { const until = next && next.kind === 'build' ? c.at(next.bar + 2, 3) : c.at(b0 + 4), d = until - c.at(b0), w = S.wind(d, 1);
        for (let j = 0; j < w.length; j++) { const t = j / SR; w[j] *= t < 3 ? t / 3 : t > d - 4 ? 1 - 0.85 * (t - (d - 4)) / 4 : 1 } c.mix.add(c.at(b0), w, 0.4, 0, 0.05);
        comp(c, b0, 3, 0.1, 0.5); notesAt(c, T, T.motif.slice(0, 3), c.at(b0 + 2), keys, 0.16, { verb: 0.9, oct: 2 }) },
      build(c, b0) { notesAt(c, T, T.motif, c.at(b0), keys, 0.3); notesAt(c, T, T.motif.slice(-3), c.at(b0 + 2), keys, 0.32); comp(c, b0, 2, 0.11); kit(c, b0, 2, 0.7);
        c.mix.add(c.at(b0 + 1), S.riser(c.at(1.75) - c.at(0)), 0.12, 0, 0.3);
        accelerate(c, c.at(b0 + 2), 3, (t, p, k) => c.mix.add(t, k % 2 ? S.lp(S.snare(0.5 + 0.4 * p, 0.7), 5000) : S.kick(0.4 + 0.5 * p), 0.24, 0, 0.15)); silentBeat(c, b0) },
      drop(c, b0) { dropHits(c, b0); c.mix.add(c.at(b0), S.impact(0.6), 0.3, 0, 0.4); comp(c, b0, 3, 0.2); kit(c, b0, 3, 1.15); bass(c, b0, 3, 0.4);
        notesAt(c, T, T.resolve, c.at(b0), keys, 0.55, { pan: -0.1 }); notesAt(c, T, T.resolve, c.at(b0), (f, d) => S.bell(f, Math.min(2, d)), 0.1, { oct: 2, pan: 0.3, verb: 0.4 });
        legato(c, T, T.resolve, c.at(b0), 0.06, { cut: 1500, oct: 1, hang: 0.5 });
        c.mix.add(c.at(b0 + 3), S.kick(1), 0.4, 0, 0.2) },
      night(c, b0) { comp(c, b0, 4, 0.1); notesAt(c, T, T.home, c.at(b0), keys, 0.3, { tail: 3 }); c.mix.add(c.at(b0 + 2), S.bell(T.sa * 2, 6), 0.12, 0.15, 0.6) },
    };
  }

  // ---------------------------------------------------------------- acoustic: strummed guitar, stomps and claps, a whistled tune
  function acoustic(T) {
    const strum = (c, b0, bars, g, pattern = [0, 1, 1.5, 2.5, 3, 3.5]) => {
      for (let k = 0; k < bars; k++) { const ch = T.chord(b0 + k, 1), fs = [T.root(b0 + k, 0.5), ...ch, ch[0] * 2];
        pattern.forEach(b => { const up = b % 1 !== 0, order = up ? [...fs].reverse().slice(0, 4) : fs;
          order.forEach((f, i) => c.mix.add(c.at(b0 + k, b) + i * 0.011, S.pluck(f, 1.3, 0.996, up ? 0.4 : 0.62), g * (up ? 0.55 : 1), (i - 2) * 0.15, 0.22)) }) }
    };
    const stomp = (c, t, g = 0.5) => c.mix.add(t, S.lp(S.kick(0.9), 700), g, 0, 0.15);
    const glock = (f, d) => S.bell(f, Math.min(1.6, d + 0.4));
    const whistle = (c, list, t0, g, { oct = 2, fx } = {}) => { let x = S.flute(S.phrase(T.notes(list), c.B, T.sa * oct, { glide: 0.04, vib: [5.2, 0.005, 0.3] }), 0.05); if (fx) x = fx(x); c.mix.add(t0, x, g, 0.1, 0.35) };
    const shake = (c, b0, bars, g = 0.12) => { for (let k = 0; k < bars; k++) for (let j = 0; j < 8; j++) c.mix.add(c.at(b0 + k, j / 2), S.shaker(j % 2 ? 0.6 : 1), g, 0.3, 0.1) };
    const beat = (c, b0, bars, g = 1, claps = true) => { for (let k = 0; k < bars; k++) { [0, 2].forEach(b => stomp(c, c.at(b0 + k, b), 0.5 * g)); if (claps) [1, 3].forEach(b => c.mix.add(c.at(b0 + k, b), S.clap(0.9), 0.26 * g, 0.1, 0.25)) } };
    return {
      open(c, b0) { strum(c, b0, 4, 0.09, [0, 2]); notesAt(c, T, T.motif, c.at(b0), glock, 0.22, { oct: 2, pan: -0.1, verb: 0.35 }); whistle(c, T.motif2, c.at(b0 + 2), 0.16) },
      walk(c, b0) { strum(c, b0, 2, 0.1); shake(c, b0, 2); for (let k = 0; k < 2; k++) stomp(c, c.at(b0 + k), 0.4) },
      bazaar(c, b0) { strum(c, b0, 3, 0.11); shake(c, b0, 3, 0.14); beat(c, b0, 3); for (let k = 0; k < 3; k++) c.mix.add(c.at(b0 + k), S.sub(T.root(b0 + k), 1.6), 0.24, 0, 0.05);
        notesAt(c, T, T.fast, c.at(b0), glock, 0.14, { oct: 2, pan: 0.2, tail: 0.3 }) },
      fort(c, b0) { strum(c, b0, 3, 0.09, [0]); whistle(c, T.motif, c.at(b0), 0.14, { fx: x => S.echo(x, c.B * 0.75, 0.45, 4) }); for (let k = 0; k < 3; k++) stomp(c, c.at(b0 + k), 0.35) },
      still(c, b0) { c.mix.add(c.at(b0), S.bell(T.sa * 2, 5), 0.28, 0.1, 0.5); strum(c, b0, 1, 0.07, [0]) },
      sand(c, b0, next) { const until = next && next.kind === 'build' ? c.at(next.bar + 2, 3) : c.at(b0 + 4), d = until - c.at(b0), w = S.wind(d, 1);
        for (let j = 0; j < w.length; j++) { const t = j / SR; w[j] *= t < 3 ? t / 3 : t > d - 4 ? 1 - 0.85 * (t - (d - 4)) / 4 : 1 } c.mix.add(c.at(b0), w, 0.45, 0, 0.05);
        strum(c, b0, 3, 0.06, [0]); notesAt(c, T, T.motif.slice(0, 3), c.at(b0 + 2), glock, 0.12, { verb: 0.9, oct: 2 }) },
      build(c, b0) { whistle(c, T.motif, c.at(b0), 0.18); whistle(c, T.motif.slice(-3), c.at(b0 + 2), 0.2); strum(c, b0, 2, 0.1); shake(c, b0, 2);
        c.mix.add(c.at(b0 + 1), S.riser(c.at(1.75) - c.at(0)), 0.1, 0, 0.3);
        accelerate(c, c.at(b0 + 2), 3, (t, p, k) => k % 2 ? c.mix.add(t, S.clap(0.6 + 0.4 * p), 0.2, 0.1, 0.2) : stomp(c, t, 0.3 + 0.3 * p)); silentBeat(c, b0) },
      drop(c, b0) { dropHits(c, b0); c.mix.add(c.at(b0), S.impact(0.5), 0.25, 0, 0.4); strum(c, b0, 3, 0.14); beat(c, b0, 3, 1.15); shake(c, b0, 3, 0.16);
        for (let k = 0; k < 3; k++) [0, 2].forEach(b => c.mix.add(c.at(b0 + k, b), S.sub(T.root(b0 + k), 1.4), 0.32, 0, 0.05));
        whistle(c, T.resolve, c.at(b0), 0.26); notesAt(c, T, T.resolve, c.at(b0), glock, 0.16, { oct: 2, pan: 0.25, verb: 0.35 });
        stomp(c, c.at(b0 + 3), 0.6) },
      night(c, b0) { strum(c, b0, 4, 0.07, [0, 2]); notesAt(c, T, T.home, c.at(b0), (f, d) => S.piano(f, d), 0.24, { tail: 3 }); c.mix.add(c.at(b0 + 2), S.bell(T.sa * 2, 6), 0.12, 0.15, 0.6) },
    };
  }

  // ---------------------------------------------------------------- cinematic: strings, a piano ostinato, big drums, a horn
  function cinematic(T) {
    const pno = (f, d) => S.piano(f, d);
    const strings = (c, b0, bars, g, o = {}) => chords(c, T, b0, bars, g, { cut: 1400, attack: 0.9, detune: 0.011, verb: 0.55, ...o });
    const low = (c, b0, bars, g) => { for (let k = 0; k < bars; k++) c.mix.add(c.at(b0 + k), S.pad([T.root(b0 + k, 0.5), T.root(b0 + k, 0.5) * 1.5], c.at(1) + 0.8, { cut: 520, attack: 0.5 }), g, 0, 0.4) };
    const osti = (c, b0, bars, g, step = 0.5) => { for (let k = 0; k < bars; k++) { const ch = T.chord(b0 + k, 1), seq = [ch[0], ch[2], ch[1], ch[2]]; for (let j = 0; j < 4 / step; j++) c.mix.add(c.at(b0 + k, j * step), pno(seq[j % 4] * (j % 8 >= 4 ? 2 : 1), 0.9), g, j % 2 ? 0.2 : -0.2, 0.4) } };
    const drum = (c, t, g, f0 = 56) => c.mix.add(t, S.nagara(1, f0), g, 0, 0.45);
    const horn = (c, list, t0, g, o = {}) => legato(c, T, list, t0, g, { oct: 0.5, cut: 1300, verb: 0.55, hang: 0.6, ...o });
    return {
      open(c, b0) { strings(c, b0, 4, 0.1, { attack: 1.6, cut: 1000 }); low(c, b0, 4, 0.1); notesAt(c, T, T.motif, c.at(b0), pno, 0.32, { verb: 0.5 }); notesAt(c, T, T.motif2, c.at(b0 + 2), pno, 0.3, { tail: 2.4, verb: 0.5 }) },
      walk(c, b0) { strings(c, b0, 2, 0.1); osti(c, b0, 2, 0.1) },
      bazaar(c, b0) { strings(c, b0, 3, 0.11, { cut: 1800 }); osti(c, b0, 3, 0.13, 0.25); low(c, b0, 3, 0.12);
        for (let k = 0; k < 3; k++) [0, 1.5, 2].forEach((b, i) => drum(c, c.at(b0 + k, b), i ? 0.3 : 0.45)); notesAt(c, T, T.fast, c.at(b0), (f, d) => S.bell(f, Math.min(2, d)), 0.12, { oct: 2, pan: 0.2, tail: 0.4 }) },
      fort(c, b0) { strings(c, b0, 3, 0.11, { oct: 0.5, cut: 800 }); low(c, b0, 3, 0.16); horn(c, T.motif, c.at(b0), 0.16, { fx: x => S.echo(x, c.B * 0.75, 0.4, 3) }); for (let k = 0; k < 3; k++) drum(c, c.at(b0 + k), 0.35, 48) },
      still(c, b0) { c.mix.add(c.at(b0), S.bell(T.sa * 2, 6), 0.3, 0.1, 0.6); strings(c, b0, 2, 0.07, { attack: 1.5, cut: 900 }) },
      sand(c, b0, next) { const until = next && next.kind === 'build' ? c.at(next.bar + 2, 3) : c.at(b0 + 4), d = until - c.at(b0), w = S.wind(d, 1);
        for (let j = 0; j < w.length; j++) { const t = j / SR; w[j] *= t < 3 ? t / 3 : t > d - 4 ? 1 - 0.85 * (t - (d - 4)) / 4 : 1 } c.mix.add(c.at(b0), w, 0.5, 0, 0.05);
        strings(c, b0, 4, 0.07, { oct: 2, cut: 2600, attack: 2 }); low(c, b0, 3, 0.08); notesAt(c, T, T.motif.slice(0, 3), c.at(b0 + 2), pno, 0.14, { verb: 1, oct: 2 }) },
      build(c, b0) { notesAt(c, T, T.motif, c.at(b0), pno, 0.36); horn(c, T.motif.slice(-3), c.at(b0 + 2), 0.16); osti(c, b0, 2, 0.11, 0.25);
        for (let k = 0; k < 3; k++) c.mix.add(c.at(b0 + k), S.pad(T.chord(b0 + k, 1), c.at(1) + 0.6, { cut: 900 + 900 * k, attack: 0.4 }), 0.09 + 0.05 * k, 0, 0.45);
        c.mix.add(c.at(b0 + 1), S.riser(c.at(1.75) - c.at(0)), 0.14, 0, 0.3);
        accelerate(c, c.at(b0 + 2), 3, (t, p) => drum(c, t, 0.2 + 0.3 * p, 60 + 20 * p)); silentBeat(c, b0) },
      drop(c, b0) { dropHits(c, b0); c.mix.add(c.at(b0), S.impact(1), 0.5, 0, 0.5); strings(c, b0, 3, 0.16, { cut: 2600, attack: 0.15 }); strings(c, b0, 3, 0.08, { oct: 2, cut: 3200, attack: 0.15 }); low(c, b0, 3, 0.18);
        horn(c, T.resolve, c.at(b0), 0.26); notesAt(c, T, T.resolve, c.at(b0), pno, 0.34, { oct: 2 }); notesAt(c, T, T.resolve, c.at(b0), (f, d) => S.bell(f, Math.min(2.5, d)), 0.08, { oct: 2, pan: 0.3, verb: 0.5 });
        osti(c, b0, 3, 0.1); for (let k = 0; k < 3; k++) [0, 1.5, 2, 3].forEach((b, i) => drum(c, c.at(b0 + k, b), i ? 0.35 : 0.55));
        drum(c, c.at(b0 + 3), 0.6, 44); c.mix.add(c.at(b0 + 3), S.impact(0.6), 0.3, 0, 0.5) },
      night(c, b0) { strings(c, b0, 4, 0.07, { attack: 1.5, cut: 900 }); notesAt(c, T, T.home, c.at(b0), pno, 0.28, { tail: 3.5 }); c.mix.add(c.at(b0 + 2), S.bell(T.sa * 2, 6), 0.14, 0.15, 0.6) },
    };
  }

  // ---------------------------------------------------------------- the library: named tracks, each a style, a tempo and a tune
  // A tune's motif is 8 beats and must not end on the key note; its resolve is 12 beats and ends on the octave (see the top).
  const TRACKS = [
    { id: 'golden-city', name: 'Golden City', style: 'folk', bpm: 100, about: 'Rajasthani folk: fiddle, flute and dholak' },
    { id: 'desert-road', name: 'Desert Road', style: 'folk', bpm: 96, about: 'folk in a darker key',
      tune: { key: 'E', scale: 'harmonic minor', motif: [[0, 1], [2, 1], [3, 1], [4, 1], [3, 1], [2, 1], [1, 2]], resolve: [[0, 1], [2, 1], [3, 1], [4, 1], [5, 1], [4, 1], [6, 2], [7, 4]] } },
    { id: 'monsoon-fair', name: 'Monsoon Fair', style: 'folk', bpm: 108, about: 'quick, bright folk for a crowd',
      tune: { key: 'G', scale: 'mixolydian', motif: [[4, 1], [4, 0.5], [5, 0.5], [4, 1], [2, 1], [3, 1], [2, 1], [1, 2]], resolve: [[4, 1], [4, 0.5], [5, 0.5], [6, 1], [5, 1], [4, 1], [5, 1], [6, 2], [7, 4]] } },
    { id: 'sunday-light', name: 'Sunday Light', style: 'calm', bpm: 84, about: 'piano and strings' },
    { id: 'old-letters', name: 'Old Letters', style: 'calm', bpm: 76, about: 'a slow piano in a minor key, for looking back',
      tune: { key: 'D', scale: 'minor', motif: [[4, 2], [3, 1], [2, 1], [0, 1], [2, 1], [1, 2]], resolve: [[2, 1], [3, 1], [4, 2], [5, 1], [6, 1], [7, 2], [6, 1], [7, 3]] } },
    { id: 'slow-tide', name: 'Slow Tide', style: 'calm', bpm: 80, about: 'gentle and open, for water and wide places',
      tune: { key: 'Eb', scale: 'major', motif: [[2, 1], [4, 1], [5, 2], [4, 1], [2, 1], [3, 2]], resolve: [[2, 1], [4, 1], [5, 2], [6, 1], [5, 1], [4, 1], [6, 1], [7, 4]] } },
    { id: 'weekend', name: 'Weekend', style: 'pop', bpm: 116, about: 'plucks, claps and a bright lead' },
    { id: 'road-trip', name: 'Road Trip', style: 'pop', bpm: 122, about: 'upbeat pop with a hook',
      tune: { key: 'G', scale: 'major', motif: [[4, 0.5], [4, 0.5], [5, 1], [4, 1], [2, 1], [4, 0.5], [5, 0.5], [6, 1], [5, 2]], resolve: [[4, 0.5], [4, 0.5], [5, 1], [4, 1], [2, 1], [4, 0.5], [5, 0.5], [6, 1], [7, 2], [9, 1], [7, 3]] } },
    { id: 'confetti', name: 'Confetti', style: 'pop', bpm: 118, about: 'a party, a birthday, a wedding',
      tune: { key: 'C', scale: 'major', motif: [[0, 0.5], [4, 0.5], [5, 0.5], [4, 0.5], [2, 1], [0, 0.5], [2, 0.5], [3, 1], [1, 3]], resolve: [[0, 0.5], [4, 0.5], [5, 0.5], [4, 0.5], [2, 1], [4, 1], [5, 1], [6, 1], [7, 2], [4, 1], [7, 3]] } },
    { id: 'night-drive', name: 'Night Drive', style: 'edm', bpm: 124, about: 'supersaws, a sub and a big drop' },
    { id: 'festival', name: 'Festival', style: 'edm', bpm: 128, about: 'faster and brighter, for a crowd at night',
      tune: { key: 'A', scale: 'minor', motif: [[4, 0.5], [4, 0.5], [3, 0.5], [4, 0.5], [6, 1], [4, 1], [3, 1], [2, 1], [1, 2]], resolve: [[4, 0.5], [4, 0.5], [3, 0.5], [4, 0.5], [6, 1], [7, 1], [9, 1], [7, 1], [6, 1], [4, 1], [7, 4]] } },
    { id: 'late-chai', name: 'Late Chai', style: 'lofi', bpm: 80, about: 'dusty keys, vinyl and a lazy beat',
      tune: { key: 'Bb', scale: 'dorian', motif: [[4, 1], [2, 0.5], [3, 0.5], [1, 1], [2, 1], [4, 1.5], [3, 0.5], [1, 2]], resolve: [[4, 1], [2, 0.5], [3, 0.5], [4, 1], [5, 1], [6, 1.5], [5, 0.5], [4, 1], [6, 1], [7, 4]] } },
    { id: 'rainy-window', name: 'Rainy Window', style: 'lofi', bpm: 76, about: 'lo-fi in a minor key, for grey days and evenings in',
      tune: { key: 'E', scale: 'minor', motif: [[2, 1.5], [1, 0.5], [0, 1], [-1, 1], [0, 1], [2, 1], [1, 2]], resolve: [[2, 1.5], [1, 0.5], [0, 1], [2, 1], [4, 1], [5, 1], [4, 1], [6, 1], [7, 4]] } },
    { id: 'back-roads', name: 'Back Roads', style: 'acoustic', bpm: 96, about: 'strummed guitar, stomps and a whistle',
      tune: { key: 'G', scale: 'major', motif: [[0, 1], [2, 1], [4, 1.5], [2, 0.5], [3, 1], [2, 1], [1, 2]], resolve: [[0, 1], [2, 1], [4, 1.5], [2, 0.5], [4, 1], [5, 1], [6, 1], [7, 1], [7, 4]] } },
    { id: 'little-things', name: 'Little Things', style: 'acoustic', bpm: 90, about: 'warm and small: family, friends, home',
      tune: { key: 'D', scale: 'major', motif: [[4, 0.5], [5, 0.5], [4, 1], [2, 1], [0, 1], [2, 1], [3, 1], [2, 2]], resolve: [[4, 0.5], [5, 0.5], [4, 1], [2, 1], [4, 1], [5, 1], [6, 1], [7, 2], [6, 1], [7, 3]] } },
    { id: 'campfire', name: 'Campfire', style: 'acoustic', bpm: 100, about: 'a singalong for trips outdoors',
      tune: { key: 'A', scale: 'mixolydian', motif: [[0, 0.5], [0, 0.5], [2, 1], [4, 1], [6, 1], [5, 1], [4, 1], [3, 2]], resolve: [[0, 0.5], [0, 0.5], [2, 1], [4, 1], [6, 1], [5, 1], [4, 1], [5, 1], [6, 1], [7, 4]] } },
    { id: 'the-long-way', name: 'The Long Way', style: 'cinematic', bpm: 86, about: 'strings, big drums and a horn',
      tune: { key: 'C', scale: 'minor', motif: [[0, 2], [2, 1], [3, 1], [4, 2], [3, 1], [1, 1]], resolve: [[0, 1], [2, 1], [3, 1], [4, 2], [5, 1], [6, 2], [7, 4]] } },
    { id: 'summit', name: 'Summit', style: 'cinematic', bpm: 90, about: 'rising and wide: mountains, finish lines, big days',
      tune: { key: 'D', scale: 'major', motif: [[0, 1], [4, 1], [7, 2], [6, 1], [4, 1], [5, 2]], resolve: [[0, 1], [4, 1], [7, 2], [6, 1], [4, 1], [5, 1], [6, 1], [7, 4]] } },
  ];
  const track = id => TRACKS.find(t => t.id === id) || null;
  const firstOf = style => TRACKS.find(t => t.style === style) || TRACKS[0];
  // which styles suit a set of photos, best first (by their light and colour)
  function stylesFor(photos) {
    const avg = k => photos.reduce((a, p) => a + (p[k] || 0), 0) / Math.max(1, photos.length);
    const mean = avg('mean'), sat = avg('sat'), warm = avg('warm');
    if (mean < 85) return ['edm', 'lofi', 'cinematic'];
    if (sat < 0.2) return ['calm', 'cinematic', 'lofi'];
    if (sat > 0.4 && mean > 115) return ['pop', 'acoustic', 'edm'];
    if (warm > 0.3) return ['folk', 'acoustic', 'calm'];
    return ['calm', 'acoustic', 'lofi'];
  }
  // the track for these photos; k > 0 (a remix) walks on through the library: the styles that suit first, then the rest
  function trackFor(photos, k = 0) {
    const st = stylesFor(photos), order = [...st.flatMap(s => TRACKS.filter(t => t.style === s)), ...TRACKS.filter(t => !st.includes(t.style))];
    return order[((k % order.length) + order.length) % order.length];
  }

  // mood: a style (MOODS); track: a library track (its style, tempo and tune); tune: a tune that overrides the track's (a model wrote it)
  async function score(sections, { mood = 'folk', tune = null, track: tr = null, bpm = null, onStep, seed = 7 } = {}) {
    if (tr) { mood = tr.style; tune = tune || tr.tune || null; bpm = bpm || tr.bpm }
    const m = MOODS[mood] ? mood : 'folk', B = bpm || MOODS[m].bpm;
    if (m === 'folk') return window.Folk.score(sections, { bpm: B, tune: tune ? tuneOf(tune, 'folk') : null, onStep, seed });
    const T = tuneOf(tune, m), A = { calm, lofi, acoustic, cinematic }[m];
    return run(sections, { bpm: B, seed, onStep }, A ? A(T) : band(T, m === 'edm'));
  }
  // which mood suits a set of photos when no one chose (kept for older callers): the best style for them
  const moodFor = photos => stylesFor(photos)[0];

  window.Music = { MOODS, SCALES, KEYS, DEFAULT, TRACKS, tuneOf, score, moodFor, stylesFor, trackFor, track, firstOf };
})();
