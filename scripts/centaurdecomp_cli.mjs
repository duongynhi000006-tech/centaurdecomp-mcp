#!/usr/bin/env node
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const STAGE_ROOT = path.resolve(__dirname, "..");

const PAID_GPU_ENV_KEYS = [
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
];

const FORBIDDEN_SECRET_FLAGS = new Set([
  "--token",
  "--api-key",
  "--pat",
  "--secret",
  "--password",
  "--passwd",
  "--cookie",
  "--bearer",
  "--env-file",
  "--credential",
  "--private-key"
]);

const KNOWN_FLAGS = new Set([
  "--self-test",
  "--verify-stage",
  "--verify-email",
  "--fault-abort-check",
  "--push-github-pc",
  "--dry-run",
  "--out-json"
]);

// Pre-import pinned SHA-256 hashes (verified with O_NOFOLLOW + non-WW before dynamic import)
const COMPANION_SHA256_PINS = {
  "lib/centaur_decomp_edge_engine.mjs": "b8570d0e0fd7f2c98d402e8131cfc36cfa1ab4296059354a93de878131bed495",
  "lib/centaur_stage_integrity.mjs": "99bab2aa95f68a0660ed6c1244eeab22d7c142be328637322f6c10fa07b0aab6",
  "functions/health.js": "923292af7ccf2aefb299f58f0cfa6db0626f47acd280d1d0365a1259f9faa8b4",
  "functions/mcp.js": "3e43076f6fd69a779dd72dd88e61d5021da2a10323d2c5ed0b6b3a49d46f366e",
  "python_core/centaur_decomp_engine.py": "0aa59e95add116df96c9d79833e21bb8439a71be94fc1bcc30839c348fece8f1",
  "python_core/generate_paradigm3_pdf.py": "64a91e79c69b834af61c9c300f6b808cb2e1652c8e4cc8989cd1d1a881d507e6",
  "fixtures/confounded_centaur_protocol.py": "61b646d36c9ead987b6176d0625219f4a65bdb1fd0f0448ba88bb9be298e267c",
  "fixtures/hardened_centaur_protocol.py": "6166eeacbb0c18b7f7da891fbdbc6f8cc696d22aebd541896961364fdff0f9bf",
  "manifests/paradigm3_30k_email_manifest.json": "21a44d6c8af6f322ee82fb07b80a4794a7e52c190b6d93985bb7ca4732d0e20d",
  "public/CentaurDecomp_MCP_Paradigm3_1Page_Proposal.pdf": "3b952a2042bd472362a8e2e103910151d593602011d9db79a75317441d262ead"
};

function fail(code, reason, detail = "") {
  const payload = { ok: false, error: reason, detail };
  process.stderr.write(`${JSON.stringify(payload)}\n`);
  process.exit(code);
}

function checkPaidGpuEnvFirewall() {
  for (const key of PAID_GPU_ENV_KEYS) {
    if (process.env[key] && String(process.env[key]).trim().length > 0) {
      fail(2, "FORBIDDEN_ENV_KEY_SET", key);
    }
  }
}

function verifyPreImportCompanions() {
  const openFlags = fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0);
  for (const [rel, expectedHex] of Object.entries(COMPANION_SHA256_PINS)) {
    const full = path.join(STAGE_ROOT, rel);
    let lst;
    try {
      lst = fs.lstatSync(full);
    } catch (_err) {
      fail(2, "COMPANION_MISSING", rel);
    }
    if (lst.isSymbolicLink() || !lst.isFile()) {
      fail(2, "COMPANION_SYMLINK_OR_NONFILE", rel);
    }
    if (process.platform !== "win32" && (lst.mode & 0o002) !== 0) {
      fail(2, "COMPANION_WORLD_WRITABLE", rel);
    }
    let fd;
    let buf;
    try {
      fd = fs.openSync(full, openFlags);
      const fst = fs.fstatSync(fd);
      if (!fst.isFile()) fail(2, "COMPANION_FD_NONFILE", rel);
      if (process.platform !== "win32" && (fst.mode & 0o002) !== 0) {
        fail(2, "COMPANION_WORLD_WRITABLE", rel);
      }
      buf = fs.readFileSync(fd);
    } catch (_err) {
      fail(2, "COMPANION_OPEN_FAILED", rel);
    } finally {
      if (fd !== undefined) {
        try { fs.closeSync(fd); } catch (_ignore) {}
      }
    }
    const actualHex = crypto.createHash("sha256").update(buf).digest("hex");
    const a = Buffer.from(actualHex, "ascii");
    const b = Buffer.from(expectedHex, "ascii");
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      fail(2, "COMPANION_PIN_MISMATCH", rel);
    }
  }
}

