import assert from "node:assert/strict";
import test from "node:test";
import { AssistanceProgramSchema } from "@carebasket/contracts/drugs";
import { SubsidyMatcherService } from "../../src/application/services/civicrx/subsidy-matcher.service.ts";
import { createInMemoryCivicRxRepos } from "../doubles/in-memory-civicrx-repos.mjs";

test("SubsidyMatcherService matches by RxCUI and genericGroupId, ranks deterministically, and validates DTOs", async () => {
  const { drugRepo, assistanceRepo } = createInMemoryCivicRxRepos();
  const svc = new SubsidyMatcherService({ drugRepo, assistanceRepo });

  const lisRes = await svc.evaluate({ rxcuis: ["197361", "861007"], fplBracket: "FPL_UNDER_135", insuranceTier: "MEDICARE_PART_D" });
  assert.ok(lisRes.matches.length >= 1);
  for (const m of lisRes.matches) AssistanceProgramSchema.parse(m);
  for (let i = 1; i < lisRes.matches.length; i += 1) {
    assert.ok(lisRes.matches[i - 1].estimatedMonthlyOutOfPocketCents <= lisRes.matches[i].estimatedMonthlyOutOfPocketCents);
  }

  const spapRes = await svc.evaluate({ rxcuis: ["861007"], fplBracket: "FPL_150_250", insuranceTier: "MEDICARE_PART_D" });
  assert.ok(spapRes.matches.some((m) => m.programId === "state-spap-senior-rx-relief" && m.estimatedMonthlyOutOfPocketCents === 1500));
});

test("SubsidyMatcherService strictly rejects raw household_income fields (PRIV-003)", async () => {
  const { drugRepo, assistanceRepo } = createInMemoryCivicRxRepos();
  const svc = new SubsidyMatcherService({ drugRepo, assistanceRepo });

  await assert.rejects(
    () => svc.evaluate({ rxcuis: ["861007"], fplBracket: "FPL_UNDER_135", insuranceTier: "UNINSURED_CASH", household_income: 28000 }),
    /Unrecognized key/i
  );
  await assert.rejects(
    () => svc.evaluate({ rxcuis: ["861007", "861007"], fplBracket: "FPL_UNDER_135", insuranceTier: "UNINSURED_CASH" }),
    /Duplicate rxcui/i
  );
});
