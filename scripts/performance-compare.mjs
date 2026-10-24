import fs from "node:fs/promises";
import path from "node:path";
import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";
import net from "node:net";

const candidate = path.resolve(process.env.QA_CANDIDATE_DIR || ".");
const baseline = path.resolve(process.env.QA_BASELINE_DIR || "../baseline");
if (candidate === baseline) throw new Error("Use separate baseline and candidate checkouts.");
const output = path.join(candidate, "tmp/performance-comparison");
const tools = path.join(candidate, "tmp/audit-tools/node_modules");
const runner = path.join(candidate, "scripts/measure-performance.mjs");
await fs.mkdir(output, {recursive: true});
const results = {baselineRevision: revision(baseline), candidateRevision: revision(candidate), published: null, variants: {}};

function revision(directory) {
  return execFileSync("git", ["rev-parse", "HEAD"], {cwd: directory, encoding: "utf8"}).trim();
}
async function runAudit(directory, tag, origin, runs) {
  const child = spawn(process.execPath, [runner], {
    cwd: directory, stdio: "inherit",
    env: {...process.env, QA_ORIGIN: origin, QA_TAG: tag, QA_RUNS: String(runs),
      QA_THROTTLING_METHOD: "devtools", QA_TOOLS_DIR: tools, QA_LOG_COMPACT: "1"},
  });
  const [code] = await once(child, "exit");
  if (code !== 0) throw new Error(`Audit failed: ${tag}`);
  const source = path.join(directory, "tmp/performance", tag);
  await fs.cp(source, path.join(output, tag), {recursive: true});
  return JSON.parse(await fs.readFile(path.join(source, "summary.json"), "utf8"));
}
async function ensureFreePort() {
  const probe = net.createServer();
  await new Promise((resolve, reject) => {probe.once("error", reject); probe.listen(3100, "127.0.0.1", resolve);});
  await new Promise((resolve, reject) => probe.close(error => error ? reject(error) : resolve()));
}
async function measureBuild(directory, tag) {
  await ensureFreePort();
  const standalone = path.join(directory, ".next/standalone");
  await fs.cp(path.join(directory, ".next/static"), path.join(standalone, ".next/static"), {recursive: true});
  await fs.cp(path.join(directory, "public"), path.join(standalone, "public"), {recursive: true});
  const server = spawn(process.execPath, [path.join(standalone, "server.js")], {
    cwd: directory, stdio: ["ignore", "inherit", "inherit"],
    env: {...process.env, PORT: "3100", HOSTNAME: "127.0.0.1"},
  });
  const stopped = once(server, "exit");
  try {
    let ready = false;
    for (let attempt = 0; attempt < 100 && server.exitCode === null; attempt++) {
      try {ready = (await fetch("http://127.0.0.1:3100/api/health", {signal: AbortSignal.timeout(500)})).ok;} catch { /* Wait for this child to start. */ }
      if (ready) break;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    if (!ready || server.exitCode !== null) throw new Error(`Server did not start: ${tag}`);
    return await runAudit(directory, tag, "http://127.0.0.1:3100", 3);
  } finally {
    server.kill();
    await stopped;
  }
}

// A hosted Linux runner provides an independent check of the public response.
// A denied/challenged response is recorded, never bypassed or treated as a score.
try {
  results.published = {valid: true, samples: await runAudit(candidate, "published-reference", "https://orbi.phire.fyi", 1)};
} catch (error) {
  results.published = {valid: false, reason: String(error.message)};
}
for (const [name, directory] of [["baseline", baseline], ["candidate", candidate]]) {
  console.log(`Measuring ${name} on the same runner and port`);
  results.variants[name] = await measureBuild(directory, name);
}
const median = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
results.comparison = ["/", "/app", "/planos"].map(route => {
  const stats = samples => {
    const rows = samples.filter(row => row.route === route);
    if (rows.length !== 3 || rows.some(row => !row.validation.valid)) throw new Error("Incomplete or contaminated comparison.");
    return {lcpMs: median(rows.map(row => row.metrics["largest-contentful-paint"])),
      bytes: median(rows.map(row => row.metrics["total-byte-weight"])),
      accessibility: median(rows.map(row => row.accessibility)),
      performance: median(rows.map(row => row.performance)),
      cls: median(rows.map(row => row.metrics["cumulative-layout-shift"]))};
  };
  return {route, baseline: stats(results.variants.baseline), candidate: stats(results.variants.candidate)};
});
await fs.writeFile(path.join(output, "comparison.json"), JSON.stringify(results, null, 2) + "\n");
console.log("ORBI_PERFORMANCE_RESULT=" + JSON.stringify(results));
