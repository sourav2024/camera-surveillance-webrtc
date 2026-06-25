import { Hono } from "hono";
import { sign } from "hono/jwt";
import { sql } from "../db/client.ts";
import { config } from "../config.ts";

export const authRoutes = new Hono();

interface Credentials {
  username?: unknown;
  password?: unknown;
}

function validate(body: Credentials): { username: string; password: string } | null {
  const { username, password } = body;
  if (typeof username !== "string" || typeof password !== "string") return null;
  if (username.trim().length < 3 || password.length < 6) return null;
  return { username: username.trim(), password };
}

async function issueToken(userId: string, username: string): Promise<string> {
  // 7-day expiry.
  const exp = Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 7;
  return sign({ sub: userId, username, exp }, config.jwtSecret);
}

authRoutes.post("/signup", async (c) => {
  const creds = validate(await c.req.json().catch(() => ({})));
  if (!creds) {
    return c.json(
      { error: "username (min 3) and password (min 6) required" },
      400,
    );
  }

  const existing = await sql`SELECT id FROM users WHERE username = ${creds.username}`;
  if (existing.length > 0) {
    return c.json({ error: "username already taken" }, 409);
  }

  const hash = await Bun.password.hash(creds.password);
  const [user] = await sql`
    INSERT INTO users (username, password_hash)
    VALUES (${creds.username}, ${hash})
    RETURNING id, username
  `;

  const token = await issueToken(user.id, user.username);
  return c.json({ token, user: { id: user.id, username: user.username } }, 201);
});

authRoutes.post("/login", async (c) => {
  const creds = validate(await c.req.json().catch(() => ({})));
  if (!creds) {
    return c.json({ error: "username and password required" }, 400);
  }

  const [user] = await sql`
    SELECT id, username, password_hash FROM users WHERE username = ${creds.username}
  `;
  if (!user || !(await Bun.password.verify(creds.password, user.password_hash))) {
    return c.json({ error: "invalid credentials" }, 401);
  }

  const token = await issueToken(user.id, user.username);
  return c.json({ token, user: { id: user.id, username: user.username } });
});
