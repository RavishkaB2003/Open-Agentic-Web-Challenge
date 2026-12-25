import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { findMissingFullStackKeys, loadLocalEnv, parseDotEnv } from "../load-local-env.mjs";

test("parseDotEnv handles quotes, comments, and CRLF cleanly", () => {
  const parsed = parseDotEnv('# comment\r\nPORT=8787\r\nMONGODB_URI="mongodb+srv://user:pass@cluster.test/cb"\r\nEMPTY=\r\n');
  assert.equal(parsed.PORT, "8787");
  assert.equal(parsed.MONGODB_URI, "mongodb+srv://user:pass@cluster.test/cb");
  assert.equal(parsed.EMPTY, "");
});

test("loadLocalEnv preserves explicit shell vars and defaults VITE_API_BASE_URL + VITE_GREENLEAF_URL", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cb-env-"));
  try {
    fs.writeFileSync(path.join(tmp, ".env"), "PORT=9100\nMONGODB_URI=mongodb://file-uri\n");
    const merged = loadLocalEnv(tmp, { MONGODB_URI: "mongodb://shell-override" });
    assert.equal(merged.MONGODB_URI, "mongodb://shell-override");
    assert.equal(merged.VITE_API_BASE_URL, "http://127.0.0.1:9100");
    assert.equal(merged.VITE_GREENLEAF_URL, "http://[::1]:5175");
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test("findMissingFullStackKeys returns only key names when required .env entries are absent", () => {
  const missing = findMissingFullStackKeys({ MONGODB_URI: "mongodb+srv://test" });
  assert.ok(missing.includes("OTARI_API_KEY"));
  assert.ok(missing.includes("BACKUP_LLM_API_KEY"));
  assert.ok(!missing.includes("MONGODB_URI"));
});
