import { describe, expect, it } from "vitest";
import { InMemoryIntegrationRepository } from "./helpers/inMemoryRepository.js";

const token = {
  encryptedAccessToken: "encrypted-access",
  encryptedRefreshToken: "encrypted-refresh",
  accessTokenIv: "access-iv",
  refreshTokenIv: "refresh-iv",
  accessTokenTag: "access-tag",
  refreshTokenTag: "refresh-tag"
};

describe("tenant isolation", () => {
  it("does not let one organization read another organization's connection", async () => {
    const repository = new InMemoryIntegrationRepository();
    const organizationA = await repository.createOrganization("Organization A");
    const organizationB = await repository.createOrganization("Organization B");

    const connection = await repository.upsertConnectionWithTokens({
      organizationId: organizationA,
      provider: "example-crm",
      providerAccountId: "acct_a",
      scopes: ["contacts:read"],
      tokenExpiresAt: new Date(Date.now() + 3600_000),
      token
    });

    await expect(repository.getConnectionForOrganization(organizationA, connection.id)).resolves.toMatchObject({
      id: connection.id
    });
    await expect(repository.getConnectionForOrganization(organizationB, connection.id)).resolves.toBeNull();
  });

  it("lists only connections for the current organization", async () => {
    const repository = new InMemoryIntegrationRepository();
    const organizationA = await repository.createOrganization("Organization A");
    const organizationB = await repository.createOrganization("Organization B");

    await repository.upsertConnectionWithTokens({
      organizationId: organizationA,
      provider: "example-crm",
      providerAccountId: "acct_a",
      scopes: ["contacts:read"],
      tokenExpiresAt: new Date(Date.now() + 3600_000),
      token
    });
    await repository.upsertConnectionWithTokens({
      organizationId: organizationB,
      provider: "example-crm",
      providerAccountId: "acct_b",
      scopes: ["contacts:read"],
      tokenExpiresAt: new Date(Date.now() + 3600_000),
      token
    });

    const visible = await repository.listConnectionsForOrganization(organizationA, "example-crm");

    expect(visible).toHaveLength(1);
    expect(visible[0].organizationId).toBe(organizationA);
    expect(visible[0].providerAccountId).toBe("acct_a");
  });
});
