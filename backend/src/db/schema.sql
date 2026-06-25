-- Schema for the camera surveillance VMS.
-- Idempotent: safe to run repeatedly (used by migrate.ts).

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS users (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  username      TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS cameras (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  rtsp_url   TEXT NOT NULL,
  location   TEXT,
  enabled    BOOLEAN NOT NULL DEFAULT true,
  status     TEXT NOT NULL DEFAULT 'stopped'
             CHECK (status IN ('stopped', 'connecting', 'live', 'error')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cameras_user ON cameras(user_id);

CREATE TABLE IF NOT EXISTS alerts (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  camera_id   UUID NOT NULL REFERENCES cameras(id) ON DELETE CASCADE,
  type        TEXT NOT NULL DEFAULT 'person_detected',
  confidence  DOUBLE PRECISION NOT NULL,
  bbox        JSONB NOT NULL,            -- [x, y, w, h]
  frame_w     INTEGER NOT NULL,
  frame_h     INTEGER NOT NULL,
  detected_at TIMESTAMPTZ NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_alerts_camera_time
  ON alerts(camera_id, detected_at DESC);
