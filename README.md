# Camera Surveillance Dashboard (WebRTC + Person Detection)

A real-time Video Management System (VMS). Register cameras by RTSP URL, watch live
feeds in the browser over **WebRTC**, and get **real-time alerts** when a person is
detected in frame.

> Skylark Labs — Software Engineer Assignment. Built primarily in **Bun + TypeScript**.

## Architecture

Four services, orchestrated with Docker Compose:

| Service      | Stack                                  | Responsibility                                                        |
| ------------ | -------------------------------------- | -------------------------------------------------------------------- |
| **frontend** | React + TypeScript (Vite)              | Login, camera CRUD, live grid of WebRTC tiles, realtime alerts/stats |
| **backend**  | Bun + Hono + Postgres                  | JWT auth, camera/alert REST API, WebSocket fan-out, worker control   |
| **worker**   | Bun + TypeScript (ffmpeg, ONNX, werift)| RTSP ingest → person detection → WebRTC re-stream → post alerts      |
| **postgres** | Postgres 16                            | Users, cameras, alerts                                               |

```
   ┌──────────┐   RTSP    ┌──────────┐  detections (HTTP)  ┌──────────┐
   │  camera  │──────────▶│  worker  │────────────────────▶│ backend  │
   │ (RTSP)   │           │ ffmpeg + │   status / stats     │ Hono API │
   └──────────┘           │  YOLOv8  │◀────── poll ─────────│ + WS hub │
                          └────┬─────┘   desired state      └────┬─────┘
                               │ WebRTC (WHEP, VP8)              │ WebSocket
                               ▼                                 ▼
                          ┌─────────────────────────────────────────┐
                          │              frontend (React)            │
                          │   live video tiles + realtime alerts     │
                          └─────────────────────────────────────────┘
```

**Control flow:** the dashboard calls the API to start/stop a camera, which sets the
camera's desired state in Postgres. The worker polls the backend's internal API,
reconciles its pipelines (one per camera, fully isolated), and reports status back.
Detections are POSTed to the API, stored, and fanned out to the browser over a
single per-user WebSocket. Video is delivered directly worker → browser via WebRTC.

## Quick start (Docker)

```bash
cp .env.example .env
docker compose up --build              # frontend :5173, API :3001, worker :8080

# Optional self-contained RTSP test source (no real camera needed):
docker compose --profile test up --build
# then add a camera with RTSP URL  rtsp://mediamtx:8554/test
```

Open http://localhost:5173, sign up, add a camera, press **Start**.

> **WebRTC note:** `ICE_HOST_IP` (default `127.0.0.1`) is the address the browser
> uses to reach the worker's media. It works for a browser on the same machine as
> Docker; set it to your LAN IP in `.env` to watch from another device.

## Local development (without Docker)

Requires **Bun**, **ffmpeg**, and a local **Postgres**. See each service's README.

```bash
# backend
cd backend && cp .env.example .env && bun install && bun run migrate && bun run dev
# worker  (in another shell)
cd worker  && cp .env.example .env && bun install && bun run fetch-model && bun run dev
# frontend (in another shell)
cd frontend && cp .env.example .env && bun install && bun run dev
```

## Detection model — what & why

**YOLOv8n** (Ultralytics), exported to **ONNX** and run with `onnxruntime-node`.

- **Small & fast:** ~12 MB, real-time person detection on CPU — no GPU required.
- **Good enough:** the task is *presence* detection (is there a person?), where the
  nano model is plenty accurate.
- **Portable:** exports cleanly to ONNX, so the all-Bun worker runs it natively via
  `onnxruntime-node` (verified loading and running under Bun).

The model output `[1, 84, 8400]` is decoded for class 0 (`person`), boxes are scaled
back to source pixels and de-duplicated with non-maximum suppression. Download with
`bun run fetch-model` (or export your own: `yolo export model=yolov8n.pt format=onnx`).

## Event format (the contract)

One shape, identical across **worker → API → DB → WebSocket**.

