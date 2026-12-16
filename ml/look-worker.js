/* One fast pass over a photo, on this device: file in; capture time, a CLIP image embedding, face boxes
   (counts and sizes only, never who), cheap pixel scores and a small thumbnail out. Module worker; the page runs several.
   EXIF and pixel scores are adapted from archive-stories (scan-worker.js); CLIP from its ml/ml-worker.js.
   Weights: models/ next to the page if present (local runs), else the Hugging Face hub; cached by the browser.
   Faces: YuNet (ml/face, MIT), run on the same onnxruntime that transformers.js brings. */
import { env, CLIPVisionModelWithProjection, Tensor } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/dist/transformers.min.js';

/* the image models this can use; the page picks one (the text side of the same model must match) */
const MODELS = {
  b32: { id: 'Xenova/clip-vit-base-patch32', dtype: 'q8', size: 224, mean: [0.48145466, 0.4578275, 0.40821073], std: [0.26862954, 0.26130258, 0.27577711] },
  b32h: { id: 'Xenova/clip-vit-base-patch32', dtype: 'fp16', size: 224, mean: [0.48145466, 0.4578275, 0.40821073], std: [0.26862954, 0.26130258, 0.27577711] },
  b32f: { id: 'Xenova/clip-vit-base-patch32', dtype: 'fp32', size: 224, mean: [0.48145466, 0.4578275, 0.40821073], std: [0.26862954, 0.26130258, 0.27577711] },
  s0: { id: 'Xenova/mobileclip_s0', dtype: 'fp32', size: 256, mean: [0, 0, 0], std: [1, 1, 1] },
};
let M = MODELS.b32, device = 'wasm';
// local copies in models/ only on this machine (it is gitignored); a hosted copy (GitHub Pages) loads from the Hugging Face hub
env.allowLocalModels = /^(localhost|127\.|\[::1\])/.test(self.location.hostname);
env.localModelPath = new URL('../models/', import.meta.url).href;
env.allowRemoteModels = true;
const V = new URL('../vendor/transformers/', import.meta.url).href;
// two onnxruntime builds: "jsep" for plain WASM (any browser), "jspi" for WebGPU (Chrome); one per worker, set in init()
const runtime = b => { env.backends.onnx.wasm.wasmPaths = { mjs: V + `ort-wasm-simd-threaded.${b}.mjs`, wasm: V + `ort-wasm-simd-threaded.${b}.wasm` } };
env.backends.onnx.wasm.numThreads = 1;   // one thread per worker; the page runs several workers

let vision = null, faceNet = null;
const norm = v => { let s = 0; for (const x of v) s += x * x; s = Math.sqrt(s) || 1; return Float32Array.from(v, x => x / s) };

async function init(model, want) {
  M = MODELS[model] || MODELS.b32; device = want === 'webgpu' && self.navigator?.gpu && 'Suspending' in WebAssembly ? 'webgpu' : 'wasm';
  runtime(device === 'webgpu' ? 'jspi' : 'jsep');
  if (!env.allowLocalModels) await prefetch(`${env.remoteHost}${M.id}/resolve/main/onnx/vision_model${{ q8: '_quantized', fp16: '_fp16', fp32: '' }[M.dtype] ?? ''}.onnx`);
  const seen = {};   // download progress for the page (the first visit fetches ~90-170 MB; later visits use the browser cache)
  vision = await CLIPVisionModelWithProjection.from_pretrained(M.id, { device, dtype: M.dtype, progress_callback: p => {
    if (p.status === 'progress' && p.total) { seen[p.file] = [p.loaded, p.total]; const v = Object.values(seen);
      self.postMessage({ type: 'progress', loaded: v.reduce((a, x) => a + x[0], 0), total: v.reduce((a, x) => a + x[1], 0) }) } } });
  const Session = vision.sessions.model.constructor;   // onnxruntime's InferenceSession, as transformers.js loaded it
  const bytes = new Uint8Array(await (await fetch(new URL('./face/yunet-2023mar-dyn.onnx', import.meta.url))).arrayBuffer());
  faceNet = await Session.create(bytes, { executionProviders: ['wasm'] });
}

