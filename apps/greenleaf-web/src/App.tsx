import React, { useEffect, useState } from "react";
import { AccessibilityModeProvider, useOnlineStatus, type ViewStatus } from "@carebasket/ui-kit";
import { bootGreenLeafSite } from "./agent/site";
import { GREENLEAF_SHELF, INITIAL_STAFF_TICKETS, type ShelfItem, type StaffTicket } from "./api";
import { greenLeafStore } from "./store/greenleaf.store";
import { fetchGreenLeafInventory, mapBoardEntryToStaffTicket, mapInventoryDtoToShelfItem, submitLivePickupHold } from "./store/greenleaf-live";
import { fetchPublicBoardLive, stageTicketReadyLive, subscribeGreenLeafBoardSse, updateTicketStatusLive } from "./store/greenleaf-staff-live";
import { GreenLeafCustomer } from "./components/GreenLeafCustomer";
import { GreenLeafStaff } from "./components/GreenLeafStaff";

export function App() {
  const offline = !useOnlineStatus();
  const pathname = typeof window !== "undefined" ? window.location.pathname : "/";
  const params = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : new URLSearchParams();
  const isStaff = pathname.startsWith("/staff");
  const isReserve = pathname.startsWith("/reserve");

  const [shelf, setShelf] = useState<ShelfItem[]>([...GREENLEAF_SHELF]);
  const [tickets, setTickets] = useState<StaffTicket[]>([...INITIAL_STAFF_TICKETS]);
  const [apiFallback, setApiFallback] = useState(false);

  useEffect(() => {
    let destroyed = false;
    let engine: { destroy?: () => void } | null = null;
    bootGreenLeafSite().then((h) => { if (destroyed) h?.destroy?.(); else engine = h; }).catch(() => undefined);
    let active = true;
    const unsubStore = greenLeafStore.subscribe((state) => {
      if (!active) return;
      const invList = Object.values(state.inventoryByRxcui);
      if (invList.length > 0) setShelf(invList.map(mapInventoryDtoToShelfItem));
      if (isStaff) setTickets(state.publicBoardEntries.map(mapBoardEntryToStaffTicket));
    });
    fetchGreenLeafInventory().then((res) => { if (active) { setShelf(res.items); setApiFallback(res.offlineFallback); } });
    let unsubBoard: () => void = () => undefined;
    if (isStaff) {
      fetchPublicBoardLive().then((res) => { if (active) { setTickets(res.tickets); setApiFallback(res.offlineFallback); } });
      unsubBoard = subscribeGreenLeafBoardSse((liveTickets, connected) => {
        if (!active) return;
        setTickets(liveTickets);
        setApiFallback(!connected);
      });
    }
    return () => { active = false; destroyed = true; unsubStore(); unsubBoard(); engine?.destroy?.(); };
  }, [isStaff]);

  const status: ViewStatus = offline || apiFallback ? "offline" : "default";
  return (
    <AccessibilityModeProvider initialOrigin="greenleaf">
      {isStaff ? (
        <GreenLeafStaff
          status={status}
          initialTickets={tickets}
          onStageReadyLive={(t) => stageTicketReadyLive(t.id, t.version)}
          onUpdateStatusLive={(p) => updateTicketStatusLive(p)}
        />
      ) : (
        <GreenLeafCustomer
          status={status}
          items={shelf}
          initialModal={isReserve ? "confirm" : "none"}
          attemptId={params.get("attemptId") ?? undefined}
          onSubmitHold={(inp) => submitLivePickupHold(inp)}
        />
      )}
    </AccessibilityModeProvider>
  );
}
