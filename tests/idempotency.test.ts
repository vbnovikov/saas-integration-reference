import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { InMemoryIntegrationRepository } from "./helpers/inMemoryRepository.js";

describe("webhook idempotency", () => {
  it("stores a provider event only once", async () => {
    const repository = new InMemoryIntegrationRepository();
    const organizationId = randomUUID();

    const first = await repository.storeWebhookEvent({
      organizationId,
      provider: "example-crm",
      providerEventId: "evt_same",
      eventType: "contact.updated",
      payload: { id: "evt_same" }
    });
    const second = await repository.storeWebhookEvent({
      organizationId,
      provider: "example-crm",
      providerEventId: "evt_same",
      eventType: "contact.updated",
      payload: { id: "evt_same" }
    });

    expect(first.inserted).toBe(true);
    expect(second.inserted).toBe(false);
    expect(second.event.id).toBe(first.event.id);
    expect(repository.webhookEvents.size).toBe(1);
  });
});
