import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export const EXPECTED_TRACKED_FILES = [
  "LICENSE",
  "README.md",
  "docs/PARADIGM3_30K_EMAIL_PITCH_AND_APPLICATION.md",
  "fixtures/confounded_centaur_protocol.py",
  "fixtures/hardened_centaur_protocol.py",
  "fixtures/synthetic_benchmark_4bucket_fixture.json",
  "fixtures/synthetic_centaur_3arm_fixture.json",
  "functions/health.js",
  "functions/mcp.js",
  "lib/centaur_decomp_edge_engine.mjs",
  "lib/centaur_stage_integrity.mjs",
  "manifests/paradigm3_30k_email_manifest.json",
  "package.json",
  "public/.well-known/mcp/server-card.json",
  "public/CentaurDecomp_MCP_Paradigm3_1Page_Proposal.pdf",
  "public/_headers",
  "public/index.html",
  "python_core/centaur_decomp_engine.py",
  "python_core/generate_paradigm3_pdf.py",
  "scripts/centaurdecomp_cli.mjs",
  "tests/test_centaur_python_core.py",
  "tests/test_centaurdecomp_mcp.mjs"
];

export const WORKERS_RUNTIME_FILES = [
  "functions/health.js",
  "functions/mcp.js",
  "lib/centaur_decomp_edge_engine.mjs"
];

const OUT_OF_SCOPE_PATTERNS = [
  /\bsolidity\b/i,
  /\bdefi\b/i,
  /\berc-?20\b/i,
  /\bsmart\s+contract\b/i,
  /\bblockchain\b/i,
  /\bweb3\b/i,
  /\btokenomics\b/i
];

const OPSEC_PATTERNS = [
  new RegExp("\\b" + "ghp" + "_[A-Za-z0-9]{16,}\\b"),
  new RegExp("\\b" + "github" + "_pat_[A-Za-z0-9_]{20,}\\b"),
  new RegExp("\\b" + "sk" + "-[A-Za-z0-9]{20,}\\b"),
  new RegExp("\\b" + "AIza" + "[0-9A-Za-z\\-_]{20,}\\b"),
  /\b-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----\b/
];

function sha256Buffer(buf) {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

function listAllFilesRelative(rootDir) {
  const out = [];
  function walk(curDir, relPrefix) {
    const entries = fs.readdirSync(curDir, { withFileTypes: true });
    for (const ent of entries) {
      const rel = relPrefix ? `${relPrefix}/${ent.name}` : ent.name;
      const full = path.join(curDir, ent.name);
      const st = fs.lstatSync(full);
      if (st.isSymbolicLink()) {
        throw new Error(`SYMLINK_FORBIDDEN:${rel}`);
      }
      if (ent.name === ".git" || ent.name === ".wrangler" || ent.name === "wrangler.toml" || ent.name === "__pycache__") {
        throw new Error(`FORBIDDEN_STAGE_ARTIFACT:${rel}`);
      }
      if (st.isDirectory()) {
        walk(full, rel);
      } else if (st.isFile()) {
        out.push(rel);
      }
    }
  }
  walk(rootDir, "");
  return out.sort();
}

export function extractPdfTjText(pdfBuffer) {
  const raw = pdfBuffer.toString("latin1");
  const pieces = [];
  const re = /\(((?:\\.|[^\\)])*)\)\s*Tj/g;
  let m;
  while ((m = re.exec(raw)) !== null) {
    pieces.push(m[1].replace(/\\\(/g, "(").replace(/\\\)/g, ")").replace(/\\\\/g, "\\"));
  }
  return pieces.join(" ");
}

export function checkPureAsciiAndLf(buf, relPath) {
  for (let i = 0; i < buf.length; i += 1) {
    if (buf[i] > 127) {
      return `NON_ASCII_BYTE:${relPath}@${i}:0x${buf[i].toString(16)}`;
    }
    if (buf[i] === 13) {
      return `CRLF_FORBIDDEN:${relPath}@${i}`;
    }
  }
  return null;
}

export function checkOutOfScopeTerms(text, label) {
  const hits = [];
  for (const rx of OUT_OF_SCOPE_PATTERNS) {
    if (rx.test(text)) {
      hits.push(`${label}:${rx.source}`);
    }
  }
  return hits;
}

