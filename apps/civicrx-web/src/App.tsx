import React, { useEffect, useState } from "react";
import { AccessibilityModeProvider, useOnlineStatus, type ViewStatus } from "@carebasket/ui-kit";
import { CIVICRX_VERIFIED_CATALOG, fetchCivicRxCatalog, type CivicRxEntry } from "./catalog";
import { CivicRxScreen } from "./components/CivicRxScreen";

export function App() {
  const online = useOnlineStatus();
  const [items, setItems] = useState<readonly CivicRxEntry[]>(CIVICRX_VERIFIED_CATALOG);
  const [apiFallback, setApiFallback] = useState(false);

  useEffect(() => {
    let active = true;
    fetchCivicRxCatalog().then((res) => {
      if (!active) return;
      setItems(res.items);
      setApiFallback(res.offlineFallback);
    });
    return () => { active = false; };
  }, []);

  const status: ViewStatus = !online || apiFallback ? "offline" : "default";
  return (
    <AccessibilityModeProvider initialOrigin="civicrx">
      <CivicRxScreen status={status} items={items} />
    </AccessibilityModeProvider>
  );
}
