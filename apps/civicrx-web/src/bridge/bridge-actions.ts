import { StoreBridgeRegistry } from "@carebasket/runtime-bridge/action-adapter";

interface CivicRxReadableStore {
  getPageFacts: () => {
    searchQuery: string;
    resultCount: number;
    visibleRxcuis: string[];
    selectedRxcui: string | null;
    subsidyMatchCount: number;
    sourceMode: string;
  };
}

export const CIVICRX_BRIDGE_ACTIONS = {
  get_civicrx_page_facts: {
    name: "get_civicrx_page_facts",
    effect: "read" as const,
    callerOrigins: ["*"] as const,
    async run() {
      const store = StoreBridgeRegistry.get<CivicRxReadableStore>("civicrx");
      const facts = store?.getState().getPageFacts() ?? {
        searchQuery: "", resultCount: 0, visibleRxcuis: [], selectedRxcui: null, subsidyMatchCount: 0, sourceMode: "SEEDED_FALLBACK",
      };
      return { ok: true as const, data: facts };
    },
  },
};
