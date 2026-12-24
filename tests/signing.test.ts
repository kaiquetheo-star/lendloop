import { createHmac } from "node:crypto";
import { describe, expect, test } from "vitest";
import { MAX_SKEW_MS, sign, verify } from "../convex/lib/signing";

describe("signing", () => {
  const now = 1_700_000_000_000;

  test("matches Node's HMAC, which n8n uses", async () => {
    expect(await sign("s", "message")).toBe(createHmac("sha256", "s").update("message").digest("hex"));
  });

  test("rejects tampering, wrong secret and replays", async () => {
    const signature = await sign("s", "body");
    expect(await verify("s", "body", signature, String(now), now)).toBe(true);
    expect(await verify("s", "body!", signature, String(now), now)).toBe(false);
    expect(await verify("x", "body", signature, String(now), now)).toBe(false);
    expect(await verify("s", "body", signature, String(now), now + MAX_SKEW_MS + 1)).toBe(false);
    expect(await verify("s", "body", signature, "nope", now)).toBe(false);
  });
});
