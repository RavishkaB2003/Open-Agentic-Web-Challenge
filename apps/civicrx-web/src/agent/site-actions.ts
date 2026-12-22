import { createZustandActionAdapter, type ActionDefinition } from "@carebasket/runtime-bridge/action-adapter";
import "../store/civicrx.store.ts";
import type { CivicRxState } from "../store/civicrx.store.ts";

export const CIVICRX_ACTION_NAMES = ["get_civicrx_page_facts"] as const;

const ACTIONS: ReadonlyArray<ActionDefinition<CivicRxState>> = [
  {
    name: "get_civicrx_page_facts",
    effect: "read",
    execute: ({ state }) => ({ ok: true, data: state.getPageFacts() }),
  },
];

const adapter = createZustandActionAdapter<CivicRxState>({ storeName: "civicrx", frontAgentName: "civicrx_advisor", actions: ACTIONS });
export const invokeCivicRxAction = (actionName: string, input: unknown, invocationAgentName = "civicrx_advisor") =>
  adapter.invoke(actionName, input, invocationAgentName);
