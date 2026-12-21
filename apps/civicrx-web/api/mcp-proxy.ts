export interface McpProxyEnv { API_UPSTREAM_ORIGIN?: string; EDGE_PROXY_SECRET?: string; }

const MAX_BODY_BYTES = 65_536;
const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Accept, Mcp-Session-Id, X-Correlation-Id",
  "Access-Control-Expose-Headers": "X-Correlation-Id, Retry-After, Mcp-Session-Id",
};
const PASSTHROUGH_RES_HEADERS = ["content-type", "x-correlation-id", "retry-after", "mcp-session-id"] as const;
const IPV4_RE = /^(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/;

function isValidIp(ip: string): boolean {
  if (IPV4_RE.test(ip)) return true;
  if (!ip.includes(":") || ip.length > 45 || !/^[0-9a-fA-F:]+$/.test(ip)) return false;
  const halves = ip.split("::");
  if (halves.length > 2) return false;
  const left = halves[0] ? halves[0].split(":") : []; const right = halves[1] ? halves[1].split(":") : [];
  if ((halves.length === 1 && left.length !== 8) || (halves.length === 2 && left.length + right.length >= 8)) return false;
  return [...left, ...right].every((g) => /^[0-9a-fA-F]{1,4}$/.test(g));
}
const jsonError = (status: number, code: string, message: string, extra?: Record<string, string>): Response =>
  new Response(JSON.stringify({ error: { code, message } }), { status, headers: { ...CORS_HEADERS, "Content-Type": "application/json; charset=utf-8", ...(extra ?? {}) } });

function extractVerifiedEdgeIp(headers: Headers): string | null {
  for (const raw of [headers.get("x-vercel-forwarded-for"), headers.get("x-real-ip")]) {
    const first = raw?.split(",")[0]?.trim() ?? "";
    if (first && isValidIp(first)) return first;
  }
  return null;
}

async function readBoundedBody(request: Request, maxBytes: number): Promise<Uint8Array<ArrayBuffer> | null> {
  const cl = Number(request.headers.get("content-length"));
  if (Number.isFinite(cl) && cl > maxBytes) return null;
  if (!request.body) return new Uint8Array(new ArrayBuffer(0));
  const reader = request.body.getReader(); const chunks: Uint8Array[] = []; let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) { void reader.cancel().catch(() => {}); return null; }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const out = new Uint8Array(new ArrayBuffer(total)); let offset = 0;
  for (const c of chunks) { out.set(c, offset); offset += c.byteLength; }
  return out;
}

export async function handleMcpProxy(
  request: Request,
  env: McpProxyEnv = (globalThis as { process?: { env?: McpProxyEnv } }).process?.env ?? {},
  fetchImpl: typeof fetch = fetch
): Promise<Response> {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS_HEADERS });
  if (request.method !== "POST") return jsonError(405, "VALIDATION_ERROR", "Method not allowed", { Allow: "POST, OPTIONS" });
  const upstreamOrigin = env.API_UPSTREAM_ORIGIN?.trim().replace(/\/+$/, "");
  const edgeSecret = env.EDGE_PROXY_SECRET?.trim();
  if (!upstreamOrigin || !edgeSecret) return jsonError(503, "DEPENDENCY_NOT_READY", "MCP edge proxy not configured");

  const bodyBuf = await readBoundedBody(request, MAX_BODY_BYTES);
  if (!bodyBuf) return jsonError(413, "PAYLOAD_TOO_LARGE", "Request payload exceeds 64 KB limit");

  const forwardHeaders = new Headers({ "Content-Type": "application/json", Accept: "application/json", "X-Edge-Proxy-Secret": edgeSecret });
  const corr = request.headers.get("x-correlation-id");
  const sessionId = request.headers.get("mcp-session-id");
  if (corr) forwardHeaders.set("X-Correlation-Id", corr);
  if (sessionId) forwardHeaders.set("Mcp-Session-Id", sessionId);
  const clientIp = extractVerifiedEdgeIp(request.headers);
  if (clientIp) forwardHeaders.set("X-Forwarded-Client-Ip", clientIp);

  let upstreamRes: Response;
  try {
    upstreamRes = await fetchImpl(`${upstreamOrigin}/mcp`, { method: "POST", headers: forwardHeaders, body: bodyBuf, signal: AbortSignal.timeout(10_000) });
  } catch (err) {
    const isTimeout = err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");
    return jsonError(isTimeout ? 504 : 502, "DEPENDENCY_NOT_READY", isTimeout ? "Upstream MCP gateway timed out" : "Upstream MCP service unavailable");
  }
  const outHeaders = new Headers(CORS_HEADERS);
  for (const h of PASSTHROUGH_RES_HEADERS) {
    const v = upstreamRes.headers.get(h);
    if (v) outHeaders.set(h, v);
  }
  return new Response(upstreamRes.status === 202 ? null : await upstreamRes.arrayBuffer(), { status: upstreamRes.status, headers: outHeaders });
}

export async function POST(request: Request): Promise<Response> { return handleMcpProxy(request); }
export async function OPTIONS(request: Request): Promise<Response> { return handleMcpProxy(request); }
export default { fetch: (request: Request): Promise<Response> => handleMcpProxy(request) };
