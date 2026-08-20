import type { FastifyInstance } from "fastify";
import type { AppConfig } from "../config.js";
import type { IntegrationRepository } from "../db/queries.js";
import { OAuthStateError, validateAndConsumeOAuthState } from "../auth/oauthState.js";
import { ExampleCrmOAuthClient } from "../integrations/exampleCrm/oauth.js";
import { storeConnectionTokens } from "../integrations/exampleCrm/tokenStore.js";

interface CallbackQuery {
  code?: string;
  state?: string;
  error?: string;
}

export async function registerOAuthCallbackRoutes(
  app: FastifyInstance,
  repository: IntegrationRepository,
  config: AppConfig
): Promise<void> {
  const oauthClient = new ExampleCrmOAuthClient(config.exampleCrm);

  app.get<{ Querystring: CallbackQuery }>("/api/integrations/example-crm/callback", async (request, reply) => {
    if (request.query.error) {
      return reply.code(400).send({ error: "authorization_denied" });
    }

    if (!request.query.code) {
      return reply.code(400).send({ error: "missing_code" });
    }

    try {
      const stateRecord = await validateAndConsumeOAuthState(
        repository,
        "example-crm",
        request.query.state,
        undefined
      );

      const tokens = await oauthClient.exchangeCodeForTokens(request.query.code);
      const connection = await storeConnectionTokens(repository, config, stateRecord.organizationId, tokens);

      return {
        connected: true,
        organizationId: connection.organizationId,
        connectionId: connection.id,
        providerAccountId: connection.providerAccountId
      };
    } catch (error) {
      if (error instanceof OAuthStateError) {
        return reply.code(400).send({ error: "invalid_oauth_state", reason: error.code });
      }

      throw error;
    }
  });
}
