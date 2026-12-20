export interface TxContext {
  readonly __opaqueTxContext: true;
}

export interface ITransactionManager {
  withTransaction<T>(work: (tx: TxContext) => Promise<T>, maxConflictRetries?: number): Promise<T>;
}
