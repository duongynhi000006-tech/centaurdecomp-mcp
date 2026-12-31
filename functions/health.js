import { ENGINE_NAME, ENGINE_VERSION, PROTOCOL_RULES, PROVENANCE_DISCLOSURE } from "../lib/centaur_decomp_edge_engine.mjs";

const COMMON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
  "access-control-allow-origin": "*"
};

const ENCODER = new TextEncoder();

export async function onRequestGet() {
  const payload = {
    ok: true,
    service: ENGINE_NAME,
    version: ENGINE_VERSION,
    transport: "streamable-http",
    mcp_endpoint: "/mcp",
    rules_count: PROTOCOL_RULES.length,
    tools_count: 5,
    provenance_disclosure: PROVENANCE_DISCLOSURE
  };
  return new Response(ENCODER.encode(JSON.stringify(payload, null, 2)), {
    status: 200,
    headers: COMMON_HEADERS
  });
}

export async function onRequest(context) {
  if (context.request.method === "GET") {
    return onRequestGet();
  }
  return new Response(ENCODER.encode(JSON.stringify({ ok: false, error: "method_not_allowed" })), {
    status: 405,
    headers: { ...COMMON_HEADERS, allow: "GET" }
  });
}
