import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { buildApp } from "../src/server.js";
import { signWebhookBody } from "../src/integrations/exampleCrm/webhook.js";
import { InMemoryIntegrationRepository } from "./helpers/inMemoryRepository.js";
import { testConfig } from "./helpers/testConfig.js";

function signedHeaders(rawBody: Buffer, secret = "example-webhook-secret"): Record<string, string> {
  return {
    "content-type": "application/json",
    "x-example-crm-signature": signWebhookBody(rawBody, secret)
  };
}

describe("ExampleCRM webhooks", () => {
  it("accepts a valid signed webhook and enqueues processing once", async () => {
    const repository = new InMemoryIntegrationRepository();
    const app = buildApp({ config: testConfig(), repository });
    await app.ready();
    const organizationId = randomUUID();

    const rawBody = Buffer.from(
      JSON.stringify({
        id: "evt_001",
        type: "contact.updated",
        organization_id: organizationId
      })
    );

    const response = await app.inject({
      method: "POST",
      url: "/api/webhooks/example-crm",
      headers: signedHeaders(rawBody),
      payload: rawBody
    });

    expect(response.statusCode).toBe(202);
    expect(JSON.parse(response.body)).toEqual({ accepted: true, duplicate: false });

    await app.close();
  });

  it("rejects an invalid signature before accepting the event", async () => {
    const repository = new InMemoryIntegrationRepository();
    const app = buildApp({ config: testConfig(), repository });
    await app.ready();
    const organizationId = randomUUID();

    const rawBody = Buffer.from(
      JSON.stringify({
        id: "evt_002",
        type: "contact.updated",
        organization_id: organizationId
      })
    );

    const response = await app.inject({
      method: "POST",
      url: "/api/webhooks/example-crm",
      headers: {
        "content-type": "application/json",
        "x-example-crm-signature": "sha256=invalid"
      },
      payload: rawBody
    });

    expect(response.statusCode).toBe(401);
    expect(repository.webhookEvents.size).toBe(0);

    await app.close();
  });

  it("returns an idempotent acknowledgement for duplicate events", async () => {
    const repository = new InMemoryIntegrationRepository();
    const app = buildApp({ config: testConfig(), repository });
    await app.ready();
    const organizationId = randomUUID();
    const rawBody = Buffer.from(
      JSON.stringify({
        id: "evt_duplicate",
        type: "contact.updated",
        organization_id: organizationId
      })
    );

    const first = await app.inject({
      method: "POST",
      url: "/api/webhooks/example-crm",
      headers: signedHeaders(rawBody),
      payload: rawBody
    });
    const second = await app.inject({
      method: "POST",
      url: "/api/webhooks/example-crm",
      headers: signedHeaders(rawBody),
      payload: rawBody
    });

    expect(first.statusCode).toBe(202);
    expect(second.statusCode).toBe(202);
    expect(JSON.parse(second.body)).toEqual({ accepted: true, duplicate: true });
    expect(repository.webhookEvents.size).toBe(1);

    await app.close();
  });

  it("rejects malformed payloads", async () => {
    const repository = new InMemoryIntegrationRepository();
    const app = buildApp({ config: testConfig(), repository });
    await app.ready();
    const rawBody = Buffer.from(JSON.stringify({ id: "evt_bad" }));

    const response = await app.inject({
      method: "POST",
      url: "/api/webhooks/example-crm",
      headers: signedHeaders(rawBody),
      payload: rawBody
    });

    expect(response.statusCode).toBe(400);
    expect(repository.webhookEvents.size).toBe(0);

    await app.close();
  });
});
