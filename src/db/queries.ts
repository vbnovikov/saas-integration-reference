import type { Pool, PoolClient } from "pg";
import type {
  ConnectionStatus,
  IntegrationConnection,
  IntegrationTokenRecord,
  OAuthStateRecord,
  Provider,
  StoredWebhookEvent,
  WebhookEventRecord,
  WebhookEventStatus
} from "../types.js";

type Queryable = Pool | PoolClient;

interface ConnectionRow {
  id: string;
  organization_id: string;
  provider: Provider;
  provider_account_id: string;
  status: ConnectionStatus;
  scopes: string[];
  token_expires_at: Date;
  created_at: Date;
  updated_at: Date;
  last_sync_at: Date | null;
  last_error: string | null;
}

interface TokenRow {
  connection_id: string;
  encrypted_access_token: string;
  encrypted_refresh_token: string;
  access_token_iv: string;
  refresh_token_iv: string;
  access_token_tag: string;
  refresh_token_tag: string;
  updated_at: Date;
}

interface OAuthStateRow {
  id: string;
  organization_id: string;
  provider: Provider;
  state_hash: string;
  expires_at: Date;
  used_at: Date | null;
  created_at: Date;
}

interface WebhookEventRow {
  id: string;
  organization_id: string;
  provider: Provider;
  provider_event_id: string;
  event_type: string;
  payload: unknown;
  status: WebhookEventStatus;
  attempt_count: number;
  last_error: string | null;
  received_at: Date;
  processed_at: Date | null;
  next_retry_at: Date | null;
}

export interface TokenInput {
  encryptedAccessToken: string;
  encryptedRefreshToken: string;
  accessTokenIv: string;
  refreshTokenIv: string;
  accessTokenTag: string;
  refreshTokenTag: string;
}

export interface UpsertConnectionInput {
  organizationId: string;
  provider: Provider;
  providerAccountId: string;
  scopes: string[];
  tokenExpiresAt: Date;
  token: TokenInput;
}

export interface CreateOAuthStateInput {
  organizationId: string;
  provider: Provider;
  stateHash: string;
  expiresAt: Date;
}

export interface StoreWebhookInput {
  organizationId: string;
  provider: Provider;
  providerEventId: string;
  eventType: string;
  payload: unknown;
}

export interface IntegrationRepository {
  createOrganization(name: string): Promise<string>;
  createOAuthState(input: CreateOAuthStateInput): Promise<OAuthStateRecord>;
  findOAuthState(provider: Provider, stateHash: string): Promise<OAuthStateRecord | null>;
  markOAuthStateUsed(id: string): Promise<void>;
  upsertConnectionWithTokens(input: UpsertConnectionInput): Promise<IntegrationConnection>;
  getConnectionForOrganization(organizationId: string, connectionId: string): Promise<IntegrationConnection | null>;
  getTokenForConnection(connectionId: string): Promise<IntegrationTokenRecord | null>;
  updateTokens(connectionId: string, token: TokenInput, tokenExpiresAt: Date): Promise<void>;
  markConnectionNeedsReauth(connectionId: string, error: string): Promise<void>;
  listConnectionsForOrganization(organizationId: string, provider: Provider): Promise<IntegrationConnection[]>;
  storeWebhookEvent(input: StoreWebhookInput): Promise<StoredWebhookEvent>;
  claimNextWebhookEvent(now: Date): Promise<WebhookEventRecord | null>;
  markWebhookProcessed(eventId: string): Promise<void>;
  markWebhookFailed(eventId: string, error: string, nextRetryAt: Date): Promise<void>;
}

function mapConnection(row: ConnectionRow): IntegrationConnection {
  return {
    id: row.id,
    organizationId: row.organization_id,
    provider: row.provider,
    providerAccountId: row.provider_account_id,
    status: row.status,
    scopes: row.scopes,
    tokenExpiresAt: row.token_expires_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lastSyncAt: row.last_sync_at,
    lastError: row.last_error
  };
}

function mapToken(row: TokenRow): IntegrationTokenRecord {
  return {
    connectionId: row.connection_id,
    encryptedAccessToken: row.encrypted_access_token,
    encryptedRefreshToken: row.encrypted_refresh_token,
    accessTokenIv: row.access_token_iv,
    refreshTokenIv: row.refresh_token_iv,
    accessTokenTag: row.access_token_tag,
    refreshTokenTag: row.refresh_token_tag,
    updatedAt: row.updated_at
  };
}

