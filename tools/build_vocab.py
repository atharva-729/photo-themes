"""Turn the prompts in ml/vocab.json into CLIP text embeddings (ml/vocab-emb.json), in the browser, with the same
on-device text model the page uses. Serve the folder above this repo on port 8000 first. Needs: playwright (system Chrome)."""
import json, sys
from playwright.sync_api import sync_playwright
base = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8000/photo-themes/"
with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome"); pg = b.new_page(); pg.goto(base + "vendor/transformers/LICENSE-onnxruntime.txt")
    out = pg.evaluate("""async base => {
      const T = await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/dist/transformers.min.js'); const {env} = T;
      env.allowLocalModels = true; env.localModelPath = base + 'models/';
      env.backends.onnx.wasm.wasmPaths = {mjs: base + 'vendor/transformers/ort-wasm-simd-threaded.jsep.mjs', wasm: base + 'vendor/transformers/ort-wasm-simd-threaded.jsep.wasm'};
      const V = await (await fetch(base + 'ml/vocab.json')).json(), id = 'Xenova/clip-vit-base-patch32';
      const tok = await T.AutoTokenizer.from_pretrained(id), tm = await T.CLIPTextModelWithProjection.from_pretrained(id, {device: 'wasm', dtype: 'q8'});
      const emb = {};
      for (const t of V.themes.flatMap(x => x.prompts)) { const {text_embeds} = await tm(tok([t], {padding: true, truncation: true}));
        const v = Array.from(text_embeds.data), n = Math.hypot(...v); emb[t] = v.map(x => +(x / n).toFixed(5)) }
      return {model: id, emb} }""", base)
    json.dump(out, open("ml/vocab-emb.json", "w"))
    print(len(out["emb"]), "prompts")
    b.close()
