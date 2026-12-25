import React, { useEffect, useRef, useState } from "react";
import { AccessibilityModeProvider, useOnlineStatus, type ViewStatus } from "@carebasket/ui-kit";
import { bootCivicRxSite } from "./agent/site";
import { CIVICRX_VERIFIED_CATALOG, type CivicRxEntry } from "./catalog";
import { askCivicRxGuideLive, fetchCivicRxEquivalenceLive, type CivicRxGuideInfo } from "./store/civicrx-guide";
import { evaluateCivicRxProgramsLive, fetchCivicRxCatalogLive, selectCivicRxEntry } from "./store/civicrx-live";
import { CivicRxScreen } from "./components/CivicRxScreen";

export function App() {
  const online = useOnlineStatus();
  const [items, setItems] = useState<readonly CivicRxEntry[]>(CIVICRX_VERIFIED_CATALOG);
  const [programs, setPrograms] = useState<readonly string[]>([]);
  const [guideInfo, setGuideInfo] = useState<CivicRxGuideInfo | null>(null);
  const [guideAnswer, setGuideAnswer] = useState<string | null>(null);
  const [guideBusy, setGuideBusy] = useState(false);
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

  async function handleOpenGuide(entry: CivicRxEntry) {
    setGuideAnswer(null);
    const info = await fetchCivicRxEquivalenceLive(entry.id);
    if (mountedRef.current) setGuideInfo(info);
  }
  async function handleAskGuide(entry: CivicRxEntry, question: string) {
    setGuideBusy(true);
    const ans = await askCivicRxGuideLive(entry.name, question);
    if (mountedRef.current) { setGuideAnswer(ans); setGuideBusy(false); }
  }

  const status: ViewStatus = !online || apiFallback ? "offline" : "default";
  return (
    <AccessibilityModeProvider initialOrigin="civicrx">
      <CivicRxScreen
        status={status}
        items={items}
        programSummaries={programs}
        guideInfo={guideInfo}
        guideAnswer={guideAnswer}
        guideBusy={guideBusy}
        onSelectEntry={(id) => { selectCivicRxEntry(id); setGuideInfo(null); setGuideAnswer(null); }}
        onFilterChange={loadPrograms}
        onOpenGuide={(e) => { void handleOpenGuide(e); }}
        onAskGuide={(e, q) => { void handleAskGuide(e, q); }}
      />
    </AccessibilityModeProvider>
  );
}
