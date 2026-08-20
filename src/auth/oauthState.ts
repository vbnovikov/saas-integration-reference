import { createHash, randomBytes } from "node:crypto";
import type { IntegrationRepository } from "../db/queries.js";
import type { OAuthStateRecord, Provider } from "../types.js";

export const DEFAULT_OAUTH_STATE_TTL_MS = 10 * 60 * 1000;

export class OAuthStateError extends Error {
  constructor(
    message: string,
    public readonly code: "missing" | "expired" | "used" | "tenant_mismatch"
  ) {
    super(message);
  }
}

export function generateOAuthState(): string {
  return randomBytes(32).toString("base64url");
}

export function hashOAuthState(state: string): string {
  return createHash("sha256").update(state).digest("hex");
}

export async function createOAuthState(
  repository: IntegrationRepository,
  organizationId: string,
  provider: Provider,
  ttlMs = DEFAULT_OAUTH_STATE_TTL_MS,
  now = new Date()
): Promise<string> {
  const state = generateOAuthState();

  await repository.createOAuthState({
    organizationId,
    provider,
    stateHash: hashOAuthState(state),
    expiresAt: new Date(now.getTime() + ttlMs)
  });

  return state;
}

export async function validateAndConsumeOAuthState(
  repository: IntegrationRepository,
  provider: Provider,
  state: string | undefined,
  expectedOrganizationId?: string,
  now = new Date()
): Promise<OAuthStateRecord> {
  if (!state) {
    throw new OAuthStateError("Missing OAuth state", "missing");
  }

  const record = await repository.findOAuthState(provider, hashOAuthState(state));
  if (!record) {
    throw new OAuthStateError("OAuth state was not found", "missing");
  }

  if (record.usedAt) {
    throw new OAuthStateError("OAuth state was already used", "used");
  }

  if (record.expiresAt <= now) {
    throw new OAuthStateError("OAuth state has expired", "expired");
  }

  if (expectedOrganizationId && record.organizationId !== expectedOrganizationId) {
    throw new OAuthStateError("OAuth state belongs to a different organization", "tenant_mismatch");
  }

  // Mark state as used before token exchange so browser retries cannot replay a
  // successful authorization response.
  await repository.markOAuthStateUsed(record.id);
  return record;
}
