import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { loadConfig } from "../src/config.js";
import { createPool } from "../src/db/client.js";

async function main(): Promise<void> {
  const config = loadConfig();
  const pool = createPool(config);
  const migration = await readFile(join(process.cwd(), "src/db/migrations/001_initial_schema.sql"), "utf8");

  try {
    await pool.query(migration);
    console.log("Database migration complete");
  } finally {
    await pool.end();
  }
}

await main();
