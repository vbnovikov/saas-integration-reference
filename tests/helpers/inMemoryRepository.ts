import { randomUUID } from "node:crypto";
import type {
  CreateOAuthStateInput,
  IntegrationRepository,
  StoreWebhookInput,
  TokenInput,
  UpsertConnectionInput
} from "../../src/db/queries.js";
import type {
  IntegrationConnection,
  IntegrationTokenRecord,
  OAuthStateRecord,
  Provider,
  StoredWebhookEvent,
  WebhookEventRecord
} from "../../src/types.js";

export class InMemoryIntegrationRepository implements IntegrationRepository {
  organizations = new Map<string, string>();
  oauthStates = new Map<string, OAuthStateRecord>();
  connections = new Map<string, IntegrationConnection>();
  tokens = new Map<string, IntegrationTokenRecord>();
  webhookEvents = new Map<string, WebhookEventRecord>();

  async createOrganization(name: string): Promise<string> {
    const id = randomUUID();
    this.organizations.set(id, name);
    return id;
  }

  async createOAuthState(input: CreateOAuthStateInput): Promise<OAuthStateRecord> {
    const record: OAuthStateRecord = {
      id: randomUUID(),
      organizationId: input.organizationId,
      provider: input.provider,
      stateHash: input.stateHash,
      expiresAt: input.expiresAt,
      usedAt: null,
      createdAt: new Date()
    };
    this.oauthStates.set(input.stateHash, record);
    return record;
  }

  async findOAuthState(provider: Provider, stateHash: string): Promise<OAuthStateRecord | null> {
    const record = this.oauthStates.get(stateHash);
    return record?.provider === provider ? record : null;
  }

  async markOAuthStateUsed(id: string): Promise<void> {
    for (const record of this.oauthStates.values()) {
      if (record.id === id) {
        record.usedAt = new Date();
      }
    }
  }

  async upsertConnectionWithTokens(input: UpsertConnectionInput): Promise<IntegrationConnection> {
    const existing = [...this.connections.values()].find(
      (connection) =>
        connection.organizationId === input.organizationId &&
        connection.provider === input.provider &&
        connection.providerAccountId === input.providerAccountId
    );
    const now = new Date();
    const connection: IntegrationConnection = existing ?? {
      id: randomUUID(),
      organizationId: input.organizationId,
      provider: input.provider,
      providerAccountId: input.providerAccountId,
      status: "active",
      scopes: input.scopes,
      tokenExpiresAt: input.tokenExpiresAt,
      createdAt: now,
      updatedAt: now,
      lastSyncAt: null,
      lastError: null
    };

    connection.status = "active";
    connection.scopes = input.scopes;
    connection.tokenExpiresAt = input.tokenExpiresAt;
    connection.updatedAt = now;
    connection.lastError = null;
    this.connections.set(connection.id, connection);
    await this.updateTokens(connection.id, input.token, input.tokenExpiresAt);
    return connection;
  }

  async getConnectionForOrganization(organizationId: string, connectionId: string): Promise<IntegrationConnection | null> {
    const connection = this.connections.get(connectionId);
    return connection?.organizationId === organizationId ? connection : null;
  }

  async getTokenForConnection(connectionId: string): Promise<IntegrationTokenRecord | null> {
    return this.tokens.get(connectionId) ?? null;
  }

  async updateTokens(connectionId: string, token: TokenInput, tokenExpiresAt: Date): Promise<void> {
    this.tokens.set(connectionId, {
      connectionId,
      encryptedAccessToken: token.encryptedAccessToken,
      encryptedRefreshToken: token.encryptedRefreshToken,
      accessTokenIv: token.accessTokenIv,
      refreshTokenIv: token.refreshTokenIv,
      accessTokenTag: token.accessTokenTag,
      refreshTokenTag: token.refreshTokenTag,
      updatedAt: new Date()
    });

    const connection = this.connections.get(connectionId);
    if (connection) {
      connection.tokenExpiresAt = tokenExpiresAt;
      connection.status = "active";
      connection.lastError = null;
    }
  }

  async markConnectionNeedsReauth(connectionId: string, error: string): Promise<void> {
    const connection = this.connections.get(connectionId);
    if (connection) {
      connection.status = "needs_reauth";
      connection.lastError = error;
    }
  }

  async listConnectionsForOrganization(organizationId: string, provider: Provider): Promise<IntegrationConnection[]> {
    return [...this.connections.values()].filter(
      (connection) => connection.organizationId === organizationId && connection.provider === provider
    );
  }

  async storeWebhookEvent(input: StoreWebhookInput): Promise<StoredWebhookEvent> {
    const key = `${input.provider}:${input.providerEventId}`;
    const existing = this.webhookEvents.get(key);
    if (existing) {
      return { event: existing, inserted: false };
    }

    const event: WebhookEventRecord = {
      id: randomUUID(),
      organizationId: input.organizationId,
      provider: input.provider,
      providerEventId: input.providerEventId,
      eventType: input.eventType,
      payload: input.payload,
      status: "pending",
      attemptCount: 0,
      lastError: null,
      receivedAt: new Date(),
      processedAt: null,
      nextRetryAt: null
    };
    this.webhookEvents.set(key, event);
    return { event, inserted: true };
  }

  async claimNextWebhookEvent(now: Date): Promise<WebhookEventRecord | null> {
    const event = [...this.webhookEvents.values()].find(
      (candidate) =>
        (candidate.status === "pending" || candidate.status === "failed") &&
        (!candidate.nextRetryAt || candidate.nextRetryAt <= now)
    );

    if (!event) {
      return null;
    }

    event.status = "processing";
    event.attemptCount += 1;
    event.lastError = null;
    return event;
  }

  async markWebhookProcessed(eventId: string): Promise<void> {
    for (const event of this.webhookEvents.values()) {
      if (event.id === eventId) {
        event.status = "processed";
        event.processedAt = new Date();
        event.nextRetryAt = null;
        event.lastError = null;
      }
    }
  }

  async markWebhookFailed(eventId: string, error: string, nextRetryAt: Date): Promise<void> {
    for (const event of this.webhookEvents.values()) {
      if (event.id === eventId) {
        event.status = "failed";
        event.lastError = error;
        event.nextRetryAt = nextRetryAt;
      }
    }
  }
}
