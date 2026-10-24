// Regression check for native Auth submissions that previously never completed.
// Uses only invalid inputs: no account, email delivery or external mutation.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { createServer } from "node:net";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { encodeReply } = require("next/dist/compiled/react-server-dom-webpack/client.node");
const reservation = createServer();
await new Promise((resolve) => reservation.listen(0, "127.0.0.1", resolve));
const port = reservation.address().port;
await new Promise((resolve) => reservation.close(resolve));
const origin = `http://127.0.0.1:${port}`;
const server = spawn(process.execPath, [".next/standalone/server.js"], {
  env: { ...process.env, HOSTNAME: "127.0.0.1", PORT: String(port) },
  stdio: "ignore",
});
const exit = new Promise((resolve) => server.once("exit", resolve));
const request = (path, init) => fetch(origin + path, {
  ...init,
  redirect: "manual",
  signal: AbortSignal.timeout(5_000),
});
const decode = (value) => value.replace(/&quot;|&#x27;|&amp;|&lt;|&gt;/g, (entity) => ({
  "&quot;": '"', "&#x27;": "'", "&amp;": "&", "&lt;": "<", "&gt;": ">",
})[entity]);
let passed = 0;

try {
  let ready = false;
  for (let attempt = 0; attempt < 40; attempt++) {
    try {
      ready = (await request("/api/health")).ok;
      if (ready) break;
    } catch { /* Process may still be starting. */ }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.ok(ready, "Production standalone server must start");
  const manifest = JSON.parse(await readFile(".next/server/server-reference-manifest.json", "utf8"));
  const actionId = Object.entries(manifest.node).find(([, value]) => value.exportedName === "authenticate")?.[0];
  assert.ok(actionId, "Auth Server Action must be present in this build");
  const cases = [
    { path: "/entrar", mode: "login", fields: { email: "invalid-email", password: "short" }, code: "email" },
    { path: "/registar", mode: "register", fields: { email: "invalid-email", password: "short", name: "" }, code: "email" },
    { path: "/recuperar", mode: "reset", fields: { email: "invalid-email" }, code: "email" },
    { path: "/conta/password", mode: "password", fields: { password: "short" }, code: "password" },
    { path: "/entrar", mode: "login", fields: { email: "qa@example.invalid", password: "short" }, code: "password" },
    { path: "/registar", mode: "register", fields: { email: "qa@example.invalid", password: "invalid-input-only", name: "" }, code: "name" },
  ];

  for (const test of cases) {
    const page = await (await request(test.path)).text();
    const configured = !page.includes("A ligação à conta estará disponível em breve.");
    const expected = `${test.path}?estado=${configured ? test.code : "configuration"}`;
    for (const transport of ["native", "enhanced"]) {
      const form = new FormData();
      if (transport === "native") {
        for (const [input] of page.matchAll(/<input\b[^>]*>/g)) {
          const attributes = Object.fromEntries([...input.matchAll(/([\w:$-]+)="([^"]*)"/g)].map(([, key, value]) => [key, decode(value)]));
          if (attributes.type === "hidden" && attributes.name?.startsWith("$ACTION_")) {
            form.append(attributes.name, attributes.value ?? "");
          }
        }
        assert.ok([...form.keys()].some((key) => key.startsWith("$ACTION_REF_")), "Native form must carry its actual action reference");
      }
      for (const [key, value] of Object.entries(test.fields)) form.set(key, value);
      const response = await request(test.path, {
        method: "POST",
        body: transport === "native" ? form : await encodeReply([test.mode, form]),
        headers: { Origin: origin, ...(transport === "enhanced" ? { "Next-Action": actionId, Accept: "text/x-component" } : {}) },
      });
      assert.ok(transport === "native" ? response.status === 303 : [200, 303].includes(response.status), `${transport} ${test.path} must finish with a redirect response`);
      const destination = transport === "native" ? response.headers.get("location") : response.headers.get("x-action-redirect")?.split(";")[0];
      assert.equal(destination, expected, `${transport} must use a fixed internal feedback destination`);
      await response.text();
      const result = await request(destination);
      assert.equal(result.status, 200);
      assert.match(await result.text(), /role="alert"/, "Validation error must be present in the server-rendered HTML");
      passed++;
    }
  }
  for (const code of ["unknown", "constructor", "__proto__"]) {
    const response = await request(`/entrar?estado=${code}`);
    assert.equal(response.status, 200);
    assert.doesNotMatch(await response.text(), /role="(?:alert|status)"/, "Unknown feedback codes must not become messages");
    passed++;
  }
  console.log(`Auth HTTP: ${passed} checks passed (native + enhanced, no external mutations).`);
} finally {
  server.kill("SIGTERM");
  const timer = setTimeout(() => server.kill("SIGKILL"), 3_000);
  await exit;
  clearTimeout(timer);
}
