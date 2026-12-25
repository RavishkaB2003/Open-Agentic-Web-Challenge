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
  const guideAbortRef = useRef<AbortController | null>(null);
  const askAbortRef = useRef<AbortController | null>(null);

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
    return () => {
      mountedRef.current = false;
      destroyed = true;
      guideAbortRef.current?.abort();
      askAbortRef.current?.abort();
      engine?.destroy?.();
    };
  }, []);

  async function handleOpenGuide(entry: CivicRxEntry) {
    guideAbortRef.current?.abort();
    askAbortRef.current?.abort();
    askAbortRef.current = null;
    const ctrl = new AbortController();
    guideAbortRef.current = ctrl;
    setGuideBusy(false);
    setGuideAnswer(null);
    const info = await fetchCivicRxEquivalenceLive(entry.id, { signal: ctrl.signal });
    if (mountedRef.current && guideAbortRef.current === ctrl && info) setGuideInfo(info);
  }
  async function handleAskGuide(entry: CivicRxEntry, question: string) {
    askAbortRef.current?.abort();
    const ctrl = new AbortController();
    askAbortRef.current = ctrl;
    setGuideBusy(true);
    const ans = await askCivicRxGuideLive(entry.name, question, { signal: ctrl.signal });
    if (mountedRef.current && askAbortRef.current === ctrl) {
      setGuideBusy(false);
      if (ans !== null) setGuideAnswer(ans);
    }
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
        onSelectEntry={(id) => {
          selectCivicRxEntry(id);
          guideAbortRef.current?.abort();
          guideAbortRef.current = null;
          askAbortRef.current?.abort();
          askAbortRef.current = null;
          setGuideBusy(false);
          setGuideInfo(null);
          setGuideAnswer(null);
        }}
        onFilterChange={loadPrograms}
        onOpenGuide={(e) => { void handleOpenGuide(e); }}
        onAskGuide={(e, q) => { void handleAskGuide(e, q); }}
      />
    </AccessibilityModeProvider>
  );
}
