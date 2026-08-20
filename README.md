# SaaS Integration Reference

A reference implementation for building secure multi-tenant SaaS integrations with OAuth, encrypted token storage, webhook verification, idempotency, and retry-safe processing.

This repository is intentionally compact. It demonstrates integration engineering patterns that matter in customer-facing SaaS work without hiding them behind a large framework or product-specific domain model.

## Happy Path Walkthrough

```text
Connect CRM
  -> OAuth callback
  -> encrypted token storage
  -> authenticated API call
  -> signed webhook
  -> idempotent processing
```

An organization starts the ExampleCRM connection flow, the callback validates tenant-bound OAuth state, tokens are encrypted before storage, API calls use refreshed credentials, and signed webhooks are persisted once before retry-safe processing.

## Why This Matters In Real SaaS Systems

- OAuth tokens are long-lived credentials and must be treated as secrets.
- Webhooks are at-least-once delivery and must be idempotent.
- Tenant context must be carried through every integration boundary.

## What This Demonstrates

- OAuth 2.0 authorization code flow with tenant-bound state.
- Organization-scoped integration connections.
- Application-layer encrypted token storage with AES-256-GCM.
- Token refresh with clean failure handling.
- A mockable external API client with timeouts and normalized errors.
- Webhook signature verification before parsing or persistence.
- Database-level webhook idempotency.
- Retry-safe webhook processing with status, attempts, and next retry timestamps.
- PostgreSQL persistence with clear ownership boundaries.
- Health and connection status endpoints that avoid sensitive data.

## Architecture

```mermaid
flowchart TD
  user[User] --> app[SaaS Application]
  app --> connect[OAuth Connect]
  connect --> provider[ExampleCRM]
  provider --> callback[OAuth Callback]
  callback --> tokens[Encrypted Token Store]
  app --> db[(PostgreSQL)]
  db --> orgs[organizations]
  db --> connections[integration_connections]
  db --> token_rows[integration_tokens]
  db --> states[oauth_states]
  db --> events[webhook_events]
  db --> jobs[sync_jobs]
  app --> api[ExampleCRM API Client]
  api --> provider
  provider --> webhook[Webhook Endpoint]
  webhook --> verify[Signature Verification]
  verify --> idempotency[Provider Event ID Uniqueness]
  idempotency --> worker[Retry-Safe Processing]
```

## Integration Lifecycle

1. An organization starts the ExampleCRM connection flow.
2. The application generates a cryptographically random OAuth state value.
3. Only the state hash is stored, bound to the organization, provider, and expiry.
4. ExampleCRM redirects back with an authorization code and state.
5. The callback validates and consumes the state before exchanging the code.
6. Access and refresh tokens are encrypted before storage.
7. The connection becomes active with non-sensitive provider account metadata.
8. API calls use decrypted credentials and refresh near-expiry tokens.
9. ExampleCRM sends signed webhooks to `/api/webhooks/example-crm`.
10. The webhook is verified, persisted idempotently, acknowledged quickly, and processed through retry-safe state transitions.

## Security Decisions

OAuth state is tenant-bound so a callback for one organization cannot be replayed into another organization's connection flow.

Token values are encrypted with AES-256-GCM before storage. The demo uses an environment-provided key; larger production systems may use KMS, envelope encryption, or a managed secret store.

Token values are never returned by connection status endpoints. APIs expose connection health, scopes, provider account ID, and expiry metadata only.

Webhook signature verification happens before parsing or persistence because the provider boundary is untrusted until the HMAC is valid.

Webhook IDs are protected with `UNIQUE(provider, provider_event_id)`, so provider retries do not process the same event twice.

The webhook handler acknowledges after verification and persistence. Processing is separated so provider retries are not caused by slow internal work.

External API failures are normalized into structured error codes such as `unauthorized`, `rate_limited`, `provider_error`, and `timeout`.

Health checks do not depend on ExampleCRM. A provider outage should not make the SaaS application appear down.

## Multi-Tenancy

The example uses `organization` as the tenant boundary. Every integration connection belongs to exactly one organization, and repository methods require an `organizationId` when reading connection state for user-facing operations.

The demo uses an `x-organization-id` header as a simple stand-in for authenticated tenant context. A production application would derive this from a session, JWT, or identity provider claim.

## Webhook Processing

Webhook ingestion performs four steps:

1. Verify the raw request body with the `x-example-crm-signature` header.
2. Parse the event and extract a stable provider event ID.
3. Insert the event with database uniqueness for idempotency.
4. Return `202 Accepted` and process through a retry-safe worker function.

Processing state lives on `webhook_events`:

- `pending`
- `processing`
- `processed`
- `failed`

Failed events keep `attempt_count`, `last_error`, and `next_retry_at`. This is intentionally smaller than a full queue system, but it shows the operational shape needed for safe retries.

## Running Locally

Install dependencies:

```bash
npm install
```

Create local environment values:

```bash
cp .env.example .env
```

Use a 32-byte base64 token encryption key:

```bash
openssl rand -base64 32
```

Start PostgreSQL and the app:

```bash
docker compose up
```

The app listens on port `3000`. Seed a sample organization after the app image is built:

```bash
docker compose run --rm app npm run seed
```

Check health:

```bash
curl http://localhost:3000/health
```

## Useful Endpoints

Start OAuth:

```text
GET /api/integrations/example-crm/connect
Header: x-organization-id: <organization-uuid>
```

OAuth callback:

```text
GET /api/integrations/example-crm/callback?code=...&state=...
```

Connection status:

```text
GET /api/integrations/example-crm/connections
Header: x-organization-id: <organization-uuid>
```

Webhook:

```text
POST /api/webhooks/example-crm
Header: x-example-crm-signature: sha256=<hmac>
```

Health:

```text
GET /health
```

## Testing

Run the suite:

```bash
npm test
```

Build and type-check:

```bash
npm run build
npm run lint
```

Validate Compose:

```bash
docker compose config
```

## Failure Modes

Expired OAuth state: the callback rejects the request and no token exchange occurs.

Authorization denial: the callback returns a controlled `authorization_denied` response.

Token exchange failure: the connection is not stored because token exchange happens before persistence.

Refresh token failure: the connection is marked `needs_reauth` to avoid repeated refresh loops.

Provider 429: the API client maps the response to `rate_limited` and preserves retry-after metadata.

Provider 5xx: the API client maps the response to `provider_error` so callers can retry or defer work.

Invalid webhook signature: the event is rejected before parsing or database writes.

Duplicate webhook: the event returns an idempotent acknowledgement and is not processed again.

Processing failure: the event is marked `failed` with a retry timestamp.

Database outage: health can fail its shallow DB check, and webhook acceptance fails before pretending work was durable.

## Production Considerations

A larger implementation might add KMS, managed queues, dead-letter queues, distributed locks, dedicated workers, rate-limit coordination, structured tracing, centralized secrets, audit logs, row-level security, provider-specific webhook replay handling, secret rotation, and multi-region processing.

This reference keeps the architecture intentionally small so the core integration mechanics remain easy to inspect.

## Background

This repository is a sanitized reference implementation derived from integration patterns I have used while operating production SaaS systems. It contains no proprietary application code, production credentials, customer information, or private infrastructure identifiers.
