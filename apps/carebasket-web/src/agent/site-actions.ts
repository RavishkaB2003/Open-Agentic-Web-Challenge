import { ApplySavingsPlanInputSchema, CompileDoctorPacketInputSchema, UpsertMedicationBasketInputSchema } from "@carebasket/contracts/agent-actions";
import { SEEDED_CATALOG_RXCUIS } from "@carebasket/contracts/common";
import { AgentWriteDiffGate } from "@carebasket/runtime-bridge";
import { createZustandActionAdapter, type ActionDefinition } from "@carebasket/runtime-bridge/action-adapter";
import { careBasketStore } from "../store/carebasket.store.ts";
import type { CareBasketState } from "../store/carebasket-slices.ts";

const CATALOG_SET = new Set<string>(SEEDED_CATALOG_RXCUIS);
export const CAREBASKET_ACTION_NAMES = [
  "get_workspace_state", "upsert_medication_basket", "apply_savings_plan", "compile_doctor_subsidy_packet",
] as const;

export const careBasketDiffGate = new AgentWriteDiffGate(careBasketStore);

const ACTIONS: ReadonlyArray<ActionDefinition<CareBasketState>> = [
  {
    name: "get_workspace_state",
    effect: "read",
    execute: ({ state }) => ({
      ok: true,
      data: {
        basketVersion: state.basketVersion,
        basketRxcuis: state.basketItems.map((i) => i.rxcui),
        fplBracket: state.deriveFplBracket(),
        insuranceTier: state.slyVault.insuranceTier,
        holdMaskedCode: state.privateReceipt?.maskedCode ?? null,
        holdStatus: state.privateReceipt?.status ?? null,
      },
    }),
  },
  {
    name: "upsert_medication_basket",
    effect: "write",
    execute: async ({ state, input }) => {
      const parsed = UpsertMedicationBasketInputSchema.safeParse(input);
      if (!parsed.success) return { ok: false, errorCode: "VALIDATION_ERROR", message: "Invalid basket input" };
      if (parsed.data.expectedBasketVersion !== state.basketVersion) return { ok: false, errorCode: "STALE_BASKET_VERSION", message: "Basket version changed; refresh workspace state" };
      if (!parsed.data.rxcuis.every((r) => CATALOG_SET.has(r))) return { ok: false, errorCode: "VALIDATION_ERROR", message: "Unknown medication identifier outside catalog" };
      const decision = await careBasketDiffGate.requestApproval({
        diffId: globalThis.crypto.randomUUID(), actionName: "upsert_medication_basket",
        summary: `Update basket to ${parsed.data.rxcuis.length} medication(s)`,
        beforeSnapshot: state.basketItems.map((i) => i.rxcui), afterSnapshot: parsed.data.rxcuis,
      });
      if (!decision.ok) return { ok: false, errorCode: "VISITOR_DECLINED_CHANGE", message: decision.message };
      if (careBasketStore.getState().basketVersion !== parsed.data.expectedBasketVersion) {
        return { ok: false, errorCode: "STALE_BASKET_VERSION", message: "Basket version changed while awaiting approval; refresh workspace state" };
      }
      careBasketStore.getState().setBasketItems(parsed.data.rxcuis.map((rxcui) => ({ rxcui, quantity: 30 })));
      return { ok: true, data: { basketVersion: careBasketStore.getState().basketVersion, rxcuis: parsed.data.rxcuis } };
    },
  },
  {
    name: "apply_savings_plan",
    effect: "write",
    execute: async ({ state, input }) => {
      const parsed = ApplySavingsPlanInputSchema.safeParse(input);
      if (!parsed.success) return { ok: false, errorCode: "VALIDATION_ERROR", message: "Invalid savings plan input" };
      if (parsed.data.expectedBasketVersion !== state.basketVersion) return { ok: false, errorCode: "STALE_BASKET_VERSION", message: "Basket version changed; refresh workspace state" };
      const decision = await careBasketDiffGate.requestApproval({
        diffId: globalThis.crypto.randomUUID(), actionName: "apply_savings_plan",
        summary: `Apply ${parsed.data.switches.length} generic switch(es) and ${parsed.data.matchedProgramIds.length} subsidy match(es)`,
        beforeSnapshot: state.comparisonResults, afterSnapshot: parsed.data,
      });
      if (!decision.ok) return { ok: false, errorCode: "VISITOR_DECLINED_CHANGE", message: decision.message };
      if (careBasketStore.getState().basketVersion !== parsed.data.expectedBasketVersion) {
        return { ok: false, errorCode: "STALE_BASKET_VERSION", message: "Basket version changed while awaiting approval; refresh workspace state" };
      }
      careBasketStore.getState().setComparisonResults({ switches: parsed.data.switches, matchedProgramIds: parsed.data.matchedProgramIds, quotedTotalCents: 0, updatedAtIso: new Date().toISOString() });
      return { ok: true, data: { basketVersion: careBasketStore.getState().basketVersion } };
    },
  },
  {
    name: "compile_doctor_subsidy_packet",
    effect: "irreversible",
    execute: ({ state, input }) => {
      const parsed = CompileDoctorPacketInputSchema.safeParse(input);
      if (!parsed.success) return { ok: false, errorCode: "VALIDATION_ERROR", message: "Invalid packet compile input" };
      if (parsed.data.expectedBasketVersion !== state.basketVersion) return { ok: false, errorCode: "STALE_BASKET_VERSION", message: "Basket version changed; refresh workspace state" };
      return { ok: true, data: { packetReady: true, maskedCode: state.privateReceipt?.maskedCode ?? null, quotedTotalCents: parsed.data.quotedTotalCents, basketVersion: state.basketVersion } };
    },
  },
];

const adapter = createZustandActionAdapter<CareBasketState>({ storeName: "carebasket", frontAgentName: "carebasket_concierge", actions: ACTIONS });
export const invokeCareBasketAction = (actionName: string, input: unknown, invocationAgentName = "carebasket_concierge") =>
  adapter.invoke(actionName, input, invocationAgentName);
