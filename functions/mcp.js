import {
  ENGINE_NAME,
  ENGINE_VERSION,
  auditCentaurProtocolSource,
  computeCentaurLift,
  decomposeBenchmarkGains,
  listCentaurMethodology,
  runReferenceCalibrationSuite
} from "../lib/centaur_decomp_edge_engine.mjs";

const MAX_BODY_BYTES = 65536;
const PROTOCOL_VERSION = "2025-06-18";

const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "POST, OPTIONS",
  "access-control-allow-headers": "Content-Type, Accept, Mcp-Session-Id"
};

const TOOL_DEFINITIONS = [
  {
    name: "decompose_benchmark_gains",
    description: "Decompose benchmark scores and successive model-pair gains across 4 matched buckets: cheating/leakage, memorization, shallow generalization, and true OOD generalization, plus regression incidence.",
    inputSchema: {
      type: "object",
      required: ["strata"],
      properties: {
        strata: { type: "array" },
        baseline_strata: { type: "array" }
      }
    }
  },
  {
    name: "compute_centaur_lift",
    description: "Compute 3-arm centaur evaluation lift (Human Solo vs Autonomous Set-and-Forget AI vs Interactive Centaur): synergy index, exact paired Student-t p-value and 95% CI, Hedges' g, OLS skill-equalization slope, and quality-adjusted throughput.",
    inputSchema: {
      type: "object",
      required: ["trials"],
      properties: {
        trials: { type: "array" },
        value_per_quality_unit: { type: "number" },
        human_time_cost_per_hour: { type: "number" }
      }
    }
  },
  {
    name: "audit_centaur_protocol",
    description: "Audit evaluation harness or experimental protocol source against CD-01..CD-14 confounder and leakage rules with optional OASIS SARIF 2.1.0 output.",
    inputSchema: {
      type: "object",
      required: ["source_text"],
      properties: {
        source_text: { type: "string" },
        filename: { type: "string" },
        sarif: { type: "boolean" }
      }
    }
  },
  {
    name: "run_reference_calibration_suite",
    description: "Run deterministic synthetic calibration fixtures CD-FIX-01..05 verifying 4-bucket telescoping identities and centaur lift regimes (explicitly synthetic unit fixtures).",
    inputSchema: {
      type: "object",
      properties: {}
    }
  },
  {
    name: "list_centaur_methodology",
    description: "Return closed-form 4-bucket decomposition equations, centaur lift definitions, and the CD-01..CD-14 protocol rule catalog.",
    inputSchema: {
      type: "object",
      properties: {}
    }
  }
];

const ENCODER = new TextEncoder();

function jsonResponse(obj, status = 200, extraHeaders = {}) {
  return new Response(ENCODER.encode(JSON.stringify(obj)), {
    status,
    headers: { ...JSON_HEADERS, ...extraHeaders }
  });
}

function rpcError(id, code, message, status = 200) {
  return jsonResponse(
    {
      jsonrpc: "2.0",
      id: id === undefined ? null : id,
      error: { code, message }
    },
    status
  );
}

function executeTool(name, args) {
  const safeArgs = args && typeof args === "object" && !Array.isArray(args) ? args : {};
  if (name === "decompose_benchmark_gains") {
    return decomposeBenchmarkGains(safeArgs.strata, safeArgs.baseline_strata ?? null);
  }
  if (name === "compute_centaur_lift") {
    return computeCentaurLift(
      safeArgs.trials,
      safeArgs.value_per_quality_unit ?? 100.0,
      safeArgs.human_time_cost_per_hour ?? 25.0
    );
  }
  if (name === "audit_centaur_protocol") {
    return auditCentaurProtocolSource(
      safeArgs.source_text,
      typeof safeArgs.filename === "string" && safeArgs.filename.trim() ? safeArgs.filename.trim() : "protocol.py",
      Boolean(safeArgs.sarif)
    );
  }
  if (name === "run_reference_calibration_suite") {
    return runReferenceCalibrationSuite();
  }
  if (name === "list_centaur_methodology") {
    return listCentaurMethodology();
  }
  throw new Error(`unknown_tool:${String(name)}`);
}

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: JSON_HEADERS });
}

export async function onRequestPost(context) {
  const rawText = await context.request.text();
  const byteLen = new TextEncoder().encode(rawText).byteLength;
  if (byteLen > MAX_BODY_BYTES) {
    return rpcError(null, -32600, "Payload exceeds 64 KiB limit", 413);
  }

  let body;
  try {
    body = JSON.parse(rawText);
  } catch (_err) {
    return rpcError(null, -32700, "Parse error: invalid JSON payload", 400);
  }

  if (!body || typeof body !== "object" || Array.isArray(body) || body.jsonrpc !== "2.0" || typeof body.method !== "string") {
    return rpcError(body && body.id !== undefined ? body.id : null, -32600, "Invalid JSON-RPC 2.0 request", 400);
  }

  const id = body.id !== undefined ? body.id : null;
  const method = body.method;

  if (method === "initialize") {
    return jsonResponse({
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: ENGINE_NAME, version: ENGINE_VERSION }
      }
    });
  }

  if (method === "notifications/initialized") {
    return jsonResponse({ jsonrpc: "2.0", id, result: { ok: true } });
  }

  if (method === "ping") {
    return jsonResponse({ jsonrpc: "2.0", id, result: {} });
  }

  if (method === "tools/list") {
    return jsonResponse({
      jsonrpc: "2.0",
      id,
      result: { tools: TOOL_DEFINITIONS }
    });
  }

  if (method === "tools/call") {
    const params = body.params && typeof body.params === "object" ? body.params : {};
    const toolName = params.name;
    if (typeof toolName !== "string" || !TOOL_DEFINITIONS.some((t) => t.name === toolName)) {
      return rpcError(id, -32602, `Unknown tool: ${String(toolName)}`, 400);
    }
    try {
      const output = executeTool(toolName, params.arguments);
      return jsonResponse({
        jsonrpc: "2.0",
        id,
        result: {
          content: [{ type: "text", text: JSON.stringify(output) }],
          structuredContent: output,
          isError: false
        }
      });
    } catch (err) {
      return rpcError(id, -32602, `Invalid tool parameters: ${err instanceof Error ? err.message : String(err)}`, 400);
    }
  }

  return rpcError(id, -32601, `Method not found: ${method}`, 404);
}

export async function onRequest(context) {
  const method = context.request.method;
  if (method === "POST") return onRequestPost(context);
  if (method === "OPTIONS") return onRequestOptions();
  return jsonResponse(
    { jsonrpc: "2.0", id: null, error: { code: -32600, message: "Method not allowed; use POST" } },
    405,
    { allow: "POST" }
  );
}
