import { Hono } from "hono";
import { sql } from "../db/client.ts";
import { requireAuth, type AuthVars } from "../auth/middleware.ts";
import type { Camera } from "../types.ts";

export const cameraRoutes = new Hono<{ Variables: AuthVars }>();

cameraRoutes.use("*", requireAuth);

// Maps a snake_case DB row to the camelCase Camera contract type.
function toCamera(row: Record<string, unknown>): Camera {
  return {
    id: row.id as string,
    userId: row.user_id as string,
    name: row.name as string,
    rtspUrl: row.rtsp_url as string,
    location: (row.location as string | null) ?? null,
    enabled: row.enabled as boolean,
    status: row.status as Camera["status"],
    createdAt: (row.created_at as Date).toISOString(),
    updatedAt: (row.updated_at as Date).toISOString(),
  };
}

interface CameraInput {
  name?: unknown;
  rtspUrl?: unknown;
  location?: unknown;
  enabled?: unknown;
}

// List the current user's cameras.
cameraRoutes.get("/", async (c) => {
  const rows = await sql`
    SELECT * FROM cameras WHERE user_id = ${c.get("userId")} ORDER BY created_at DESC
  `;
  return c.json(rows.map(toCamera));
});

// Create a camera.
cameraRoutes.post("/", async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as CameraInput;
  if (typeof body.name !== "string" || typeof body.rtspUrl !== "string") {
    return c.json({ error: "name and rtspUrl are required" }, 400);
  }
  const location = typeof body.location === "string" ? body.location : null;
  const enabled = typeof body.enabled === "boolean" ? body.enabled : true;

  const [row] = await sql`
    INSERT INTO cameras (user_id, name, rtsp_url, location, enabled)
    VALUES (${c.get("userId")}, ${body.name}, ${body.rtspUrl}, ${location}, ${enabled})
    RETURNING *
  `;
  return c.json(toCamera(row), 201);
});

// Helper: fetch a camera owned by the current user, or null.
async function owned(userId: string, id: string) {
  const [row] = await sql`
    SELECT * FROM cameras WHERE id = ${id} AND user_id = ${userId}
  `;
  return row ?? null;
}

// Read one.
cameraRoutes.get("/:id", async (c) => {
  const row = await owned(c.get("userId"), c.req.param("id"));
  if (!row) return c.json({ error: "not found" }, 404);
  return c.json(toCamera(row));
});

// Update.
cameraRoutes.put("/:id", async (c) => {
  const id = c.req.param("id");
  const userId = c.get("userId");
  if (!(await owned(userId, id))) return c.json({ error: "not found" }, 404);

  const body = (await c.req.json().catch(() => ({}))) as CameraInput;
  const [row] = await sql`
    UPDATE cameras SET
      name      = COALESCE(${typeof body.name === "string" ? body.name : null}, name),
      rtsp_url  = COALESCE(${typeof body.rtspUrl === "string" ? body.rtspUrl : null}, rtsp_url),
      location  = ${typeof body.location === "string" ? body.location : null},
      enabled   = COALESCE(${typeof body.enabled === "boolean" ? body.enabled : null}, enabled),
      updated_at = now()
    WHERE id = ${id} AND user_id = ${userId}
    RETURNING *
  `;
  return c.json(toCamera(row));
});

// Delete.
cameraRoutes.delete("/:id", async (c) => {
  const id = c.req.param("id");
  const userId = c.get("userId");
  const rows = await sql`
    DELETE FROM cameras WHERE id = ${id} AND user_id = ${userId} RETURNING id
  `;
  if (rows.length === 0) return c.json({ error: "not found" }, 404);
  return c.json({ ok: true });
});

// Start processing: mark camera as 'connecting'. The worker picks up desired
// state and transitions it to 'live' / 'error'.
cameraRoutes.post("/:id/start", async (c) => {
  const id = c.req.param("id");
  const userId = c.get("userId");
  const [row] = await sql`
    UPDATE cameras SET status = 'connecting', enabled = true, updated_at = now()
    WHERE id = ${id} AND user_id = ${userId}
    RETURNING *
  `;
  if (!row) return c.json({ error: "not found" }, 404);
  return c.json(toCamera(row));
});

// Stop processing: mark camera as 'stopped'.
cameraRoutes.post("/:id/stop", async (c) => {
  const id = c.req.param("id");
  const userId = c.get("userId");
  const [row] = await sql`
    UPDATE cameras SET status = 'stopped', updated_at = now()
    WHERE id = ${id} AND user_id = ${userId}
    RETURNING *
  `;
  if (!row) return c.json({ error: "not found" }, 404);
  return c.json(toCamera(row));
});
