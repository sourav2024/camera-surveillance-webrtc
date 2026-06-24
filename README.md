# Camera Surveillance Dashboard (WebRTC + Person Detection)

A real-time Video Management System (VMS). Register cameras by RTSP URL, watch live
feeds in the browser over WebRTC, and receive real-time alerts when a person is
detected in frame.

> Skylark Labs — Software Engineer Assignment. Built primarily in **Bun + TypeScript**.

## Status

🚧 In active development. See the design doc in `docs/` and the build plan.

## Architecture

Four services, orchestrated with Docker Compose:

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

## Tech choices (why)

- **Bun** — fast all-in-one runtime/toolchain; this project is also a Bun learning vehicle.
- **Hono** — tiny, fast, first-class Bun support, clean middleware for JWT.
- **Postgres** — relational fit for users/cameras/alerts with time-range queries.
- **Detection model** — _TBD_ (planning a YOLO-family ONNX model via `onnxruntime-node`).

## Event format

The detection/alert event shape is the contract shared across worker → API → DB → WebSocket.
_Defined once in the design doc; documented here before first implementation._ (TBD)

## Getting started

```bash
# Prerequisites: Bun, Docker
docker compose up --build
```

_Detailed setup, env vars, and per-service docs land as each service is built._

## Repository layout

```
frontend/   React app
backend/    Bun + Hono API + WebSocket
worker/     RTSP + detection + WebRTC worker
infra/      docker-compose and deployment config
docs/        design + decisions
```

## Roadmap / future improvements

- Message queue for camera commands and detection events
- Horizontal scale for many concurrent cameras
- Unit + integration tests
- Kubernetes deployment
- Alert deduplication + rate limiting
