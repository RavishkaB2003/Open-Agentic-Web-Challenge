export interface VanillaStoreHandle<TState = unknown> {
  getState: () => TState;
  setState?: (partial: Partial<TState> | ((prev: TState) => Partial<TState>)) => void;
}

const REGISTRY = new Map<string, VanillaStoreHandle<unknown>>();

export const StoreBridgeRegistry = {
  register<TState>(storeName: string, handle: VanillaStoreHandle<TState>): void {
    if (!storeName || typeof handle?.getState !== "function") {
      throw new TypeError("StoreBridgeRegistry.register requires a non-empty name and getState()");
    }
    REGISTRY.set(storeName, handle as VanillaStoreHandle<unknown>);
  },
  get<TState>(storeName: string): VanillaStoreHandle<TState> | undefined {
    return REGISTRY.get(storeName) as VanillaStoreHandle<TState> | undefined;
  },
  require<TState>(storeName: string): VanillaStoreHandle<TState> {
    const found = REGISTRY.get(storeName);
    if (!found) throw new Error(`StoreBridgeRegistry: store "${storeName}" is not registered`);
    return found as VanillaStoreHandle<TState>;
  },
  unregister(storeName: string): boolean {
    return REGISTRY.delete(storeName);
  },
  clear(): void {
    REGISTRY.clear();
  },
};
