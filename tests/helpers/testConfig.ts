import type { AppConfig } from "../../src/config.js";

export function testConfig(): AppConfig {
  return {
    nodeEnv: "test",
    port: 0,
    databaseUrl: "postgres://integration_demo:integration_demo@localhost:5432/integration_demo",
    appBaseUrl: "https://app.example.com",
    tokenEncryptionKey: Buffer.from("0123456789abcdef0123456789abcdef"),
    exampleCrm: {
      apiBaseUrl: "https://api.example-crm.com",
      authorizeUrl: "https://auth.example-crm.com/oauth/authorize",
      tokenUrl: "https://auth.example-crm.com/oauth/token",
      clientId: "replace-with-example-client-id",
      clientSecret: "replace-with-example-oauth-secret",
      redirectUri: "https://app.example.com/api/integrations/example-crm/callback",
      webhookSecret: "example-webhook-secret"
    }
  };
}