```jsonc
// Detection event (worker -> POST /internal/alerts ; stored ; broadcast)
{
  "type": "person_detected",
  "cameraId": "uuid",
  "confidence": 0.92,
  "bbox": [x, y, w, h],          // pixel coords in the source frame
  "detectedAt": "2026-06-25T10:00:00.000Z",
  "frameW": 1280,
  "frameH": 720
}
```

WebSocket envelope (server → browser):

```jsonc
{ "kind": "alert", "data": { /* detection event above */ } }
{ "kind": "stats", "data": { "cameraId": "uuid", "fps": 12.4, "detectionsPerMin": 3, "status": "live" } }
```

## API surface

| Method | Path | Auth | Purpose |
| ------ | ---- | ---- | ------- |
| POST | `/auth/signup`, `/auth/login` | — | Returns `{ token, user }` |
| GET/POST | `/cameras` | JWT | List / create cameras (scoped to user) |
| GET/PUT/DELETE | `/cameras/:id` | JWT | Read / update / delete |
| POST | `/cameras/:id/start`, `/stop` | JWT | Control processing |
| GET | `/alerts?cameraId&from&to&page&limit` | JWT | Filtered, paginated alerts |
| GET | `/ws?token=` | JWT | Realtime alerts + stats |
| GET | `/internal/cameras` | worker token | Desired camera state |
| POST | `/internal/cameras/:id/status` | worker token | Worker reports status |
| POST | `/internal/alerts`, `/internal/stats` | worker token | Worker pushes events |

## Design decisions

- **All TypeScript/Bun**, including the worker, for one language across the stack.
  Verified that `onnxruntime-node` (detection) and `werift` (WebRTC) both run on Bun.
- **Bun's built-in Postgres client** (`Bun.SQL`) — no ORM, parameterized tagged-template
  queries; schema is one idempotent `schema.sql`.
- **Hono** for the API: tiny, fast, first-class Bun + WebSocket support.
- **Poll-based worker reconciliation** (desired vs. actual state) keeps the worker
  stateless and self-healing; each camera pipeline is isolated so one failure never
  cascades. Two ffmpeg processes per camera separate encoding from detection.
- **WHEP** (WebRTC-HTTP Egress) for signaling — a simple POST-offer/return-answer
  exchange, no extra signaling socket.
- **Single per-user WebSocket** fans out both alerts and stats; messages are scoped to
  the owning user.

## What's verified

- Backend: auth, RBAC (401s), camera CRUD, start/stop, alert ingest + filtered/paginated
  query, and user-scoped realtime WebSocket — end-to-end against real Postgres.
- Worker: YOLOv8 detects 2 people in a test image (correct boxes + NMS); live RTSP via
  mediamtx; WHEP handshake delivering real VP8 RTP to a client; alerts + stats streamed
  over WebSocket from two cameras concurrently.
- Frontend: builds clean under strict TypeScript; dev server serves and talks to the API.
- Docker Compose: written and YAML-validated. **Not run here** (Docker was unavailable in
  the build environment) — see "future improvements".

## Future improvements

- **Message queue** (bonus) for camera commands and detection events (e.g. NATS/Redis),
  decoupling worker and API and enabling horizontal scale.
- **Scale to many cameras:** shard cameras across multiple worker instances; the
  poll-reconcile model already supports multiple workers with a claim/lease per camera.
- **Alert dedup** beyond the current per-camera cooldown (e.g. spatial/temporal dedup).
- **Tests:** unit tests for detection postprocessing/NMS and API integration tests.
- **Kubernetes** manifests / Helm chart.
- **TURN server** for WebRTC across restrictive NATs.
- **Run the full Docker Compose** on a machine with Docker to validate the WebRTC
  ICE/port mapping settings end-to-end.

## Repository layout

```
frontend/   React + Vite app
backend/    Bun + Hono API + WebSocket + Postgres
worker/     RTSP + YOLOv8 detection + WebRTC worker
docs/        design doc
docker-compose.yml
```
