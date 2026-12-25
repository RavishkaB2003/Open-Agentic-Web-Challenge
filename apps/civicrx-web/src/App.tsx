import React, { useEffect, useState } from "react";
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

  useEffect(() => {
    let destroyed = false;
    let engine: { destroy?: () => void } | null = null;
    bootCivicRxSite().then((h) => { if (destroyed) h?.destroy?.(); else engine = h; }).catch(() => undefined);
    let active = true;
    fetchCivicRxCatalogLive().then((res) => {
      if (!active) return;
      setItems(res.items);
      setApiFallback(res.offlineFallback);
      void evaluateCivicRxProgramsLive("150%–250% Poverty Level").then((p) => { if (active) setPrograms(p); });
    });
    return () => { active = false; destroyed = true; engine?.destroy?.(); };
  }, []);

  const status: ViewStatus = !online || apiFallback ? "offline" : "default";
  return (
    <AccessibilityModeProvider initialOrigin="civicrx">
      <CivicRxScreen
        status={status}
        items={items}
        programSummaries={programs}
        onSelectEntry={selectCivicRxEntry}
        onFilterChange={(f) => { void evaluateCivicRxProgramsLive(f).then(setPrograms); }}
      />
    </AccessibilityModeProvider>
  );
}
