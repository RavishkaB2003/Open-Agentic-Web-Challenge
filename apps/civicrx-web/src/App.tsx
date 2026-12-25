import React, { useEffect, useRef, useState } from "react";
import { AccessibilityModeProvider, useOnlineStatus, type ViewStatus } from "@carebasket/ui-kit";
import { bootCivicRxSite } from "./agent/site";
import { CIVICRX_VERIFIED_CATALOG, type CivicRxEntry } from "./catalog";
import { evaluateCivicRxProgramsLive, fetchCivicRxCatalogLive, selectCivicRxEntry } from "./store/civicrx-live";
import { CivicRxScreen } from "./components/CivicRxScreen";

export function App() {
  const online = useOnlineStatus();
  const [items, setItems] = useState<readonly CivicRxEntry[]>(CIVICRX_VERIFIED_CATALOG);
  const [programs, setPrograms] = useState<readonly string[]>([]);
  const [apiFallback, setApiFallback] = useState(false);
  const mountedRef = useRef(true);
  const filterSeqRef = useRef(0);

  function loadPrograms(filterLabel: string) {
    const seq = ++filterSeqRef.current;
    void evaluateCivicRxProgramsLive(filterLabel).then((p) => {
      if (mountedRef.current && seq === filterSeqRef.current) setPrograms(p);
    });
  }

  useEffect(() => {
    mountedRef.current = true;
    let destroyed = false;
    let engine: { destroy?: () => void } | null = null;
    bootCivicRxSite().then((h) => { if (destroyed) h?.destroy?.(); else engine = h; }).catch(() => undefined);
    fetchCivicRxCatalogLive().then((res) => {
      if (!mountedRef.current) return;
      setItems(res.items);
      setApiFallback(res.offlineFallback);
      loadPrograms("150%–250% Poverty Level");
    });
    return () => { mountedRef.current = false; destroyed = true; engine?.destroy?.(); };
  }, []);

  const status: ViewStatus = !online || apiFallback ? "offline" : "default";
  return (
    <AccessibilityModeProvider initialOrigin="civicrx">
      <CivicRxScreen
        status={status}
        items={items}
        programSummaries={programs}
        onSelectEntry={selectCivicRxEntry}
        onFilterChange={loadPrograms}
      />
    </AccessibilityModeProvider>
  );
}
