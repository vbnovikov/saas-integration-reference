import type { FastifyInstance } from "fastify";
import type { AppConfig } from "../config.js";
import type { IntegrationRepository } from "../db/queries.js";
import { parseWebhookEvent, verifyWebhookSignature, WebhookVerificationError } from "../integrations/exampleCrm/webhook.js";

export interface RawBodyRequest {
  rawBody?: Buffer;
}

export async function registerWebhookRoutes(
  app: FastifyInstance,
  repository: IntegrationRepository,
  config: AppConfig,
  enqueueProcessing?: (eventId: string) => void
): Promise<void> {
  app.post("/api/webhooks/example-crm", async (request, reply) => {
    const rawBody = (request as typeof request & RawBodyRequest).rawBody;

    if (!rawBody) {
      return reply.code(400).send({ error: "raw_body_unavailable" });
    }

    try {
      // Signature verification happens before parsing or persistence because
      // the provider boundary is untrusted until the HMAC checks out.
      verifyWebhookSignature(
        rawBody,
        request.headers["x-example-crm-signature"] as string | undefined,
        config.exampleCrm.webhookSecret
      );

      const event = parseWebhookEvent(request.body);
      const stored = await repository.storeWebhookEvent({
        organizationId: event.organizationId,
        provider: event.provider,
        providerEventId: event.providerEventId,
        eventType: event.eventType,
        payload: event.payload
      });

      if (stored.inserted) {
        enqueueProcessing?.(stored.event.id);
      }

      return reply.code(202).send({
        accepted: true,
        duplicate: !stored.inserted
      });
    } catch (error) {
      if (error instanceof WebhookVerificationError) {
        return reply.code(401).send({ error: "invalid_signature" });
      }

      if (error instanceof Error && error.message.startsWith("Webhook payload")) {
        return reply.code(400).send({ error: "malformed_payload" });
      }

      throw error;
    }
  });
}
