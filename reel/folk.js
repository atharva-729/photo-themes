/* Folk: a Rajasthani folk arrangement for a reel, built from sections, scored with reel/synth.js.
   Ported from the score in reel/jaisalmer_tale.py, cut into sections so a plan can choose which ones to use:

     open   (4 bars)    a bowed fiddle plays the tune over the tanpura; it stops on komal re, unresolved
     walk   (2)         khartal, a walking dholak, plucked Sa-Pa
     bazaar (3)         keherwa on the dholak, khartal, ankle bells, jaw harp, the tune on a rabab in a major scale
     fort   (3)         a nagara roll, the tune echoing off walls
     still  (1.5)       a temple bell and the drone
     sand   (3.5)       wind, a slow heartbeat, a flute far away
     build  (3)         the flute plays the tune, the band gathers, khartal and nagara accelerate, then one beat of silence
     drop   (3)         the tune finally carries on past re, with everyone
     night  (4)         crickets; the tune played to the end, falling home to Sa; a bell

   score(sections) -> {L, R, beat, end, gate, drop, hits, starts}; times in seconds. */
(function () {
  'use strict';
  const S = window.Synth, SR = S.SR;
  const LEN = { open: 4, walk: 2, bazaar: 3, fort: 3, still: 1.5, sand: 3.5, build: 3, drop: 3, night: 4 };
  const Sa = 0, re = 1, Ga = 4, ma = 5, Pa = 7, dha = 8, Ni = 11, Sa2 = 12, re2 = 13, Ni_ = -1;
  const L1 = [[0, Pa, 2], [2, dha, 1], [3, Pa, 1], [4, ma, 1], [5, Ga, 1], [6, re, 2]];                    // ...stops on re
  const L3 = [[0, ma, 1], [1, Pa, 1], [2, dha, 1], [3, Pa, 1], [4, ma, 1], [5, Ga, 1], [6, re, 2]];        // ...stops on re
  const FOUND = [[0, Ga, 1], [1, ma, 1], [2, Pa, 1], [3, dha, 1], [4, Ni, 1], [5, Sa2, 3], [8, dha, 0.5], [8.5, Ni, 0.5], [9, Sa2, 1], [10, re2, 1], [11, Sa2, 1]];
  const HOME = [[0, Ga, 1], [1, re, 1], [2, Ni_, 1], [3, re, 1], [4, Sa, 4]];                               // re falls to Sa
  const WRONG = [[0, 7, .5], [.5, 9, .5], [1, 7, .5], [1.5, 5, .5], [2, 4, 1], [3, 2, 1], [4, 4, .5], [4.5, 5, .5], [5, 7, .5], [5.5, 9, .5], [6, 11, .5], [6.5, 9, .5], [7, 7, 1],
                 [8, 5, .5], [8.5, 7, .5], [9, 9, .5], [9.5, 7, .5], [10, 4, .5], [10.5, 2, .5], [11, 0, 1]];
  const KEHERWA = [['dha', 0], ['ge', .5], ['na', 1], ['ti', 1.5], ['na', 2], ['ka', 2.5], ['dhi', 3], ['na', 3.5]];
  const WALK = [['ge', 0], ['na', 1.5], ['ge', 2], ['na', 3], ['ti', 3.5]];
  const SHAPES = [[300, 2000, 600], [500, 1200, 300], [350, 2400, 900], [600, 900, 1600]], SHAPES2 = [[300, 2000, 600], [500, 1500, 400], [350, 2400, 900], [600, 1100, 1800]];

  function layout(sections) {                // start bar of each section
    let b = 0; return sections.map(k => { if (!(k in LEN)) throw new Error('unknown section ' + k); const s = { kind: k, bar: b, bars: LEN[k] }; b += LEN[k]; return s });
  }

  async function score(sections, { bpm = 100, sa = 293.66, seed = 7, onStep, tune = null } = {}) {
    S.reseed(seed);
    // a tune from Music.tuneOf(): its motif, answer and ending replace the original lines (without one, the original plays)
    const C = tune && tune.custom ? tune : null; if (C) sa = C.sa;
    const re3 = (list, lens) => { let t = 0; return list.map(([, m], i) => { const r = [t, m, lens[i]]; t += lens[i]; return r }) };
    const M1 = C ? C.notes(C.motif) : L1, M2 = C ? C.notes(C.motif2) : L3, RES = C ? C.notes(C.resolve) : FOUND, HM = C ? C.notes(C.home) : HOME, WR = C ? C.notes(C.fast) : WRONG;
    const TAIL = l => C ? re3(M1.slice(-3), [1, 1, l]) : [[0, ma, 1], [1, Ga, 1], [2, re, l]], FAR = C ? re3(M1.slice(0, 3), [1, 1, 1.5]) : [[0, Pa, 1], [1, dha, 1], [2, Pa, 1.5]];
    const B = 60 / bpm, at = (bar, beat = 0) => (bar * 4 + beat) * B, secs = layout(sections), total = secs.reduce((a, s) => a + s.bars, 0), END = at(total);
    const mix = new S.Mix(END + 1), hits = [], steps = secs.length + 3; let gate = null, drop = null, done = 0;
    const step = async what => { if (onStep) { onStep(what, done++, steps); await new Promise(r => { let d = false; const f = () => { if (!d) { d = true; setTimeout(r, 0) } }; requestAnimationFrame(f); setTimeout(f, 60) }) } };   // let the page repaint
    const cache = new Map(), memo = (k, f) => { if (!cache.has(k)) cache.set(k, f()); return cache.get(k) };
    const lead = (notes, t0, g, { hang = null, fx = null, s = sa, inst = 'bowed', pan = 0, verb = 0.3, glide = 0.08 } = {}) => {
      const p = S.phrase(notes, B, s, { glide, hang }); let x = inst === 'bowed' ? S.bowed(p) : S.flute(p); if (fx) x = fx(x); mix.add(t0, x, g, pan, verb);
    };
    const drum = (pattern, bars, g = 0.5) => { for (const b of bars) for (const [s, o] of pattern) mix.add(at(b, o), S.dholak(s), g * (s === 'dha' || s === 'dhi' ? 1 : 0.8), -0.15, 0.12) };
    const khartal = (t0, t1, stp, g = 0.32, accent = 4) => { for (let t = t0, k = 0; t < t1 - 1e-6; t += stp, k++) mix.add(t + S.rng.normal(0, 0.003), S.khartal(k % accent === 0 ? 1 : 0.6), g, 0.35, 0.15) };
    const morch = sh => memo('m' + sh, () => S.morchang(sa / 2, 0.26, sh));

    await step('tanpura');
    S.tanpura(mix, 0, END - 2 * B, sa / 2, 0.11);
    for (let i = 0; i < secs.length; i++) {
      const { kind, bar: b0 } = secs[i], next = secs[i + 1];
      await step(kind);
      if (kind === 'open') {
        lead(M1, at(b0), 0.32, { pan: -0.05 }); lead(M2, at(b0 + 2), 0.32, { hang: 2.2, pan: -0.05 });
      } else if (kind === 'walk') {
        khartal(at(b0), at(b0 + 2), B / 2, 0.22); drum(WALK, [b0, b0 + 1], 0.35);
        for (let k = 0; k < 16; k++) mix.add(at(b0, k * 0.5), S.pluck(S.hz(sa / 2, [0, 7, 12, 7][k % 4]), 1.2), 0.18, 0.3, 0.3);
      } else if (kind === 'bazaar') {
        drum(KEHERWA, [b0, b0 + 1, b0 + 2], 0.4); khartal(at(b0), at(b0 + 3), B / 4, 0.24);
        for (let k = 0; k < 24; k++) { mix.add(at(b0, k * 0.5 + 0.5), S.ghungroo(), 0.5, 0.5, 0.15); mix.add(at(b0, k * 0.5), morch(SHAPES[k % 4]), 0.16, -0.4, 0.1) }
        for (const [s, m, l] of WR) { const reps = l > 0.5 ? Math.floor(l / 0.25) : 1; for (let r = 0; r < reps; r++) mix.add(at(b0, s + r * 0.25), S.pluck(S.hz(sa, m), 0.5, 0.996, 0.8), 0.5 * (r ? 0.8 : 1), 0.15, 0.2) }
      } else if (kind === 'fort') {
        for (let k = 0; k < 8; k++) mix.add(at(b0 - 1, 3) + k * B / 8, S.nagara(0.15 + 0.08 * k, 80), 0.45, 0, 0.3);
        mix.add(at(b0), S.nagara(1), 0.55, 0, 0.45); mix.add(at(b0 + 1), S.nagara(0.5), 0.35, 0, 0.45); mix.add(at(b0 + 2), S.nagara(0.4), 0.3, 0, 0.45);
        lead(M1, at(b0), 0.30, { hang: 1.0, fx: x => S.echo(x, 0.45, 0.5, 5), verb: 0.5 });
        lead(TAIL(2), at(b0 + 2), 0.18, { hang: 1.5, fx: x => S.echo(x, 0.45, 0.5, 4), verb: 0.6 });
      } else if (kind === 'still') {
        mix.add(at(b0), S.bell(440, 6), 0.55, 0.1, 0.5); mix.add(at(b0 + 1), S.bell(330, 5), 0.35, -0.1, 0.5);
      } else if (kind === 'sand') {
        const until = next && next.kind === 'build' ? at(next.bar + 2, 3) : at(b0 + LEN.sand + 0.5), d = until - at(b0), w = S.wind(d, 1);
        for (let j = 0; j < w.length; j++) { const t = j / SR; w[j] *= t < 3 ? t / 3 : t > d - 4 ? 1 - 0.85 * (t - (d - 4)) / 4 : 1 }
        mix.add(at(b0), w, 0.9, 0, 0.05);
        for (const b of [b0 + 0.5, b0 + 1.5, b0 + 2.5]) { mix.add(at(b), S.dholak('lub'), 0.35, 0, 0.2); mix.add(at(b, 0.4), S.dholak('lub'), 0.22, 0, 0.2) }
        lead(FAR, at(b0 + 2.5, 0.5), 0.06, { hang: 1.2, inst: 'flute', s: 2 * sa, verb: 1.2, pan: 0.4 });
      } else if (kind === 'build') {
        lead(M1, at(b0), 0.26, { inst: 'flute', s: 2 * sa, pan: 0.1, verb: 0.35 });
        lead(TAIL(1), at(b0 + 2), 0.28, { inst: 'flute', s: 2 * sa, pan: 0.1, verb: 0.35 });
        mix.add(at(b0), S.dronePipe(2 * sa, at(b0 + 2, 3) - at(b0)), 0.05, 0.1, 0.3);
        drum(WALK, [b0], 0.4); drum(KEHERWA, [b0 + 1], 0.45); khartal(at(b0 + 1), at(b0 + 2), B / 2, 0.22);
        for (let t = at(b0 + 2), k = 0; t < at(b0 + 2, 3) - 1e-6; k++) {        // khartal and nagara accelerate
          const p = (t - at(b0 + 2)) / (3 * B); mix.add(t, S.khartal(0.6 + 0.6 * p), 0.3, 0.35, 0.15);
          if (k % 2 === 0) mix.add(t, S.nagara(0.2 + 0.6 * p, 70), 0.5, 0, 0.3);
          t += p < 0.34 ? B / 2 : p < 0.67 ? B / 4 : B / 8;
        }
        gate = [at(b0 + 2, 3), at(b0 + 3)];
      } else if (kind === 'drop') {
        drop = at(b0);
        for (const [inst, s, g, pan] of [['bowed', sa, 0.48, -0.15], ['flute', 2 * sa, 0.30, 0.15]]) lead(RES, at(b0), g, { hang: 0.5, inst, s, pan, verb: 0.3 });
        mix.add(at(b0), S.nagara(1.3), 0.8, 0, 0.45); mix.add(at(b0), S.ghungroo(1.5), 0.8, 0, 0.3);
        drum(KEHERWA, [b0, b0 + 1, b0 + 2], 0.45); khartal(at(b0), at(b0 + 3), B / 4, 0.22);
        for (const b of [b0 + 1, b0 + 2]) { mix.add(at(b), S.nagara(0.7), 0.5, 0, 0.4); mix.add(at(b, 2), S.nagara(0.4), 0.35, 0, 0.4) }
        for (let k = 0; k < 24; k++) {
          mix.add(at(b0, k * 0.5 + 0.5), S.ghungroo(), 0.55, 0.5, 0.15); mix.add(at(b0, k * 0.5), morch(SHAPES2[k % 4]), 0.13, -0.4, 0.1);
          mix.add(at(b0, k * 0.5), S.pluck(S.hz(sa / 2, [0, 7, 12, 7][k % 4]), 0.9, 0.996, 0.7), 0.16, 0.35, 0.2);
        }
        mix.add(at(b0 + 3), S.nagara(1), 0.45, 0, 0.5); mix.add(at(b0 + 3), S.dholak('dha'), 0.45, 0, 0.3); mix.add(at(b0 + 3), S.ghungroo(1.2), 0.6, 0, 0.3);
        hits.push(...[0, 0.5, 1, 1.5, 2, 2.5].map(x => [at(b0 + x), [130, 40, 50, 35, 35, 35][x * 2]]), [at(b0 + 3), 60]);
      } else if (kind === 'night') {
        mix.add(at(b0 - 1, 3), S.crickets(END - at(b0 - 1, 3) + 0.5), 0.05, 0, 0.3);
        lead(HM, at(b0), 0.30, { hang: 4.5, pan: -0.05, verb: 0.4 });
        mix.add(at(b0 + 2), S.bell(587, 6), 0.18, 0.15, 0.6);
      }
    }
    await step('reverb');
    if (gate) mix.gate(gate[0], gate[1]);
    let out = await mix.render();
    const n = Math.floor(END * SR); out = { L: out.L.slice(0, n), R: out.R.slice(0, n) };
    const f = Math.floor(2.5 * SR); for (let i = 0; i < f; i++) { const g = 1 - i / (f - 1); out.L[n - f + i] *= g; out.R[n - f + i] *= g }
    await step('master');
    const ds = secs.find(s => s.kind === 'drop'), ref = ds ? [Math.floor(at(ds.bar) * SR), Math.floor(at(ds.bar + 3) * SR)] : null;
    out = S.master(out, ref);
    return { ...out, beat: B, bpm, end: END, gate, drop, hits, starts: Object.fromEntries(secs.map(s => [s.kind, at(s.bar)])), at };
  }

  window.Folk = { LEN, layout, score };
})();
