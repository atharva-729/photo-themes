# Vendored: transformers.js + onnxruntime-web

Copied from npm so the app needs no CDN at runtime. The first files came from the sister project archive-stories.

| File | From | Version | Licence |
|---|---|---|---|
| `transformers.min.js` (loaded from jsDelivr, not stored here: GitHub flags a class name in it as a key) | `@huggingface/transformers` `dist/` | 4.3.2 | Apache-2.0 (`LICENSE-transformers.txt`) |
| `ort-wasm-simd-threaded.jsep.mjs`, `.wasm` | `onnxruntime-web` `dist/` | 1.31.0-dev.20260914-8d85527a0 (the version transformers.js 4.3.2 pins) | MIT (`LICENSE-onnxruntime.txt`) |
| `ort-wasm-simd-threaded.jspi.mjs`, `.wasm` | same package | same | MIT |
| `ort.wasm.min.mjs` | same package | same | MIT |

- **jsep** build: plain WASM (CPU), any browser. With this build alone, WebGPU fails (`webgpuInit is not a function`).
- **jspi** build: needed for WebGPU (Chrome; needs `WebAssembly.Suspending`). A worker picks one build before loading a model (`ml/look-worker.js`, `runtime()`).
- `ort.wasm.min.mjs`: onnxruntime's own small JS API, for running a plain ONNX model (the YuNet face detector) without loading a transformers.js model. Checked: it runs on the jsep build when `ort.env.wasm.wasmPaths` points at the jsep files.

To update: `npm pack onnxruntime-web@<the version transformers.js pins>` in a scratch folder, copy the files above, re-run the speed check.
