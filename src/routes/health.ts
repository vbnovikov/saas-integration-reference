import type { FastifyInstance } from "fastify";
import type { Pool } from "pg";

export async function registerHealthRoutes(app: FastifyInstance, pool?: Pool): Promise<void> {
  app.get("/health", async () => {
    if (pool) {
      await pool.query("SELECT 1");
    }

    return {
      status: "ok",
      service: "integration-demo"
    };
  });
}
