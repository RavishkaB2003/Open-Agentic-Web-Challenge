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
    const restoreTransport = this.interceptor.installScopedTransportHooks(this.peerGetTimeoutMs);
    this.disposers.push(restoreTransport);
    const promise = (async () => {
      const postBootDisposers: Array<() => void> = [];
      let bootedEngine: CognizantEngineHandle | null = null;
      const teardownPostBoot = () => {
        for (const fn of postBootDisposers.splice(0).reverse()) fn();
        bootedEngine?.destroy?.();
        bootedEngine = null;
      };
      try {
        bootedEngine = await this.bootAdapter.boot(this.config);
        if (this.bootEpoch !== epoch) { teardownPostBoot(); return; }
        postBootDisposers.push(this.interceptor.wrapEngineRequestConsent(bootedEngine, this.onUiConsent));
        postBootDisposers.push(this.bootAdapter.bindLifecycleHandlers(bootedEngine, this.config));
        if (this.bootEpoch !== epoch) { teardownPostBoot(); return; }
        this.disposers.push(...postBootDisposers);
        this.engine = bootedEngine;
      } catch (err) {
        teardownPostBoot();
        if (this.bootEpoch === epoch) {
          const idx = this.disposers.indexOf(restoreTransport);
          if (idx !== -1) this.disposers.splice(idx, 1);
          restoreTransport();
        }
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
