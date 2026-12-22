import { createStore } from "zustand/vanilla";
import type { PharmacyInventoryItemDto, PublicBoardEntryDto } from "@carebasket/contracts/pharmacy";
import { StoreBridgeRegistry } from "@carebasket/runtime-bridge/action-adapter";

export interface GreenLeafState {
  inventoryByRxcui: Record<string, PharmacyInventoryItemDto>;
  publicBoardEntries: ReadonlyArray<PublicBoardEntryDto>;
  streamStatus: "idle" | "connected" | "reconnecting" | "offline";
  lastStreamEventId: string | null;
  setInventoryItems: (items: ReadonlyArray<PharmacyInventoryItemDto>) => void;
  syncSnapshot: (entries: ReadonlyArray<PublicBoardEntryDto>, eventId?: string) => void;
  applySseDelta: (eventName: "reservation.created" | "reservation.updated", entry: PublicBoardEntryDto, eventId?: string) => void;
  setStreamStatus: (status: GreenLeafState["streamStatus"]) => void;
}

export function createGreenLeafStore() {
  return createStore<GreenLeafState>((set) => ({
    inventoryByRxcui: {},
    publicBoardEntries: [],
    streamStatus: "idle",
    lastStreamEventId: null,
    setInventoryItems: (items) => {
      const map: Record<string, PharmacyInventoryItemDto> = {};
      for (const item of items) map[item.rxcui] = item;
      set({ inventoryByRxcui: map });
    },
    syncSnapshot: (entries, eventId) => set((prev) => ({
      publicBoardEntries: entries,
      lastStreamEventId: eventId ?? prev.lastStreamEventId,
    })),
    applySseDelta: (_eventName, entry, eventId) => set((prev) => {
      const active = entry.status === "RESERVED" || entry.status === "READY_FOR_PICKUP";
      const filtered = prev.publicBoardEntries.filter((e) => e.boardEntryId !== entry.boardEntryId);
      const next = active ? [entry, ...filtered] : filtered;
      return { publicBoardEntries: next, lastStreamEventId: eventId ?? prev.lastStreamEventId };
    }),
    setStreamStatus: (streamStatus) => set({ streamStatus }),
  }));
}

export const greenLeafStore = createGreenLeafStore();
StoreBridgeRegistry.register("greenleaf", greenLeafStore);
