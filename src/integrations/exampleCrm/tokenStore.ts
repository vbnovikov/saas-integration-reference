import type { AppConfig } from "../../config.js";
import type { IntegrationRepository, TokenInput } from "../../db/queries.js";
import { decryptToken, encryptToken } from "../../crypto/tokenEncryption.js";
import type { IntegrationConnection } from "../../types.js";
import type { ExampleCrmOAuthClient, OAuthTokenResponse } from "./oauth.js";

export interface DecryptedTokens {
  accessToken: string;
  refreshToken: string;
}

const REFRESH_SKEW_MS = 5 * 60 * 1000;

function encryptTokenPair(tokens: OAuthTokenResponse, key: Buffer): TokenInput {
  const access = encryptToken(tokens.accessToken, key);
  const refresh = encryptToken(tokens.refreshToken, key);

  return {
    encryptedAccessToken: access.ciphertext,
    encryptedRefreshToken: refresh.ciphertext,
    accessTokenIv: access.iv,
    refreshTokenIv: refresh.iv,
    accessTokenTag: access.tag,
    refreshTokenTag: refresh.tag
  };
}

export async function storeConnectionTokens(
  repository: IntegrationRepository,
  config: AppConfig,
  organizationId: string,
  tokens: OAuthTokenResponse,
  now = new Date()
): Promise<IntegrationConnection> {
  return repository.upsertConnectionWithTokens({
    organizationId,
    provider: "example-crm",
    providerAccountId: tokens.providerAccountId,
    scopes: tokens.scopes,
    tokenExpiresAt: new Date(now.getTime() + tokens.expiresInSeconds * 1000),
    token: encryptTokenPair(tokens, config.tokenEncryptionKey)
  });
}

export async function getDecryptedTokens(
  repository: IntegrationRepository,
  config: AppConfig,
  connectionId: string
): Promise<DecryptedTokens> {
  const record = await repository.getTokenForConnection(connectionId);
  if (!record) {
    throw new Error("Token record not found");
  }

  return {
    accessToken: decryptToken(
      {
        ciphertext: record.encryptedAccessToken,
        iv: record.accessTokenIv,
        tag: record.accessTokenTag
      },
      config.tokenEncryptionKey
    ),
    refreshToken: decryptToken(
      {
        ciphertext: record.encryptedRefreshToken,
        iv: record.refreshTokenIv,
        tag: record.refreshTokenTag
      },
      config.tokenEncryptionKey
    )
  };
}

export async function getValidAccessToken(input: {
  repository: IntegrationRepository;
  config: AppConfig;
  oauthClient: ExampleCrmOAuthClient;
  connection: IntegrationConnection;
  now?: Date;
}): Promise<string> {
  const now = input.now ?? new Date();
  const tokens = await getDecryptedTokens(input.repository, input.config, input.connection.id);

  if (input.connection.tokenExpiresAt.getTime() - now.getTime() > REFRESH_SKEW_MS) {
    return tokens.accessToken;
  }

  try {
    const refreshed = await input.oauthClient.refreshAccessToken(tokens.refreshToken);
    await input.repository.updateTokens(
      input.connection.id,
      encryptTokenPair(refreshed, input.config.tokenEncryptionKey),
      new Date(now.getTime() + refreshed.expiresInSeconds * 1000)
    );
    return refreshed.accessToken;
  } catch (error) {
    // Marking the connection avoids an infinite refresh loop on every API call.
    await input.repository.markConnectionNeedsReauth(input.connection.id, "Refresh token failed");
    throw error;
  }
}
