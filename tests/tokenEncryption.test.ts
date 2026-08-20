import { describe, expect, it } from "vitest";
import { decryptToken, encryptToken } from "../src/crypto/tokenEncryption.js";

describe("token encryption", () => {
  const key = Buffer.from("0123456789abcdef0123456789abcdef");

  it("round-trips token values with AES-256-GCM", () => {
    const encrypted = encryptToken("access-token-value", key);

    expect(encrypted.ciphertext).not.toContain("access-token-value");
    expect(decryptToken(encrypted, key)).toBe("access-token-value");
  });

  it("fails with the wrong key", () => {
    const encrypted = encryptToken("refresh-token-value", key);
    const wrongKey = Buffer.from("abcdef0123456789abcdef0123456789");

    expect(() => decryptToken(encrypted, wrongKey)).toThrow();
  });

  it("rejects malformed ciphertext", () => {
    expect(() =>
      decryptToken(
        {
          ciphertext: "",
          iv: Buffer.alloc(12).toString("base64"),
          tag: Buffer.alloc(16).toString("base64")
        },
        key
      )
    ).toThrow("Malformed encrypted token");
  });
});
