import { randomBytes } from "node:crypto";

export interface AppConfig {
  nodeEnv: string;
  port: number;
  databaseUrl: string;
  appBaseUrl: string;
  tokenEncryptionKey: Buffer;
  exampleCrm: {
    apiBaseUrl: string;
    authorizeUrl: string;
    tokenUrl: string;
    clientId: string;
    clientSecret: string;
    redirectUri: string;
    webhookSecret: string;
  };
}

function required(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }

  return value;
}

function loadEncryptionKey(): Buffer {
  const configured = process.env.TOKEN_ENCRYPTION_KEY_BASE64;

  if (!configured && process.env.NODE_ENV === "test") {
    return randomBytes(32);
  }

  const decoded = Buffer.from(required("TOKEN_ENCRYPTION_KEY_BASE64"), "base64");
  if (decoded.length !== 32) {
    throw new Error("TOKEN_ENCRYPTION_KEY_BASE64 must decode to exactly 32 bytes");
  }

  return decoded;
}

export function loadConfig(): AppConfig {
  return {
    nodeEnv: process.env.NODE_ENV ?? "development",
    port: Number.parseInt(process.env.PORT ?? "3000", 10),
    databaseUrl: required("DATABASE_URL", "postgres://integration_demo:integration_demo@localhost:5432/integration_demo"),
    appBaseUrl: required("APP_BASE_URL", "https://app.example.com"),
    tokenEncryptionKey: loadEncryptionKey(),
    exampleCrm: {
      apiBaseUrl: required("EXAMPLE_CRM_API_BASE_URL", "https://api.example-crm.com"),
      authorizeUrl: required("EXAMPLE_CRM_AUTHORIZE_URL", "https://auth.example-crm.com/oauth/authorize"),
      tokenUrl: required("EXAMPLE_CRM_TOKEN_URL", "https://auth.example-crm.com/oauth/token"),
      clientId: required("EXAMPLE_CRM_CLIENT_ID", "replace-with-example-client-id"),
      clientSecret: required("EXAMPLE_CRM_OAUTH_SECRET", "replace-with-example-oauth-secret"),
      redirectUri: required("EXAMPLE_CRM_REDIRECT_URI", "https://app.example.com/api/integrations/example-crm/callback"),
      webhookSecret: required("EXAMPLE_CRM_WEBHOOK_SECRET", "example-webhook-secret")
    }
  };
}
