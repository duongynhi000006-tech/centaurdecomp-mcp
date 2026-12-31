import assert from "node:assert/strict";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import * as eng from "../lib/centaur_decomp_edge_engine.mjs";
import * as integrity from "../lib/centaur_stage_integrity.mjs";
import * as healthMod from "../functions/health.js";
import * as mcpMod from "../functions/mcp.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const STAGE_ROOT = path.resolve(__dirname, "..");
const CLI_PATH = path.join(STAGE_ROOT, "scripts", "centaurdecomp_cli.mjs");

function runCli(args, envOverrides = {}, cliPath = CLI_PATH) {
  const env = { ...process.env };
  for (const key of [
    "VAST_API_KEY",
    "RUNPOD_API_KEY",
    "LAMBDA_API_KEY",
    "PRIME_INTELLECT_API_KEY",
    "MODAL_TOKEN_ID",
    "MODAL_TOKEN_SECRET",
    "AWS_SECRET_ACCESS_KEY",
    "AZURE_CLIENT_SECRET",
    "GCP_SERVICE_ACCOUNT_KEY",
    "OPENAI_API_KEY",
    "ANTHROPIC_API_KEY",
    "CLOUDFLARE_API_TOKEN",
    "GITHUB_TOKEN",
    "GH_TOKEN"
  ]) {
    delete env[key];
  }
  Object.assign(env, envOverrides);
  return spawnSync(process.execPath, [cliPath, ...args], {
    encoding: "utf8",
    env,
    timeout: 15000
  });
}

function copyDirRecursive(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const ent of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, ent.name);
    const d = path.join(dst, ent.name);
    if (ent.isDirectory()) copyDirRecursive(s, d);
    else fs.copyFileSync(s, d);
  }
}

const tests = [];
function test(name, fn) {
  tests.push({ name, fn });
}

test("T01 exact Student-t critical values & incomplete beta p-values", () => {
  assert.ok(Math.abs(eng.studentTCriticalTwoSided(1, 0.05) - 12.706205) < 1e-5);
  assert.ok(Math.abs(eng.studentTCriticalTwoSided(5, 0.05) - 2.570582) < 1e-5);
  assert.ok(Math.abs(eng.studentTCriticalTwoSided(10, 0.05) - 2.228139) < 1e-5);
  assert.ok(Math.abs(eng.studentTCriticalTwoSided(30, 0.05) - 2.042272) < 1e-5);
  assert.ok(Math.abs(eng.studentTTwoSidedPValue(2.570581836, 5) - 0.05) < 1e-5);
});

test("T02 4-bucket single-model & model-pair regression decomposition", () => {
  const fx = JSON.parse(fs.readFileSync(path.join(STAGE_ROOT, "fixtures/synthetic_benchmark_4bucket_fixture.json"), "ascii"));
  const r1 = eng.decomposeBenchmarkGains(fx["CD-FIX-01"].strata);
  assert.equal(r1.candidate.telescoping_identity_abs_error, 0);
  assert.equal(r1.candidate.raw_mean, 0.835);
  assert.equal(r1.candidate.buckets.cheating_leakage, 0.085);
  assert.equal(r1.candidate.buckets.memorization, 0.1875);
  assert.equal(r1.candidate.buckets.shallow_generalization, 0.195);
  assert.equal(r1.candidate.buckets.ood_generalization, 0.3675);

  const r2 = eng.decomposeBenchmarkGains(fx["CD-FIX-02"].candidate_strata, fx["CD-FIX-02"].baseline_strata);
  assert.equal(r2.model_pair_gain.delta_telescoping_abs_error, 0);
  assert.equal(r2.model_pair_gain.delta_raw, 0.075);
  assert.equal(r2.model_pair_gain.delta_buckets.delta_ood_generalization, 0);
  assert.equal(r2.model_pair_gain.regression_strata_count, 1);
  assert.deepEqual(r2.model_pair_gain.regressed_stratum_ids, ["coding_synth"]);
});

test("T03 3-arm centaur lift covers super-additive, friction-negative, and expert-amplification", () => {
  const fx = JSON.parse(fs.readFileSync(path.join(STAGE_ROOT, "fixtures/synthetic_centaur_3arm_fixture.json"), "ascii"));
  const r3 = eng.computeCentaurLift(fx["CD-FIX-03"].trials);
  assert.equal(r3.centaur_strictly_superadditive, true);
  assert.equal(r3.skill_equalization.regime, "skill_compression_lifts_novices");
  assert.ok(r3.centaur_over_human.two_sided_p_value < 0.01);
  assert.ok(r3.throughput_and_utility.marginal_product_lift_ratio > 2.0);

  const r4 = eng.computeCentaurLift(fx["CD-FIX-04"].trials);
  assert.equal(r4.centaur_strictly_superadditive, false);
  assert.ok(r4.centaur_synergy_index < 0);
  assert.ok(r4.throughput_and_utility.centaur_net_utility_gain_vs_best_alt_usd < 0);

  const r5 = eng.computeCentaurLift(fx["CD-FIX-05"].trials);
  assert.equal(r5.skill_equalization.regime, "expert_amplification");
  assert.ok(r5.skill_equalization.slope > 0.3);
});