function mapOAuthState(row: OAuthStateRow): OAuthStateRecord {
  return {
    id: row.id,
    organizationId: row.organization_id,
    provider: row.provider,
    stateHash: row.state_hash,
    expiresAt: row.expires_at,
    usedAt: row.used_at,
    createdAt: row.created_at
  };
}

function mapWebhookEvent(row: WebhookEventRow): WebhookEventRecord {
  return {
    id: row.id,
    organizationId: row.organization_id,
    provider: row.provider,
    providerEventId: row.provider_event_id,
    eventType: row.event_type,
    payload: row.payload,
    status: row.status,
    attemptCount: row.attempt_count,
    lastError: row.last_error,
    receivedAt: row.received_at,
    processedAt: row.processed_at,
    nextRetryAt: row.next_retry_at
  };
}

export class PostgresIntegrationRepository implements IntegrationRepository {
  constructor(private readonly pool: Pool) {}

  async createOrganization(name: string): Promise<string> {
    const result = await this.pool.query<{ id: string }>(
      "INSERT INTO organizations (name) VALUES ($1) RETURNING id",
      [name]
    );

    return result.rows[0].id;
  }

  async createOAuthState(input: CreateOAuthStateInput): Promise<OAuthStateRecord> {
    const result = await this.pool.query<OAuthStateRow>(
      `INSERT INTO oauth_states (organization_id, provider, state_hash, expires_at)
       VALUES ($1, $2, $3, $4)
       RETURNING *`,
      [input.organizationId, input.provider, input.stateHash, input.expiresAt]
    );

    return mapOAuthState(result.rows[0]);
  }

  async findOAuthState(provider: Provider, stateHash: string): Promise<OAuthStateRecord | null> {
    const result = await this.pool.query<OAuthStateRow>(
      "SELECT * FROM oauth_states WHERE provider = $1 AND state_hash = $2",
      [provider, stateHash]
    );

    return result.rows[0] ? mapOAuthState(result.rows[0]) : null;
  }

  async markOAuthStateUsed(id: string): Promise<void> {
    await this.pool.query("UPDATE oauth_states SET used_at = now() WHERE id = $1", [id]);
  }