/* The model file is large (90-170 MB) and slow links drop long downloads. Fetch it in 8 MB pieces, retrying a piece
   that fails, and put the whole file in transformers.js's own browser cache (same cache name and key), so it loads from there. */
async function prefetch(url) {
  if (typeof caches === 'undefined') return;
  const cache = await caches.open(env.cacheKey || 'transformers-cache');
  if (await cache.match(url)) return;
  const CH = 8 << 20, parts = []; let total = Infinity, got = 0;
  for (let i = 0; got < total; i++) {
    for (let tries = 0; ; tries++) {
      try {
        const r = await fetch(url, { headers: { Range: `bytes=${got}-${got + CH - 1}` } });
        if (r.status === 200) { const b = await r.blob(); parts.length = 0; parts.push(b); total = got = b.size; break }   // no ranges: whole file
        if (r.status !== 206) throw new Error('HTTP ' + r.status);
        const b = await r.blob(), cr = r.headers.get('content-range'); if (cr) total = +cr.split('/')[1];
        parts.push(b); got += b.size; break;
      } catch (e) { if (tries >= 6) throw new Error('the model download keeps failing (' + e.message + ')'); await new Promise(ok => setTimeout(ok, 1000 * 2 ** tries)) }
    }
    self.postMessage({ type: 'progress', loaded: got, total: isFinite(total) ? total : got });
  }
  await cache.put(url, new Response(new Blob(parts), { headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': String(got) } }));
}

/* ---- EXIF: capture time, camera, GPS (from archive-stories scan-worker.js) ---- */
const HEAD = 65536;
function exif(buf) {
  const v = new DataView(buf), n = buf.byteLength;
  if (n < 4 || v.getUint16(0) !== 0xFFD8) return { type: sniff(v) };
  let o = 2;
  while (o + 4 <= n) {
    if (v.getUint8(o) !== 0xFF) break;
    const mk = v.getUint8(o + 1), len = v.getUint16(o + 2);
    if (mk === 0xDA || mk === 0xD9) break;
    if (mk === 0xE1 && v.getUint32(o + 4) === 0x45786966) {
      const end = o + 2 + len;
      if (end > n) return { type: 'jpeg', need: end };
      return { type: 'jpeg', ...tiff(v, o + 10, end) };
    }
    o += 2 + len;
  }
  return { type: 'jpeg' };
}
function sniff(v) {
  if (v.byteLength >= 8 && v.getUint32(0) === 0x89504E47) return 'png';
  if (v.byteLength >= 12 && v.getUint32(8) === 0x57454250) return 'webp';
  if (v.byteLength >= 12 && v.getUint32(4) === 0x66747970) return 'heic';
  return 'other';
}
function tiff(v, t, end) {
  const le = v.getUint16(t) === 0x4949, u16 = p => v.getUint16(p, le), u32 = p => v.getUint32(p, le);
  const out = {};
  const str = (p, c) => { let s = ''; for (let i = 0; i < c; i++) { const ch = v.getUint8(p + i); if (!ch) break; s += String.fromCharCode(ch) } return s.trim() };
  const ifd = (off, fn) => {
    const p = t + off; if (p + 2 > end) return 0; const cnt = u16(p);
    for (let i = 0; i < cnt; i++) {
      const e = p + 2 + i * 12; if (e + 12 > end) break;
      const tag = u16(e), type = u16(e + 2), c = u32(e + 4), size = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8][type] * c;
      const vp = size > 4 ? t + u32(e + 8) : e + 8;
      if (vp + size > end) continue;
      fn(tag, type, c, vp);
    }
    const nx = p + 2 + cnt * 12; return nx + 4 <= end ? u32(nx) : 0;
  };
  const num = (type, p) => type === 3 ? u16(p) : u32(p);
  const rat = p => u32(p) / (u32(p + 4) || 1);
  let exifPtr = 0, gpsPtr = 0;
  ifd(u32(t + 4), (tag, type, c, p) => {
    if (tag === 0x010F) out.make = str(p, c);
    else if (tag === 0x0110) out.model = str(p, c);
    else if (tag === 0x0112) out.orient = num(type, p);
    else if (tag === 0x8769) exifPtr = u32(p);
    else if (tag === 0x8825) gpsPtr = u32(p);
  });
  if (exifPtr) ifd(exifPtr, (tag, type, c, p) => {
    if (tag === 0x9003) out.dto = str(p, c);
    else if (tag === 0x9011) out.off = str(p, c);
    else if (tag === 0x9291) out.sub = str(p, c);
  });
  if (gpsPtr) { const g = {}; ifd(gpsPtr, (tag, type, c, p) => {
    if (tag === 1 || tag === 3) g[tag] = str(p, c);
    else if ((tag === 2 || tag === 4) && type === 5 && c >= 3) g[tag] = rat(p) + rat(p + 8) / 60 + rat(p + 16) / 3600;
  }); if (g[2] != null && g[4] != null && (g[2] || g[4])) out.gps = [g[1] === 'S' ? -g[2] : g[2], g[3] === 'W' ? -g[4] : g[4]] }
  return out;
}
function when(m, file) {
  if (m.dto && /^\d{4}:\d\d:\d\d \d\d:\d\d:\d\d/.test(m.dto)) {
    const [d, h] = m.dto.split(' '), iso = d.replace(/:/g, '-') + 'T' + h + (m.sub ? '.' + m.sub.slice(0, 3).padEnd(3, '0') : '');
    const off = /^[+-]\d\d:\d\d$/.test(m.off || '') ? m.off : '';
    const t = Date.parse(iso + off);
    if (!isNaN(t)) return { t, src: off ? 'exif' : 'exif-local', local: iso.slice(0, 19) };
  }
  return fromName(file.name) || { t: file.lastModified, src: 'file' };
}
function fromName(name) {
  const m = name.match(/(?:^|[^\d])((?:19|20)\d\d)[-_.]?(\d\d)[-_.]?(\d\d)(?:(?:[ _T-]|\s+at\s+)(\d\d)[-_.:]?(\d\d)[-_.:]?(\d\d)(?:\d{3})?)?(?!\d)/i);
  if (!m) return null;
  const [, y, mo, d, h, mi, se] = m, Y = +y, M = +mo, D = +d;
  if (Y < 1990 || Y > 2100 || M < 1 || M > 12 || D < 1 || D > 31 || (h != null && (+h > 23 || +mi > 59 || +se > 59))) return null;
  const iso = `${y}-${mo}-${d}T${h != null ? `${h}:${mi}:${se}` : '12:00:00'}`, t = Date.parse(iso);
  return isNaN(t) ? null : { t, src: 'name', local: iso, nohour: h == null };
}

/* ---- pixel scores on a small copy (from archive-stories): brightness, colour, sharpness ---- */
function scores(d, w, h) {
  const n = w * h, g = new Float32Array(n);
  let sum = 0, dark = 0, bright = 0, rg = 0, yb = 0, rg2 = 0, yb2 = 0;
  for (let i = 0, j = 0; i < n; i++, j += 4) {
    const r = d[j], gg = d[j + 1], b = d[j + 2], l = .299 * r + .587 * gg + .114 * b; g[i] = l; sum += l;
    if (l < 28) dark++; if (l > 245) bright++;
    const a = r - gg, bb = .5 * (r + gg) - b; rg += a; yb += bb; rg2 += a * a; yb2 += bb * bb;
  }
  const mrg = rg / n, myb = yb / n, srg = Math.sqrt(Math.max(0, rg2 / n - mrg * mrg)), syb = Math.sqrt(Math.max(0, yb2 / n - myb * myb));
  let lap = 0, lap2 = 0, m = 0;
  for (let y = 1; y < h - 1; y++) for (let X = 1; X < w - 1; X++) {
    const i = y * w + X, L = 4 * g[i] - g[i - 1] - g[i + 1] - g[i - w] - g[i + w]; lap += L; lap2 += L * L; m++;
  }
  const lm = lap / m;
  return { lum: sum / n, dark: dark / n, bright: bright / n, colour: Math.sqrt(srg * srg + syb * syb) + .3 * Math.sqrt(mrg * mrg + myb * myb), sharp: lap2 / m - lm * lm };
}
function dhash(c) {               // 64-bit difference hash, as two 32-bit ints
  const x = new OffscreenCanvas(9, 8).getContext('2d', { willReadFrequently: true }); x.drawImage(c, 0, 0, 9, 8);
  const d = x.getImageData(0, 0, 9, 8).data, l = i => .299 * d[i] + .587 * d[i + 1] + .114 * d[i + 2];
  let a = 0, b = 0;
  for (let y = 0; y < 8; y++) for (let X = 0; X < 8; X++) {
    const bit = l((y * 9 + X) * 4) > l((y * 9 + X + 1) * 4) ? 1 : 0, k = y * 8 + X;
    if (k < 32) a = (a | (bit << k)) >>> 0; else b = (b | (bit << (k - 32))) >>> 0;
  }
  return [a, b];
}

/* ---- CLIP: the centre square at the model's size, the model's mean and std ---- */
async function clip(src) {
  const S = M.size, s = S / Math.min(src.width, src.height), w = Math.round(src.width * s), h = Math.round(src.height * s);
  const c = new OffscreenCanvas(S, S), x = c.getContext('2d', { willReadFrequently: true });
  x.imageSmoothingQuality = 'high'; x.drawImage(src, (S - w) / 2, (S - h) / 2, w, h);
  const d = x.getImageData(0, 0, S, S).data, P = S * S, px = new Float32Array(3 * P);
  for (let i = 0; i < P; i++) for (let k = 0; k < 3; k++) px[k * P + i] = (d[i * 4 + k] / 255 - M.mean[k]) / M.std[k];
  const { image_embeds } = await vision({ pixel_values: new Tensor('float32', px, [1, 3, S, S]) });
  return norm(image_embeds.data);
}

/* ---- faces: YuNet at 640 x 640 (the photo letterboxed), BGR 0-255; boxes as fractions of the photo ---- */
async function faces(src) {
  const s = 640 / Math.max(src.width, src.height), w = Math.round(src.width * s), h = Math.round(src.height * s);
  const x = new OffscreenCanvas(640, 640).getContext('2d', { willReadFrequently: true });
  x.fillStyle = '#000'; x.fillRect(0, 0, 640, 640); x.drawImage(src, 0, 0, w, h);
  const d = x.getImageData(0, 0, 640, 640).data, P = 640 * 640, inp = new Float32Array(3 * P);
  for (let i = 0; i < P; i++) { inp[i] = d[i * 4 + 2]; inp[P + i] = d[i * 4 + 1]; inp[2 * P + i] = d[i * 4] }
  const out = await faceNet.run({ input: new Tensor('float32', inp, [1, 3, 640, 640]).ort_tensor });
  const dets = [];
  for (const st of [8, 16, 32]) {
    const cols = 640 / st, cls = out['cls_' + st].data, obj = out['obj_' + st].data, bb = out['bbox_' + st].data;
    for (let i = 0; i < cls.length; i++) {
      const sc = Math.sqrt(Math.min(1, Math.max(0, cls[i])) * Math.min(1, Math.max(0, obj[i])));
      if (sc < .6) continue;
      const r = Math.floor(i / cols), c = i % cols, cx = (c + bb[i * 4]) * st, cy = (r + bb[i * 4 + 1]) * st, fw = Math.exp(bb[i * 4 + 2]) * st, fh = Math.exp(bb[i * 4 + 3]) * st;
      dets.push([sc, cx - fw / 2, cy - fh / 2, fw, fh]);
    }
  }
  dets.sort((a, b) => b[0] - a[0]);
  const iou = (a, b) => { const x1 = Math.max(a[1], b[1]), y1 = Math.max(a[2], b[2]), x2 = Math.min(a[1] + a[3], b[1] + b[3]), y2 = Math.min(a[2] + a[4], b[2] + b[4]), i = Math.max(0, x2 - x1) * Math.max(0, y2 - y1); return i / (a[3] * a[4] + b[3] * b[4] - i) };
  const keep = []; for (const dt of dets) if (keep.every(k => iou(dt, k) < .3)) keep.push(dt);
  // fractions of the photo, rounded: [x, y, w, h, score]
  return keep.filter(k => k[1] + k[3] / 2 < w && k[2] + k[4] / 2 < h).map(k => [k[1] / w, k[2] / h, k[3] / w, k[4] / h, k[0]].map(v => Math.round(v * 1000) / 1000));
}

async function one(file) {
  const ms = {}; let t0 = performance.now();
  const out = { name: file.name, size: file.size, path: file.webkitRelativePath || file.name };
  let head = await file.slice(0, HEAD).arrayBuffer(), m = exif(head);
  if (m.need) { head = await file.slice(0, m.need).arrayBuffer(); m = exif(head) }
  out.type = m.type; out.camera = [m.make, m.model].filter(Boolean).join(' '); out.gps = m.gps || null;
  Object.assign(out, when(m, file));
  if (m.type === 'heic' || m.type === 'other') { out.skip = m.type; return out }
  let big;
  try { big = await createImageBitmap(file) } catch (_) { out.skip = 'unreadable'; return out }
  out.w = big.width; out.h = big.height;
  // one decode; everything else works from a 640 px copy
  const s = Math.min(1, 640 / Math.max(big.width, big.height)), c = new OffscreenCanvas(Math.max(8, Math.round(big.width * s)), Math.max(8, Math.round(big.height * s)));
  const cx = c.getContext('2d', { willReadFrequently: true }); cx.imageSmoothingQuality = 'medium'; cx.drawImage(big, 0, 0, c.width, c.height); big.close();
  ms.decode = performance.now() - t0; t0 = performance.now();
  const ss = 320 / Math.max(c.width, c.height), sc = new OffscreenCanvas(Math.round(c.width * ss), Math.round(c.height * ss)), sx = sc.getContext('2d', { willReadFrequently: true });
  sx.drawImage(c, 0, 0, sc.width, sc.height);
  Object.assign(out, scores(sx.getImageData(0, 0, sc.width, sc.height).data, sc.width, sc.height));
  out.hash = dhash(sc);
  const ts = 240 / Math.max(c.width, c.height), tc = new OffscreenCanvas(Math.round(c.width * ts), Math.round(c.height * ts));
  tc.getContext('2d').drawImage(c, 0, 0, tc.width, tc.height); out.thumb = await tc.convertToBlob({ type: 'image/jpeg', quality: .72 });
  ms.pixels = performance.now() - t0; t0 = performance.now();
  out.emb = await clip(c); ms.clip = performance.now() - t0; t0 = performance.now();
  out.faces = await faces(c); ms.faces = performance.now() - t0;
  out.ms = ms;
  return out;
}

self.onmessage = async e => {
  const m = e.data;
  try {
    if (m.type === 'init') { const t0 = performance.now(); await init(m.model, m.device); self.postMessage({ type: 'ready', device, model: M.id, ms: performance.now() - t0 }) }
    else if (m.type === 'photo') { const out = await one(m.file); self.postMessage({ type: 'photo', id: m.id, out }, out.emb ? [out.emb.buffer] : []) }
  } catch (err) { self.postMessage({ type: 'error', id: m.id, err: String(err && err.message || err) }) }
};
