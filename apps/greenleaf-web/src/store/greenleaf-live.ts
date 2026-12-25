import { DISPENSING_FEE_CENTS, type PharmacyInventoryItemDto, type PublicBoardEntryDto, type ReservationReceiptDto } from "@carebasket/contracts/pharmacy";
import { GREENLEAF_SHELF, type HoldOutcome, type ShelfItem, type StaffTicket } from "../api.ts";
import { greenLeafStore } from "./greenleaf.store.ts";

const DEFAULT_HOLD_RXCUI = "861007";

export function getGreenLeafApiBase(): string {
  const raw = typeof import.meta !== "undefined" && import.meta.env && typeof import.meta.env.VITE_API_BASE_URL === "string"
    ? import.meta.env.VITE_API_BASE_URL : "";
  return raw.replace(/\/+$/, "");
}

export function mapInventoryDtoToShelfItem(dto: PharmacyInventoryItemDto): ShelfItem {
  const wholesaleCents = dto.unitNadacCents * 30;
  return {
    id: dto.rxcui,
    name: `${dto.displayName} (30 tablets)`,
    available: dto.availableUnits,
    wholesaleCents,
    feeCents: DISPENSING_FEE_CENTS,
    totalCents: wholesaleCents + DISPENSING_FEE_CENTS,
  };
}

export function mapBoardEntryToStaffTicket(entry: PublicBoardEntryDto): StaffTicket {
  const statusMap: Record<PublicBoardEntryDto["status"], StaffTicket["status"]> = {
    RESERVED: "Reserved",
    READY_FOR_PICKUP: "Ready for Pickup",
    COMPLETED: "Completed",
    CANCELLED: "Cancelled",
    EXPIRED: "Cancelled",
  };
  const hoursLeft = Math.max(0, Math.round((Date.parse(entry.expiresAt) - Date.now()) / 3_600_000));
  const note = entry.status === "READY_FOR_PICKUP" ? "Bagged at Counter" : `Held for ${hoursLeft}h`;
  return {
    id: entry.boardEntryId,
    maskedCode: entry.maskedCode,
    status: statusMap[entry.status],
    itemCount: entry.itemCount,
    totalCents: entry.lockedTotalCents,
    note,
    version: entry.version,
  };
}

export function subscribeGreenLeafUiState(cb: { onShelf: (items: ShelfItem[]) => void; onTickets?: (tickets: StaffTicket[]) => void }): () => void {
  return greenLeafStore.subscribe((state) => {
    const inv = Object.values(state.inventoryByRxcui);
    if (inv.length > 0) cb.onShelf(inv.map(mapInventoryDtoToShelfItem));
    if (cb.onTickets) cb.onTickets(state.publicBoardEntries.map(mapBoardEntryToStaffTicket));
  });
}

export async function fetchGreenLeafInventory(
  opts: { apiBase?: string; fetchImpl?: typeof globalThis.fetch } = {},
): Promise<{ items: ShelfItem[]; offlineFallback: boolean }> {
  const apiBase = opts.apiBase ?? getGreenLeafApiBase();
  if (!apiBase) return { items: [...GREENLEAF_SHELF], offlineFallback: false };
  try {
    const res = await (opts.fetchImpl ?? globalThis.fetch)(`${apiBase}/api/pharmacy/inventory`, { headers: { accept: "application/json" } });
    if (!res.ok) return { items: [...GREENLEAF_SHELF], offlineFallback: true };
    const data = (await res.json()) as { items?: PharmacyInventoryItemDto[] };
    const dtos = Array.isArray(data.items) ? data.items : [];
    if (dtos.length > 0) greenLeafStore.getState().setInventoryItems(dtos);
    const mapped = dtos.map(mapInventoryDtoToShelfItem);
    return { items: mapped.length ? mapped : [...GREENLEAF_SHELF], offlineFallback: false };
  } catch { return { items: [...GREENLEAF_SHELF], offlineFallback: true }; }
}

export async function submitLivePickupHold(
  input: { itemId?: string; quantity?: 30 | 60 | 90; pin: string; attemptId: string },
  opts: { apiBase?: string; fetchImpl?: typeof globalThis.fetch } = {},
): Promise<HoldOutcome> {
  const apiBase = opts.apiBase ?? getGreenLeafApiBase();
  if (!apiBase) return { kind: "error", message: "GreenLeaf reservation service is not configured right now. Please try again later." };
  const rxcui = input.itemId && /^\d{2,12}$/.test(input.itemId) ? input.itemId : DEFAULT_HOLD_RXCUI;
  const quantity = input.quantity ?? 30;
  const fetchFn = opts.fetchImpl ?? globalThis.fetch;
  try {
    const qRes = await fetchFn(`${apiBase}/api/pharmacy/quotes`, {
      method: "POST", headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ items: [{ rxcui, quantity }] }),
    });
    if (!qRes.ok) return { kind: "error", message: "Unable to get a live price quote right now. Please try again." };
    const quote = (await qRes.json()) as { lines?: Array<{ rxcui: string; quantity: 30 | 60 | 90; unitNadacCents: number; inventoryVersion: number }> };
    const line = quote.lines?.[0];
    if (!line) return { kind: "error", message: "Selected medication is currently unavailable." };
    const res = await fetchFn(`${apiBase}/api/pharmacy/reservations`, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json", "idempotency-key": input.attemptId },
      body: JSON.stringify({
        items: [{ rxcui: line.rxcui, quantity: line.quantity, expectedInventoryVersion: line.inventoryVersion, quotedUnitNadacCents: line.unitNadacCents }],
        pin: input.pin,
        counterInitials: null,
      }),
    });
    if (res.status === 409) { void fetchGreenLeafInventory(opts); return { kind: "stock_updated", message: "Shelf availability was just updated. Please review the latest price and confirm again." }; }
    if (res.status === 202) return { kind: "pending_202", message: "Your hold is still finishing at GreenLeaf Pharmacy." };
    if (!res.ok) return { kind: "error", message: "Unable to complete pickup hold right now. Please try again." };
    const receipt = (await res.json()) as Partial<ReservationReceiptDto>;
    if (!receipt.reservationCode || typeof receipt.lockedTotalCents !== "number") {
      return { kind: "error", message: "Unexpected response from GreenLeaf Pharmacy. Please check your hold status before retrying." };
    }
    return { kind: "confirmed", code: receipt.reservationCode, totalCents: receipt.lockedTotalCents };
  } catch { return { kind: "error", message: "Unable to reach GreenLeaf Pharmacy. Check your connection and try again." }; }
}
