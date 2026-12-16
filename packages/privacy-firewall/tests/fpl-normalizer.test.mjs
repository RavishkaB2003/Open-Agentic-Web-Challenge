import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { computeFplBaselineUsd, computeFplBracket } from "../src/fpl-bracket-normalizer.ts";

test("BND-03 package.json declares strictly zero runtime dependencies", () => {
  const pkg = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, "../package.json"), "utf8"));
  assert.deepEqual(pkg.dependencies, {});
});

test("PRIV-003 computeFplBracket maps household income and size to 5 coarse FPL brackets", () => {
  assert.equal(computeFplBaselineUsd(2), 21_150);
  assert.equal(computeFplBracket(28_000, 2), "FPL_UNDER_135");
  assert.equal(computeFplBracket(30_000, 2), "FPL_135_150");
  assert.equal(computeFplBracket(32_000, 2), "FPL_150_250");
  assert.equal(computeFplBracket(70_000, 2), "FPL_250_400");
  assert.equal(computeFplBracket(90_000, 2), "FPL_OVER_400");
  assert.throws(() => computeFplBracket(-1, 2), RangeError);
  assert.throws(() => computeFplBracket(Number.NaN, 2), RangeError);
  assert.throws(() => computeFplBracket(30_000, 9), RangeError);
});