function validateAndWriteOutJson(rawTarget, payload) {
  if (typeof rawTarget !== "string" || !rawTarget.trim()) {
    fail(2, "OUT_JSON_EMPTY");
  }
  const normalizedRaw = rawTarget.replace(/\\/g, "/");
  if (normalizedRaw.includes("\0") || /(^|\/)\.\.(\/|$)/.test(normalizedRaw)) {
    fail(2, "OUT_JSON_PATH_TRAVERSAL");
  }
  const baseName = path.basename(rawTarget).toLowerCase();
  if (!baseName.endsWith(".json")) {
    fail(2, "OUT_JSON_EXT_REQUIRED");
  }
  if (/(kaggle|token|secret|key|env|cred|passwd|password)/i.test(baseName)) {
    fail(2, "OUT_JSON_FORBIDDEN_NAME");
  }
  if (
    /^\/(?:etc|root|proc|sys|dev|var|boot|usr|bin|sbin)(?:\/|$)/i.test(normalizedRaw) ||
    /^[a-zA-Z]:\/(?:Windows|Program Files|ProgramData|System32)(?:\/|$)/i.test(normalizedRaw)
  ) {
    fail(2, "OUT_JSON_FORBIDDEN_PREFIX");
  }

  const absTarget = path.resolve(rawTarget);
  const absNorm = absTarget.replace(/\\/g, "/");
  if (
    /^\/(?:etc|root|proc|sys|dev|var|boot|usr|bin|sbin)(?:\/|$)/i.test(absNorm) ||
    /^[a-zA-Z]:\/(?:Windows|Program Files|ProgramData|System32)(?:\/|$)/i.test(absNorm)
  ) {
    fail(2, "OUT_JSON_RESOLVED_FORBIDDEN_PREFIX");
  }

  // Reject live OR dangling symlink on target itself
  let targetLstat = null;
  try {
    targetLstat = fs.lstatSync(absTarget);
  } catch (err) {
    if (err && err.code !== "ENOENT") {
      fail(2, "OUT_JSON_LSTAT_ERROR", err.code);
    }
  }
  if (targetLstat && (targetLstat.isSymbolicLink() || targetLstat.isDirectory())) {
    fail(2, "OUT_JSON_SYMLINK_OR_DIR_FORBIDDEN");
  }

  // Walk every ancestor component of parent dir and reject any symlinked ancestor
  const parentDir = path.dirname(absTarget);
  if (!fs.existsSync(parentDir)) {
    fail(2, "OUT_JSON_PARENT_MISSING");
  }
  const parsed = path.parse(parentDir);
  const relFromRoot = parentDir.slice(parsed.root.length);
  const segments = relFromRoot.split(path.sep).filter(Boolean);
  let cur = parsed.root;
  for (const seg of segments) {
    cur = path.join(cur, seg);
    const st = fs.lstatSync(cur);
    if (st.isSymbolicLink()) {
      fail(2, "OUT_JSON_ANCESTOR_SYMLINK_FORBIDDEN", cur);
    }
  }

  const realParent = fs.realpathSync(parentDir);
  const realParentNorm = realParent.replace(/\\/g, "/");
  if (
    /^\/(?:etc|root|proc|sys|dev|var|boot|usr|bin|sbin)(?:\/|$)/i.test(realParentNorm) ||
    /^[a-zA-Z]:\/(?:Windows|Program Files|ProgramData|System32)(?:\/|$)/i.test(realParentNorm)
  ) {
    fail(2, "OUT_JSON_REAL_PARENT_FORBIDDEN");
  }

  const jsonBytes = `${JSON.stringify(payload, null, 2)}\n`;
  const tmpTarget = path.join(realParent, `.${path.basename(absTarget)}.${process.pid}.tmp`);
  const writeFlags = fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL | (fs.constants.O_NOFOLLOW || 0);
  const fd = fs.openSync(tmpTarget, writeFlags, 0o644);
  try {
    fs.writeFileSync(fd, jsonBytes, "ascii");
  } finally {
    fs.closeSync(fd);
  }
  fs.renameSync(tmpTarget, path.join(realParent, path.basename(absTarget)));
}

