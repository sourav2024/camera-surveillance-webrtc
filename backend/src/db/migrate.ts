// Applies schema.sql to the configured database. Idempotent.
// Run with: bun run migrate
import { sql } from "./client.ts";

const schemaPath = new URL("./schema.sql", import.meta.url);
const schema = await Bun.file(schemaPath).text();

console.log("Applying schema...");
await sql.unsafe(schema);
console.log("✅ Schema applied.");

await sql.end();