  async upsertConnectionWithTokens(input: UpsertConnectionInput): Promise<IntegrationConnection> {
    const client = await this.pool.connect();

    try {
      await client.query("BEGIN");
      const connection = await upsertConnection(client, input);
      await upsertTokens(client, connection.id, input.token);
      await client.query("COMMIT");
      return connection;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async getConnectionForOrganization(organizationId: string, connectionId: string): Promise<IntegrationConnection | null> {
    const result = await this.pool.query<ConnectionRow>(
      "SELECT * FROM integration_connections WHERE organization_id = $1 AND id = $2",
      [organizationId, connectionId]
    );

    return result.rows[0] ? mapConnection(result.rows[0]) : null;
  }

  async getTokenForConnection(connectionId: string): Promise<IntegrationTokenRecord | null> {
    const result = await this.pool.query<TokenRow>("SELECT * FROM integration_tokens WHERE connection_id = $1", [
      connectionId
    ]);

    return result.rows[0] ? mapToken(result.rows[0]) : null;
  }

  async updateTokens(connectionId: string, token: TokenInput, tokenExpiresAt: Date): Promise<void> {
    const client = await this.pool.connect();

    try {
      await client.query("BEGIN");
      await upsertTokens(client, connectionId, token);
      await client.query(
        `UPDATE integration_connections
         SET token_expires_at = $2, updated_at = now(), status = 'active', last_error = NULL
         WHERE id = $1`,
        [connectionId, tokenExpiresAt]
      );
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  async markConnectionNeedsReauth(connectionId: string, error: string): Promise<void> {
    await this.pool.query(
      `UPDATE integration_connections
       SET status = 'needs_reauth', last_error = $2, updated_at = now()
       WHERE id = $1`,
      [connectionId, error]
    );
  }

  async listConnectionsForOrganization(organizationId: string, provider: Provider): Promise<IntegrationConnection[]> {
    const result = await this.pool.query<ConnectionRow>(
      `SELECT * FROM integration_connections
       WHERE organization_id = $1 AND provider = $2
       ORDER BY created_at DESC`,
      [organizationId, provider]
    );

    return result.rows.map(mapConnection);
  }

  async storeWebhookEvent(input: StoreWebhookInput): Promise<StoredWebhookEvent> {
    const result = await this.pool.query<WebhookEventRow>(
      `INSERT INTO webhook_events (organization_id, provider, provider_event_id, event_type, payload, status)
       VALUES ($1, $2, $3, $4, $5, 'pending')
       ON CONFLICT (provider, provider_event_id) DO NOTHING
       RETURNING *`,
      [input.organizationId, input.provider, input.providerEventId, input.eventType, JSON.stringify(input.payload)]
    );

    if (result.rows[0]) {
      return { event: mapWebhookEvent(result.rows[0]), inserted: true };
    }

    const existing = await this.pool.query<WebhookEventRow>(
      "SELECT * FROM webhook_events WHERE provider = $1 AND provider_event_id = $2",
      [input.provider, input.providerEventId]
    );

    return { event: mapWebhookEvent(existing.rows[0]), inserted: false };
  }

  async claimNextWebhookEvent(now: Date): Promise<WebhookEventRecord | null> {
    const result = await this.pool.query<WebhookEventRow>(
      `UPDATE webhook_events
       SET status = 'processing', attempt_count = attempt_count + 1, last_error = NULL
       WHERE id = (
         SELECT id FROM webhook_events
         WHERE status IN ('pending', 'failed')
           AND (next_retry_at IS NULL OR next_retry_at <= $1)
         ORDER BY received_at ASC
         FOR UPDATE SKIP LOCKED
         LIMIT 1
       )
       RETURNING *`,
      [now]
    );

    return result.rows[0] ? mapWebhookEvent(result.rows[0]) : null;
  }

  async markWebhookProcessed(eventId: string): Promise<void> {
    await this.pool.query(
      `UPDATE webhook_events
       SET status = 'processed', processed_at = now(), next_retry_at = NULL, last_error = NULL
       WHERE id = $1`,
      [eventId]
    );
  }

  async markWebhookFailed(eventId: string, error: string, nextRetryAt: Date): Promise<void> {
    await this.pool.query(
      `UPDATE webhook_events
       SET status = 'failed', last_error = $2, next_retry_at = $3
       WHERE id = $1`,
      [eventId, error, nextRetryAt]
    );
  }
}

async function upsertConnection(client: Queryable, input: UpsertConnectionInput): Promise<IntegrationConnection> {
  const result = await client.query<ConnectionRow>(
    `INSERT INTO integration_connections (
       organization_id, provider, provider_account_id, status, scopes, token_expires_at
     )
     VALUES ($1, $2, $3, 'active', $4, $5)
     ON CONFLICT (organization_id, provider, provider_account_id)
     DO UPDATE SET
       status = 'active',
       scopes = EXCLUDED.scopes,
       token_expires_at = EXCLUDED.token_expires_at,
       last_error = NULL,
       updated_at = now()
     RETURNING *`,
    [input.organizationId, input.provider, input.providerAccountId, input.scopes, input.tokenExpiresAt]
  );

  return mapConnection(result.rows[0]);
}

async function upsertTokens(client: Queryable, connectionId: string, token: TokenInput): Promise<void> {
  await client.query(
    `INSERT INTO integration_tokens (
       connection_id,
       encrypted_access_token,
       encrypted_refresh_token,
       access_token_iv,
       refresh_token_iv,
       access_token_tag,
       refresh_token_tag
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (connection_id)
     DO UPDATE SET
       encrypted_access_token = EXCLUDED.encrypted_access_token,
       encrypted_refresh_token = EXCLUDED.encrypted_refresh_token,
       access_token_iv = EXCLUDED.access_token_iv,
       refresh_token_iv = EXCLUDED.refresh_token_iv,
       access_token_tag = EXCLUDED.access_token_tag,
       refresh_token_tag = EXCLUDED.refresh_token_tag,
       updated_at = now()`,
    [
      connectionId,
      token.encryptedAccessToken,
      token.encryptedRefreshToken,
      token.accessTokenIv,
      token.refreshTokenIv,
      token.accessTokenTag,
      token.refreshTokenTag
    ]
  );
}
