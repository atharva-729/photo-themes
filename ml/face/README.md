# Face detector: YuNet (counts and sizes only)

`yunet-2023mar-dyn.onnx` is OpenCV Zoo's `face_detection_yunet_2023mar.onnx` (MIT, `LICENSE`; upstream notes in `README-upstream.md`),
fetched from the `opencv/face_detection_yunet` mirror on Hugging Face. One change: the input height and width (and the
outputs' anchor count) are marked dynamic, so a photo can be run at its own shape (any multiple of 32) instead of
letterboxed into 640 x 640. onnxruntime then logs a harmless "Expected shape from model" warning per output.

Input: `1 x 3 x H x W`, BGR, 0-255, no normalisation. Outputs per stride s in 8, 16, 32: `cls_s`, `obj_s`, `bbox_s`, `kps_s`
for each cell (`H/s * W/s` cells, row-major). Score = sqrt(cls * obj); box centre = (col + dx, row + dy) * s,
size = exp(dw, dh) * s; then NMS (IoU 0.3). Decoding is in `ml/look-worker.js` (`faces()`).

Used only to count faces and measure their size. Never to recognise or identify anyone.
