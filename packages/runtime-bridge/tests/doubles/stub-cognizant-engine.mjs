export function createStubCognizantRuntime(behavior = {}) {
  const bootCalls = [];
  const engineState = { destroyed: false, consentApprovedCount: 0, handlers: {} };
  const runtimeModule = {
    async boot(opts) {
      bootCalls.push(opts);
      const alwaysAllowed = new Set(behavior.alwaysAllowed ?? []);
      return {
        alwaysAllowed,
        async requestConsent(req) {
          engineState.consentApprovedCount += 1;
          return { allowed: Boolean(alwaysAllowed.has(req.target) || req.alwaysAllowed || true) };
        },
        onActionConfirm(cb) { engineState.handlers.onActionConfirm = cb; return () => { delete engineState.handlers.onActionConfirm; }; },
        setActionWindowPrompt(cb) { engineState.handlers.actionWindowPrompt = cb; return () => { delete engineState.handlers.actionWindowPrompt; }; },
        async submitTurn(promptText, opts = {}) {
          if (opts.signal?.aborted) throw new Error("TURN_CANCELLED");
          return behavior.onSubmitTurn ? behavior.onSubmitTurn(promptText, opts) : { text: `ok:${promptText}`, cruse: behavior.cruse ?? [], agentName: behavior.agentName };
        },
        destroy() { engineState.destroyed = true; },
      };
    },
  };
  return { runtimeModule, bootCalls, engineState };
}
