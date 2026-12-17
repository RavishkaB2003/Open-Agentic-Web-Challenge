import test from "node:test";
import assert from "node:assert/strict";
import { CruseFormSanitizer } from "../src/cruse-form-sanitizer.ts";

test("OPP-S3-009 / SEC-009 strips obfuscated PII/PIN/password/autocomplete/x-ui fields and blocks bundled irreversible forms", () => {
  const sanitizer = new CruseFormSanitizer();
  const result = sanitizer.sanitize([
    {
      kind: "form", id: "f1", title: "Choose Quantity", submitActionId: "upsert_medication_basket", effect: "write",
      fields: [
        { name: "quantity", label: "Days Supply", type: "select", options: ["30", "60", "90"] },
        { name: "user_P.I.N", label: "Verify Code", type: "text" },
        { name: "s_s_n", label: "Tax ID", type: "text" },
        { name: "a", label: "Contact", type: "text", autocomplete: "tel" },
        { name: "b", label: "Secret", type: "text", format: "password" },
        { name: "c", label: "Bracket", type: "select", "x-ui": { enumLabels: ["Annual Income"] } },
      ],
    },
    { kind: "form", id: "f2", title: "Reserve Hold", submitActionId: "reserve_pickup_basket", effect: "irreversible", bundledActionIds: ["upsert_medication_basket"], fields: [{ name: "quantity", label: "Qty", type: "number" }] },
  ]);
  assert.equal(result.nodes.length, 1);
  assert.deepEqual(result.nodes[0].fields.map((f) => f.name), ["quantity"]);
  assert.equal(result.strippedFieldCount, 5);
  assert.ok(result.blockedReasons.includes("BLOCKED_BUNDLED_IRREVERSIBLE_FORM"));
});
