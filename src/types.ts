export const EXAMPLE_CRM_PROVIDER = "example-crm" as const;

export type Provider = typeof EXAMPLE_CRM_PROVIDER;

export type ConnectionStatus = "active" | "needs_reauth" | "disabled";

export type WebhookEventStatus = "pending" | "processing" | "processed" | "failed";

export interface Organization {
  id: string;
  name: string;
  createdAt: Date;
}

export interface IntegrationConnection {
  id: string;
  organizationId: string;
  provider: Provider;
  providerAccountId: string;
  status: ConnectionStatus;
  scopes: string[];
  tokenExpiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
  lastSyncAt: Date | null;
  lastError: string | null;
}

export interface IntegrationTokenRecord {
  connectionId: string;
  encryptedAccessToken: string;
  encryptedRefreshToken: string;
  accessTokenIv: string;
  refreshTokenIv: string;
  accessTokenTag: string;
  refreshTokenTag: string;
  updatedAt: Date;
}

export interface OAuthStateRecord {
  id: string;
  organizationId: string;
  provider: Provider;
  stateHash: string;
  expiresAt: Date;
  usedAt: Date | null;
  createdAt: Date;
}

export interface WebhookEventRecord {
  id: string;
  organizationId: string;
  provider: Provider;
  providerEventId: string;
  eventType: string;
  payload: unknown;
  status: WebhookEventStatus;
  attemptCount: number;
  lastError: string | null;
  receivedAt: Date;
  processedAt: Date | null;
  nextRetryAt: Date | null;
}

export interface StoredWebhookEvent {
  event: WebhookEventRecord;
  inserted: boolean;
}
