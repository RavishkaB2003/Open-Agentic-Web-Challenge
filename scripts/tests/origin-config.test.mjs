import assert from "node:assert/strict";
import test from "node:test";
import { assertNoLoopbackInText, resolveOriginConfig, rewriteOriginStrings } from "../origin-config.mjs";
import { buildAndCheckAllNetworks } from "../build-all-networks.mjs";

const PROD_ENV = {
  CAREBASKET_ORIGIN: "https://carebasket.civic-health.org",
  CIVICRX_ORIGIN: "https://civicrx.civic-health.org",
  GREENLEAF_ORIGIN: "https://greenleaf.civic-health.org",
  RXGUARD_ORIGIN: "https://rxguard.civic-health.org",
  REQUIRE_HTTPS_ORIGINS: "true",
};

test("resolveOriginConfig supports local dev defaults and enforces HTTPS non-loopback in production", () => {
  const dev = resolveOriginConfig({}, { requireHttps: false });
  assert.equal(dev.carebasket, "http://localhost:5173");
  assert.equal(dev.civicrx, "http://127.0.0.1:5174");
  assert.equal(dev.greenleaf, "http://[::1]:5175");

  const prod = resolveOriginConfig(PROD_ENV, { requireHttps: true });
  assert.equal(prod.carebasket, "https://carebasket.civic-health.org");
  assert.equal(prod.greenleaf, "https://greenleaf.civic-health.org");

  assert.throws(() => resolveOriginConfig({}, { requireHttps: true }), /must be a non-loopback https/);
  assert.throws(() => resolveOriginConfig({ ...PROD_ENV, GREENLEAF_ORIGIN: "http://greenleaf.civic-health.org" }, { requireHttps: true }), /non-loopback https/);
  assert.throws(() => resolveOriginConfig({ ...PROD_ENV, CAREBASKET_ORIGIN: "https://localhost:5173" }, { requireHttps: true }), /non-loopback https/);
});

test("rewriteOriginStrings replaces all 3 dev origins and buildAndCheckAllNetworks passes with --require-https", () => {
  const prod = resolveOriginConfig(PROD_ENV, { requireHttps: true });
  const sample = '{"cb":"http://localhost:5173","cx":"http://127.0.0.1:5174","gl":"http://[::1]:5175"}';
  const rewritten = rewriteOriginStrings(sample, prod);
  assert.equal(rewritten.includes("https://carebasket.civic-health.org"), true);
  assert.equal(rewritten.includes("https://civicrx.civic-health.org"), true);
  assert.equal(rewritten.includes("https://greenleaf.civic-health.org"), true);
  assertNoLoopbackInText(rewritten, "sample");
  assert.throws(() => assertNoLoopbackInText(sample, "sample"), /non-HTTPS or loopback/);

  const checked = buildAndCheckAllNetworks(process.cwd(), true, { requireHttps: true, env: PROD_ENV });
  assert.equal(checked.length, 3);
});
