import { DISPENSING_FEE_CENTS } from "@carebasket/contracts/pharmacy";
import { createZustandActionAdapter, type ActionDefinition } from "@carebasket/runtime-bridge/action-adapter";
import "../store/greenleaf.store.ts";
import type { GreenLeafState } from "../store/greenleaf.store.ts";

export const GREENLEAF_SITE_ACTION_NAMES = ["check_stock_and_price", "get_pickup_board_summary"] as const;

const ACTIONS: ReadonlyArray<ActionDefinition<GreenLeafState>> = [
  {
    name: "check_stock_and_price",
    effect: "read",
    execute: ({ state, input }) => {
      const rxcuis = Array.isArray((input as { rxcuis?: unknown } | null)?.rxcuis) ? ((input as { rxcuis: string[] }).rxcuis).slice(0, 12) : Object.keys(state.inventoryByRxcui);
      const items = rxcuis.map((r) => state.inventoryByRxcui[r]).filter((x): x is NonNullable<typeof x> => Boolean(x)).map((s) => ({
        rxcui: s.rxcui, displayName: s.displayName, availableUnits: s.availableUnits,
        unitNadacCents: s.unitNadacCents, dispensingFeeCents: DISPENSING_FEE_CENTS,
        thirtyDayTotalCents: s.unitNadacCents * 30 + DISPENSING_FEE_CENTS, version: s.version,
      }));
      return { ok: true, data: { pharmacyId: "greenleaf-001", items } };
    },
  },
  {
    name: "get_pickup_board_summary",
    effect: "read",
    execute: ({ state }) => ({
      ok: true,
      data: {
        activeCount: state.publicBoardEntries.length,
        streamStatus: state.streamStatus,
        entries: state.publicBoardEntries.map((e) => ({
          boardEntryId: e.boardEntryId, maskedCode: e.maskedCode, status: e.status,
          stagedBy: e.stagedBy, itemCount: e.itemCount, lockedTotalCents: e.lockedTotalCents, version: e.version,
        })),
      },
    }),
  },
];

const adapter = createZustandActionAdapter<GreenLeafState>({ storeName: "greenleaf", frontAgentName: "greenleaf_pharmacist_desk", actions: ACTIONS });
export const invokeGreenLeafAction = (actionName: string, input: unknown, invocationAgentName = "greenleaf_pharmacist_desk") =>
  adapter.invoke(actionName, input, invocationAgentName);