export function checkWorkersPurity(text, relPath) {
  const hits = [];
  if (/\bBuffer\b/.test(text)) hits.push(`WORKERS_BUFFER_FORBIDDEN:${relPath}`);
  if (/from\s+["']node:/.test(text) || /require\s*\(\s*["']node:/.test(text)) {
    hits.push(`WORKERS_NODE_BUILTIN_FORBIDDEN:${relPath}`);
  }
  return hits;
}

export function checkCloudflareHeadersSyntax(text) {
  const errors = [];
  const lines = String(text).split("\n");
  let inRouteBlock = false;
  let routeCount = 0;
  for (let i = 0; i < lines.length; i += 1) {
    const raw = lines[i];
    const trimmed = raw.trim();
    const ln = i + 1;
    if (trimmed.length === 0) {
      continue;
    }
    if (trimmed.startsWith("#")) {
      continue;
    }
    if (trimmed === "*/" || trimmed.includes("*/")) {
      errors.push(`HEADERS_C_STYLE_COMMENT_FORBIDDEN:line_${ln}`);
      continue;
    }
    if (/^[ \t]+/.test(raw)) {
      if (!inRouteBlock) {
        errors.push(`HEADERS_ORPHAN_HEADER_LINE:line_${ln}`);
      } else if (!/^[ \t]+[A-Za-z0-9-]+:\s+\S/.test(raw)) {
        errors.push(`HEADERS_MALFORMED_PAIR:line_${ln}`);
      }
      continue;
    }
    if (!trimmed.startsWith("/") || /\s/.test(trimmed)) {
      errors.push(`HEADERS_INVALID_ROUTE_RULE:line_${ln}`);
      inRouteBlock = false;
      continue;
    }
    inRouteBlock = true;
    routeCount += 1;
  }
  if (routeCount === 0) {
    errors.push("HEADERS_NO_ROUTE_RULES");
  }
  return errors;
}

export function verifyEmailManifestObject(manifest, emailMarkdownText) {
  const errors = [];
  if (!manifest || typeof manifest !== "object") {
    return ["MANIFEST_NOT_OBJECT"];
  }
  if (manifest.recipient_email !== "hi@paradigm3.org") {
    errors.push("RECIPIENT_EMAIL_MISMATCH");
  }
  if (manifest.grant_primary_source_url !== "https://www.paradigm3.org/research/fund") {
    errors.push("PRIMARY_SOURCE_URL_MISMATCH");
  }
  const req = manifest.funding_request || {};
  const items = Array.isArray(req.budget_line_items) ? req.budget_line_items : [];
  const budgetSum = items.reduce((acc, it) => acc + Number(it.usd || 0), 0);
  if (budgetSum !== 30000 || req.requested_total_usd !== 30000) {
    errors.push(`BUDGET_SUM_MISMATCH:${budgetSum}/${req.requested_total_usd}`);
  }
  if (req.phase1_modular_option_usd !== 15000 || req.upfront_requested_usd !== 0) {
    errors.push("PHASE1_OR_UPFRONT_MISMATCH");
  }
  const fixIds = Array.isArray(manifest.calibration_fixture_ids) ? manifest.calibration_fixture_ids : [];
  const expectedFix = ["CD-FIX-01", "CD-FIX-02", "CD-FIX-03", "CD-FIX-04", "CD-FIX-05"];
  if (JSON.stringify(fixIds) !== JSON.stringify(expectedFix)) {
    errors.push("FIXTURE_IDS_MISMATCH");
  }
  const pitch = manifest.email_pitch || {};
  const lines = Array.isArray(pitch.body_lines) ? pitch.body_lines : [];
  const bodyText = lines.join("\n").trim();
  const wordCount = bodyText ? bodyText.split(/\s+/).length : 0;
  const maxWords = Number(pitch.max_body_words || 280);
  if (pitch.to !== "hi@paradigm3.org") {
    errors.push("PITCH_TO_MISMATCH");
  }
  if (wordCount === 0 || wordCount > maxWords) {
    errors.push(`PITCH_WORD_LIMIT_EXCEEDED:${wordCount}>${maxWords}`);
  }
  if (typeof emailMarkdownText === "string" && !emailMarkdownText.includes(bodyText)) {
    errors.push("EMAIL_MD_BODY_DRIFT");
  }
  return errors;
}

export function verifyStageIntegrity(stageRoot, options = {}) {
  const root = path.resolve(stageRoot);
  const errors = [];
  const allFiles = listAllFilesRelative(root);
  const expectedAll = [...EXPECTED_TRACKED_FILES, "SHA256SUMS.txt"].sort();

  const missing = expectedAll.filter((f) => !allFiles.includes(f));
  const extra = allFiles.filter((f) => !expectedAll.includes(f));
  if (missing.length > 0) errors.push(`MISSING_FILES:${missing.join(",")}`);
  if (extra.length > 0) errors.push(`EXTRA_FILES:${extra.join(",")}`);

  const fileHashes = {};
  let totalBytes = 0;

  for (const rel of allFiles) {
    const full = path.join(root, rel);
    const st = fs.lstatSync(full);
    if (process.platform !== "win32" && (st.mode & 0o002) !== 0) {
      errors.push(`WORLD_WRITABLE_FORBIDDEN:${rel}`);
    }
    const buf = fs.readFileSync(full);
    totalBytes += buf.length;
    fileHashes[rel] = sha256Buffer(buf);

    const asciiErr = checkPureAsciiAndLf(buf, rel);
    if (asciiErr) errors.push(asciiErr);

    const text = buf.toString("ascii");
    for (const rx of OPSEC_PATTERNS) {
      if (rx.test(text) && rel !== "lib/centaur_stage_integrity.mjs") {
        errors.push(`OPSEC_PATTERN_HIT:${rel}`);
      }
    }
  }

  // Verify SHA256SUMS.txt matches all 22 tracked files bit-for-bit
  const sumsPath = path.join(root, "SHA256SUMS.txt");
  if (fs.existsSync(sumsPath)) {
    const sumLines = fs
      .readFileSync(sumsPath, "ascii")
      .trim()
      .split("\n")
      .filter((l) => l.length > 0);
    if (sumLines.length !== EXPECTED_TRACKED_FILES.length) {
      errors.push(`SHA256SUMS_COUNT_MISMATCH:${sumLines.length}/${EXPECTED_TRACKED_FILES.length}`);
    }
    for (const line of sumLines) {
      const m = /^([0-9a-f]{64})  (.+)$/.exec(line);
      if (!m) {
        errors.push(`SHA256SUMS_BAD_LINE:${line}`);
        continue;
      }
      const [, expectedHex, rel] = m;
      if (fileHashes[rel] !== expectedHex) {
        errors.push(`SHA256_MISMATCH:${rel}`);
      }
    }
  } else if (!options.allowMissingChecksums) {
    errors.push("SHA256SUMS_MISSING");
  }

  // Verify Workers runtime purity (0 Buffer, 0 node:)
  for (const rel of WORKERS_RUNTIME_FILES) {
    const full = path.join(root, rel);
    if (fs.existsSync(full)) {
      errors.push(...checkWorkersPurity(fs.readFileSync(full, "ascii"), rel));
    }
  }

  // Verify public/_headers strict Cloudflare Pages syntax (no C-style comments)
  const headersPath = path.join(root, "public/_headers");
  if (fs.existsSync(headersPath)) {
    errors.push(...checkCloudflareHeadersSyntax(fs.readFileSync(headersPath, "ascii")));
  }

  // Verify index.html zero script & zero DOM sinks
  const htmlPath = path.join(root, "public/index.html");
  if (fs.existsSync(htmlPath)) {
    const html = fs.readFileSync(htmlPath, "ascii");
    if (/<script\b/i.test(html) || /\b(?:innerHTML|outerHTML|document\.write|eval\()\b/i.test(html)) {
      errors.push("HTML_SCRIPT_OR_SINK_FORBIDDEN");
    }
  }

  // Verify PDF structure, Pure-ASCII, Zero-Web3, and exact CD-FIX-01..05 disclosure
  const pdfPath = path.join(root, "public/CentaurDecomp_MCP_Paradigm3_1Page_Proposal.pdf");
  let pdfBytesLen = 0;
  let pdfSha = "";
  if (fs.existsSync(pdfPath)) {
    const pdfBuf = fs.readFileSync(pdfPath);
    pdfBytesLen = pdfBuf.length;
    pdfSha = fileHashes["public/CentaurDecomp_MCP_Paradigm3_1Page_Proposal.pdf"];
    const pdfRaw = pdfBuf.toString("ascii");
    if (!pdfRaw.startsWith("%PDF-1.4\n") || !pdfRaw.includes("/Count 1")) {
      errors.push("PDF_INVALID_SINGLE_PAGE_HEADER");
    }
    if (/\/JavaScript\b|\/JS\b|\/OpenAction\b/i.test(pdfRaw)) {
      errors.push("PDF_ACTIVE_JS_FORBIDDEN");
    }
    const tjText = extractPdfTjText(pdfBuf);
    errors.push(...checkOutOfScopeTerms(tjText, "proposal_pdf"));
    for (const reqPhrase of ["Paradigm 3", "hi@paradigm3.org", "$30,000", "CD-FIX-01..05", "P3-F1", "P3-F2", "P3-F3", "Nguyen Quang Huy"]) {
      if (!tjText.includes(reqPhrase)) {
        errors.push(`PDF_MISSING_REQUIRED_PHRASE:${reqPhrase}`);
      }
    }
    if (/CD-FIX-06\b/.test(tjText)) {
      errors.push("PDF_PHANTOM_FIXTURE_ID");
    }
  }

  // Verify public docs, README, manifest, server-card for zero out-of-scope Web3 & CD-FIX consistency
  const publicDocs = [
    "README.md",
    "docs/PARADIGM3_30K_EMAIL_PITCH_AND_APPLICATION.md",
    "manifests/paradigm3_30k_email_manifest.json",
    "public/index.html",
    "public/.well-known/mcp/server-card.json"
  ];
  for (const rel of publicDocs) {
    const full = path.join(root, rel);
    if (fs.existsSync(full)) {
      const txt = fs.readFileSync(full, "ascii");
      errors.push(...checkOutOfScopeTerms(txt, rel));
      if (/CD-FIX-06\b/.test(txt)) {
        errors.push(`PHANTOM_FIXTURE_ID:${rel}`);
      }
    }
  }

  // Verify email manifest + markdown parity & word count
  const manifestPath = path.join(root, "manifests/paradigm3_30k_email_manifest.json");
  const emailMdPath = path.join(root, "docs/PARADIGM3_30K_EMAIL_PITCH_AND_APPLICATION.md");
  let emailWords = 0;
  if (fs.existsSync(manifestPath) && fs.existsSync(emailMdPath)) {
    const manifestObj = JSON.parse(fs.readFileSync(manifestPath, "ascii"));
    const emailMd = fs.readFileSync(emailMdPath, "ascii");
    errors.push(...verifyEmailManifestObject(manifestObj, emailMd));
    emailWords = manifestObj.email_pitch.body_lines.join("\n").trim().split(/\s+/).length;
  }

  // Compute inclusive ASCII manifest hash (INCL23)
  const inclLines = allFiles.map((rel) => `${fileHashes[rel]}  ${rel}\n`).join("");
  const inclHash = sha256Buffer(Buffer.from(inclLines, "ascii"));

  return {
    ok: errors.length === 0,
    file_count: allFiles.length,
    tracked_count: EXPECTED_TRACKED_FILES.length,
    total_bytes: totalBytes,
    sha256sums_sha256: fileHashes["SHA256SUMS.txt"] || null,
    incl23_sha256: inclHash,
    pdf_bytes: pdfBytesLen,
    pdf_sha256: pdfSha,
    email_pitch_word_count: emailWords,
    errors
  };
}

export function runAdversarialFaultChecks() {
  const traps = [];

  // Trap 1: Non-ASCII byte injection
  const t1 = checkPureAsciiAndLf(Buffer.from([0x41, 0xe2, 0x80, 0x94]), "synthetic_non_ascii");
  traps.push({ trap: "T_NON_ASCII", caught: Boolean(t1), detail: t1 });

  // Trap 2: Word-bounded out-of-scope term injection
  const t2 = checkOutOfScopeTerms("Evaluating Solidity AI and DeFi AI protocols", "synthetic_scope");
  traps.push({ trap: "T_OUT_OF_SCOPE", caught: t2.length >= 2, detail: t2 });

  // Trap 3: Budget arithmetic drift
  const t3 = verifyEmailManifestObject(
    {
      recipient_email: "hi@paradigm3.org",
      grant_primary_source_url: "https://www.paradigm3.org/research/fund",
      funding_request: {
        requested_total_usd: 30000,
        phase1_modular_option_usd: 15000,
        upfront_requested_usd: 0,
        budget_line_items: [{ item: "bad", usd: 29999 }]
      },
      calibration_fixture_ids: ["CD-FIX-01", "CD-FIX-02", "CD-FIX-03", "CD-FIX-04", "CD-FIX-05"],
      email_pitch: { to: "hi@paradigm3.org", max_body_words: 280, body_lines: ["short pitch"] }
    },
    "short pitch"
  );
  traps.push({ trap: "T_BUDGET_DRIFT", caught: t3.some((e) => e.startsWith("BUDGET_SUM_MISMATCH")), detail: t3 });

  // Trap 4: Over-limit email pitch word count
  const longWords = Array.from({ length: 300 }, (_, i) => `word${i}`).join(" ");
  const t4 = verifyEmailManifestObject(
    {
      recipient_email: "hi@paradigm3.org",
      grant_primary_source_url: "https://www.paradigm3.org/research/fund",
      funding_request: {
        requested_total_usd: 30000,
        phase1_modular_option_usd: 15000,
        upfront_requested_usd: 0,
        budget_line_items: [{ item: "ok", usd: 30000 }]
      },
      calibration_fixture_ids: ["CD-FIX-01", "CD-FIX-02", "CD-FIX-03", "CD-FIX-04", "CD-FIX-05"],
      email_pitch: { to: "hi@paradigm3.org", max_body_words: 280, body_lines: [longWords] }
    },
    longWords
  );
  traps.push({ trap: "T_EMAIL_OVERLIMIT", caught: t4.some((e) => e.startsWith("PITCH_WORD_LIMIT_EXCEEDED")), detail: t4 });

  // Trap 5: Workers Buffer / node: pollution
  const t5 = checkWorkersPurity("import fs from 'node:fs'; const b = Buffer.from('x');", "functions/mcp.js");
  traps.push({ trap: "T_WORKERS_BUFFER", caught: t5.length === 2, detail: t5 });

  // Trap 6: Phantom fixture ID mismatch
  const t6 = verifyEmailManifestObject(
    {
      recipient_email: "hi@paradigm3.org",
      grant_primary_source_url: "https://www.paradigm3.org/research/fund",
      funding_request: {
        requested_total_usd: 30000,
        phase1_modular_option_usd: 15000,
        upfront_requested_usd: 0,
        budget_line_items: [{ item: "ok", usd: 30000 }]
      },
      calibration_fixture_ids: ["CD-FIX-01", "CD-FIX-02", "CD-FIX-03", "CD-FIX-04", "CD-FIX-05", "CD-FIX-06"],
      email_pitch: { to: "hi@paradigm3.org", max_body_words: 280, body_lines: ["short pitch"] }
    },
    "short pitch"
  );
  traps.push({ trap: "T_PHANTOM_FIXTURE", caught: t6.includes("FIXTURE_IDS_MISMATCH"), detail: t6 });

  // Trap 7: Malformed C-style comment in Cloudflare Pages _headers
  const t7 = checkCloudflareHeadersSyntax("/*\n  Bad comment\n*/\n/*\n  X-Frame-Options: DENY\n");
  traps.push({
    trap: "T_HEADERS_C_COMMENT",
    caught: t7.some((e) => e.startsWith("HEADERS_MALFORMED_PAIR")) && t7.some((e) => e.startsWith("HEADERS_C_STYLE_COMMENT_FORBIDDEN")),
    detail: t7
  });

  const allCaught = traps.every((t) => t.caught);
  return {
    all_traps_caught: allCaught,
    traps_checked: traps.length,
    traps
  };
}
