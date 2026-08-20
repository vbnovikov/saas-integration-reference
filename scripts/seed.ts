import { loadConfig } from "../src/config.js";
import { createPool } from "../src/db/client.js";
import { PostgresIntegrationRepository } from "../src/db/queries.js";

async function main(): Promise<void> {
  const config = loadConfig();
  const pool = createPool(config);
  const repository = new PostgresIntegrationRepository(pool);

  try {
    const organizationId = await repository.createOrganization("Example Organization");
    console.log(`Created organization ${organizationId}`);
  } finally {
    await pool.end();
  }
}

await main();
