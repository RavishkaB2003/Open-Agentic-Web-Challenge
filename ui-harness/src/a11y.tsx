// @ui-harness
import React, { createContext, useContext, useEffect, useState } from "react";

export type AccessibilityMode = "standard" | "large";
export type OriginTheme = "carebasket" | "civicrx" | "greenleaf";
export type ColorTheme = "light" | "dark";

interface A11yCtx {
  mode: AccessibilityMode; setMode: (m: AccessibilityMode) => void;
  origin: OriginTheme; setOrigin: (o: OriginTheme) => void;
  theme: ColorTheme; setTheme: (t: ColorTheme) => void;
  reducedMotion: boolean; setReducedMotion: (v: boolean) => void;
}

const Ctx = createContext<A11yCtx | null>(null);

export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return reduced;
}

export function AccessibilityModeProvider(props: { initialOrigin?: OriginTheme; children: React.ReactNode }) {
  const sysReduced = usePrefersReducedMotion();
  const [mode, setMode] = useState<AccessibilityMode>("standard");
  const [origin, setOrigin] = useState<OriginTheme>(props.initialOrigin ?? "carebasket");
  const [theme, setTheme] = useState<ColorTheme>("light");
  const [overrideReduced, setReducedMotion] = useState<boolean>(false);
  const reducedMotion = sysReduced || overrideReduced;
  return (
    <Ctx.Provider value={{ mode, setMode, origin, setOrigin, theme, setTheme, reducedMotion, setReducedMotion }}>
      <div
        data-origin={origin}
        data-mode={mode}
        data-theme={theme}
        data-reduced-motion={reducedMotion ? "true" : "false"}
        style={{ minHeight: "100vh", background: "var(--cb-bg)", color: "var(--cb-text)", fontFamily: "var(--cb-font-sans)", fontSize: "var(--cb-text-body)" }}
      >
        {props.children}
      </div>
    </Ctx.Provider>
  );
}

export function useA11y(): A11yCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error("useA11y must be inside AccessibilityModeProvider");
  return v;
}
