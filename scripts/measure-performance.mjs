import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { validateMeasurement } from "./performance-validation.mjs";

// Audit tools stay outside the application's dependencies and production image.
const modules = path.resolve(process.env.QA_TOOLS_DIR || "tmp/audit-tools/node_modules");
const { default: lighthouse } = await import(pathToFileURL(path.join(modules, "lighthouse/core/index.js")));
const { launch } = await import(pathToFileURL(path.join(modules, "chrome-launcher/dist/index.js")));
const origin = new URL(process.env.QA_ORIGIN || "http://127.0.0.1:3100");
const tag = process.env.QA_TAG || "performance";
if (!/^[a-z0-9-]+$/i.test(tag)) throw new Error("QA_TAG must be a simple file name.");
const runs = Number(process.env.QA_RUNS || 3);
if (!Number.isInteger(runs) || runs < 1 || runs > 10) throw new Error("QA_RUNS must be 1–10.");
const method = process.env.QA_THROTTLING_METHOD || "devtools";
if (!["simulate", "devtools"].includes(method)) throw new Error("Invalid throttling method.");
const directory = path.resolve("tmp/performance", tag);
await fs.mkdir(directory, { recursive: true });
const chrome = await launch({
  ...(process.env.CHROME_PATH ? { chromePath: process.env.CHROME_PATH } : {}),
  chromeFlags: ["--headless", "--disable-extensions"],
});
const results = [];
try {
  for (let run = 1; run <= runs; run++) {
    for (const route of ["/", "/app", "/planos"]) {
      const report = await lighthouse(new URL(route, origin).href, {
        port: chrome.port,
        logLevel: "error",
        throttlingMethod: method,
        onlyCategories: ["performance", "accessibility", "best-practices"],
        output: ["json", "html"],
      });
      const lhr = report.lhr;
      const name = `${run}-${route === "/" ? "home" : route.slice(1)}`;
      await fs.writeFile(path.join(directory, `${name}.json`), report.report[0]);
      await fs.writeFile(path.join(directory, `${name}.html`), report.report[1]);
      const validation = validateMeasurement(lhr);
      if (!validation.valid) {
        await fs.writeFile(path.join(directory, `${name}-invalid.json`), JSON.stringify(validation, null, 2));
        throw new Error(`Invalid measurement for ${route}: failed resources or an unexpected blocking script. Keep the raw report for diagnosis; do not compare its scores. See ${name}-invalid.json.`);
      }
      const entry = {
        run, route,
        lighthouseVersion: lhr.lighthouseVersion,
        chrome: lhr.environment.hostUserAgent,
        fetchTime: lhr.fetchTime,
        formFactor: lhr.configSettings.formFactor,
        throttlingMethod: lhr.configSettings.throttlingMethod,
        throttling: lhr.configSettings.throttling,
        performance: lhr.categories.performance.score,
        accessibility: lhr.categories.accessibility.score,
        bestPractices: lhr.categories["best-practices"].score,
        metrics: Object.fromEntries([
          "first-contentful-paint", "largest-contentful-paint", "total-blocking-time",
          "cumulative-layout-shift", "speed-index", "total-byte-weight",
        ].map(id => [id, lhr.audits[id].numericValue])),
        warnings: lhr.runWarnings,
        validation,
      };
      results.push(entry);
      await fs.writeFile(path.join(directory, "summary.json"), JSON.stringify(results, null, 2) + "\n");
      console.log(JSON.stringify(process.env.QA_LOG_COMPACT ? {
        run, route, throttlingMethod: method, performance: entry.performance,
        accessibility: entry.accessibility, lcpMs: entry.metrics["largest-contentful-paint"],
        bytes: entry.metrics["total-byte-weight"], valid: true,
      } : entry));
    }
  }
} finally {
  await chrome.kill();
}
