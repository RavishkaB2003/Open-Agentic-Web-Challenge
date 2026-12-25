import { createStore } from "zustand/vanilla";
import { StoreBridgeRegistry } from "@carebasket/runtime-bridge/action-adapter";
import { computeVaultFplBracket, createInitialCareBasketData, type CareBasketState } from "./carebasket-slices.ts";

export function createCareBasketStore() {
  return createStore<CareBasketState>((set, get) => ({
    ...createInitialCareBasketData(),
    deriveFplBracket: () => computeVaultFplBracket(get().slyVault),
    setSlyProfile: (patch) => set((prev) => ({ slyVault: { ...prev.slyVault, ...patch } })),
    setBasketItems: (items) => set((prev) => ({ basketItems: items.slice(0, 6), basketVersion: prev.basketVersion + 1 })),
    setComparisonResults: (snapshot) => set((prev) => ({ comparisonResults: snapshot, basketVersion: prev.basketVersion + 1 })),
    setPrivateReceipt: (receipt) => set({ privateReceipt: receipt }),
    appendPrivacyLedgerEntry: (entry) => set((prev) => ({ privacyLedger: [...prev.privacyLedger.slice(-199), entry] })),
    setAccessibilityMode: (mode) => set({ accessibilityMode: mode }),
    wipeAllLocalData: () => set({ ...createInitialCareBasketData() }),
  }));
}

export function selectCareBasketSlyData(s: Pick<CareBasketState, "slyVault" | "basketItems">) {
  return {
    householdIncomeUsd: s.slyVault.householdIncomeUsd ?? undefined,
    allergies: s.slyVault.allergies,
    redactedPiiSpans: s.slyVault.redactedPiiSpans,
    activeCatalogRxcuis: s.basketItems.map((i) => i.rxcui),
  };
}

export const careBasketStore = createCareBasketStore();
StoreBridgeRegistry.register("carebasket", careBasketStore);
