export interface OAuthTokenResponse {
  accessToken: string;
  refreshToken: string;
  expiresInSeconds: number;
  scopes: string[];
  providerAccountId: string;
}

export interface ExampleCrmOAuthConfig {
  authorizeUrl: string;
  tokenUrl: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

export class ExampleCrmOAuthError extends Error {
  constructor(
    message: string,
    public readonly statusCode?: number
  ) {
    super(message);
  }
}

export type FetchLike = typeof fetch;

export class ExampleCrmOAuthClient {
  constructor(
    private readonly config: ExampleCrmOAuthConfig,
    private readonly httpFetch: FetchLike = fetch
  ) {}

  buildAuthorizationUrl(state: string): string {
    const url = new URL(this.config.authorizeUrl);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("client_id", this.config.clientId);
    url.searchParams.set("redirect_uri", this.config.redirectUri);
    url.searchParams.set("scope", "contacts:read contacts:write webhooks:read");
    url.searchParams.set("state", state);
    return url.toString();
  }

  async exchangeCodeForTokens(code: string): Promise<OAuthTokenResponse> {
    return this.requestToken({
      grant_type: "authorization_code",
      code,
      redirect_uri: this.config.redirectUri
    });
  }

  async refreshAccessToken(refreshToken: string): Promise<OAuthTokenResponse> {
    return this.requestToken({
      grant_type: "refresh_token",
      refresh_token: refreshToken
    });
  }

  private async requestToken(params: Record<string, string>): Promise<OAuthTokenResponse> {
    const body = new URLSearchParams({
      client_id: this.config.clientId,
      client_secret: this.config.clientSecret,
      ...params
    });

    const response = await this.httpFetch(this.config.tokenUrl, {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        accept: "application/json"
      },
      body
    });

    if (!response.ok) {
      throw new ExampleCrmOAuthError("ExampleCRM token request failed", response.status);
    }

    return parseTokenResponse(await response.json());
  }
}

export function parseTokenResponse(body: unknown): OAuthTokenResponse {
  if (!body || typeof body !== "object") {
    throw new ExampleCrmOAuthError("ExampleCRM token response was not an object");
  }

  const value = body as Record<string, unknown>;
  if (
    typeof value.access_token !== "string" ||
    typeof value.refresh_token !== "string" ||
    typeof value.expires_in !== "number" ||
    typeof value.provider_account_id !== "string"
  ) {
    throw new ExampleCrmOAuthError("ExampleCRM token response was missing required fields");
  }

  return {
    accessToken: value.access_token,
    refreshToken: value.refresh_token,
    expiresInSeconds: value.expires_in,
    scopes: typeof value.scope === "string" ? value.scope.split(/\s+/).filter(Boolean) : [],
    providerAccountId: value.provider_account_id
  };
}