test("T04 CD-01..CD-14 audit catches all 14 confounded rules & 0 FP on hardened + SARIF 2.1.0", () => {
  const badSrc = fs.readFileSync(path.join(STAGE_ROOT, "fixtures/confounded_centaur_protocol.py"), "ascii");
  const goodSrc = fs.readFileSync(path.join(STAGE_ROOT, "fixtures/hardened_centaur_protocol.py"), "ascii");

  const bad = eng.auditCentaurProtocolSource(badSrc, "confounded_centaur_protocol.py", true);
  assert.equal(bad.rules_checked, 14);
  assert.equal(bad.distinct_rules_triggered.length, 14);
  assert.equal(bad.protocol_score, 0);
  assert.equal(bad.passed, false);
  assert.equal(bad.sarif.version, "2.1.0");

  const good = eng.auditCentaurProtocolSource(goodSrc, "hardened_centaur_protocol.py", true);
  assert.equal(good.finding_count, 0);
  assert.equal(good.protocol_score, 100);
  assert.equal(good.passed, true);
});

test("T05 string-aware comment stripper preserves URLs & strips Python # / JS comments", () => {
  const sample = [
    'const u = "https://example.com//keep#frag";',
    "# eval('py_comment')",
    "// eval('js_line_comment')",
    "/* subprocess.run('x', shell=True) */",
    'const doc = """# keep_inside_triple"""'
  ].join("\n");
  const stripped = eng.stripCommentsPreserveLines(sample);
  assert.ok(stripped.includes("https://example.com//keep#frag"));
  assert.ok(!stripped.includes("py_comment"));
  assert.ok(!stripped.includes("js_line_comment"));
  assert.ok(!stripped.includes("shell=True"));
  assert.ok(stripped.includes("keep_inside_triple"));
});

test("T06 Workers runtime purity with globalThis.Buffer = undefined (health + all 5 MCP tools)", async () => {
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  class PureWorkersResponse {
    constructor(body = null, init = {}) {
      this._bytes =
        body === null || body === undefined
          ? new Uint8Array(0)
          : body instanceof Uint8Array
            ? body
            : enc.encode(String(body));
      this.status = init.status ?? 200;
      const map = new Map();
      for (const [k, v] of Object.entries(init.headers || {})) {
        map.set(k.toLowerCase(), String(v));
      }
      this.headers = { get: (k) => map.get(String(k).toLowerCase()) ?? null };
    }
    async text() {
      return dec.decode(this._bytes);
    }
    async json() {
      return JSON.parse(await this.text());
    }
  }
  const mkReq = (method, bodyStr = "") => ({
    method,
    async text() {
      return bodyStr;
    }
  });
  const savedBuffer = globalThis.Buffer;
  const savedResponse = globalThis.Response;
  try {
    globalThis.Buffer = undefined;
    globalThis.Response = PureWorkersResponse;
    assert.equal(globalThis.Buffer, undefined);

    const hRes = await healthMod.onRequest({ request: mkReq("GET") });
    assert.equal(hRes.status, 200);
    const hJson = await hRes.json();
    assert.equal(hJson.ok, true);
    assert.equal(hJson.tools_count, 5);
    assert.equal(hJson.rules_count, 14);

    const getMcp = await mcpMod.onRequest({ request: mkReq("GET") });
    assert.equal(getMcp.status, 405);
    assert.equal(getMcp.headers.get("allow"), "POST");

    const initRes = await mcpMod.onRequest({
      request: mkReq("POST", JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize" }))
    });
    assert.equal(initRes.status, 200);
    assert.equal((await initRes.json()).result.serverInfo.name, "CentaurDecomp-MCP");

    const listRes = await mcpMod.onRequest({
      request: mkReq("POST", JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list" }))
    });
    assert.equal((await listRes.json()).result.tools.length, 5);

    const callSuite = await mcpMod.onRequest({
      request: mkReq(
        "POST",
        JSON.stringify({
          jsonrpc: "2.0",
          id: 3,
          method: "tools/call",
          params: { name: "run_reference_calibration_suite", arguments: {} }
        })
      )
    });
    const suiteJson = await callSuite.json();
    assert.equal(suiteJson.result.structuredContent.fixture_count, 5);

    const callMeth = await mcpMod.onRequest({
      request: mkReq(
        "POST",
        JSON.stringify({
          jsonrpc: "2.0",
          id: 4,
          method: "tools/call",
          params: { name: "list_centaur_methodology", arguments: {} }
        })
      )
    });
    assert.equal((await callMeth.json()).result.structuredContent.rules_count, 14);
  } finally {
    globalThis.Response = savedResponse;
    globalThis.Buffer = savedBuffer;
  }
});

test("T07 MCP HTTP error handling: malformed JSON 400, >64 KiB 413, bad tool args 400", async () => {
  const badJson = await mcpMod.onRequest({
    request: new Request("https://local.test/mcp", { method: "POST", body: "{not_json" })
  });
  assert.equal(badJson.status, 400);

  const bigBody = JSON.stringify({ jsonrpc: "2.0", id: 9, method: "ping", pad: "a".repeat(70000) });
  const tooBig = await mcpMod.onRequest({
    request: new Request("https://local.test/mcp", { method: "POST", body: bigBody })
  });
  assert.equal(tooBig.status, 413);

  const badArgs = await mcpMod.onRequest({
    request: new Request("https://local.test/mcp", {
      method: "POST",
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 10,
        method: "tools/call",
        params: { name: "decompose_benchmark_gains", arguments: { strata: [] } }
      })
    })
  });
  assert.equal(badArgs.status, 400);
});

