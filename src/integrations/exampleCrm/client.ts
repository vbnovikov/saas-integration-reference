import type { FetchLike } from "./oauth.js";

export type ExampleCrmErrorCode = "unauthorized" | "rate_limited" | "provider_error" | "timeout" | "bad_response";

export class ExampleCrmApiError extends Error {
  constructor(
    message: string,
    public readonly code: ExampleCrmErrorCode,
    public readonly statusCode?: number,
    public readonly retryAfterSeconds?: number
  ) {
    super(message);
  }
}

export interface ExampleCrmContact {
  id?: string;
  name: string;
  email?: string;
}

export class ExampleCrmClient {
  constructor(
    private readonly apiBaseUrl: string,
    private readonly httpFetch: FetchLike = fetch,
    private readonly timeoutMs = 5000
  ) {}

  getMe(accessToken: string): Promise<unknown> {
    return this.request("/me", { accessToken });
  }

  getContacts(accessToken: string): Promise<unknown> {
    return this.request("/contacts", { accessToken });
  }

  createContact(accessToken: string, contact: ExampleCrmContact): Promise<unknown> {
    return this.request("/contacts", {
      method: "POST",
      accessToken,
      body: contact
    });
  }

  private async request(
    path: string,
    options: { accessToken: string; method?: string; body?: unknown }
  ): Promise<unknown> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await this.httpFetch(new URL(path, this.apiBaseUrl), {
        method: options.method ?? "GET",
        headers: {
          authorization: `Bearer ${options.accessToken}`,
          accept: "application/json",
          ...(options.body ? { "content-type": "application/json" } : {})
        },
        body: options.body ? JSON.stringify(options.body) : undefined,
        signal: controller.signal
      });

      if (response.status === 401) {
        throw new ExampleCrmApiError("ExampleCRM rejected the access token", "unauthorized", response.status);
      }

      if (response.status === 429) {
        throw new ExampleCrmApiError(
          "ExampleCRM rate limit exceeded",
          "rate_limited",
          response.status,
          Number.parseInt(response.headers.get("retry-after") ?? "60", 10)
        );
      }

      if (response.status >= 500) {
        throw new ExampleCrmApiError("ExampleCRM returned a transient server error", "provider_error", response.status);
      }

      if (!response.ok) {
        throw new ExampleCrmApiError("ExampleCRM returned an unexpected error", "bad_response", response.status);
      }

      return response.json();
    } catch (error) {
      if (error instanceof ExampleCrmApiError) {
        throw error;
      }

      if (error instanceof Error && error.name === "AbortError") {
        throw new ExampleCrmApiError("ExampleCRM request timed out", "timeout");
      }

      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }
}
