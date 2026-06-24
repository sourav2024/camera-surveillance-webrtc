# Design — Camera Surveillance Dashboard (WebRTC + Person Detection)

_Date: 2026-06-24 · Status: approved, in implementation_

## Goal

A real-time Video Management System: register cameras by RTSP URL, watch live feeds
in the browser over WebRTC, and receive realtime person-detection alerts.

## Services

| Service      | Stack                                  | Responsibility                                                        |
| ------------ | -------------------------------------- | -------------------------------------------------------------------- |
| **frontend** | React + TypeScript                     | Login, camera CRUD, live grid of WebRTC tiles, realtime alerts/stats |
| **backend**  | Bun + Hono + Postgres                  | JWT auth, camera/alert REST API, WebSocket fan-out, worker control   |
| **worker**   | Bun + TypeScript (ffmpeg, ONNX, wrtc)  | RTSP ingest → person detection → WebRTC re-stream → post alerts      |
| **infra**    | Docker Compose (+ Postgres)            | One-command bring-up: `docker compose up`                            |

```
 RTSP source ──▶ worker ──(detections)──▶ backend ──(WS)──▶ frontend
                   │                          ▲                 │
                   └────── WebRTC video ──────┼─────────────────┘
                                         start/stop control
```

## Build order

1. **Backend** — defines the contract (auth, CRUD, alerts, WS, control).
2. **Frontend** — consumes the API + WS; video tiles placeholder until worker exists.
3. **Worker** — RTSP → detection → WebRTC → post alerts. Isolated last.
4. **Infra** — docker compose wiring.

## Data model (Postgres)

- **users** — `id` (uuid pk), `username` (unique), `password_hash`, `created_at`
- **cameras** — `id` (uuid pk), `user_id` (fk), `name`, `rtsp_url`, `location`,
  `enabled` (bool), `status` (enum: stopped|connecting|live|error), `created_at`, `updated_at`
- **alerts** — `id` (uuid pk), `camera_id` (fk), `type`, `confidence` (float),
  `bbox` (jsonb [x,y,w,h]), `frame_w`, `frame_h`, `detected_at`, `created_at`

## Event format (the contract)

Identical shape across worker → API → DB → WebSocket.

```jsonc
// Detection event
{
  "type": "person_detected",
  "cameraId": "uuid",
  "confidence": 0.92,
  "bbox": [x, y, w, h],   // pixel coords in the frame
  "detectedAt": "2026-06-24T16:20:00.000Z",
  "frameW": 1280,
  "frameH": 720
}
```

WebSocket envelope (server → client):

```jsonc
{ "kind": "alert", "data": { /* detection event */ } }
{ "kind": "stats", "data": { "cameraId": "uuid", "fps": 12.4, "detectionsPerMin": 3 } }
```

## API surface (backend)

- `POST /auth/signup`, `POST /auth/login` → `{ token }`
- `GET /cameras`, `POST /cameras`, `GET /cameras/:id`, `PUT /cameras/:id`, `DELETE /cameras/:id`
- `POST /cameras/:id/start`, `POST /cameras/:id/stop`
- `GET /alerts?cameraId&from&to&page&limit` (filter + pagination)
- `POST /internal/alerts` (worker → API; ingests detection events)
- `GET /ws` (WebSocket; authed; pushes `alert` + `stats`)

All non-auth, non-internal routes require a valid JWT scoped to the user.

## Auth

- Passwords hashed with `Bun.password` (bcrypt/argon2). JWT via Hono's `jwt` middleware.
- Worker → API authenticated with a shared internal token (env var), not user JWT.

## Detection model

YOLO-family person detector exported to ONNX, run via `onnxruntime-node` in the worker.
Specific model + rationale documented in README once selected.

## Decisions / trade-offs (ship-fast)

- **Everything in Bun/TS** for consistency and Bun practice; worker CV is the riskiest part.
- **Single backend WS** fans out alerts + stats; no message queue in v1 (bonus, added later).
- **Worker control** via API DB state + start/stop polling or direct call (decide in worker phase).

## Future / bonus

Message queue for commands+events · horizontal scale for many cameras · unit + integration
tests · Kubernetes deployment · alert dedup + rate limiting.
