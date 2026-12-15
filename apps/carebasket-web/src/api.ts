import type { HoldRecoveryResult } from "./types";

const API_BASE =
  typeof import.meta !== "undefined" && import.meta.env && typeof import.meta.env.VITE_API_BASE_URL === "string"
    ? import.meta.env.VITE_API_BASE_URL.replace(/\/+$/, "")
    : "";

export const GREENLEAF_ORIGIN_URL =
  typeof import.meta !== "undefined" && import.meta.env && typeof import.meta.env.VITE_GREENLEAF_URL === "string"
    ? import.meta.env.VITE_GREENLEAF_URL.replace(/\/+$/, "")
    : "http://127.0.0.1:5175";

export async function checkHoldStatusByIdempotency(attemptId: string): Promise<HoldRecoveryResult> {
  if (!API_BASE) {
    return {
      status: "error",
      message: "Still unable to reach GreenLeaf Pharmacy. Your pending check stays saved in this tab.",
    };
  }
  try {
    const res = await fetch(`${API_BASE}/api/pharmacy/reservations/by-idempotency/${encodeURIComponent(attemptId)}`);
    if (res.status === 202) {
      return { status: "pending", message: "Still confirming with GreenLeaf Pharmacy — check again shortly." };
    }
    if (!res.ok) {
      return { status: "error", message: "Still unable to reach GreenLeaf Pharmacy. Your pending check stays saved in this tab." };
    }
    const data = (await res.json()) as { found?: boolean; receipt?: { reservationCode?: string } };
    if (data.found && data.receipt?.reservationCode) {
      return {
        status: "found",
        code: data.receipt.reservationCode,
        message: `Good news — your pickup hold ${data.receipt.reservationCode} is confirmed!`,
      };
    }
    return { status: "none", message: "No hold was placed — it is safe to try reserving again." };
  } catch {
    return { status: "error", message: "Still unable to reach GreenLeaf Pharmacy. Your pending check stays saved in this tab." };
  }
}
