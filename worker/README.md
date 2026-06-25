# Worker — RTSP → Detection → WebRTC

Bun + TypeScript service. For each enabled camera it:

1. Polls the backend for desired camera state and reconciles running pipelines.
2. Pulls the RTSP stream with **ffmpeg** (two independent processes per camera).
3. Runs **YOLOv8n** person detection (ONNX, via `onnxruntime-node`) on sampled frames.
4. Re-streams video to the browser over **WebRTC** (WHEP) using `werift`.
5. Posts detection events + per-camera stats back to the backend.

Each camera pipeline is isolated — one failing or stopping never affects the others.

## Detection model

**YOLOv8n** exported to ONNX (COCO, 80 classes; we keep class 0 = person).
Chosen because it is small (~12 MB), fast on CPU, accurate enough for presence
detection, and exports cleanly to ONNX for `onnxruntime-node`.

Output tensor `[1, 84, 8400]` is decoded (person class), scaled back to source
pixels, and de-duplicated with non-maximum suppression.

```bash
bun run fetch-model        # downloads models/yolov8n.onnx
# or export your own:  yolo export model=yolov8n.pt format=onnx imgsz=640
```

If the model is missing the worker runs in **stream-only mode** (WebRTC video, no
detections) and logs a warning.

## Run

```bash
cp .env.example .env
bun install
bun run fetch-model
bun run dev
```

Requires `ffmpeg` on PATH. The WHEP signaling endpoint is `POST /whep/:cameraId`
(SDP offer in, SDP answer out); health at `GET /health`.

## Local test source (no real camera needed)

```bash
# RTSP server
mediamtx
# publish a looping test pattern
ffmpeg -re -stream_loop -1 -f lavfi -i testsrc=size=640x480:rate=15 \
  -c:v libx264 -preset ultrafast -tune zerolatency -pix_fmt yuv420p \
  -f rtsp rtsp://localhost:8554/test
```

Then add a camera with `rtsp://localhost:8554/test` and press Start.

## Config (env)

| Var | Default | Meaning |
| --- | --- | --- |
| `WORKER_PORT` | 8080 | WHEP signaling + health port |
| `BACKEND_URL` | http://localhost:3001 | Backend API |
| `WORKER_TOKEN` | dev-worker-token-change-me | Shared secret for internal API |
| `POLL_INTERVAL_MS` | 3000 | Reconcile interval |
| `MODEL_PATH` | ./models/yolov8n.onnx | ONNX model path |
| `DETECT_FPS` | 3 | Frames/sec sampled for detection |
| `DETECT_CONFIDENCE` | 0.5 | Min confidence |
| `ALERT_COOLDOWN_MS` | 5000 | Min gap between persisted alerts per camera |
