/* Synth: Rajasthani folk instruments synthesised in plain JS, a stereo mixer with reverb and a mastering limiter.
   A port of reel/tale.py (numpy) so a reel's music can be made in the browser. No samples, no AI music model.
   Everything is Float32Array at SR. The reverb uses a ConvolverNode in an OfflineAudioContext (native FFT). */
(function () {
  'use strict';
  const SR = 44100, TAU = 2 * Math.PI;

  // seeded random numbers (mulberry32) with normals, so a reel sounds the same every time
  function RNG(seed) {
    let s = seed >>> 0, spare = null;
    const u = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296 };
    const n = () => { if (spare !== null) { const v = spare; spare = null; return v } const a = u() || 1e-12, b = u(), r = Math.sqrt(-2 * Math.log(a)); spare = r * Math.sin(TAU * b); return r * Math.cos(TAU * b) };
    return { u, n, uni: (a, b) => a + (b - a) * u(), normal: (m, sd) => m + sd * n() };
  }
  let rng = RNG(7);
  const reseed = s => { rng = RNG(s) };

  // ---------------------------------------------------------------- basics
  const N = d => Math.round(d * SR);
  const ts = d => { const n = N(d), t = new Float32Array(n); for (let i = 0; i < n; i++) t[i] = i / SR; return t };
  function noise(n, r = rng) { const x = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = r.n(); return x }
  // 2nd-order Butterworth sections (bilinear, prewarped: the same filters scipy's butter(2, ...) makes)
  function biquad(x, type, f) {
    const w = TAU * Math.min(f, SR * 0.499) / SR, c = Math.cos(w), al = Math.sin(w) / (2 * Math.SQRT1_2), a0 = 1 + al;
    const b0 = (type === 'lp' ? (1 - c) / 2 : (1 + c) / 2) / a0, b1 = (type === 'lp' ? 1 - c : -(1 + c)) / a0, b2 = b0, a1 = -2 * c / a0, a2 = (1 - al) / a0;
    const y = new Float32Array(x.length); let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < x.length; i++) { const v = x[i], o = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = v; y2 = y1; y1 = o; y[i] = o }
    return y;
  }
  const lp = (x, f) => biquad(x, 'lp', f), hp = (x, f) => biquad(x, 'hp', f), bp = (x, a, b) => lp(hp(x, a), b);
  function ar(n, a, r) {                     // attack/release envelope of n samples
    const e = new Float32Array(n).fill(1), ai = Math.max(1, Math.floor(a * SR)), ri = Math.max(1, Math.floor(r * SR));
    for (let i = 0; i < Math.min(ai, n); i++) e[i] = ai > 1 ? i / (ai - 1) : 1;
    const m = Math.min(ri, n); for (let i = 0; i < m; i++) e[n - m + i] *= m > 1 ? 1 - i / (m - 1) : 0;
    return e;
  }
  const hz = (sa, semis) => sa * Math.pow(2, semis / 12);
  function grad(x) { const n = x.length, g = new Float32Array(n); if (n < 2) return g; g[0] = x[1] - x[0]; g[n - 1] = x[n - 1] - x[n - 2]; for (let i = 1; i < n - 1; i++) g[i] = (x[i + 1] - x[i - 1]) / 2; return g }
  function phase(f) { const p = new Float64Array(f.length); let a = 0; for (let i = 0; i < f.length; i++) { a += f[i]; p[i] = TAU * a / SR } return p }
  const mul = (x, k) => { const y = new Float32Array(x.length); for (let i = 0; i < x.length; i++) y[i] = x[i] * k; return y };

  // ---------------------------------------------------------------- mixer
  class Mix {                                // stereo bus: dry and a reverb send; gate() makes a span truly silent
    constructor(dur) { this.L = N(dur); this.dl = new Float32Array(this.L); this.dr = new Float32Array(this.L); this.wl = new Float32Array(this.L); this.wr = new Float32Array(this.L); this.gates = [] }
    add(t0, x, g = 1, pan = 0, verb = 0.2) {
      let l, r;
      if (x.L) { l = x.L; r = x.R } else { const a = (pan + 1) * Math.PI / 4, cl = Math.cos(a) * Math.SQRT2, cr = Math.sin(a) * Math.SQRT2; l = mul(x, cl); r = mul(x, cr) }
      let i = Math.round(t0 * SR), o = 0; if (i < 0) { o = -i; i = 0 }
      const n = Math.min(l.length - o, this.L - i); if (n <= 0) return;
      for (let k = 0; k < n; k++) { const vl = g * l[o + k], vr = g * r[o + k]; this.dl[i + k] += vl; this.dr[i + k] += vr; this.wl[i + k] += verb * vl; this.wr[i + k] += verb * vr }
    }
    gate(t0, t1, fade = 0.012) { this.gates.push([t0, t1, fade]) }
    async render(irLen = 2.8) {               // a 2.8 s noise-tail reverb, different in each ear
      const n = N(irLen), ctx = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(2, this.L, SR);
      const ir = ctx.createBuffer(2, n, SR);
      [11, 23].forEach((seed, ch) => {
        const r = RNG(seed), x = new Float32Array(n);
        for (let i = 0; i < n; i++) x[i] = r.n() * Math.exp(-(i / SR) / (irLen / 6.5));
        const y = lp(x, 6500); y.fill(0, 0, Math.floor(0.018 * SR)); let s = 0; for (let i = 0; i < n; i++) s += y[i] * y[i]; s = Math.sqrt(s) || 1;
        for (let i = 0; i < n; i++) y[i] /= s; ir.copyToChannel(y, ch);
      });
      const cv = ctx.createConvolver(); cv.normalize = false; cv.buffer = ir;
      const wet = ctx.createBuffer(2, this.L, SR); wet.copyToChannel(this.wl, 0); wet.copyToChannel(this.wr, 1);
      const src = ctx.createBufferSource(); src.buffer = wet; src.connect(cv); cv.connect(ctx.destination); src.start();
      const out = await ctx.startRendering(), L = new Float32Array(this.L), R = new Float32Array(this.L), ol = out.getChannelData(0), or = out.getChannelData(1);
      for (let i = 0; i < this.L; i++) { L[i] = this.dl[i] + ol[i] * 0.9; R[i] = this.dr[i] + or[i] * 0.9 }
      for (const [t0, t1, f] of this.gates) {
        const a = Math.floor(t0 * SR), b = Math.min(this.L, Math.floor(t1 * SR)), k = Math.floor(f * SR);
        for (let i = Math.max(0, a - k); i < a; i++) { const g = (a - i) / k; L[i] *= g; R[i] *= g }
        L.fill(0, a, b); R.fill(0, a, b);
        for (let i = b; i < Math.min(this.L, b + k); i++) { const g = (i - b) / k; L[i] *= g; R[i] *= g }
      }
      return { L, R };
    }
  }

  // set the loudest part (ref, e.g. the drop) to target_db RMS, then a look-ahead peak limiter holds every peak under the ceiling
  function master(m, ref, targetDb = -12, ceiling = 0.89) {
    const { L, R } = m, n = L.length, [i0, i1] = ref || [0, n];
    let s = 0; for (let i = i0; i < i1; i++) s += L[i] * L[i] + R[i] * R[i];
    const rms = Math.sqrt(s / (2 * Math.max(1, i1 - i0))), k = Math.pow(10, targetDb / 20) / Math.max(rms, 1e-9);
    const la = Math.floor(0.002 * SR), pk = new Float32Array(n), ab = new Float32Array(n);
    for (let i = 0; i < n; i++) ab[i] = Math.max(Math.abs(L[i]), Math.abs(R[i])) * k;
    // running max over a centred window (monotonic deque)
    const q = new Int32Array(n); let h = 0, t = 0;
    for (let i = 0; i < n + la; i++) {
      if (i < n) { while (t > h && ab[q[t - 1]] <= ab[i]) t--; q[t++] = i }
      const c = i - la; if (c < 0) continue; while (q[h] < c - la) h++; pk[c] = ab[q[h]];
    }
    const a = Math.exp(-1 / (0.12 * SR)); let gs = 1;
    const OL = new Float32Array(n), OR = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const gi = Math.min(1, ceiling / Math.max(pk[i], 1e-9)); gs = (1 - a) * gi + a * gs; const g = Math.min(gs, gi) * k;
      OL[i] = Math.max(-0.99, Math.min(0.99, L[i] * g)); OR[i] = Math.max(-0.99, Math.min(0.99, R[i] * g));
    }
    return { L: OL, R: OR };
  }

  function echo(x, delay, fb = 0.45, repeats = 5, cut = 3500) {   // lowpassed echoes, each darker than the last
    const d = Math.floor(delay * SR), y = new Float32Array(x.length + d * repeats); y.set(x); let r = x;
    for (let k = 1; k <= repeats; k++) { r = mul(lp(r, cut), fb); for (let i = 0; i < r.length && k * d + i < y.length; i++) y[k * d + i] += r[i] }
    return y;
  }

  // ---------------------------------------------------------------- melody: pitch curves with meend (glides) and vibrato
  // notes: [[startBeat, semitones from sa, lengthBeats]]. Returns {f, amp}. hang: seconds the last note rings on, fading.
  function phrase(notes, beat, sa, { glide = 0.08, vib = [5.6, 0.006, 0.25], legato = true, hang = null } = {}) {
    const end = Math.max(...notes.map(([s, , l]) => s + l)) * beat + (hang || 0.12), n = Math.floor(end * SR);
    const f = new Float32Array(n), amp = new Float32Array(n), [rate, depth, delay] = vib; let prev = null;
    notes.forEach(([s, m, l], k) => {
      const a = Math.floor(s * beat * SR), b = k < notes.length - 1 ? Math.floor((s + l) * beat * SR) : n, tgt = hz(sa, m), len = b - a;
      const g = prev !== null && legato ? Math.min(Math.floor(glide * SR), len) : 0, w = Math.min(Math.floor(0.05 * SR), len), e0 = prev !== null && legato ? 0.55 : 0;
      const last = k === notes.length - 1 && hang, tau = Math.max(0.3, (hang || 0) / 2.5);
      for (let i = 0; i < len; i++) {
        const tt = i / SR, fr = i < g ? prev * Math.pow(tgt / prev, 0.5 - 0.5 * Math.cos(Math.PI * i / g)) : tgt;
        const vd = depth * Math.min(1, Math.max(0, (tt - delay) / 0.35));
        f[a + i] = fr * (1 + vd * Math.sin(TAU * rate * tt + k));
        let e = i < w ? e0 + (1 - e0) * (w > 1 ? i / (w - 1) : 1) : 1; if (last) e *= Math.exp(-tt / tau); amp[a + i] = e;
      }
      prev = tgt;
    });
    const z = Math.floor(0.08 * SR); for (let i = 0; i < z; i++) amp[n - z + i] *= 1 - i / (z - 1);
    for (let i = 0; i < n; i++) if (f[i] === 0) f[i] = prev;
    return { f, amp };
  }

  function bowed({ f, amp }, bright = 1) {   // a bowed folk fiddle (sarangi / kamaicha flavour): rich saw, nasal body, bow hiss
    const n = f.length, ph = phase(f), x = new Float32Array(n); let fmax = 0; for (let i = 0; i < n; i++) fmax = Math.max(fmax, f[i]);
    const H = Math.min(30, Math.floor(15000 / fmax)), p = 1.15 / bright, w = []; for (let h = 1; h <= H; h++) w.push(1 / Math.pow(h, p));
    for (let i = 0; i < n; i++) { const c2 = 2 * Math.cos(ph[i]); let s0 = 0, s1 = Math.sin(ph[i]), acc = 0; for (let h = 0; h < H; h++) { acc += s1 * w[h]; const s2 = c2 * s1 - s0; s0 = s1; s1 = s2 } x[i] = acc }
    const b1 = bp(x, 380, 650), b2 = bp(x, 950, 1450), b3 = bp(x, 2400, 3300), hs = bp(noise(n), 2500, 7000), ga = grad(amp), y = new Float32Array(n);
    for (let i = 0; i < n; i++) { const body = 0.5 * b1[i] + b2[i] + 0.55 * b3[i] + 0.18 * x[i], hiss = hs[i] * 0.05 * (0.5 + 0.5 * Math.abs(ga[i]) * SR / 40); y[i] = (body + hiss) * amp[i] }
    return mul(lp(y, 7500), 0.9);
  }

  function flute({ f, amp }, breath = 0.12) {   // algoza-like flute: near-sine with a little edge, breath, a chiff on every note
    const n = f.length, ph = phase(f), b = bp(noise(n), 1200, 5200), ga = grad(amp), ch = new Float32Array(n);
    for (let i = 0; i < n; i++) ch[i] = Math.min(1, Math.max(0, ga[i] * SR / 30));
    const chl = lp(ch, 40), cn = bp(noise(n), 2000, 6000), y = new Float32Array(n);
    for (let i = 0; i < n; i++) { const p = ph[i], x = Math.sin(p) + 0.22 * Math.sin(2 * p) + 0.06 * Math.sin(3 * p); y[i] = (x + b[i] * breath) * amp[i] + chl[i] * cn[i] * 0.25 }
    return y;
  }

  function dronePipe(fq, d) {                // the algoza's second pipe: one steady note under the tune
    const n = N(d), e = ar(n, 0.08, 0.3), y = new Float32Array(n);
    for (let i = 0; i < n; i++) { const t = i / SR; y[i] = (Math.sin(TAU * fq * t) + 0.15 * Math.sin(2 * TAU * fq * t)) * e[i] }
    return y;
  }

  // ---------------------------------------------------------------- strings
  function pluck(f, d, g = 0.996, bright = 0.55) {   // Karplus-Strong with fractional tuning
    const P = SR / f - 0.5, M = Math.floor(P), fr = P - M, n = Math.floor(d * SR), x = new Float32Array(n), raw = noise(M + 2);
    let mean = 0; const bu = new Float32Array(M + 2); for (let i = 0; i < M + 2; i++) { bu[i] = bright * raw[i] + (1 - bright) * (i ? raw[i - 1] : 0); mean += bu[i] } mean /= M + 2;
    for (let i = 0; i < Math.min(n, M + 2); i++) x[i] = bu[i] - mean;
    const c0 = g * 0.5 * (1 - fr), c1 = g * 0.5, c2 = g * 0.5 * fr, y = new Float32Array(n); let mx = 1e-9;
    for (let i = 0; i < n; i++) { let v = x[i]; if (i >= M) v += c0 * y[i - M]; if (i >= M + 1) v += c1 * y[i - M - 1]; if (i >= M + 2) v += c2 * y[i - M - 2]; y[i] = v; mx = Math.max(mx, Math.abs(v)) }
    const e = ar(n, 0.001, 0.05); for (let i = 0; i < n; i++) y[i] = y[i] / mx * e[i];
    return y;
  }

  function tanpuraPluck(f, d = 3.8, seed = 0) {   // the jawari bridge makes a band of upper partials bloom and drift
    const r = RNG(1000 + seed), n = N(d), x = new Float32Array(n), hs = [];
    for (let h = 1; h < 30 && h * f <= 11000; h++) hs.push([h, TAU * f * h * (1 + 0.00012 * h * h), r.uni(0, 6.28), Math.pow(h, -1.05)]);
    for (let i = 0; i < n; i++) {
      const t = i / SR, c = 3 + 15 * Math.pow(t / d, 0.6); let acc = 0;
      for (const [h, w, p0, k] of hs) { const z = (h - c) / 3.2; acc += k * (0.35 + 0.9 * Math.exp(-z * z)) * Math.sin(w * t + p0) }
      x[i] = acc * Math.exp(-t / 2.5) * Math.min(1, t / 0.005);
    }
    return x;
  }
  function tanpura(mix, t0, t1, sa, g = 0.12, cycle = 3.2) {   // Pa, Sa', Sa', Sa (low), round and round
    const strings = [[hz(sa, -5), -0.35], [sa, 0.15], [sa * 1.0015, 0.3], [sa / 2, -0.1]], snd = strings.map(([fq], k) => tanpuraPluck(fq, 3.8, k));
    for (let t = t0; t < t1; t += cycle) strings.forEach(([, pan], k) => {
      const tk = t + k * cycle / 4.6; if (tk >= t1) return;
      const len = Math.min(snd[k].length, N(t1 - tk + 1.5)), e = ar(len, 0.001, 1.2), y = new Float32Array(len);
      for (let i = 0; i < len; i++) y[i] = snd[k][i] * e[i]; mix.add(tk, y, g, pan, 0.35);
    });
  }

  function morchang(f0, d = 0.28, shape = [350, 1900, 700]) {   // jaw harp: a buzzy reed whose formant the mouth sweeps
    const n = N(d), y = new Float32Array(n), H = Math.floor(5200 / f0);
    for (let i = 0; i < n; i++) {
      const t = i / SR, u = t / d, fc = u < 0.3 ? shape[0] + (shape[1] - shape[0]) * u / 0.3 : shape[1] + (shape[2] - shape[1]) * (u - 0.3) / 0.7; let acc = 0;
      for (let h = 1; h < H; h++) { const z = (h * f0 - fc) / 230; acc += (Math.exp(-z * z) + 0.06 / h) * Math.sin(h * TAU * f0 * t) }
      y[i] = acc * Math.exp(-t / 0.18) * Math.min(1, t / 0.003);
    }
    return y;
  }

  // ---------------------------------------------------------------- percussion
  function dholak(stroke, g = 1) {           // dha / dhi (bass + slap), ge (gliding bass), na (ringing slap), ti / ka (dead slap), lub (heartbeat)
    const parts = [];
    if (['dha', 'dhi', 'ge', 'lub'].includes(stroke)) {
      const n = N(0.45), b = new Float32Array(n), tau = stroke === 'lub' ? 0.2 : 0.3; let p = 0;
      for (let i = 0; i < n; i++) { const t = i / SR, f = stroke === 'ge' ? 92 + 38 * (1 - Math.exp(-t / 0.11)) : 100 * (1 + 0.5 * Math.exp(-t / 0.012)); p += f; b[i] = Math.tanh(1.8 * Math.sin(TAU * p / SR)) * Math.exp(-t / tau) }
      const k = Math.floor(0.004 * SR), c = lp(noise(k), 900); for (let i = 0; i < k; i++) b[i] += c[i] * 0.6; parts.push(b);
    }
    if (['dha', 'dhi', 'na', 'ti', 'ka'].includes(stroke)) {
      const dead = stroke === 'ti' || stroke === 'ka', n = N(0.25), f0 = stroke === 'ka' ? 470 : 510, c = hp(noise(n), 2500), y = new Float32Array(n);
      const modes = [[1, 1, 0.13], [1.59, 0.6, 0.08], [2.14, 0.45, 0.05], [2.30, 0.35, 0.04], [2.65, 0.25, 0.03]];
      for (let i = 0; i < n; i++) { const t = i / SR; let s = 0; for (const [r, a, dd] of modes) s += a * Math.sin(TAU * f0 * r * t) * Math.exp(-t / (dd * (dead ? 0.35 : 1))); y[i] = (s * 0.55 + c[i] * Math.exp(-t / 0.004) * 0.5) * (dead ? 0.7 : 1) }
      parts.push(y);
    }
    const y = new Float32Array(Math.max(...parts.map(p => p.length))); for (const p of parts) for (let i = 0; i < p.length; i++) y[i] += p[i] * g;
    return y;
  }
  function khartal(g = 1) {                  // wooden clappers: a short bright clack with two resonances
    const n = N(0.06), c = bp(noise(n), 1800, 6000), k = g * rng.uni(0.8, 1.1), y = new Float32Array(n);
    for (let i = 0; i < n; i++) { const t = i / SR; y[i] = (c[i] * Math.exp(-t / 0.006) + (Math.sin(TAU * 2350 * t) + 0.7 * Math.sin(TAU * 3720 * t)) * Math.exp(-t / 0.022) * 0.35) * k }
    return y;
  }
  function nagara(g = 1, f0 = 56) {          // big kettle drum: a deep boom that drops in pitch, plus the stick
    const n = N(1.6), y = new Float32Array(n); let p1 = 0, p2 = 0;
    for (let i = 0; i < n; i++) { const t = i / SR, f = f0 * (1 + 0.45 * Math.exp(-t / 0.05)); p1 += f; p2 += f * 1.58; y[i] = Math.tanh(1.6 * (Math.sin(TAU * p1 / SR) + 0.35 * Math.sin(TAU * p2 / SR) * Math.exp(-t / 0.3))) * Math.exp(-t / 0.55) }
    const k = Math.floor(0.01 * SR), c = lp(noise(k), 2500); for (let i = 0; i < k; i++) y[i] += c[i] * Math.exp(-i / 90);
    return mul(y, g);
  }
  function ghungroo(g = 1) {                 // a shake of ankle bells
    const y = new Float32Array(N(0.16)), m = N(0.1);
    for (let k = 0; k < 5; k++) {
      const i0 = Math.floor(rng.uni(0, 0.035) * SR), bells = [0, 1, 2].map(() => [rng.uni(4800, 9200), rng.uni(0.02, 0.05)]), a = rng.uni(0.5, 1);
      for (let i = 0; i < m && i0 + i < y.length; i++) { const t = i / SR; let s = 0; for (const [f, d] of bells) s += Math.sin(TAU * f * t) * Math.exp(-t / d); y[i0 + i] += s * a }
    }
    return mul(hp(y, 3000), g * 0.25);
  }
  function bell(f = 440, d = 5, g = 1) {     // temple bell: inharmonic partials, each a slowly beating pair
    const n = N(d), y = new Float32Array(n), P = [[0.5, 0.5, 3.5], [1, 1, 2.6], [1.98, 0.6, 1.6], [2.74, 0.45, 1.1], [4.07, 0.3, 0.7], [5.4, 0.2, 0.4]];
    for (let i = 0; i < n; i++) { const t = i / SR; let s = 0; for (const [r, a, dd] of P) s += a * (Math.sin(TAU * f * r * t) + Math.sin(TAU * (f * r + 0.7) * t)) / 2 * Math.exp(-t / dd); y[i] = s * Math.min(1, t / 0.002) * g * 0.5 }
    return y;
  }
  function wind(d, g = 1, seed = 3) {        // desert wind: noise in three bands, each breathing at its own slow rate
    const r = RNG(seed), n = N(d), y = new Float32Array(n);
    for (const [[a, b], rate] of [[[120, 450], 0.11], [[450, 1300], 0.17], [[1300, 3200], 0.23]]) {
      const p1 = r.uni(0, 6.28), p2 = r.uni(0, 6.28), x = bp(noise(n, r), a, b);
      for (let i = 0; i < n; i++) { const t = i / SR, l = 0.5 + 0.5 * Math.sin(TAU * rate * t + p1) * Math.sin(TAU * rate * 0.37 * t + p2); y[i] += x[i] * l * l * g }
    }
    return y;
  }
  function crickets(d, g = 1, seed = 5) {    // two crickets: trains of short 4.5 kHz pulses
    const r = RNG(seed), n = N(d), L = new Float32Array(n), R = new Float32Array(n), pn = N(0.012), pulse = new Float32Array(pn);
    for (let i = 0; i < pn; i++) { const t = i / SR; pulse[i] = Math.sin(TAU * 4550 * t) * Math.sin(Math.PI * t / 0.012) }
    [[L, 0], [R, 0.45]].forEach(([y, off]) => {
      for (let t = off; t < d - 0.2; t += r.uni(0.75, 1.05)) for (let k = 0; k < 3; k++) { const i0 = Math.floor((t + k * 0.028) * SR); for (let i = 0; i < pn && i0 + i < n; i++) y[i0 + i] += pulse[i] * g }
    });
    return { L, R };
  }

  // ---------------------------------------------------------------- band and electronic instruments (for the calm, pop and edm moods)
  const memo = new Map(), cached = (k, f) => { if (!memo.has(k)) memo.set(k, f()); return memo.get(k) };
  // a decaying sine without trig per sample: rotate (re, im) by w each sample, multiply the envelope by dk
  function partial(y, f, amp, tau, p0 = 0, from = 0) {
    const w = TAU * f / SR, cr = Math.cos(w), ci = Math.sin(w), dk = Math.exp(-1 / (tau * SR)); let re = Math.cos(p0), im = Math.sin(p0), e = amp;
    for (let i = from; i < y.length; i++) { y[i] += e * im; const nr = re * cr - im * ci; im = re * ci + im * cr; re = nr; e *= dk; if (e < 1e-5) break }
  }
  function piano(f, d = 2.6) {               // hammered strings: stretched partials, the high ones die first, two strings a hair apart, a felt thump
    return cached(`pi${f.toFixed(2)}|${d}`, () => {
      const n = N(d), y = new Float32Array(n), r = RNG(Math.round(f * 100)), B = 0.00035, base = 1.6 + 2.6 * 220 / f;
      for (let h = 1; h <= 12 && h * f < 11000; h++) { const fh = f * h * Math.sqrt(1 + B * h * h), a = Math.pow(h, -1.3) * (h === 1 ? 1 : 0.85), tau = base / Math.pow(h, 0.75); partial(y, fh, a, tau, r.uni(0, 6.28)); partial(y, fh * 1.0011, a * 0.8, tau * 0.9, r.uni(0, 6.28)) }
      const k = Math.floor(0.012 * SR), th = lp(noise(k, r), 2500); for (let i = 0; i < k; i++) y[i] = y[i] * Math.min(1, i / 40) + th[i] * 0.12 * (1 - i / k);
      const z = Math.floor(0.12 * SR); for (let i = 0; i < z; i++) y[n - z + i] *= 1 - i / z;
      return mul(lp(y, 8000), 0.45);
    });
  }
  function sawInto(out, f, gain, ph = 0, from = 0, len = out.length) {   // band-limited saw (polyBLEP)
    const dt = f / SR;
    for (let i = from; i < Math.min(out.length, from + len); i++) {
      let v = 2 * ph - 1; if (ph < dt) { const t = ph / dt; v -= t + t - t * t - 1 } else if (ph > 1 - dt) { const t = (ph - 1) / dt; v -= t * t + t + t + 1 }
      out[i] += v * gain; ph += dt; if (ph >= 1) ph -= 1;
    }
  }
  function pad(freqs, d, { cut = 1600, attack = 1.0, release = 1.2, detune = 0.007 } = {}) {   // a string/synth pad: detuned saws, each ear its own
    const n = N(d), L = new Float32Array(n), R = new Float32Array(n), r = RNG(Math.round(freqs[0] * 7 + d * 13));
    for (const f of freqs) { sawInto(L, f * (1 - detune), 0.3, r.u()); sawInto(L, f * (1 + detune * 0.4), 0.25, r.u()); sawInto(R, f * (1 + detune), 0.3, r.u()); sawInto(R, f * (1 - detune * 0.4), 0.25, r.u()) }
    const e = ar(n, attack, release), k = 1 / Math.sqrt(freqs.length), fl = x => lp(lp(x, cut), cut * 1.2);
    const l = fl(L), rr = fl(R); for (let i = 0; i < n; i++) { l[i] *= e[i] * k; rr[i] *= e[i] * k }
    return { L: l, R: rr };
  }
  function sawLead({ f, amp }, cut = 3200) {  // a synth lead that glides like the fiddle: two detuned saws, filtered
    const n = f.length, y = new Float32Array(n); let p1 = 0, p2 = 0.37;
    for (let i = 0; i < n; i++) {
      for (const [k, g] of [[1, 0.5], [1.006, 0.4]]) { const dt = f[i] * k / SR; let ph = k === 1 ? p1 : p2, v = 2 * ph - 1; if (ph < dt) { const t = ph / dt; v -= t + t - t * t - 1 } else if (ph > 1 - dt) { const t = (ph - 1) / dt; v -= t * t + t + t + 1 } y[i] += v * g * amp[i]; ph += dt; if (ph >= 1) ph -= 1; if (k === 1) p1 = ph; else p2 = ph }
    }
    return lp(lp(y, cut), cut * 1.5);
  }
  function synthPluck(f, d = 0.5, cut = 2600) {   // a short plucked synth note: saw through a closing filter
    return cached(`sp${f.toFixed(2)}|${d}|${cut}`, () => {
      const n = N(d), y = new Float32Array(n); sawInto(y, f, 0.5); sawInto(y, f * 1.005, 0.35, 0.5);
      const a = lp(y, cut), b = lp(y, cut / 4), out = new Float32Array(n);
      for (let i = 0; i < n; i++) { const t = i / SR, k = Math.exp(-t / 0.07); out[i] = (a[i] * k + b[i] * (1 - k)) * Math.exp(-t / (d * 0.45)) * Math.min(1, t / 0.002) }
      return out;
    });
  }
  function kick(g = 1) { return mul(cached('kick', () => { const n = N(0.5), y = new Float32Array(n); let p = 0; const c = lp(noise(Math.floor(0.004 * SR), RNG(3)), 5000);
    for (let i = 0; i < n; i++) { const t = i / SR, f = 46 + 120 * Math.exp(-t / 0.04); p += f; y[i] = Math.tanh(1.6 * Math.sin(TAU * p / SR) * Math.exp(-t / 0.3)) + (i < c.length ? c[i] * 0.4 : 0) } return y }), g) }
  function snare(g = 1, tight = 1) { const n = N(0.3), y = new Float32Array(n), nz = bp(noise(n), 1500, 9000);
    for (let i = 0; i < n; i++) { const t = i / SR; y[i] = (0.5 * Math.sin(TAU * 185 * t) * Math.exp(-t / 0.08) + nz[i] * 0.9 * Math.exp(-t / (0.15 * tight))) * Math.min(1, t / 0.001) } return mul(y, g) }
  function clap(g = 1) { return mul(cached('clap', () => { const n = N(0.35), y = new Float32Array(n), nz = bp(noise(n, RNG(9)), 900, 4200);
    for (let i = 0; i < n; i++) { const t = i / SR; let e = 0; for (const o of [0, 0.009, 0.018, 0.027]) if (t >= o) e = Math.max(e, Math.exp(-(t - o) / (o === 0.027 ? 0.11 : 0.006))); y[i] = nz[i] * e } return mul(y, 1.4) }), g) }
  function hat(g = 1, open = false) { const n = N(open ? 0.35 : 0.08), y = hp(hp(noise(n), 7000), 6000);
    for (let i = 0; i < n; i++) y[i] *= Math.exp(-(i / SR) / (open ? 0.18 : 0.03)) * 0.6 * g; return y }
  function shaker(g = 1) { const n = N(0.09), y = bp(noise(n), 3500, 10000); for (let i = 0; i < n; i++) { const t = i / SR; y[i] *= Math.min(1, t / 0.012) * Math.exp(-t / 0.03) * 0.5 * g } return y }
  function riser(d, g = 1) {                 // noise and a sweep rising into the drop
    const n = N(d), y = hp(noise(n), 500); let p = 0;
    for (let i = 0; i < n; i++) { const u = i / n, f = 200 * Math.pow(10, u); p += f; y[i] = (y[i] * 0.5 + 0.25 * Math.sin(TAU * p / SR)) * u * u * g } return y;
  }
  function sub(f, d = 1.2, g = 1) { const n = N(d), y = new Float32Array(n); let p = 0;
    for (let i = 0; i < n; i++) { const t = i / SR, ff = f * (1 + 0.6 * Math.exp(-t / 0.03)); p += ff; y[i] = Math.tanh(1.3 * Math.sin(TAU * p / SR)) * Math.exp(-t / (d * 0.5)) * Math.min(1, t / 0.003) * Math.min(1, (d - t) / 0.05) } return mul(y, g) }
  function impact(g = 1) { const n = N(2.5), y = hp(noise(n), 2500), b = sub(42, 2.2);
    for (let i = 0; i < n; i++) { const t = i / SR; y[i] = y[i] * 0.35 * Math.exp(-t / 0.9) + (i < b.length ? b[i] * 0.9 : 0) } return mul(y, g) }

  // ---------------------------------------------------------------- WAV (16-bit stereo) for listening and checks
  function wav({ L, R }) {
    const n = L.length, buf = new ArrayBuffer(44 + n * 4), v = new DataView(buf), w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)) };
    w(0, 'RIFF'); v.setUint32(4, 36 + n * 4, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true);
    v.setUint32(24, SR, true); v.setUint32(28, SR * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 4, true);
    for (let i = 0, o = 44; i < n; i++, o += 4) { v.setInt16(o, Math.max(-1, Math.min(1, L[i])) * 32767, true); v.setInt16(o + 2, Math.max(-1, Math.min(1, R[i])) * 32767, true) }
    return new Blob([buf], { type: 'audio/wav' });
  }

  window.Synth = { SR, RNG, reseed, get rng() { return rng }, ts, noise, lp, hp, bp, ar, hz, mul, Mix, master, echo, phrase, bowed, flute, dronePipe, pluck, tanpura, tanpuraPluck, morchang, dholak, khartal, nagara, ghungroo, bell, wind, crickets,
    piano, pad, sawLead, synthPluck, kick, snare, clap, hat, shaker, riser, sub, impact, wav };
})();
