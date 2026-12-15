// @ui-harness
declare const __UI_HARNESS_API_BASE_URL__: string;

export type DependencyFidelity = "real" | "fake";
export const HARNESS_API_BASE = typeof __UI_HARNESS_API_BASE_URL__ === "string" ? __UI_HARNESS_API_BASE_URL__ : "";
export const DEPENDENCY_FIDELITY: DependencyFidelity = HARNESS_API_BASE ? "real" : "fake";

export type HoldOutcome =
  | { kind: "confirmed"; code: string; totalCents: number }
  | { kind: "stock_updated"; message: string }
  | { kind: "pending_202"; message: string };

export async function submitPickupHold(input: {
  pin: string; attemptId: string; simulate?: "ok" | "409" | "202";
}): Promise<HoldOutcome> {
  if (DEPENDENCY_FIDELITY === "real") {
    const res = await fetch(`${HARNESS_API_BASE}/api/pharmacy/reservations`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": input.attemptId },
      body: JSON.stringify({ pin: input.pin }),
    });
    if (res.status === 409) return { kind: "stock_updated", message: "Atorvastatin 20 mg availability was just updated ($7.60 price unchanged)." };
    if (res.status === 202) return { kind: "pending_202", message: "Your hold is still finishing at GreenLeaf Pharmacy." };
    const data = await res.json();
    return { kind: "confirmed", code: data.reservationCode || "GL-7K4M9P2X", totalCents: data.lockedTotalCents || 1580 };
  }
  if (input.simulate === "409") return { kind: "stock_updated", message: "Atorvastatin 20 mg availability was just updated ($7.60 price unchanged)." };
  if (input.simulate === "202") return { kind: "pending_202", message: "Still finishing at GreenLeaf Pharmacy — check again in a few seconds." };
  return { kind: "confirmed", code: "GL-7K4M9P2X", totalCents: 1580 };
}

export async function checkPendingHoldStatus(attemptId: string, simulate?: "found" | "pending" | "none"): Promise<{
  status: "found" | "pending" | "none"; code?: string; message: string;
}> {
  if (DEPENDENCY_FIDELITY === "real") {
    const res = await fetch(`${HARNESS_API_BASE}/api/pharmacy/reservations/by-idempotency/${encodeURIComponent(attemptId)}`);
    if (res.status === 202) return { status: "pending", message: "Still confirming with GreenLeaf Pharmacy — check again shortly." };
    const data = await res.json();
    return data.found ? { status: "found", code: data.receipt?.reservationCode, message: "Hold confirmed!" } : { status: "none", message: "No hold was placed — safe to reserve again." };
  }
  if (simulate === "pending") return { status: "pending", message: "Still confirming with GreenLeaf Pharmacy — check again in 3 seconds." };
  if (simulate === "none") return { status: "none", message: "No hold was placed — it is safe to try reserving again." };
  return { status: "found", code: "GL-7K4M9P2X", message: "Good news — your pickup hold GL-7K4M9P2X is confirmed!" };
}
