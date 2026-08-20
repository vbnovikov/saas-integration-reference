import type { FastifyInstance } from "fastify";
import type { IntegrationRepository } from "../db/queries.js";
import { getCurrentOrganizationId } from "./organization.js";

export async function registerConnectionRoutes(
  app: FastifyInstance,
  repository: IntegrationRepository
): Promise<void> {
  app.get("/api/integrations/example-crm/connections", async (request) => {
    const organizationId = getCurrentOrganizationId(request);
    const connections = await repository.listConnectionsForOrganization(organizationId, "example-crm");

    return {
      connections: connections.map((connection) => ({
        id: connection.id,
        connected: connection.status === "active",
        provider: connection.provider,
        providerAccountId: connection.providerAccountId,
        scopes: connection.scopes,
        tokenExpiresAt: connection.tokenExpiresAt,
        lastSyncAt: connection.lastSyncAt,
        connectionHealth: connection.status,
        lastError: connection.lastError
      }))
    };
  });
}
