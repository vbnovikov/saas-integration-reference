import type { FastifyInstance } from "fastify";
import type { AppConfig } from "../config.js";
import type { IntegrationRepository } from "../db/queries.js";
import { createOAuthState } from "../auth/oauthState.js";
import { ExampleCrmOAuthClient } from "../integrations/exampleCrm/oauth.js";
import { getCurrentOrganizationId } from "./organization.js";

export async function registerConnectRoutes(
  app: FastifyInstance,
  repository: IntegrationRepository,
  config: AppConfig
): Promise<void> {
  const oauthClient = new ExampleCrmOAuthClient(config.exampleCrm);

  app.get("/api/integrations/example-crm/connect", async (request, reply) => {
    const organizationId = getCurrentOrganizationId(request);
    const state = await createOAuthState(repository, organizationId, "example-crm");

    // The opaque state is the only browser-carried link between this tenant and
    // the callback, so only its hash is stored server-side.
    return reply.redirect(oauthClient.buildAuthorizationUrl(state));
  });
}
