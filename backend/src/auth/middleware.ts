import { createMiddleware } from "hono/factory";
import { verify } from "hono/jwt";
import { config } from "../config.ts";

export interface AuthVars {
  userId: string;
  username: string;
}

// Verifies the Bearer JWT and exposes { userId, username } on the context.
export const requireAuth = createMiddleware<{ Variables: AuthVars }>(
  async (c, next) => {
    const header = c.req.header("Authorization");
    if (!header?.startsWith("Bearer ")) {
      return c.json({ error: "Missing or malformed Authorization header" }, 401);
    }
    const token = header.slice("Bearer ".length);
    try {
      const payload = await verify(token, config.jwtSecret, "HS256");
      c.set("userId", payload.sub as string);
      c.set("username", payload.username as string);
      await next();
    } catch {
      return c.json({ error: "Invalid or expired token" }, 401);
    }
  },
);

// Guards worker-only internal routes with a shared secret.
export const requireWorker = createMiddleware(async (c, next) => {
  const token = c.req.header("X-Worker-Token");
  if (token !== config.workerToken) {
    return c.json({ error: "Unauthorized worker" }, 401);
  }
  await next();
});
