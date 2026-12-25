import { StoreBridgeRegistry } from "@carebasket/runtime-bridge/action-adapter";
import { ALLOWED_WRITE_CALLER_ORIGINS } from "./allowed-origins.ts";

interface GreenLeafReadableStore {
  inventoryByRxcui: Record<string, { rxcui: string; displayName: string; availableUnits: number; unitNadacCents: number; version: number }>;
}

export { ALLOWED_WRITE_CALLER_ORIGINS };

export const GREENLEAF_BRIDGE_ACTIONS = {
  check_stock_and_price: {
    name: "check_stock_and_price",
    effect: "read" as const,
    callerOrigins: ["*"] as const,
    async run(args: { rxcuis?: ReadonlyArray<string> } = {}) {
      const store = StoreBridgeRegistry.get<GreenLeafReadableStore>("greenleaf");
      const inv = store?.getState().inventoryByRxcui ?? {};
      const keys = Array.isArray(args.rxcuis) ? args.rxcuis.slice(0, 12) : Object.keys(inv);
      const items = keys.map((r) => inv[r]).filter(Boolean).map((s) => ({
        rxcui: s!.rxcui, displayName: s!.displayName, availableUnits: s!.availableUnits,
        unitNadacCents: s!.unitNadacCents, dispensingFeeCents: 400, thirtyDayTotalCents: s!.unitNadacCents * 30 + 400, version: s!.version,
      }));
      return { ok: true as const, data: { pharmacyId: "greenleaf-001", items } };
    },
  },
  reserve_pickup_basket: {
    name: "reserve_pickup_basket",
    effect: "irreversible" as const,
    confirmsInWindow: true as const,
    callerOrigins: ALLOWED_WRITE_CALLER_ORIGINS,
    windowPath: "/bridge/reserve-popup.html",
    async start(args: unknown, context: { callerOrigin: string; apiBaseUrl?: string }) {
      const modUrl = "/bridge/write-window.js";
      const mod = (await import(/* @vite-ignore */ modUrl)) as {
        WriteWindow: { start: (a: unknown, c: { callerOrigin: string; apiBaseUrl?: string }) => Promise<unknown> };
      };
      return mod.WriteWindow.start(args, context);
    },
  },
};
