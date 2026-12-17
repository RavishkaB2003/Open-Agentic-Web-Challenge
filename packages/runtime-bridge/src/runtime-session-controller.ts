import type { SanitizedCrusePresentation } from "@carebasket/contracts/cruse";
import { CruseFormSanitizer } from "./cruse-form-sanitizer.ts";
import { EngineBootAdapter, type CognizantEngineHandle, type HeadlessAgentSessionConfig } from "./engine-boot-adapter.ts";
import type { TransportEgressInterceptor, UiConsentPromptFn } from "./transport-egress-interceptor.ts";

export interface SanitizedTurnOutcome {
  text: string;
  invocationAgent: string;
  cruse: SanitizedCrusePresentation;
}

export class RuntimeSessionController {
  private readonly config: HeadlessAgentSessionConfig;
  private readonly interceptor: TransportEgressInterceptor;
  private readonly onUiConsent: UiConsentPromptFn;
  private readonly peerGetTimeoutMs: number;
  private readonly bootAdapter: EngineBootAdapter;
  private readonly cruseSanitizer: CruseFormSanitizer;
  private engine: CognizantEngineHandle | null = null;
  private bootPromise: Promise<void> | null = null;
  private bootEpoch = 0;
  private readonly disposers: Array<() => void> = [];
  private activeTurnController: AbortController | null = null;
  private currentInvocationAgent: string;

  constructor(opts: {
    config: HeadlessAgentSessionConfig;
    interceptor: TransportEgressInterceptor;
    onUiConsent: UiConsentPromptFn;
    peerGetTimeoutMs?: number;
    bootAdapter?: EngineBootAdapter;
    cruseSanitizer?: CruseFormSanitizer;
  }) {
    this.config = opts.config;
    this.interceptor = opts.interceptor;
    this.onUiConsent = opts.onUiConsent;
    this.peerGetTimeoutMs = opts.peerGetTimeoutMs ?? 6000;
    this.bootAdapter = opts.bootAdapter ?? new EngineBootAdapter();
    this.cruseSanitizer = opts.cruseSanitizer ?? new CruseFormSanitizer();
    this.currentInvocationAgent = opts.config.frontAgentName;
  }

  async boot(): Promise<void> {
    if (this.engine) return;
    if (this.bootPromise) return this.bootPromise;
    const epoch = this.bootEpoch;
    const promise = (async () => {
      const localDisposers: Array<() => void> = [];
      let bootedEngine: CognizantEngineHandle | null = null;
      const teardownLocal = () => {
        for (const fn of localDisposers.splice(0).reverse()) fn();
        bootedEngine?.destroy?.();
        bootedEngine = null;
      };
      try {
        localDisposers.push(this.interceptor.installScopedTransportHooks(this.peerGetTimeoutMs));
        bootedEngine = await this.bootAdapter.boot(this.config);
        if (this.bootEpoch !== epoch) { teardownLocal(); return; }
        localDisposers.push(this.interceptor.wrapEngineRequestConsent(bootedEngine, this.onUiConsent));
        localDisposers.push(this.bootAdapter.bindLifecycleHandlers(bootedEngine, this.config));
        if (this.bootEpoch !== epoch) { teardownLocal(); return; }
        this.disposers.push(...localDisposers);
        this.engine = bootedEngine;
      } catch (err) {
        teardownLocal();
        throw err;
      } finally {
        if (this.bootEpoch === epoch) this.bootPromise = null;
      }
    })();
    this.bootPromise = promise;
    return promise;
  }

  async submitTurn(promptText: string): Promise<SanitizedTurnOutcome> {
    if (!this.engine || typeof this.engine.submitTurn !== "function") {
      throw new Error("RUNTIME_NOT_BOOTED");
    }
    this.cancelActiveTurn();
    const ctrl = new AbortController();
    this.activeTurnController = ctrl;
    try {
      const raw = await this.engine.submitTurn(promptText, { signal: ctrl.signal });
      const invocationAgent = this.bootAdapter.resolveInvocationAgentName(raw, this.config.frontAgentName);
      this.currentInvocationAgent = invocationAgent;
      const cruse = this.cruseSanitizer.sanitize(raw?.cruse ?? []);
      return { text: raw?.text ?? "", invocationAgent, cruse };
    } finally {
      if (this.activeTurnController === ctrl) this.activeTurnController = null;
    }
  }

  cancelActiveTurn(): void {
    this.activeTurnController?.abort(new Error("TURN_CANCELLED"));
    this.activeTurnController = null;
  }

  getCurrentInvocationAgent(): string { return this.currentInvocationAgent; }
  getEngine(): CognizantEngineHandle | null { return this.engine; }

  destroy(): void {
    this.bootEpoch += 1;
    this.bootPromise = null;
    this.cancelActiveTurn();
    for (const fn of this.disposers.splice(0).reverse()) fn();
    this.engine?.destroy?.();
    this.engine = null;
  }
}
