import { createStore } from "zustand/vanilla";
import type { AssistanceProgramDto, CatalogSourceMode, DrugCatalogItemDto } from "@carebasket/contracts/drugs";
import { StoreBridgeRegistry } from "@carebasket/runtime-bridge/action-adapter";

export interface CivicRxPageFactsDto {
  searchQuery: string;
  resultCount: number;
  visibleRxcuis: string[];
  selectedRxcui: string | null;
  subsidyMatchCount: number;
  sourceMode: CatalogSourceMode;
}

export interface CivicRxState {
  searchQuery: string;
  searchResults: ReadonlyArray<DrugCatalogItemDto>;
  selectedRxcui: string | null;
  subsidyMatches: ReadonlyArray<AssistanceProgramDto>;
  sourceMode: CatalogSourceMode;
  setSearchQuery: (q: string) => void;
  setSearchResults: (items: ReadonlyArray<DrugCatalogItemDto>) => void;
  setSelectedRxcui: (rxcui: string | null) => void;
  setSubsidyMatches: (matches: ReadonlyArray<AssistanceProgramDto>) => void;
  setSourceMode: (mode: CatalogSourceMode) => void;
  getPageFacts: () => CivicRxPageFactsDto;
}

export function createCivicRxStore() {
  return createStore<CivicRxState>((set, get) => ({
    searchQuery: "",
    searchResults: [],
    selectedRxcui: null,
    subsidyMatches: [],
    sourceMode: "SEEDED_FALLBACK",
    setSearchQuery: (searchQuery) => set({ searchQuery }),
    setSearchResults: (searchResults) => set({ searchResults }),
    setSelectedRxcui: (selectedRxcui) => set({ selectedRxcui }),
    setSubsidyMatches: (subsidyMatches) => set({ subsidyMatches }),
    setSourceMode: (sourceMode) => set({ sourceMode }),
    getPageFacts: () => {
      const s = get();
      return {
        searchQuery: s.searchQuery,
        resultCount: s.searchResults.length,
        visibleRxcuis: s.searchResults.slice(0, 15).map((d) => d.rxcui),
        selectedRxcui: s.selectedRxcui,
        subsidyMatchCount: s.subsidyMatches.length,
        sourceMode: s.sourceMode,
      };
    },
  }));
}

export const civicRxStore = createCivicRxStore();
StoreBridgeRegistry.register("civicrx", civicRxStore);
