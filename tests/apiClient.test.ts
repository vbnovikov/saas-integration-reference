import { describe, expect, it } from "vitest";
import { ExampleCrmApiError, ExampleCrmClient } from "../src/integrations/exampleCrm/client.js";
import type { FetchLike } from "../src/integrations/exampleCrm/oauth.js";

function jsonResponse(body: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(body), {
    headers: { "content-type": "application/json", ...(init.headers ?? {}) },
    ...init
  });
}

describe("ExampleCRM API client", () => {
  it("returns successful JSON responses", async () => {
    const client = new ExampleCrmClient(
      "https://api.example-crm.com",
      (async () => jsonResponse({ id: "user_123" })) as FetchLike
    );

    await expect(client.getMe("token")).resolves.toEqual({ id: "user_123" });
  });

  it("maps 401 responses", async () => {
    const client = new ExampleCrmClient(
      "https://api.example-crm.com",
      (async () => jsonResponse({ error: "unauthorized" }, { status: 401 })) as FetchLike
    );

    await expect(client.getContacts("token")).rejects.toMatchObject({
      code: "unauthorized" satisfies ExampleCrmApiError["code"],
      statusCode: 401
    });
  });

  it("maps 429 responses with retry-after", async () => {
    const client = new ExampleCrmClient(
      "https://api.example-crm.com",
      (async () =>
        jsonResponse(
          { error: "rate_limited" },
          {
            status: 429,
            headers: { "retry-after": "30" }
          }
        )) as FetchLike
    );

    await expect(client.getContacts("token")).rejects.toMatchObject({
      code: "rate_limited" satisfies ExampleCrmApiError["code"],
      retryAfterSeconds: 30
    });
  });

  it("maps 500 responses as transient provider errors", async () => {
    const client = new ExampleCrmClient(
      "https://api.example-crm.com",
      (async () => jsonResponse({ error: "server_error" }, { status: 500 })) as FetchLike
    );

    await expect(client.createContact("token", { name: "Example Contact" })).rejects.toMatchObject({
      code: "provider_error" satisfies ExampleCrmApiError["code"],
      statusCode: 500
    });
  });

  it("maps timeouts", async () => {
    const slowFetch = ((_input: unknown, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          const error = new Error("aborted");
          error.name = "AbortError";
          reject(error);
        });
      })) as FetchLike;
    const client = new ExampleCrmClient("https://api.example-crm.com", slowFetch, 1);

    await expect(client.getMe("token")).rejects.toMatchObject({
      code: "timeout" satisfies ExampleCrmApiError["code"]
    });
  });
});