function parseArgs(argv) {
  if (argv.length === 0) {
    fail(3, "ZERO_ARGS_USAGE_REQUIRED", "Pass --self-test, --verify-stage, --verify-email, --fault-abort-check, or --push-github-pc --dry-run");
  }
  const parsed = {
    mode: null,
    dryRun: false,
    outJson: null
  };
  for (let i = 0; i < argv.length; i += 1) {
    const raw = argv[i];
    const flag = raw.includes("=") ? raw.slice(0, raw.indexOf("=")) : raw;
    if (FORBIDDEN_SECRET_FLAGS.has(flag)) {
      fail(2, "FORBIDDEN_SECRET_FLAG", flag);
    }
    if (!KNOWN_FLAGS.has(flag)) {
      fail(2, "UNKNOWN_FLAG", flag);
    }
    if (flag === "--dry-run") {
      parsed.dryRun = true;
      continue;
    }
    if (flag === "--out-json") {
      const val = raw.includes("=") ? raw.slice(raw.indexOf("=") + 1) : argv[i + 1];
      if (!raw.includes("=")) i += 1;
      if (!val || val.startsWith("--")) fail(2, "OUT_JSON_VALUE_MISSING");
      parsed.outJson = val;
      continue;
    }
    if (parsed.mode !== null) {
      fail(2, "MULTIPLE_MODES_NOT_ALLOWED", `${parsed.mode},${flag}`);
    }
    parsed.mode = flag;
  }
  if (!parsed.mode) {
    fail(3, "MODE_FLAG_REQUIRED");
  }
  return parsed;
}

