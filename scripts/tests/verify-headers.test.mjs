import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { parseCloudflareHeaders, verifyAppHeaders } from "../verify-headers.mjs";

test("verify-headers parses Cloudflare _headers and rejects wildcard frame-ancestors or invalid CSP3", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cb-hdr-"));
  try {
    fs.mkdirSync(path.join(tmp, "public"), { recursive: true });
    fs.writeFileSync(path.join(tmp, "vercel.json"), JSON.stringify({
      headers: [{ source: "/(.*)", headers: [{ key: "Content-Security-Policy", value: "frame-ancestors 'none'; connect-src http://[::1]:*" }] }],
      rewrites: [{ source: "/(.*)", destination: "/index.html" }],
    }));
    fs.writeFileSync(path.join(tmp, "public", "_headers"), "/*\n  X-Frame-Options: DENY\n");
    const parsed = parseCloudflareHeaders("/\n  Cross-Origin-Opener-Policy: same-origin-allow-popups\n");
    assert.equal(parsed.get("/")["cross-origin-opener-policy"], "same-origin-allow-popups");
    const errs = verifyAppHeaders(tmp, "test-app");
    assert.ok(errs.some((e) => e.includes("http://[::1]:*")));
    assert.ok(errs.some((e) => e.includes("wildcard")));
    assert.ok(errs.some((e) => e.includes("SEC-011")));
    assert.ok(errs.some((e) => e.includes("non-SPA 404")));
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});