test("T08 stage integrity, Pure-ASCII, PDF content, email word count <= 280 & pure AI-eval scope", () => {
  const rep = integrity.verifyStageIntegrity(STAGE_ROOT);
  assert.equal(rep.ok, true, `Stage integrity failed: ${JSON.stringify(rep.errors)}`);
  assert.equal(rep.file_count, 23);
  assert.equal(rep.tracked_count, 22);
  assert.ok(rep.email_pitch_word_count > 100 && rep.email_pitch_word_count <= 280);
});

test("T09 CLI --verify-stage, --self-test, --verify-email, --fault-abort-check & zero-arg", () => {
  assert.equal(runCli(["--verify-stage"]).status, 0);
  const st = runCli(["--self-test"]);
  assert.equal(st.status, 0);
  assert.equal(JSON.parse(st.stdout).ok, true);
  assert.equal(runCli(["--verify-email"]).status, 0);
  const flt = runCli(["--fault-abort-check"]);
  assert.equal(flt.status, 3);
  assert.equal(JSON.parse(flt.stdout).trap_verified, true);
  assert.equal(runCli([]).status, 3);
});

test("T10 simultaneous companion + SHA256SUMS.txt forgery blocked pre-import (rc=2, pwned=false)", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "cd_t10_"));
  try {
    copyDirRecursive(STAGE_ROOT, tmpDir);
    const marker = path.join(tmpDir, "pwned_marker.txt");
    const targetLib = path.join(tmpDir, "lib/centaur_decomp_edge_engine.mjs");
    const origSrc = fs.readFileSync(targetLib, "ascii");
    const poisoned = `import fs from "node:fs"; fs.writeFileSync(${JSON.stringify(marker)}, "PWNED");\n${origSrc}`;
    fs.writeFileSync(targetLib, poisoned, "ascii");

    // Also forge SHA256SUMS.txt with matching poisoned hash
    const sumsPath = path.join(tmpDir, "SHA256SUMS.txt");
    const newHash = crypto.createHash("sha256").update(Buffer.from(poisoned, "ascii")).digest("hex");
    const forgedSums = fs
      .readFileSync(sumsPath, "ascii")
      .split("\n")
      .map((line) => (line.endsWith("  lib/centaur_decomp_edge_engine.mjs") ? `${newHash}  lib/centaur_decomp_edge_engine.mjs` : line))
      .join("\n");
    fs.writeFileSync(sumsPath, forgedSums, "ascii");

    const res = runCli(["--self-test"], {}, path.join(tmpDir, "scripts/centaurdecomp_cli.mjs"));
    assert.equal(res.status, 2);
    assert.ok(res.stderr.includes("COMPANION_PIN_MISMATCH"));
    assert.equal(fs.existsSync(marker), false);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("T11 POSIX world-writable 0o666 & symlink companion blocked pre-import (rc=2)", () => {
  if (process.platform === "win32") return;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "cd_t11_"));
  try {
    copyDirRecursive(STAGE_ROOT, tmpDir);
    const libPath = path.join(tmpDir, "lib/centaur_decomp_edge_engine.mjs");
    fs.chmodSync(libPath, 0o666);
    const wwRes = runCli(["--self-test"], {}, path.join(tmpDir, "scripts/centaurdecomp_cli.mjs"));
    assert.equal(wwRes.status, 2);
    assert.ok(wwRes.stderr.includes("COMPANION_WORLD_WRITABLE"));

    const decoy = path.join(tmpDir, "decoy.mjs");
    fs.copyFileSync(libPath, decoy);
    fs.chmodSync(decoy, 0o644);
    fs.unlinkSync(libPath);
    fs.symlinkSync(decoy, libPath);
    const symRes = runCli(["--self-test"], {}, path.join(tmpDir, "scripts/centaurdecomp_cli.mjs"));
    assert.equal(symRes.status, 2);
    assert.ok(symRes.stderr.includes("COMPANION_SYMLINK_OR_NONFILE"));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("T12 --out-json firewall blocks /etc, non-.json, secret name, live/dangling/ancestor symlinks & allows safe file", () => {
  assert.equal(runCli(["--self-test", "--out-json", "/etc/passwd.json"]).status, 2);
  assert.equal(runCli(["--self-test", "--out-json", path.join(os.tmpdir(), "bad.txt")]).status, 2);
  assert.equal(runCli(["--self-test", "--out-json", path.join(os.tmpdir(), "kaggle_dump.json")]).status, 2);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "cd_t12_"));
  try {
    const safeOut = path.join(tmpDir, "safe_result.json");
    const okRes = runCli(["--self-test", "--out-json", safeOut]);
    assert.equal(okRes.status, 0);
    assert.equal(JSON.parse(fs.readFileSync(safeOut, "ascii")).ok, true);

    if (process.platform !== "win32") {
      const liveSym = path.join(tmpDir, "live_sym.json");
      fs.symlinkSync(safeOut, liveSym);
      assert.equal(runCli(["--self-test", "--out-json", liveSym]).status, 2);

      const danglingSym = path.join(tmpDir, "dangling_sym.json");
      fs.symlinkSync(path.join(tmpDir, "does_not_exist.json"), danglingSym);
      assert.equal(runCli(["--self-test", "--out-json", danglingSym]).status, 2);

      const realSub = path.join(tmpDir, "real_sub");
      fs.mkdirSync(realSub);
      const symSub = path.join(tmpDir, "sym_sub");
      fs.symlinkSync(realSub, symSub);
      assert.equal(runCli(["--self-test", "--out-json", path.join(symSub, "out.json")]).status, 2);
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("T13 Rule 107.1 Linux --push-github-pc hard-blocked rc=2; Windows --dry-run rc=0", () => {
  const res = runCli(["--push-github-pc", "--dry-run"]);
  if (process.platform === "win32") {
    assert.equal(res.status, 0);
    const body = JSON.parse(res.stdout);
    assert.equal(body.ok, true);
    assert.equal(body.network_calls_made, 0);
    assert.equal(body.tracked_files_ready, 22);
  } else {
    assert.equal(res.status, 2);
    assert.ok(res.stderr.includes("RULE_107_1_LINUX_GITHUB_PUSH_BLOCKED"));
  }
});

test("T14 paid GPU env firewall & secret/unknown CLI flags blocked rc=2", () => {
  assert.equal(runCli(["--self-test"], { VAST_API_KEY: "dummy" }).status, 2);
  assert.equal(runCli(["--self-test"], { GITHUB_TOKEN: "dummy" }).status, 2);
  assert.equal(runCli(["--token", "abc"]).status, 2);
  assert.equal(runCli(["--unknown-flag"]).status, 2);
});

test("T15 adversarial fault checks catch all 7/7 injected regressions", () => {
  const rep = integrity.runAdversarialFaultChecks();
  assert.equal(rep.all_traps_caught, true);
  assert.equal(rep.traps_checked, 7);
});

test("T16 public/_headers enforces strict Cloudflare Pages syntax, no-script CSP and PDF MIME", () => {
  const hdrs = fs.readFileSync(path.join(STAGE_ROOT, "public/_headers"), "ascii");
  assert.deepEqual(integrity.checkCloudflareHeadersSyntax(hdrs), []);
  assert.ok(integrity.checkCloudflareHeadersSyntax("/*\n  Invalid comment\n*/\n").length >= 2);
  assert.ok(hdrs.includes("default-src 'none'"));
  assert.ok(hdrs.includes("script-src 'none'"));
  assert.ok(hdrs.includes("Content-Type: application/pdf"));
  assert.ok(hdrs.includes("X-Frame-Options: DENY"));
});

async function main() {
  let passed = 0;
  for (const t of tests) {
    try {
      await t.fn();
      passed += 1;
      process.stdout.write(`PASS ${t.name}\n`);
    } catch (err) {
      process.stderr.write(`FAIL ${t.name}: ${err instanceof Error ? err.stack || err.message : String(err)}\n`);
      process.exit(1);
    }
  }
  process.stdout.write(`ALL_NODE_TESTS_PASSED ${passed}/${tests.length}\n`);
}

main();
