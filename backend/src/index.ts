import { Hono } from "hono";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import { createBunWebSocket } from "hono/bun";
import { verify } from "hono/jwt";
import type { WSContext } from "hono/ws";
import { config } from "./config.ts";
import { authRoutes } from "./auth/routes.ts";
import { cameraRoutes, internalCameraRoutes } from "./cameras/routes.ts";
import { alertRoutes, internalRoutes } from "./alerts/routes.ts";
import { addClient, removeClient } from "./ws/hub.ts";

const { upgradeWebSocket, websocket } = createBunWebSocket();

const app = new Hono();
app.use("*", logger());
app.use("*", cors());

app.get("/health", (c) => c.json({ ok: true }));

app.route("/auth", authRoutes);
app.route("/cameras", cameraRoutes);
app.route("/alerts", alertRoutes);
app.route("/internal", internalRoutes);
app.route("/internal", internalCameraRoutes);

// Authenticated WebSocket. Browsers cannot set headers on a WS handshake, so the
// JWT is passed as a query param: /ws?token=<jwt>. Clients are scoped per-user.
app.get(
  "/ws",
  upgradeWebSocket((c) => {
    const token = c.req.query("token");
    return {
      async onOpen(_evt, ws: WSContext) {
        if (!token) {
          ws.close(1008, "missing token");
          return;
        }
        try {
          const payload = await verify(token, config.jwtSecret, "HS256");
          addClient({ ws, userId: payload.sub as string });
          ws.send(JSON.stringify({ kind: "hello", data: { ok: true } }));
        } catch {
          ws.close(1008, "invalid token");
        }
      },
      onClose(_evt, ws: WSContext) {
        removeClient(ws);
      },
    };
  }),
);

const server = Bun.serve({
  port: config.port,
  fetch: app.fetch,
  websocket,
});

console.log(`🚀 Backend listening on http://localhost:${server.port}`);
