import React, { useEffect, useState } from "react";
import { AccessibilityModeProvider, type ViewStatus } from "@carebasket/ui-kit";
import { CIVICRX_VERIFIED_CATALOG, fetchCivicRxCatalog, type CivicRxEntry } from "./catalog";
import { CivicRxScreen } from "./components/CivicRxScreen";

export function App() {
  const [items, setItems] = useState<readonly CivicRxEntry[]>(CIVICRX_VERIFIED_CATALOG);
  const [offlineFallback, setOfflineFallback] = useState(() => typeof navigator !== "undefined" && !navigator.onLine);

  useEffect(() => {
    let active = true;
    fetchCivicRxCatalog().then((res) => {
      if (!active) return;
      setItems(res.items);
      if (res.offlineFallback) setOfflineFallback(true);
    });
    const onOffline = () => setOfflineFallback(true);
    const onOnline = () => setOfflineFallback(false);
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);
    return () => {
      active = false;
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
    };
  }, []);

  const status: ViewStatus = offlineFallback ? "offline" : "default";
  return (
    <AccessibilityModeProvider initialOrigin="civicrx">
      <CivicRxScreen status={status} items={items} />
    </AccessibilityModeProvider>
  );
}
