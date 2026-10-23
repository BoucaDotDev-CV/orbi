import test from "node:test";
import assert from "node:assert/strict";
import { resolveAppOrigin } from "../src/lib/app-url.ts";

test("production auth links use the chosen domain independently of proxy headers", () => {
  assert.equal(resolveAppOrigin(undefined, true), "https://orbi.phire.fyi");
  assert.equal(
    new URL(
      "/auth/callback?next=/conta/password",
      resolveAppOrigin(undefined, true),
    ).href,
    "https://orbi.phire.fyi/auth/callback?next=/conta/password",
  );
  assert.equal(
    resolveAppOrigin("https://staging.example.com/", true),
    "https://staging.example.com",
  );
});

test("invalid or credential-bearing origins cannot become auth redirect destinations", () => {
  for (const value of [
    "javascript:alert(1)",
    "http://example.com",
    "https://name:password@example.com",
    "https://example.com/path",
    "https://example.com?next=elsewhere",
    "https://example.com#fragment",
    "//example.com",
    "",
  ]) {
    assert.throws(() => resolveAppOrigin(value, true));
  }
});

test("local development keeps explicit loopback origins and ports", () => {
  assert.equal(resolveAppOrigin(undefined, false), "http://localhost:3000");
  assert.equal(
    resolveAppOrigin("http://127.0.0.1:4173", false),
    "http://127.0.0.1:4173",
  );
});
