import assert from "node:assert/strict";
import test from "node:test";
import { validateMeasurement } from "../scripts/performance-validation.mjs";

function report(resources) {
  return {
    requestedUrl: "https://orbi.example/app",
    audits: {
      "network-requests": {details: {items: resources}},
      "render-blocking-insight": {details: {items: resources.map(item => ({url: item.url, totalBytes: 123000}))}},
    },
  };
}
const script = pathname => ({url: "https://orbi.example" + pathname, resourceType: "Script", statusCode: 200});

test("quarantines an opaque blocking script without exposing its identifier", () => {
  const result = validateMeasurement(report([script("/" + "opaque".repeat(70))]));
  assert.equal(result.valid, false);
  assert.equal(result.unexpectedBlockingScripts.length, 1);
  assert.equal(result.unexpectedBlockingScripts[0].path, "[opaque path]");
});
test("accepts framework and edge scripts, including cache-busted chunk URLs", () => {
  assert.equal(validateMeasurement(report([
    script("/_next/static/chunks/app.js?v=2"),
    script("/cdn-cgi/challenge-platform/scripts/jsd/main.js"),
  ])).valid, true);
});
test("does not quarantine a real render-blocking stylesheet", () => {
  assert.equal(validateMeasurement(report([
    {url: "https://orbi.example/site.css", resourceType: "Stylesheet", statusCode: 200},
  ])).valid, true);
});
test("rejects missing critical assets and failed Lighthouse runs", () => {
  assert.equal(validateMeasurement(report([{...script("/_next/a.js"), statusCode: 404}])).valid, false);
  assert.equal(validateMeasurement({...report([]), runtimeError: {code: "NO_FCP"}}).valid, false);
});
