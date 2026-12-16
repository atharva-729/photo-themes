/* Film: draws a reel's frames on a 1080x1920 canvas from a plan (shots with camera moves and grades, captions, a title
   on the drop, an end card) and records them with the music into one video, in the browser.

   plan = {photo: n => url, grades: {name: {con, sat, warm, tint, lift, gamma, shadows, vig}},
           shots: [{at: [bar, beat], p, c0: [cx, cy, zoom], c1: [...], grade}],
           captions: [{from: [bar, beat], to: [bar, beat], text}],
           title: {from, to, text}, end: {at: bar, bg: shot-like, title, sub, credit}}
   music = the result of Folk.score() (times, at(), hits, gate, end). */
(function () {
  'use strict';
  const W = 1080, H = 1920;
  const SERIF = 'italic 400 62px Lora, Georgia, serif', BIG = '160px Anton, Impact, sans-serif';
  const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c };
  const load = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('could not load ' + src)); i.src = src });
  const ease = u => { u = Math.min(1, Math.max(0, u)); return u * u * (3 - 2 * u) };

  // colour grade on 0..1 RGB, as reel/tale.py grade(): warmth, tint, saturation, contrast, gamma, a cast pushed into the shadows, lift
  function grade(img, { con = 1, sat = 1, warm = 0, tint = 0, lift = 0, gamma = 1, shadows = [0, 0, 0] } = {}) {
    const c = mk(img.naturalWidth || img.width, img.naturalHeight || img.height), x = c.getContext('2d'); x.drawImage(img, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height), p = d.data, kr = 1 + warm * 0.12, kg = 1 + warm * 0.03 + tint * 0.05, kb = 1 - warm * 0.12;
    const lut = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const v = Math.min(1, Math.max(0, (i / 1023 - 0.5) * con + 0.5)); lut[i] = Math.pow(v, gamma) }
    const f = v => lut[Math.max(0, Math.min(1023, Math.round(v * 1023)))];
    for (let i = 0; i < p.length; i += 4) {
      let r = p[i] / 255 * kr, g = p[i + 1] / 255 * kg, b = p[i + 2] / 255 * kb; const l = 0.299 * r + 0.587 * g + 0.114 * b;
      r = l + (r - l) * sat; g = l + (g - l) * sat; b = l + (b - l) * sat;
      const sh = Math.pow(1 - Math.min(1, Math.max(0, l)), 2);
      r = f(r); g = f(g); b = f(b); r += sh * shadows[0]; g += sh * shadows[1]; b += sh * shadows[2];
      p[i] = 255 * (lift + r * (1 - lift)); p[i + 1] = 255 * (lift + g * (1 - lift)); p[i + 2] = 255 * (lift + b * (1 - lift));
    }
    x.putImageData(d, 0, 0); return c;
  }

  function vignette() {                      // alpha = how much each pixel darkens at vig = 1
    const s = 4, c = mk(W / s, H / s), x = c.getContext('2d'), d = x.createImageData(c.width, c.height);
    for (let yy = 0; yy < c.height; yy++) for (let xx = 0; xx < c.width; xx++) {
      const r = Math.hypot((xx / c.width - 0.5) * W / H, yy / c.height - 0.5), a = Math.pow(Math.min(1, Math.max(0, (r - 0.25) / 0.45)), 1.6);
      d.data[(yy * c.width + xx) * 4 + 3] = Math.round(a * 255);
    }
    x.putImageData(d, 0, 0); return c;
  }

  function cam(img, cx, cy, z) {             // a 9:16 window centred at (cx, cy) of the photo, zoom z >= 1: source rectangle
    const w = img.width, h = img.height, [ww0, wh0] = w / h > W / H ? [h * W / H, h] : [w, w * H / W], ww = ww0 / z, wh = wh0 / z;
    return [Math.min(Math.max(cx * w - ww / 2, 0), w - ww), Math.min(Math.max(cy * h - wh / 2, 0), h - wh), ww, wh];
  }

  function wrap(x, text, maxw) {
    const out = []; let cur = '';
    for (const w of text.split(/\s+/)) { const t = (cur + ' ' + w).trim(); if (x.measureText(t).width <= maxw || !cur) cur = t; else { out.push(cur); cur = w } }
    if (cur) out.push(cur); return out;
  }
  function text(x, lines, font, size, yc, color, shadow = true) {
    x.save(); x.font = font; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = color;
    if (shadow) { x.shadowColor = 'rgba(0,0,0,0.7)'; x.shadowBlur = 18; x.shadowOffsetX = 3; x.shadowOffsetY = 4 }
    const lh = size * 1.22; let y = yc - lh * (lines.length - 1) / 2;
    for (const ln of lines) { x.fillText(ln, W / 2, y); y += lh }
    x.restore();
  }

  const paint = () => new Promise(r => { let d = false; const f = () => { if (!d) { d = true; setTimeout(r, 0) } }; requestAnimationFrame(f); setTimeout(f, 60) });   // let the page repaint
  async function prepare(plan, music, { onStep } = {}) {
    await Promise.all([document.fonts.load(SERIF), document.fonts.load(BIG), document.fonts.load('400 28px Inter'), document.fonts.load('italic 400 46px Lora')]).catch(() => {});
    const imgs = {}, src = {}, at = (b, beat = 0) => music.at(b, beat);
    const need = [...plan.shots, plan.end.bg];
    for (const s of need) if (!imgs[s.p]) imgs[s.p] = plan.image ? plan.image(s.p) : await load(plan.photo(s.p));
    const keys = [...new Set(need.map(s => s.p + '|' + s.grade))];
    for (let i = 0; i < keys.length; i++) {
      const [p, g] = keys[i].split('|'); src[keys[i]] = plan.grades[g] && plan.grades[g].none ? imgs[p] : grade(imgs[p], plan.grades[g]);   // 'none': the photo as it is
      if (onStep) { onStep(i + 1, keys.length); await paint() }
    }
    const shots = plan.shots.map(s => ({ ...s, a: at(...s.at), src: src[s.p + '|' + s.grade], vig: plan.grades[s.grade].vig || 0, plain: !!plan.pure }));
    const endAt = at(plan.end.at); shots.forEach((s, i) => s.b = i + 1 < shots.length ? shots[i + 1].a : endAt);
    const caps = plan.captions.map(c => ({ a: at(...c.from), b: at(...c.to), text: c.text }));
    const ttl = plan.title && { a: at(...plan.title.from), b: at(...plan.title.to), text: plan.title.text };
    // end card: the background photo blurred and darkened, title, subtitle, credits
    const e = plan.end, eb = src[e.bg.p + '|' + e.bg.grade], card = mk(W, H), cx = card.getContext('2d');
    if (e.plain) { cx.fillStyle = '#0b0b0b'; cx.fillRect(0, 0, W, H) }   // no photo behind the words: the photos are never blurred or darkened
    else { const [sx, sy, sw, sh] = cam(eb, ...e.bg.c), small = mk(W / 12, H / 12), sx2 = small.getContext('2d'); sx2.imageSmoothingQuality = 'high'; sx2.drawImage(eb, sx, sy, sw, sh, 0, 0, small.width, small.height);
      cx.imageSmoothingQuality = 'high'; cx.drawImage(small, 0, 0, W, H); cx.fillStyle = 'rgba(0,0,0,0.72)'; cx.fillRect(0, 0, W, H) }
    let ts = 150; const tf = () => `${ts}px Anton, Impact, sans-serif`; cx.font = tf();
    while (cx.measureText(e.title).width > W * 0.86 && ts > 100) { ts -= 6; cx.font = tf() }   // one line if it can be
    const tl = wrap(cx, e.title, W * 0.86), extra = (tl.length - 1) * ts * 1.22;                // else the lines below move down
    text(cx, tl, cx.font, ts, 720 - extra / 4, 'rgb(255,236,200)');
    cx.font = 'italic 400 46px Lora, Georgia, serif'; const sl = wrap(cx, e.sub, W * 0.84); text(cx, sl, cx.font, 46, 880 + extra * 0.75 + (sl.length - 1) * 28, 'rgb(240,230,215)');
    cx.font = '400 28px Inter, sans-serif'; const cl = wrap(cx, e.credit, W * 0.86); text(cx, cl, cx.font, 28 * 1.1, 1060 + extra * 0.75 + (sl.length - 1) * 56 + cl.length * 17, '#d0c8bc', false);
    return { shots, caps, ttl, card, endAt, vig: vignette(), music, flash: !plan.pure };
  }

  // a zoom under 1 asks for more than a 9:16 window holds: the whole photo, on a soft blurred copy of itself (as Instagram shows wide photos)
  const SOFT = new WeakMap();
  function soft(img) {
    if (SOFT.has(img)) return SOFT.get(img);
    const [sx, sy, sw, sh] = cam(img, 0.5, 0.5, 1), a = mk(W / 24, H / 24), ax = a.getContext('2d'); ax.imageSmoothingQuality = 'high'; ax.drawImage(img, sx, sy, sw, sh, 0, 0, a.width, a.height);
    const b = mk(W / 4, H / 4), bx = b.getContext('2d'); bx.imageSmoothingQuality = 'high'; bx.drawImage(a, 0, 0, b.width, b.height); bx.fillStyle = 'rgba(0,0,0,0.38)'; bx.fillRect(0, 0, b.width, b.height);
    SOFT.set(img, b); return b;
  }
  function shotFrame(x, s, t) {
    const u = ease((t - s.a) / (s.b - s.a)), [x0, y0, z0] = s.c0, [x1, y1, z1] = s.c1, z = z0 * Math.pow(z1 / z0, u), img = s.src;
    x.imageSmoothingQuality = 'high';
    if (z < 1) {
      const w = img.width, h = img.height, [ww0, wh0] = w / h > W / H ? [h * W / H, h] : [w, w * H / W], ww = ww0 / z, wh = wh0 / z;
      if (ww > w + 0.5 || wh > h + 0.5) {
        const dw = W * Math.min(1, w / ww), dh = H * Math.min(1, h / wh);
        if (s.plain) { x.fillStyle = '#000'; x.fillRect(0, 0, W, H) } else x.drawImage(soft(img), 0, 0, W, H);   // plain: black bars, never a blurred copy of the photo
        x.drawImage(img, 0, 0, w, h, (W - dw) / 2, (H - dh) / 2, dw, dh); return;
      }
    }
    const [sx, sy, sw, sh] = cam(img, x0 + (x1 - x0) * u, y0 + (y1 - y0) * u, Math.max(1, z));
    x.drawImage(img, sx, sy, sw, sh, 0, 0, W, H);
  }

  function draw(x, R, t) {                   // one frame at time t (seconds)
    const { shots, caps, ttl, card, endAt, vig, music } = R, B = music.beat, tc = t + 0.5 / 30;
    x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
    const s = shots.find(s => tc < s.b) || shots[shots.length - 1], vigOf = s => { if (s.vig) { x.globalAlpha = s.vig; x.drawImage(vig, 0, 0, W, H); x.globalAlpha = 1 } };
    if (tc >= endAt) {                       // the end card, crossfading in over one beat
      const k = Math.min(1, (tc - endAt) / B); const last = shots[shots.length - 1];
      if (k < 1) { shotFrame(x, last, t); vigOf(last) } x.globalAlpha = k; x.drawImage(card, 0, 0); x.globalAlpha = 1;
    } else { shotFrame(x, s, t); vigOf(s) }
    if (music.gate && tc >= music.gate[0] && tc < music.gate[1]) { x.fillStyle = '#000'; x.fillRect(0, 0, W, H) }   // the silent beat: black
    x.globalCompositeOperation = 'lighter';
    if (R.flash !== false) for (const [tf, amt] of music.hits) { const d = tc - tf; if (d >= 0 && d < 0.14) { const v = Math.round(amt * (1 - Math.max(0, t - tf) / 0.14)); x.fillStyle = `rgb(${v},${v},${v})`; x.fillRect(0, 0, W, H) } }
    x.globalCompositeOperation = 'source-over';
    for (const c of caps) if (t >= c.a && t < c.b) {
      const o = Math.min(1, (t - c.a) / 0.25, (c.b - t) / 0.25); x.globalAlpha = o;
      const g = x.createLinearGradient(0, 1120, 0, 1460); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.35, 'rgba(0,0,0,0.42)'); g.addColorStop(0.65, 'rgba(0,0,0,0.42)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = g; x.fillRect(0, 1120, W, 340); x.font = SERIF; text(x, wrap(x, c.text, W * 0.84), SERIF, 62, 1290, 'rgb(255,250,240)'); x.globalAlpha = 1;
    }
    if (ttl && t >= ttl.a && t < ttl.b) { x.globalAlpha = Math.min(1, (ttl.b - t) / 0.25); x.font = BIG; text(x, wrap(x, ttl.text, W * 0.9), BIG, 160, 1330, 'rgb(255,236,200)'); x.globalAlpha = 1 }
    if (t > music.end - 2.5) { x.fillStyle = `rgba(0,0,0,${Math.min(1, 1 - (music.end - t) / 2.5)})`; x.fillRect(0, 0, W, H) }
  }

  // Sound. Phones allow sound only when it starts from a tap, and making the music takes seconds, so unlock() runs inside the
  // tap: it resumes an audio context and plays a silent clip on an <audio> element, which may then play again later.
  // Playback goes through that <audio> element: on an iPhone, Web Audio is muted by the silent switch, media elements aren't.
  // Recording uses Web Audio (its stream is what MediaRecorder records), also sent to the speakers.
  let AC0 = null, EL = null;
  const SILENT = 'data:audio/wav;base64,UklGRiwAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQgAAAAAAAAAAAAAAA==';
  function unlock() {
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback' } catch (_) {}   // Safari 17+: Web Audio ignores the silent switch too
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC && (!AC0 || AC0.state === 'closed')) AC0 = new AC();
    if (AC0) {
      if (AC0.state !== 'running') AC0.resume().catch(() => {});
      const b = AC0.createBuffer(1, 1, AC0.sampleRate), s = AC0.createBufferSource(); s.buffer = b; s.connect(AC0.destination); s.start();
    }
    if (!EL) { EL = new Audio(); EL.preload = 'auto'; EL.setAttribute('playsinline', '') }
    if (EL.paused) { EL.src = SILENT; EL.play().catch(() => {}) }
    return AC0;
  }
  const wavURL = m => m._url || (m._url = URL.createObjectURL(window.Synth.wav(m)));
  function bufferOf(ac, m) {
    const buf = ac.createBuffer(2, m.L.length, window.Synth.SR);   // the context resamples if the device runs at another rate
    buf.copyToChannel(m.L, 0); buf.copyToChannel(m.R, 1); return buf;
  }
  // the frame loop: clock() gives seconds since the music started (null before it starts)
  function loop(x, R, clock, { onTime, signal }) {
    return new Promise(done => {
      const tick = () => {
        if (signal && signal.aborted) { done(); return }
        const t = clock(); if (t !== null) { draw(x, R, Math.max(0, Math.min(t, R.music.end - 1e-3))); if (onTime) onTime(t) }
        if (t !== null && t >= R.music.end) done(); else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  }

  // play the reel on a canvas with its music, from `from` seconds; record = true records it (always from the start).
  // Resolves with {blob, type} or null. seek(t) moves a reel that is playing; it returns false if it cannot (then play again from t).
  let SEEK = null;
  function seek(t) { return SEEK ? (SEEK(t), true) : false }
  async function play(canvas, R, { record = false, onTime, signal, from = 0, auto = false } = {}) {   // auto: playing by itself, so if the browser blocks sound, give up (▶ then waits for a tap)
    const x = canvas.getContext('2d'), m = R.music; unlock(); from = record ? 0 : Math.max(0, Math.min(from, m.end - 0.05)); draw(x, R, from);
    if (!record) {                           // through the <audio> element; its clock, smoothed between its updates
      let ok = true;
      try { if (EL.src !== wavURL(m)) EL.src = wavURL(m); EL.currentTime = from; await EL.play(); if (Math.abs(EL.currentTime - from) > 0.3) EL.currentTime = from } catch (e) { if (auto) throw e; ok = false }
      if (ok) {
        let base = -1, at = 0;
        const clock = () => { const ct = EL.currentTime, now = performance.now(); if (ct !== base) { base = ct; at = now } return EL.ended ? m.end : EL.paused ? ct : base + (now - at) / 1000 };
        SEEK = t => { EL.currentTime = Math.max(0, Math.min(t, m.end - 0.05)); base = -1 };
        try { await loop(x, R, clock, { onTime, signal }) } finally { SEEK = null; EL.pause() } return null;
      }
    }
    const ac = AC0; if (!ac) throw new Error('This browser cannot play sound.');
    if (ac.state !== 'running') await ac.resume();
    const srcN = ac.createBufferSource(); srcN.buffer = bufferOf(ac, m); srcN.connect(ac.destination);
    let rec = null, parts = [], type = null;
    if (record) {
      type = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'].find(t => window.MediaRecorder && MediaRecorder.isTypeSupported(t));
      if (!type) throw new Error('This browser cannot record video.');
      const dest = ac.createMediaStreamDestination(); srcN.connect(dest);
      const stream = new MediaStream([...canvas.captureStream(30).getVideoTracks(), ...dest.stream.getAudioTracks()]);
      rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 8e6, audioBitsPerSecond: 192000 }); rec.ondataavailable = e => { if (e.data.size) parts.push(e.data) };
      rec.start(1000);
    }
    const t0 = ac.currentTime + 0.2 - from; srcN.start(t0 + from, from);
    await loop(x, R, () => ac.currentTime - t0, { onTime, signal });
    try { srcN.stop() } catch (_) {}
    let out = null;
    if (rec) { await new Promise(ok => { rec.onstop = ok; rec.stop() }); out = { blob: new Blob(parts, { type: type.split(';')[0] }), type: type.split(';')[0] } }
    return out;
  }

  window.Film = { W, H, prepare, draw, play, seek, unlock, grade, cam, get audio() { return EL }, get context() { return AC0 } };
})();
