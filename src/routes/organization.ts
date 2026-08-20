import type { FastifyRequest } from "fastify";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function getCurrentOrganizationId(request: FastifyRequest): string {
  const value = request.headers["x-organization-id"];

  if (typeof value !== "string" || !UUID_RE.test(value)) {
    throw new Error("A valid x-organization-id header is required for this reference app");
  }

  return value;
}
