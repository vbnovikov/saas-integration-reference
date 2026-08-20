import Fastify, { type FastifyInstance } from "fastify";
import type { Pool } from "pg";
import { loadConfig, type AppConfig } from "./config.js";
import { createPool } from "./db/client.js";
import { type IntegrationRepository, PostgresIntegrationRepository } from "./db/queries.js";
import { registerConnectionRoutes } from "./routes/connections.js";
import { registerConnectRoutes } from "./routes/connect.js";
import { registerHealthRoutes } from "./routes/health.js";
import { registerOAuthCallbackRoutes } from "./routes/oauthCallback.js";
import { registerWebhookRoutes } from "./routes/webhook.js";
import { processWebhookQueueOnce } from "./workers/processWebhook.js";

export interface AppDependencies {
  config: AppConfig;
  repository: IntegrationRepository;
  pool?: Pool;
}

export function buildApp(dependencies: AppDependencies): FastifyInstance {
  const app = Fastify({
    logger: {
      level: dependencies.config.nodeEnv === "test" ? "silent" : "info",
      redact: ["req.headers.authorization"]
    }
  });

  app.addContentTypeParser("application/json", { parseAs: "buffer" }, (request, body, done) => {
    try {
      const rawBody = body as Buffer;
      (request as typeof request & { rawBody: Buffer }).rawBody = rawBody;
      done(null, JSON.parse(rawBody.toString("utf8")));
    } catch (error) {
      done(error as Error);
    }
  });

  app.setErrorHandler((error, _request, reply) => {
    const message = error instanceof Error ? error.message : "Unknown request error";
    app.log.error({ error: message }, "request failed");
    reply.code(500).send({ error: "internal_error" });
  });

  void registerHealthRoutes(app, dependencies.pool);
  void registerConnectRoutes(app, dependencies.repository, dependencies.config);
  void registerOAuthCallbackRoutes(app, dependencies.repository, dependencies.config);
  void registerConnectionRoutes(app, dependencies.repository);
  void registerWebhookRoutes(app, dependencies.repository, dependencies.config, () => {
    setImmediate(() => {
      void processWebhookQueueOnce(dependencies.repository);
    });
  });

  return app;
}

async function main(): Promise<void> {
  const config = loadConfig();
  const pool = createPool(config);
  const repository = new PostgresIntegrationRepository(pool);
  const app = buildApp({ config, repository, pool });

  await app.listen({ host: "0.0.0.0", port: config.port });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