async function main() {
  checkPaidGpuEnvFirewall();
  const opts = parseArgs(process.argv.slice(2));
  verifyPreImportCompanions();

  const engineMod = await import(pathToFileURL(path.join(STAGE_ROOT, "lib/centaur_decomp_edge_engine.mjs")).href);
  const integrityMod = await import(pathToFileURL(path.join(STAGE_ROOT, "lib/centaur_stage_integrity.mjs")).href);
  const mcpMod = await import(pathToFileURL(path.join(STAGE_ROOT, "functions/mcp.js")).href);
  const healthMod = await import(pathToFileURL(path.join(STAGE_ROOT, "functions/health.js")).href);

  if (opts.mode === "--push-github-pc") {
    if (process.platform !== "win32") {
      fail(2, "RULE_107_1_LINUX_GITHUB_PUSH_BLOCKED", "GitHub pushes are strictly forbidden on Linux/VPS; home-IP Windows PC only.");
    }
    if (!opts.dryRun) {
      fail(2, "PUSH_REQUIRES_DRY_RUN_FLAG", "Use --push-github-pc --dry-run for preflight verification; live git push is coordinator-gated.");
    }
    const verify = integrityMod.verifyStageIntegrity(STAGE_ROOT);
    const result = {
      ok: verify.ok,
      mode: "push_github_pc_dry_run",
      platform: process.platform,
      target_repo: "duongynhi000006-tech/centaurdecomp-mcp",
      target_pages_url: "https://centaurdecomp-mcp.pages.dev",
      tracked_files_ready: verify.tracked_count,
      network_calls_made: 0,
      sha256sums_sha256: verify.sha256sums_sha256
    };
    if (opts.outJson) validateAndWriteOutJson(opts.outJson, result);
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    process.exit(verify.ok ? 0 : 2);
  }

  if (opts.mode === "--fault-abort-check") {
    const traps = integrityMod.runAdversarialFaultChecks();
    const out = {
      ok: false,
      mode: "fault_abort_check",
      trap_verified: traps.all_traps_caught,
      traps_checked: traps.traps_checked
    };
    if (opts.outJson) validateAndWriteOutJson(opts.outJson, out);
    process.stdout.write(`${JSON.stringify(out, null, 2)}\n`);
    process.exit(3);
  }

  if (opts.mode === "--verify-stage") {
    const verify = integrityMod.verifyStageIntegrity(STAGE_ROOT);
    if (opts.outJson) validateAndWriteOutJson(opts.outJson, verify);
    process.stdout.write(`${JSON.stringify(verify, null, 2)}\n`);
    process.exit(verify.ok ? 0 : 2);
  }

  if (opts.mode === "--verify-email") {
    const manifest = JSON.parse(fs.readFileSync(path.join(STAGE_ROOT, "manifests/paradigm3_30k_email_manifest.json"), "ascii"));
    const emailMd = fs.readFileSync(path.join(STAGE_ROOT, "docs/PARADIGM3_30K_EMAIL_PITCH_AND_APPLICATION.md"), "ascii");
    const errs = integrityMod.verifyEmailManifestObject(manifest, emailMd);
    const bodyWords = manifest.email_pitch.body_lines.join("\n").trim().split(/\s+/).length;
    const out = {
      ok: errs.length === 0,
      recipient_email: manifest.recipient_email,
      requested_total_usd: manifest.funding_request.requested_total_usd,
      phase1_modular_option_usd: manifest.funding_request.phase1_modular_option_usd,
      email_pitch_word_count: bodyWords,
      max_body_words: manifest.email_pitch.max_body_words,
      proposal_pdf_url: manifest.project.proposal_pdf_url,
      errors: errs
    };
    if (opts.outJson) validateAndWriteOutJson(opts.outJson, out);
    process.stdout.write(`${JSON.stringify(out, null, 2)}\n`);
    process.exit(out.ok ? 0 : 2);
  }

  if (opts.mode === "--self-test") {
    const suite = engineMod.runReferenceCalibrationSuite();
    const confoundedSrc = fs.readFileSync(path.join(STAGE_ROOT, "fixtures/confounded_centaur_protocol.py"), "ascii");
    const hardenedSrc = fs.readFileSync(path.join(STAGE_ROOT, "fixtures/hardened_centaur_protocol.py"), "ascii");
    const badAudit = engineMod.auditCentaurProtocolSource(confoundedSrc, "confounded_centaur_protocol.py", true);
    const goodAudit = engineMod.auditCentaurProtocolSource(hardenedSrc, "hardened_centaur_protocol.py", true);

    const healthResp = await healthMod.onRequest({ request: new Request("https://local.test/health", { method: "GET" }) });
    const mcpGetResp = await mcpMod.onRequest({ request: new Request("https://local.test/mcp", { method: "GET" }) });
    const mcpListResp = await mcpMod.onRequest({
      request: new Request("https://local.test/mcp", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" })
      })
    });
    const listBody = await mcpListResp.json();
    const stripped = engineMod.stripCommentsPreserveLines(hardenedSrc);

    const ok =
      suite.fixture_count === 5 &&
      suite.results["CD-FIX-01"].candidate.telescoping_identity_abs_error === 0 &&
      suite.results["CD-FIX-02"].model_pair_gain.regression_strata_count === 1 &&
      suite.results["CD-FIX-03"].centaur_strictly_superadditive === true &&
      suite.results["CD-FIX-03"].skill_equalization.regime === "skill_compression_lifts_novices" &&
      suite.results["CD-FIX-04"].centaur_strictly_superadditive === false &&
      suite.results["CD-FIX-05"].skill_equalization.regime === "expert_amplification" &&
      badAudit.distinct_rules_triggered.length === 14 &&
      badAudit.protocol_score === 0 &&
      badAudit.sarif.version === "2.1.0" &&
      goodAudit.finding_count === 0 &&
      goodAudit.protocol_score === 100 &&
      stripped.includes("https://example.com//keep#frag") &&
      healthResp.status === 200 &&
      mcpGetResp.status === 405 &&
      mcpGetResp.headers.get("allow") === "POST" &&
      listBody.result.tools.length === 5;

    const result = {
      ok,
      engine: engineMod.ENGINE_NAME,
      version: engineMod.ENGINE_VERSION,
      provenance_disclosure: engineMod.PROVENANCE_DISCLOSURE,
      fixtures_verified: suite.fixture_count,
      rules_checked: engineMod.PROTOCOL_RULES.length,
      confounded_distinct_rules: badAudit.distinct_rules_triggered.length,
      confounded_score: badAudit.protocol_score,
      hardened_findings: goodAudit.finding_count,
      hardened_score: goodAudit.protocol_score,
      url_preserved: stripped.includes("https://example.com//keep#frag"),
      mcp_tools_count: listBody.result.tools.length,
      mcp_get_status: mcpGetResp.status,
      sarif_version: badAudit.sarif.version
    };
    if (opts.outJson) validateAndWriteOutJson(opts.outJson, result);
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    process.exit(ok ? 0 : 2);
  }
}

main().catch((err) => {
  fail(2, "UNHANDLED_CLI_ERROR", err instanceof Error ? err.message : String(err));
});
