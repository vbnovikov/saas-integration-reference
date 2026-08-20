import type { IntegrationRepository } from "../../db/queries.js";
import type { WebhookEventRecord } from "../../types.js";

export async function processExampleCrmWebhookEvent(event: WebhookEventRecord): Promise<void> {
  if (event.eventType === "contact.updated" || event.eventType === "contact.created") {
    return;
  }

  if (event.eventType === "integration.test-failure") {
    throw new Error("Simulated processing failure");
  }
}

export async function processWebhookEventWithRetry(
  repository: IntegrationRepository,
  event: WebhookEventRecord,
  now = new Date()
): Promise<void> {
  try {
    await processExampleCrmWebhookEvent(event);
    await repository.markWebhookProcessed(event.id);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown processing error";
    const backoffMs = Math.min(15 * 60 * 1000, 2 ** event.attemptCount * 30 * 1000);
    await repository.markWebhookFailed(event.id, message, new Date(now.getTime() + backoffMs));
  }
}
