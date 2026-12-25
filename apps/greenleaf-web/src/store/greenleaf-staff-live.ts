import type { PublicBoardEntryDto } from "@carebasket/contracts/pharmacy";
import { INITIAL_STAFF_TICKETS, type StaffTicket } from "../api.ts";
import { getGreenLeafApiBase, mapBoardEntryToStaffTicket } from "./greenleaf-live.ts";
import { greenLeafStore } from "./greenleaf.store.ts";

export interface StaffActionResult { ok: boolean; ticket?: StaffTicket; message?: string; conflict?: boolean; }
export interface EventSourceLike {
  addEventListener: (type: string, fn: (ev: { data?: string; lastEventId?: string }) => void) => void;
  onerror: ((ev: unknown) => void) | null; onopen: ((ev: unknown) => void) | null; close: () => void;
}

export async function fetchPublicBoardLive(opts: { apiBase?: string; fetchImpl?: typeof globalThis.fetch } = {}): Promise<{ tickets: StaffTicket[]; offlineFallback: boolean }> {
  const apiBase = opts.apiBase ?? getGreenLeafApiBase();
  if (!apiBase) return { tickets: [...INITIAL_STAFF_TICKETS], offlineFallback: false };
  try {
    const res = await (opts.fetchImpl ?? globalThis.fetch)(`${apiBase}/api/pharmacy/reservations`, { headers: { accept: "application/json" } });
    if (!res.ok) return { tickets: [...INITIAL_STAFF_TICKETS], offlineFallback: true };
    const data = (await res.json()) as { entries?: PublicBoardEntryDto[] };
    const entries = Array.isArray(data.entries) ? data.entries : [];
    greenLeafStore.getState().syncSnapshot(entries);
    return { tickets: entries.map(mapBoardEntryToStaffTicket), offlineFallback: false };
  } catch { return { tickets: [...INITIAL_STAFF_TICKETS], offlineFallback: true }; }
}

export function subscribeGreenLeafBoardSse(
  onUpdate: (tickets: StaffTicket[], connected: boolean) => void,
  opts: { apiBase?: string; createEventSource?: (url: string) => EventSourceLike } = {},
): () => void {
  const apiBase = opts.apiBase ?? getGreenLeafApiBase();
  const factory = opts.createEventSource ?? (typeof EventSource !== "undefined" ? (u: string) => new EventSource(u) as unknown as EventSourceLike : null);
  if (!apiBase || !factory) return () => undefined;
  const es = factory(`${apiBase}/api/pharmacy/events`);
  const emit = (ok: boolean) => onUpdate(greenLeafStore.getState().publicBoardEntries.map(mapBoardEntryToStaffTicket), ok);
  es.onopen = () => { greenLeafStore.getState().setStreamStatus("connected"); emit(true); };
  es.onerror = () => { greenLeafStore.getState().setStreamStatus("reconnecting"); emit(false); };
  es.addEventListener("snapshot", (ev) => {
    try { const p = JSON.parse(ev.data ?? "{}") as { entries?: PublicBoardEntryDto[]; id?: string }; if (Array.isArray(p.entries)) { greenLeafStore.getState().syncSnapshot(p.entries, p.id ?? ev.lastEventId); emit(true); } } catch { /* noop */ }
  });
  for (const type of ["reservation.created", "reservation.updated"] as const) {
    es.addEventListener(type, (ev) => {
      try { const p = JSON.parse(ev.data ?? "{}") as { entry?: PublicBoardEntryDto; id?: string }; if (p.entry) { greenLeafStore.getState().applySseDelta(type, p.entry, p.id ?? ev.lastEventId); emit(true); } } catch { /* noop */ }
    });
  }
  return () => { es.close(); greenLeafStore.getState().setStreamStatus("idle"); };
}

export async function stageTicketReadyLive(boardEntryId: string, expectedVersion: number, opts: { apiBase?: string; fetchImpl?: typeof globalThis.fetch } = {}): Promise<StaffActionResult> {
  const apiBase = opts.apiBase ?? getGreenLeafApiBase();
  if (!apiBase) return { ok: true };
  try {
    const res = await (opts.fetchImpl ?? globalThis.fetch)(`${apiBase}/api/pharmacy/board/${encodeURIComponent(boardEntryId)}/stage-ready`, {
      method: "PATCH",
      headers: { "content-type": "application/json", accept: "application/json", "idempotency-key": globalThis.crypto.randomUUID(), "if-match": `"${expectedVersion}"` },
      body: JSON.stringify({ expectedVersion }),
    });
    if (res.status === 409) { void fetchPublicBoardLive(opts); return { ok: false, conflict: true, message: "This ticket was just updated on another screen. Queue refreshed." }; }
    if (!res.ok) return { ok: false, message: "Unable to mark ticket ready right now. Please try again." };
    const entry = (await res.json()) as PublicBoardEntryDto;
    greenLeafStore.getState().applySseDelta("reservation.updated", entry);
    return { ok: true, ticket: mapBoardEntryToStaffTicket(entry) };
  } catch { return { ok: false, message: "Unable to reach GreenLeaf Pharmacy. Check your connection." }; }
}

export async function updateTicketStatusLive(
  params: { fullCode: string; targetStatus: "COMPLETED" | "CANCELLED"; pin?: string; overrideCode?: string; expectedVersion: number },
  opts: { apiBase?: string; fetchImpl?: typeof globalThis.fetch } = {},
): Promise<StaffActionResult> {
  const apiBase = opts.apiBase ?? getGreenLeafApiBase();
  if (!apiBase) return { ok: true };
  const useOverride = Boolean(params.overrideCode?.trim());
  const headers: Record<string, string> = { "content-type": "application/json", accept: "application/json", "idempotency-key": globalThis.crypto.randomUUID(), "if-match": `"${params.expectedVersion}"` };
  if (useOverride) headers["x-pharmacist-token"] = params.overrideCode!.trim();
  const body = useOverride
    ? { targetStatus: params.targetStatus, verificationMode: "PHARMACIST_OVERRIDE", expectedVersion: params.expectedVersion }
    : { targetStatus: params.targetStatus, verificationMode: "CUSTOMER_PIN", pin: params.pin, expectedVersion: params.expectedVersion };
  try {
    const res = await (opts.fetchImpl ?? globalThis.fetch)(`${apiBase}/api/pharmacy/reservations/${encodeURIComponent(params.fullCode.trim())}/status`, { method: "PATCH", headers, body: JSON.stringify(body) });
    if (res.status === 401) return { ok: false, message: "Invalid manager override code — please check your code or use the customer's pickup code and PIN." };
    if (res.status === 403) return { ok: false, message: "Incorrect 4-digit PIN. Please check the PIN and try again." };
    if (res.status === 429) return { ok: false, message: "Too many incorrect PIN attempts — this hold is temporarily locked. Use a manager override code." };
    if (res.status === 409) { void fetchPublicBoardLive(opts); return { ok: false, conflict: true, message: "This ticket changed while you were verifying. Queue refreshed." }; }
    if (!res.ok) return { ok: false, message: "Unable to update pickup status. Verify the full pickup code and try again." };
    const entry = (await res.json()) as PublicBoardEntryDto;
    greenLeafStore.getState().applySseDelta("reservation.updated", entry);
    return { ok: true, ticket: mapBoardEntryToStaffTicket(entry) };
  } catch { return { ok: false, message: "Unable to reach GreenLeaf Pharmacy. Check your connection." }; }
}
