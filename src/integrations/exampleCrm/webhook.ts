import { createHmac } from "node:crypto";
import { constantTimeEqual } from "../../crypto/tokenEncryption.js";
import type { Provider } from "../../types.js";

export interface ExampleCrmWebhookEvent {
  provider: Provider;
  providerEventId: string;
  eventType: string;
  organizationId: string;
  payload: unknown;
}

export class WebhookVerificationError extends Error {}

export function signWebhookBody(rawBody: Buffer, secret: string): string {
  return `sha256=${createHmac("sha256", secret).update(rawBody).digest("hex")}`;
}

export function verifyWebhookSignature(rawBody: Buffer, signatureHeader: string | undefined, secret: string): void {
  if (!signatureHeader) {
    throw new WebhookVerificationError("Missing webhook signature");
  }

  const expected = signWebhookBody(rawBody, secret);
  if (!constantTimeEqual(signatureHeader, expected)) {
    throw new WebhookVerificationError("Invalid webhook signature");
  }
}

export function parseWebhookEvent(body: unknown): ExampleCrmWebhookEvent {
  if (!body || typeof body !== "object") {
    throw new Error("Webhook payload must be an object");
  }

  const value = body as Record<string, unknown>;
  if (
    typeof value.id !== "string" ||
    typeof value.type !== "string" ||
    typeof value.organization_id !== "string"
  ) {
    throw new Error("Webhook payload is missing id, type, or organization_id");
  }

  return {
    provider: "example-crm",
    providerEventId: value.id,
    eventType: value.type,
    organizationId: value.organization_id,
    payload: value
  };
}
