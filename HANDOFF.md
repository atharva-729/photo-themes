# Handoff: where Photo Themes stands

Read `README.md` (the phased plan) and `CLAUDE.md` (the rules) first. This file says what is done, what was learned, and what to do next.

## Status (16 Dec 2026)

- **Phase 1 meets the target on the graphics chip:** on 180 real event photos (WikiConference India 2023, Commons, kept locally in `sample/wci2023/` with `credits.json`; not committed), the page read all 180 in ~9 s (19.6 photos/s, CLIP 51 ms + faces 35 ms per photo, 2 GPU workers) → **~2½ min projected for 3,000**, under the 3-minute target, without batching or a cache yet. CPU-only is still ~4× slower.
- **Phase 2 (zero-shot themes) works as a first version:** 16 themes / 46 prompts in `ml/vocab.json`, cut-off 0.35. On the 180 photos, checked against each photo's Commons title: talks/panels/feedback → "On stage" (80), all 12 Telangana folk-dance photos → "Performances", posed group photos → "Group photos", tea breaks → "Between sessions", photographers → "Behind the camera". Known misses: "Women Lunch" photos go to "On stage"; ~26 posed photos of 1–3 people end up "Not clearly one theme".
- **Phase 0:** the Commons fetch script lists 3,805 Wikimania photos but the image downloads get HTTP 403; the 180 local photos replace it for now.
- **Phase 4, first version:** "📖 Make it a story and a reel" opens the real archive-stories page (same site, `../archive-stories/`, so same origin) in a full-screen frame and hands it the theme's story photos (up to 24) through its own `#files` input, then types the theme name into its `#place` box. Everything there (story slides, reel, music, remix, save) works unchanged; archive-stories is not edited. Locally, serve the parent folder so both projects are on one server.
- **Phases 3 and 5 not started.** Hosted use is ready (GitHub Pages, see README "Use it"); tested with a non-localhost address: models come from the Hugging Face hub, no errors.

## What is in the repo

| Path | What | State |
|---|---|---|
| `tools/fetch_sample.py` | Walks Commons categories (default: Wikimania 2023 days 1–4 + food), keeps CC BY / BY-SA / CC0 / PD JPEGs, thins to `--max 3000` evenly by capture time, saves 1280 px copies with EXIF capture time and camera written back, and writes `credits.json` (incl. the Commons category). Caches the category walk and metadata in `sample/<name>/.commons-cache.json`. | Listing works: **3,805 files found, all freely licensed**, ~30 categories (opening/closing ceremonies, awards, poster session, closing party, photo walk, food…). **Downloads fail with HTTP 403** (see below). |
| `ml/look-worker.js` | Module worker, one photo per message: EXIF (time, camera, GPS) → one decode → 640 px copy → pixel scores (brightness, colour, sharpness), dHash, 240 px JPEG thumb → CLIP image embedding → YuNet face boxes (fractions of the photo). Model table `MODELS` (b32 q8 / fp16 / fp32, MobileCLIP-S0). | Works and has been timed. **Mid-refactor:** see "Next steps". |
| `ml/face/` | YuNet face detector with dynamic input + licence + notes | Done |
| `ml/aesthetic-head.json` | LAION aesthetic linear head on CLIP B/32 ("worth showing" score), copied from archive-stories | Copied, not used yet |
| `vendor/transformers/` | transformers.js 4.3.2 + onnxruntime-web builds (jsep for CPU, jspi for WebGPU, `ort.wasm.min.mjs` for plain ONNX) | Done; see its README |

Not in git (gitignored, on the laptop only): `models/` (CLIP weights: q8, fp16, fp32 vision and q8 text; the page falls back to the Hugging Face hub without them), `sample/` (photos), `NOTES.local.md` (where the idea came from; read it if it is on this machine).

## Speed findings (this laptop: 2 performance cores + 8 efficiency cores, on battery, ~1.4 GHz)

Measured with Playwright + system Chrome (`channel="chrome"`, `--enable-unsafe-webgpu`; headless Chrome does get a WebGPU adapter, Intel gen-12lp):

