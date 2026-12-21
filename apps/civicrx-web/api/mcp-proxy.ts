import { isIP } from "node:net";

export interface McpProxyEnv {
  API_UPSTREAM_ORIGIN?: string;
  EDGE_PROXY_SECRET?: string;
}

const MAX_BODY_BYTES = 65_536;
const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Accept, Mcp-Session-Id, X-Correlation-Id",
  "Access-Control-Expose-Headers": "X-Correlation-Id, Retry-After",
};

function extractVerifiedEdgeIp(headers: Headers): string | null {
  const candidates = [headers.get("x-vercel-forwarded-for"), headers.get("x-real-ip")];
  for (const raw of candidates) {
    if (!raw) continue;
    const first = raw.split(",")[0]?.trim() ?? "";
    if (first && isIP(first) !== 0) return first;
  }
  return null;
}

export async function handleMcpProxy(
  request: Request,
  env: McpProxyEnv = (globalThis as { process?: { env?: McpProxyEnv } }).process?.env ?? {},
  fetchImpl: typeof fetch = fetch
): Promise<Response> {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS_HEADERS });
  if (request.method !== "POST") {
    return new Response(JSON.stringify({ error: { code: "VALIDATION_ERROR", message: "Method not allowed" } }), {
      status: 405, headers: { ...CORS_HEADERS, Allow: "POST, OPTIONS", "Content-Type": "application/json; charset=utf-8" },
    });
  }
  const upstreamOrigin = env.API_UPSTREAM_ORIGIN?.trim().replace(/\/+$/, "");
  const edgeSecret = env.EDGE_PROXY_SECRET?.trim();
  if (!upstreamOrigin || !edgeSecret) {
    return new Response(JSON.stringify({ error: { code: "DEPENDENCY_NOT_READY", message: "MCP edge proxy not configured" } }), {
      status: 503, headers: { ...CORS_HEADERS, "Content-Type": "application/json; charset=utf-8" },
    });
  }
  const bodyBuf = new Uint8Array(await request.arrayBuffer());
  if (bodyBuf.byteLength > MAX_BODY_BYTES) {
    return new Response(JSON.stringify({ error: { code: "PAYLOAD_TOO_LARGE", message: "Request payload exceeds 64 KB limit" } }), {
      status: 413, headers: { ...CORS_HEADERS, "Content-Type": "application/json; charset=utf-8" },
    });
  }
  const forwardHeaders = new Headers({ "Content-Type": "application/json", Accept: "application/json", "X-Edge-Proxy-Secret": edgeSecret });
  const corr = request.headers.get("x-correlation-id");
  const sessionId = request.headers.get("mcp-session-id");
  if (corr) forwardHeaders.set("X-Correlation-Id", corr);
  if (sessionId) forwardHeaders.set("Mcp-Session-Id", sessionId);
  const clientIp = extractVerifiedEdgeIp(request.headers);
  if (clientIp) forwardHeaders.set("X-Forwarded-Client-Ip", clientIp);

  const upstreamRes = await fetchImpl(`${upstreamOrigin}/mcp`, {
    method: "POST", headers: forwardHeaders, body: bodyBuf, signal: AbortSignal.timeout(10_000),
  });
  const outHeaders = new Headers(CORS_HEADERS);
  const ct = upstreamRes.headers.get("content-type");
  if (ct) outHeaders.set("Content-Type", ct);
  return new Response(upstreamRes.status === 202 ? null : await upstreamRes.arrayBuffer(), { status: upstreamRes.status, headers: outHeaders });
}

export default async function handler(request: Request): Promise<Response> {
  return handleMcpProxy(request);
}
