import { Hono } from "hono";
import { sql } from "../db/client.ts";
import { requireAuth, requireWorker, type AuthVars } from "../auth/middleware.ts";
import { broadcastToUser } from "../ws/hub.ts";
import type { DetectionEvent } from "../types.ts";

// ---- User-facing alert queries (JWT-protected) ----
export const alertRoutes = new Hono<{ Variables: AuthVars }>();
alertRoutes.use("*", requireAuth);

function toAlert(row: Record<string, unknown>) {
  // jsonb may come back as a string depending on the driver; normalize to a tuple.
  const bbox =
    typeof row.bbox === "string" ? JSON.parse(row.bbox) : row.bbox;
  return {
    id: row.id as string,
    cameraId: row.camera_id as string,
    type: row.type as string,
    confidence: row.confidence as number,
    bbox: bbox as [number, number, number, number],
    frameW: row.frame_w as number,
    frameH: row.frame_h as number,
    detectedAt: (row.detected_at as Date).toISOString(),
  };
}

// GET /alerts?cameraId=&from=&to=&page=&limit=
alertRoutes.get("/", async (c) => {
  const userId = c.get("userId");
  const cameraId = c.req.query("cameraId") ?? null;
  const from = c.req.query("from") ?? null;
  const to = c.req.query("to") ?? null;
  const page = Math.max(1, Number(c.req.query("page") ?? 1));
  const limit = Math.min(100, Math.max(1, Number(c.req.query("limit") ?? 20)));
  const offset = (page - 1) * limit;

  // Only alerts for cameras owned by this user. Optional filters applied with
  // SQL-level NULL guards so a single query handles every combination.
  const rows = await sql`
    SELECT a.* FROM alerts a
    JOIN cameras c ON c.id = a.camera_id
    WHERE c.user_id = ${userId}
      AND (${cameraId}::uuid IS NULL OR a.camera_id = ${cameraId}::uuid)
      AND (${from}::timestamptz IS NULL OR a.detected_at >= ${from}::timestamptz)
      AND (${to}::timestamptz IS NULL OR a.detected_at <= ${to}::timestamptz)
    ORDER BY a.detected_at DESC
    LIMIT ${limit} OFFSET ${offset}
  `;

  const [{ count }] = await sql`
    SELECT COUNT(*)::int AS count FROM alerts a
    JOIN cameras c ON c.id = a.camera_id
    WHERE c.user_id = ${userId}
      AND (${cameraId}::uuid IS NULL OR a.camera_id = ${cameraId}::uuid)
      AND (${from}::timestamptz IS NULL OR a.detected_at >= ${from}::timestamptz)
      AND (${to}::timestamptz IS NULL OR a.detected_at <= ${to}::timestamptz)
  `;

  return c.json({
    alerts: rows.map(toAlert),
    page,
    limit,
    total: count,
    totalPages: Math.ceil(count / limit),
  });
});

// ---- Internal ingest from the worker (shared-secret protected) ----
export const internalRoutes = new Hono();
internalRoutes.use("*", requireWorker);

function isDetection(b: unknown): b is DetectionEvent {
  if (typeof b !== "object" || b === null) return false;
  const e = b as Record<string, unknown>;
  return (
    e.type === "person_detected" &&
    typeof e.cameraId === "string" &&
    typeof e.confidence === "number" &&
    Array.isArray(e.bbox) &&
    e.bbox.length === 4 &&
    typeof e.detectedAt === "string" &&
    typeof e.frameW === "number" &&
    typeof e.frameH === "number"
  );
}

// POST /internal/alerts — worker posts detection events here.
internalRoutes.post("/alerts", async (c) => {
  const body = await c.req.json().catch(() => null);
  if (!isDetection(body)) {
    return c.json({ error: "invalid detection event" }, 400);
  }

  // Persist, then resolve the owning user to scope the realtime broadcast.
  const [cam] = await sql`SELECT user_id FROM cameras WHERE id = ${body.cameraId}`;
  if (!cam) return c.json({ error: "unknown camera" }, 404);

  await sql`
    INSERT INTO alerts (camera_id, type, confidence, bbox, frame_w, frame_h, detected_at)
    VALUES (${body.cameraId}, ${body.type}, ${body.confidence},
            ${JSON.stringify(body.bbox)}, ${body.frameW}, ${body.frameH}, ${body.detectedAt})
  `;

  broadcastToUser(cam.user_id, { kind: "alert", data: body });
  return c.json({ ok: true }, 201);
});

// POST /internal/stats — worker posts per-camera stats; relayed over WS.
internalRoutes.post("/stats", async (c) => {
  const body = (await c.req.json().catch(() => null)) as
    | { cameraId?: string; fps?: number; detectionsPerMin?: number; status?: string }
    | null;
  if (!body || typeof body.cameraId !== "string") {
    return c.json({ error: "invalid stats" }, 400);
  }
  const [cam] = await sql`SELECT user_id FROM cameras WHERE id = ${body.cameraId}`;
  if (!cam) return c.json({ error: "unknown camera" }, 404);

  broadcastToUser(cam.user_id, {
    kind: "stats",
    data: {
      cameraId: body.cameraId,
      fps: body.fps ?? 0,
      detectionsPerMin: body.detectionsPerMin ?? 0,
      status: body.status as never,
    },
  });
  return c.json({ ok: true });
});
