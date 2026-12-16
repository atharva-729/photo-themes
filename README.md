# Photo Themes

**An event folder of 3,000 photos becomes several stories, one per theme, in a couple of minutes, on the laptop, with no model API calls.**

Example themes: talks on stage, the audience, people chatting between sessions, group photos, awards, the venue and food. Each theme becomes its own short story or reel.

A sister project of [archive-stories](../archive-stories). That project picks one good set from a folder by asking two questions about each photo: is there anything worth showing in it, and is it too close to another photo already picked? This project asks what each photo is *of*, groups the photos by that, and makes one story per group. It is a separate prototype on purpose: it can take its own direction without breaking the archive-stories page.

## Use it

**Online:** open the GitHub Pages address of this repo in Chrome or Edge on a laptop, choose an event folder (or a set of photos), and wait. Every photo is read in the browser; nothing is uploaded. The first visit downloads the image model (about 90 MB, from the Hugging Face hub) and the browser keeps it for later visits.

- With a graphics chip (Chrome/Edge, WebGPU), 180 photos take about 10 s and 3,000 about 2½ min. Without one, it runs on the processor and is a few times slower.
- On a phone, use **Choose photos** (phones can't pick folders) and add `?workers=1` to the address. Keep to a few hundred photos at a time.

**Locally:** from the folder that holds this repo, run `python -m http.server 8000` and open http://127.0.0.1:8000/photo-themes/. If `sample/` holds photos (see `tools/fetch_sample.py`; never committed), a **Try the sample** button appears.

**Hosting on GitHub Pages:** repo **Settings → Pages → Build and deployment → Deploy from a branch → `main`, `/ (root)` → Save**. After a minute the site is at `https://<user>.github.io/photo-themes/`. Nothing to build: the page is plain HTML and JS. The large libraries load from jsDelivr and the models from the Hugging Face hub, so only small files and the onnxruntime `.wasm` files (under 30 MB each) are in the repo.

**The themes** are written in plain words in `ml/vocab.json`. After editing them, rebuild `ml/vocab-emb.json` with `python tools/build_vocab.py` (needs Playwright and the local server).

## The idea

Two ends of a range were named at a demo:

- **No intelligence:** sample photos evenly across the folder and drop them into templates.
- **Full intelligence:** a large model looks at every photo, understands it, and picks the ten that make a good story. This is slow and costly, and every photo leaves the laptop.

archive-stories sits in the middle. This project tries to move it towards the second end while keeping the speed and privacy of the first. A small on-device model (CLIP, already used in archive-stories) gives each photo an embedding. Embeddings can be compared with text ("a person speaking on a stage") and with each other (photos that cluster together). Add the time each photo was taken and a rough face count, and that is enough to find themes without asking a large model anything.

It is also the first step towards the controls asked for at an earlier demo: "find me this" is a text search over the same embeddings.

## What to reuse from archive-stories

- `scan.js`, `scan-worker.js`: read EXIF and embedded thumbnails in workers. This is fast because it never decodes full-size photos.
- `ml/` and `vendor/transformers/`: CLIP in the browser (image and text encoders). Model weights come from the Hugging Face hub when `models/` is absent.
- `tools/fetch_commons_sample.py`: how a freely licensed sample archive was fetched, with credits.
- The story plan format (see archive-stories `CLAUDE.md`, "A story plan"). If this project outputs that JSON, the archive-stories player can play it.

Copy what you need; don't edit archive-stories from here.

## Phases

### Phase 0: a test archive
Find a freely licensed event archive of 1,000+ photos. Wikimedia Commons has full conference categories (for example Wikimania or other community conferences) with stage, audience, hallway and group photos, under CC BY-SA. Write `tools/fetch_sample.py`, which saves the photos plus a `credits.json`. Keep the photos out of git (`sample/` is gitignored); commit only the script.

**Checkpoint:** 1,000+ photos on disk with credits, covering at least four kinds of scene.

### Phase 1: one fast pass over every photo
In the browser: thumbnail → CLIP image embedding, capture time, and a face count with sizes (a small in-browser face detector; counts only, never who). Cache the results in IndexedDB so a second run is instant.

**Checkpoint:** the time to process 3,000 photos on this laptop is printed on the page. Target: under 3 minutes.

### Phase 2: themes from a vocabulary (zero-shot)
Write a vocabulary of 30–60 short scene prompts for events ("a speaker on stage with a screen behind", "a seated audience facing a stage", "two or three people talking standing up", "a posed group photo", "someone receiving an award", "food on a table", "an empty venue"). Score every photo against every prompt; a theme is the photos that score clearly highest on one prompt. Also cut the day into sessions using gaps in capture time.

**Checkpoint:** a contact sheet per theme (up to 30 thumbnails each). Look through them: are most photos in each sheet the right kind?

### Phase 3: themes found from the photos themselves
Cluster the embeddings (k-means or agglomerative; choose k by silhouette, or merge until the clusters are clearly different). Name each cluster with the prompt nearest its centre, from a larger vocabulary. Compare the clusters with Phase 2: which finds themes nobody wrote a prompt for?

**Checkpoint:** contact sheets for both methods side by side. Pick one, or combine them (clusters first, prompts to name them).

### Phase 4: one story per theme
For each theme, pick 8–15 photos: the best ones (archive-stories' "worth showing" score), spread across time, with near-duplicates dropped. Write a title from the theme name and captions only from what is known (time, place in EXIF, credits). Output one story plan JSON per theme.

**Checkpoint:** the plans play in the archive-stories player. Either load the same photos there and paste the plan, or add a small hook there in its own session.

### Phase 5: "find me…"
A search box: the text goes through CLIP's text encoder and the best matches come back, then "make a story from these".

**Checkpoint:** "people laughing", "the person at the podium" and "the crowd at the end" each return sensible photos in under a second.

## Do
- Keep everything on the laptop. No model API calls in the main flow.
- Measure speed at every phase; speed is the selling point.
- Make the themes and how each was found visible on the page, so people trust the grouping.

## Don't
- No manual labelling or captioning of photos, not even for evaluation. Judge results by looking at contact sheets.
- No face *recognition*: never identify or name people. Counting faces and their sizes is fine.
- Never commit photos. Never invent facts in captions.

## Open questions
- Are CLIP base model embeddings good enough for scenes inside one event (stage or hallway), or does this need a bigger model (SigLIP, a larger CLIP)?
- Does the face count help, or does CLIP already know "group photo"?
- One page with themes as tabs, or one story at a time with "next theme"?
