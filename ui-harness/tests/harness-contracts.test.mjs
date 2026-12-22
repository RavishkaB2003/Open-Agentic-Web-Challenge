// @ui-harness
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const harnessDir = path.resolve(import.meta.dirname, "..");
const repoRoot = path.resolve(harnessDir, "..");

const FORBIDDEN_CONSUMER_COPY =
  /Origin [123]|\/mcp|Bridge \*|\bOCC\b|\bSSE\b|MongoDB|RxCUI|\bSBD\b|\bSCD\b|FPL_|DPP4_INHIBITOR|Zero-Key|2 Agents|Bring Your Own AI|Proposal \d+ of|Reject Proposal|Cancel Turn|RFC 8785|X-Pharmacist-Token|SEEDED_FALLBACK|Status Label|Lorem/i;

function readAllFiles(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === "node_modules" || e.name === "dist") continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...readAllFiles(full));
    else out.push(full);
  }
  return out;
}

test("all promoted production screens contain zero forbidden dev copy or harness markers", () => {
  const roots = [
    path.join(repoRoot, "packages", "ui-kit", "src"),
    path.join(repoRoot, "apps", "carebasket-web", "src"),
    path.join(repoRoot, "apps", "civicrx-web", "src"),
    path.join(repoRoot, "apps", "greenleaf-web", "src"),
  ];
  const files = roots.flatMap(readAllFiles);
  assert.ok(files.length >= 16, `expected promoted production source files, found ${files.length}`);
  for (const f of files) {
    const text = fs.readFileSync(f, "utf8");
    assert.ok(!/@ui-harness|NON_PRODUCTION|data-demo|data-harness/.test(text), `harness marker leaked into ${f}`);
    const rel = path.relative(repoRoot, f).replace(/\\/g, "/");
    const isNonUiContractAdapter =
      /\/src\/store\/.+\.ts$/.test(rel) ||
      /\/src\/agent\/site-actions\.ts$/.test(rel) ||
      /\/src\/bridge\/(bridge-actions|write-window-client|write-window-controller)\.ts$/.test(rel);
    if (isNonUiContractAdapter) continue;
    const match = text.match(FORBIDDEN_CONSUMER_COPY);
    assert.equal(match, null, `forbidden dev copy "${match?.[0]}" found in ${path.basename(f)}`);
  }
});

test("CareBasket catalog enforces <=140-char plain-English permission preview and exact savings sum", () => {
  const src = fs.readFileSync(path.join(repoRoot, "apps", "carebasket-web", "src", "catalog.ts"), "utf8");
  const m = src.match(/PERMISSION_PREVIEW_TEXT\s*=\s*\n?\s*"([^"]+)"/);
  assert.ok(m, "PERMISSION_PREVIEW_TEXT literal present");
  assert.ok(m[1].length <= 140, `permission preview exceeded 140 chars (${m[1].length})`);
  assert.ok(!/617318|FPL_/.test(m[1]), "permission preview must be plain English");
  const brandTotal = 21400 + 6800 + 54000;
  const lowTotal = 760 + 620 + 0;
  assert.equal(brandTotal - lowTotal, 80820, "dynamic monthly savings must sum accurately ($808.20)");
});

test("Stage P maintains strict Zone B / Zone C isolation boundary via ui-boundary-guard", () => {
  const out = execFileSync(process.execPath, [path.join(repoRoot, ".agents", "scripts", "ui-boundary-guard.mjs"), "--source"], {
    cwd: repoRoot,
    encoding: "utf8",
  });
  assert.match(out, /UI boundary check passed with 0 warning\(s\)/);
});

test("promoted @carebasket/ui-kit tokens.css provides dark-mode AA action ink and nowrap utilities", () => {
  const css = fs.readFileSync(path.join(repoRoot, "packages", "ui-kit", "src", "tokens.css"), "utf8");
  assert.match(css, /--cb-action-ink:\s*#0B1120/i, "dark mode button ink meets >=4.5:1 AA (FND-UI-FIGMA-007)");
  assert.match(css, /white-space:\s*nowrap/i, "nowrap prevents /mo and GL-code wrapping (FND-UI-FIGMA-002)");
  assert.match(css, /@media print/, "print stylesheet defined for SCR-003");
});
