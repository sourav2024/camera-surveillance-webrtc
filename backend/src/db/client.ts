import { SQL } from "bun";

const url = process.env.DATABASE_URL;
if (!url) {
  throw new Error("DATABASE_URL is not set (see backend/.env.example)");
}

// Bun's built-in Postgres client. Tagged-template queries are parameterized
// and safe from injection: sql`... ${value} ...`.
export const sql = new SQL(url);
