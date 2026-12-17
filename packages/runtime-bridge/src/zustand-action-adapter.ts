import { SpecialistWriteGuard, type ActionEffectKind } from "./specialist-write-guard.ts";
import { StoreBridgeRegistry, type VanillaStoreHandle } from "./store-bridge-registry.ts";

export type ActionAdapterResult<T = unknown> =
  | { ok: true; data: T }
  | { ok: false; errorCode: string; message: string };

export interface ActionDefinition<TState, TInput = unknown, TOutput = unknown> {
  name: string;
  effect: ActionEffectKind;
  execute: (ctx: {
    store: VanillaStoreHandle<TState>;
    state: TState;
    input: TInput;
    invocationAgent: string;
  }) => Promise<ActionAdapterResult<TOutput>> | ActionAdapterResult<TOutput>;
}

export function createZustandActionAdapter<TState>(options: {
  storeName: string;
  frontAgentName: string;
  actions: ReadonlyArray<ActionDefinition<TState>>;
}) {
  const guard = new SpecialistWriteGuard(options.frontAgentName);
  const actionMap = new Map(options.actions.map((a) => [a.name, a]));
  let writeChain: Promise<unknown> = Promise.resolve();

  async function invoke<TInput = unknown, TOutput = unknown>(
    actionName: string,
    input: TInput,
    invocationAgentName: string
  ): Promise<ActionAdapterResult<TOutput>> {
    const def = actionMap.get(actionName);
    if (!def) return { ok: false, errorCode: "ACTION_NOT_FOUND", message: `Unknown action "${actionName}"` };
    const check = guard.checkWriteAllowed(actionName, def.effect, invocationAgentName);
    if (!check.ok) return check;
    const store = StoreBridgeRegistry.get<TState>(options.storeName);
    if (!store) return { ok: false, errorCode: "STORE_UNAVAILABLE", message: `Store "${options.storeName}" not registered` };

    const run = async (): Promise<ActionAdapterResult<TOutput>> => {
      try {
        return (await def.execute({ store, state: store.getState(), input, invocationAgent: invocationAgentName })) as ActionAdapterResult<TOutput>;
      } catch (err) {
        return { ok: false, errorCode: "ACTION_EXECUTION_ERROR", message: err instanceof Error ? err.message : "Action failed" };
      }
    };
    if (def.effect === "read") return run();
    const queued = writeChain.then(run, run);
    writeChain = queued.then(() => undefined, () => undefined);
    return queued;
  }
  return { invoke };
}
