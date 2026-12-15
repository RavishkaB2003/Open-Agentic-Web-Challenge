export interface ShelfItem {
  id: string; name: string; available: number; wholesaleCents: number; feeCents: number; totalCents: number;
}
export interface StaffTicket {
  id: string; maskedCode: string; status: "Reserved" | "Ready for Pickup" | "Completed" | "Cancelled";
  itemCount: number; totalCents: number; note: string; version: number;
}
export type HoldOutcome =
  | { kind: "confirmed"; code: string; totalCents: number }
  | { kind: "stock_updated"; message: string }
  | { kind: "pending_202"; message: string }
  | { kind: "error"; message: string };

export const GREENLEAF_SHELF: readonly ShelfItem[] = [
  { id: "atorva-20", name: "Atorvastatin 20 mg Tablet (30 tablets)", available: 240, wholesaleCents: 360, feeCents: 400, totalCents: 760 },
  { id: "metfor-500", name: "Metformin ER 500 mg Tablet (60 tablets)", available: 360, wholesaleCents: 420, feeCents: 400, totalCents: 820 },
  { id: "lisino-10", name: "Lisinopril 10 mg Tablet (30 tablets)", available: 300, wholesaleCents: 180, feeCents: 400, totalCents: 580 },
];

export const INITIAL_STAFF_TICKETS: readonly StaffTicket[] = [
  { id: "t1", maskedCode: "GL-****2X", status: "Reserved", itemCount: 2, totalCents: 1580, note: "Held for 23h 58m", version: 1 },
  { id: "t2", maskedCode: "GL-****9P", status: "Ready for Pickup", itemCount: 1, totalCents: 760, note: "Bagged at Counter", version: 2 },
];

const API_BASE =
  typeof import.meta !== "undefined" && import.meta.env && typeof import.meta.env.VITE_API_BASE_URL === "string"
    ? import.meta.env.VITE_API_BASE_URL.replace(/\/+$/, "")
    : "";

export async function submitPickupHoldRequest(input: { pin: string; attemptId: string }): Promise<HoldOutcome> {
  if (!API_BASE) {
    return { kind: "error", message: "GreenLeaf reservation service is not configured right now. Please try again later." };
  }
  try {
    const res = await fetch(`${API_BASE}/api/pharmacy/reservations`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": input.attemptId },
      body: JSON.stringify({ pin: input.pin }),
    });
    if (res.status === 409) return { kind: "stock_updated", message: "Atorvastatin 20 mg availability was just updated ($7.60 price unchanged)." };
    if (res.status === 202) return { kind: "pending_202", message: "Your hold is still finishing at GreenLeaf Pharmacy." };
    if (!res.ok) return { kind: "error", message: "Unable to complete pickup hold right now. Please try again." };
    const data = (await res.json()) as { reservationCode?: string; lockedTotalCents?: number };
    if (!data.reservationCode || typeof data.lockedTotalCents !== "number") {
      return { kind: "error", message: "Unexpected response from GreenLeaf Pharmacy. Please check your hold status before retrying." };
    }
    return { kind: "confirmed", code: data.reservationCode, totalCents: data.lockedTotalCents };
  } catch {
    return { kind: "error", message: "Unable to reach GreenLeaf Pharmacy. Check your connection and try again." };
  }
}
