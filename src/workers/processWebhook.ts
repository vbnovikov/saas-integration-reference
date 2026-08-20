import type { IntegrationRepository } from "../db/queries.js";
import { processWebhookEventWithRetry } from "../integrations/exampleCrm/sync.js";

export async function processWebhookQueueOnce(repository: IntegrationRepository, now = new Date()): Promise<boolean> {
  const event = await repository.claimNextWebhookEvent(now);
  if (!event) {
    return false;
  }

  await processWebhookEventWithRetry(repository, event, now);
  return true;
}