- **CLIP B/32 q8 on CPU (WASM):** ~290 ms/photo with one worker. More workers barely help: 4 workers ≈ 260 ms/photo overall, and 6 is worse. That makes 3,000 photos ≈ 13 min, so the CPU alone cannot meet the 3-minute target.
- **MobileCLIP-S0 on CPU:** ~1.2 s/photo (slower). Dropped.
- **CLIP on WebGPU:** q8 ≈ 1 s (quantized ops fall back, unusable); fp32 ≈ 80 ms single, gets *worse* batched; **fp16 batched: 79 ms at batch 1 → 51 ms at 8 → 43 ms at 16 → 41 ms at 32 per photo.** fp16 embeddings are closer to fp32 than q8 ones are. → **Use fp16 on WebGPU, batch 16.** 3,000 × 43 ms ≈ 130 s.
- **Faces (YuNet, CPU):** 640×640 ≈ 270 ms, **352×512 (the photo's own shape, long side 512) ≈ 137 ms**, 224×320 ≈ 72 ms, in a worker while other work ran. Detection quality checked on a contact sheet: correct boxes, small faces found, no false hits on buildings.
- Decode + pixel scores + thumb: ~20–30 ms per 1280 px photo.

## Planned architecture for Phase 1 (decided, not built)

- **CPU workers** (2–3): EXIF, decode, pixel scores, thumb, faces at long side 512 (dims rounded up to a multiple of 32; use `ort.wasm.min.mjs` + jsep build, so no CLIP load is needed), and the 224×224 normalised CLIP input (`Float32Array`, transferred).
- **One GPU worker:** CLIP vision fp16 on WebGPU (jspi build), batches up to 16 (runs whatever has queued; waits ~20–30 ms for more). Returns embeddings.
- **No WebGPU:** the CPU workers run CLIP q8 themselves (slower; say so on the page).
- **Backpressure:** the page stops feeding CPU workers when more than ~64 tensors are waiting for the GPU (each is 600 KB).
- **Cache:** IndexedDB, key `name|size|lastModified` + model variant; value = time, size, camera, GPS, pixel scores, hash, embedding, faces, thumb blob. A second run reads the cache only.
- The page prints the total time, photos/s, model load time and per-stage ms (the Phase 1 checkpoint).
- The text side (Phase 2 vocabulary, Phase 5 search) uses the q8 text model on CPU, loaded lazily. Precompute the vocabulary embeddings with a builder page (like archive-stories' `tools/build-clip-text.html`) into `ml/vocab-emb.json`.

## Next steps

1. **Sample photos (Phase 0).** Every `upload.wikimedia.org` thumbnail now returns 403 (portraits were moved to the standard 960 px width; still 403). Probably Wikimedia's User-Agent / bot policy for media downloads. Options: an API-side download path, the original files (`ii["url"]`) at a slow rate, or a smaller `--max`. Do not spoof a browser User-Agent. The script resumes (keeps files on disk) and its metadata cache makes reruns quick.
2. **Phase 1:** split `look-worker.js` as above (faces via `ort.wasm.min.mjs`, dynamic size; a new `ml/clip-worker.js` for batched GPU CLIP and the text model), write `index.html` (choose a folder / "try the sample" when `sample/…/credits.json` exists), the IndexedDB cache and the timing panel. Time 3,000 photos.
3. **Phase 2:** `ml/vocab.json` (~16 themes, 50–60 prompts: on stage, audience, chatting, group photos, awards, food, venue, slides, party, portraits, posters, workshops, arrival, outdoors, photographers, signs). Softmax over prompts (logit scale 100), sum per theme, assign when it clearly wins; optional face rules (group photo ≥ 3 faces; venue/food without large faces), shown with a toggle and a count of what they changed. Sessions from capture-time gaps, with a timeline view.
4. **Phase 3:** spherical k-means (k ≈ 40), merge nearest centroids, silhouette on a ~1,000-photo sample to choose k (show the curve); name each cluster by the nearest prompt from a larger vocabulary; cross-tab against Phase 2 to find themes nobody wrote a prompt for.
5. **Phase 4:** per theme, 8–15 picks (aesthetic + pixel quality, spread over time, near-duplicates dropped); story plan JSON in the archive-stories format (photo numbers 1-based in time order; layouts cover, grid4, polaroids, stack2, filmstrip, pan, end); captions only from time and credits. Check in the archive-stories player: choose the theme's photos with `#files` (≤ 30 go in sorted by EXIF time), then `AS.play(plan)`.
6. **Phase 5:** search box → text embedding → dot product with all image embeddings → top matches + "make a story from these".

## How to check

Serve the parent folder so both projects are reachable (`python -m http.server 8000` from the folder above, then `/photo-themes/` and `/archive-stories/`), drive it with Playwright using the system Chrome (`pip install playwright`; `chromium.launch(channel="chrome", args=["--enable-unsafe-webgpu"])`, no browser download needed). Test pages must be on `http://127.0.0.1` (a secure context), not `about:blank`, or `navigator.gpu` is missing.
