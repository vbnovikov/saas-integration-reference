import { describe, expect, it } from "vitest";
import {
  createOAuthState,
  hashOAuthState,
  OAuthStateError,
  validateAndConsumeOAuthState
} from "../src/auth/oauthState.js";
import { InMemoryIntegrationRepository } from "./helpers/inMemoryRepository.js";

describe("OAuth state handling", () => {
  it("generates and stores an opaque state hash", async () => {
    const repository = new InMemoryIntegrationRepository();
    const organizationId = await repository.createOrganization("Example Organization");

    const state = await createOAuthState(repository, organizationId, "example-crm");

    expect(state).toHaveLength(43);
    expect(await repository.findOAuthState("example-crm", hashOAuthState(state))).toMatchObject({
      organizationId
    });
    expect(await repository.findOAuthState("example-crm", state)).toBeNull();
  });

  it("rejects expired state", async () => {
    const repository = new InMemoryIntegrationRepository();
    const organizationId = await repository.createOrganization("Example Organization");
    const now = new Date("2026-01-01T00:00:00Z");
    const state = await createOAuthState(repository, organizationId, "example-crm", 1000, now);

    await expect(
      validateAndConsumeOAuthState(repository, "example-crm", state, organizationId, new Date(now.getTime() + 1001))
    ).rejects.toMatchObject({ code: "expired" satisfies OAuthStateError["code"] });
  });

  it("cannot reuse state", async () => {
    const repository = new InMemoryIntegrationRepository();
    const organizationId = await repository.createOrganization("Example Organization");
    const state = await createOAuthState(repository, organizationId, "example-crm");

    await validateAndConsumeOAuthState(repository, "example-crm", state, organizationId);

    await expect(validateAndConsumeOAuthState(repository, "example-crm", state, organizationId)).rejects.toMatchObject({
      code: "used" satisfies OAuthStateError["code"]
    });
  });

  it("binds state to the initiating organization", async () => {
    const repository = new InMemoryIntegrationRepository();
    const organizationA = await repository.createOrganization("Organization A");
    const organizationB = await repository.createOrganization("Organization B");
    const state = await createOAuthState(repository, organizationA, "example-crm");

    await expect(validateAndConsumeOAuthState(repository, "example-crm", state, organizationB)).rejects.toMatchObject({
      code: "tenant_mismatch" satisfies OAuthStateError["code"]
    });
  });

  it("rejects missing state", async () => {
    const repository = new InMemoryIntegrationRepository();

    await expect(validateAndConsumeOAuthState(repository, "example-crm", undefined)).rejects.toMatchObject({
      code: "missing" satisfies OAuthStateError["code"]
    });
  });
});
