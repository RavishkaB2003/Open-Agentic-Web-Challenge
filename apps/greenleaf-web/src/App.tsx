import React, { useEffect, useState } from "react";
import { AccessibilityModeProvider, type ViewStatus } from "@carebasket/ui-kit";
import { GreenLeafCustomer } from "./components/GreenLeafCustomer";
import { GreenLeafStaff } from "./components/GreenLeafStaff";

export function App() {
  const [offline, setOffline] = useState(() => typeof navigator !== "undefined" && !navigator.onLine);
  useEffect(() => {
    const onOffline = () => setOffline(true);
    const onOnline = () => setOffline(false);
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);
    return () => {
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
    };
  }, []);

  const pathname = typeof window !== "undefined" ? window.location.pathname : "/";
  const params = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : new URLSearchParams();
  const status: ViewStatus = offline ? "offline" : "default";
  const isStaff = pathname.startsWith("/staff");
  const isReserve = pathname.startsWith("/reserve");

  return (
    <AccessibilityModeProvider initialOrigin="greenleaf">
      {isStaff ? (
        <GreenLeafStaff status={status} />
      ) : (
        <GreenLeafCustomer
          status={status}
          initialModal={isReserve ? "confirm" : "none"}
          attemptId={params.get("attemptId") ?? undefined}
        />
      )}
    </AccessibilityModeProvider>
  );
}
