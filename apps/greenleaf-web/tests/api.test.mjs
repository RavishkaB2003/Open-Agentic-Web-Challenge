import test from "node:test";
import assert from "node:assert/strict";
import { submitPickupHoldRequest } from "../src/api.ts";

test("submitPickupHoldRequest fails closed when VITE_API_BASE_URL is unset", async () => {
  const res = await submitPickupHoldRequest({ pin: "1234", attemptId: "att-1" });
  assert.equal(res.kind, "error");
  assert.match(res.message, /not configured/i);
});
