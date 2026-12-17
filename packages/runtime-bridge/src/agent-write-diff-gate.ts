import type { VanillaStoreHandle } from "./store-bridge-registry.ts";

export interface PendingDiffProposal {
  diffId: string;
  actionName: string;
  summary: string;
  beforeSnapshot: unknown;
  afterSnapshot: unknown;
}

export type DiffDecision =
  | { ok: true; diffId: string }
  | { ok: false; diffId: string; errorCode: "VISITOR_DECLINED_CHANGE" | "DIFF_ID_CONFLICT"; message: string };

export interface CareBasketDiffStoreBridge {
  pendingDiffQueue: ReadonlyArray<PendingDiffProposal>;
}

export class AgentWriteDiffGate<TState extends CareBasketDiffStoreBridge = CareBasketDiffStoreBridge> {
  private readonly storeHandle: VanillaStoreHandle<TState>;
  private queueChain: Promise<unknown> = Promise.resolve();
  private readonly waiters = new Map<string, (decision: DiffDecision) => void>();

  constructor(storeHandle: VanillaStoreHandle<TState>) {
    if (typeof storeHandle.setState !== "function") {
      throw new Error("DIFF_GATE_READONLY_STORE: storeHandle.setState is required");
    }
    this.storeHandle = storeHandle;
  }

  requestApproval(proposal: PendingDiffProposal): Promise<DiffDecision> {
    if (this.waiters.has(proposal.diffId)) {
      return Promise.resolve({ ok: false, diffId: proposal.diffId, errorCode: "DIFF_ID_CONFLICT", message: "Duplicate diffId" });
    }
    this.storeHandle.setState!((prev) => ({ ...prev, pendingDiffQueue: [...prev.pendingDiffQueue, proposal] }));
    let resolveSelf!: (d: DiffDecision) => void;
    const ownDecision = new Promise<DiffDecision>((r) => { resolveSelf = r; });
    this.waiters.set(proposal.diffId, resolveSelf);
    const chained = this.queueChain.then(() => ownDecision, () => ownDecision);
    this.queueChain = chained.then(() => undefined, () => undefined);
    return chained;
  }

  commit(diffId: string): boolean { return this.resolveHead(diffId, { ok: true, diffId }); }

  discard(diffId: string, reason = "Visitor declined proposed workspace change"): boolean {
    return this.resolveHead(diffId, { ok: false, diffId, errorCode: "VISITOR_DECLINED_CHANGE", message: reason });
  }

  discardAll(reason = "Pending changes cleared by visitor"): void {
    const entries = [...this.waiters.entries()];
    this.waiters.clear();
    this.storeHandle.setState!((prev) => ({ ...prev, pendingDiffQueue: [] }));
    for (const [diffId, resolve] of entries) {
      resolve({ ok: false, diffId, errorCode: "VISITOR_DECLINED_CHANGE", message: reason });
    }
  }

  private resolveHead(diffId: string, decision: DiffDecision): boolean {
    const head = this.storeHandle.getState().pendingDiffQueue[0];
    const resolve = head?.diffId === diffId ? this.waiters.get(diffId) : undefined;
    if (!resolve) return false;
    this.waiters.delete(diffId);
    this.storeHandle.setState!((prev) => ({ ...prev, pendingDiffQueue: prev.pendingDiffQueue.filter((i) => i.diffId !== diffId) }));
    resolve(decision);
    return true;
  }
}
