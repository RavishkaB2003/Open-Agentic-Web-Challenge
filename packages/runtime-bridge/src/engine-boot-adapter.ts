import type { ConsentEngineLike } from "./transport-egress-interceptor.ts";

export interface CognizantEngineHandle extends ConsentEngineLike {
  onActionConfirm?: (cb: (action: unknown) => Promise<boolean> | boolean) => (() => void) | void;
  setActionWindowPrompt?: (cb: (prompt: unknown) => Promise<boolean> | boolean) => (() => void) | void;
  submitTurn?: (promptText: string, opts?: { signal?: AbortSignal }) => Promise<{ text?: string; cruse?: unknown; agentName?: string }>;
  destroy?: () => void;
}

export interface CognizantRuntimeModule {
  boot: (opts: {
    originUrl: string;
    mountSelector?: string;
    settingsSlotSelector: string;
    oauthPkce?: { clientId?: string; redirectUri?: string; scope?: string };
  }) => Promise<CognizantEngineHandle> | CognizantEngineHandle;
}

export interface HeadlessAgentSessionConfig {
  originUrl: string;
  frontAgentName: string;
  mountSelector?: string;
  settingsSlotSelector?: string;
  oauthPkce?: { clientId?: string; redirectUri?: string; scope?: string };
  onActionConfirm?: (action: unknown) => Promise<boolean> | boolean;
  actionWindowPrompt?: (prompt: unknown) => Promise<boolean> | boolean;
  runtimeLoader?: (runtimeUrl: string) => Promise<CognizantRuntimeModule>;
}

export class EngineBootAdapter {
  async boot(config: HeadlessAgentSessionConfig): Promise<CognizantEngineHandle> {
    const base = new URL(config.originUrl);
    if (base.protocol !== "http:" && base.protocol !== "https:") {
      throw new Error(`Unsupported originUrl protocol: ${base.protocol}`);
    }
    const runtimeUrl = new URL("./runtime/index.js", base).href;
    const loader = config.runtimeLoader ?? ((u: string) => import(/* @vite-ignore */ u) as Promise<CognizantRuntimeModule>);
    const mod = await loader(runtimeUrl);
    if (!mod || typeof mod.boot !== "function") {
      throw new Error(`Invalid Cognizant runtime module at ${runtimeUrl}`);
    }
    return await mod.boot({
      originUrl: base.origin,
      mountSelector: config.mountSelector,
      settingsSlotSelector: config.settingsSlotSelector ?? '[data-ns-slot="settings"]',
      oauthPkce: config.oauthPkce,
    });
  }

  bindLifecycleHandlers(engine: CognizantEngineHandle, config: HeadlessAgentSessionConfig): () => void {
    const disposers: Array<() => void> = [];
    if (config.onActionConfirm && typeof engine.onActionConfirm === "function") {
      const off = engine.onActionConfirm(config.onActionConfirm);
      if (typeof off === "function") disposers.push(off);
    }
    if (config.actionWindowPrompt && typeof engine.setActionWindowPrompt === "function") {
      const off = engine.setActionWindowPrompt(config.actionWindowPrompt);
      if (typeof off === "function") disposers.push(off);
    }
    return () => { for (const fn of disposers.splice(0)) fn(); };
  }

  resolveInvocationAgentName(turnEvent: unknown, frontAgentName: string): string {
    if (!turnEvent || typeof turnEvent !== "object") return frontAgentName;
    const ev = turnEvent as Record<string, unknown>;
    const meta = ev.metadata && typeof ev.metadata === "object" ? (ev.metadata as Record<string, unknown>) : undefined;
    for (const candidate of [ev.agentName, ev.agent, ev.sourceAgent, meta?.agentName]) {
      if (typeof candidate === "string" && candidate.trim().length > 0) return candidate.trim();
    }
    return frontAgentName;
  }
}
