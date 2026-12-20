export type CircuitState = "CLOSED" | "OPEN" | "HALF_OPEN";

export class CircuitBreaker {
  private readonly failureThreshold: number;
  private readonly openDurationMs: number;
  private consecutiveFailures = 0;
  private openedUntilMs = 0;

  constructor(opts: { failureThreshold?: number; openDurationMs?: number } = {}) {
    this.failureThreshold = opts.failureThreshold ?? 5;
    this.openDurationMs = opts.openDurationMs ?? 30_000;
  }

  getState(now: Date): CircuitState {
    if (this.openedUntilMs === 0) return "CLOSED";
    return now.getTime() < this.openedUntilMs ? "OPEN" : "HALF_OPEN";
  }

  isOpen(now: Date): boolean {
    return this.getState(now) === "OPEN";
  }

  recordSuccess(): void {
    this.consecutiveFailures = 0;
    this.openedUntilMs = 0;
  }

  recordFailure(now: Date): void {
    const state = this.getState(now);
    this.consecutiveFailures += 1;
    if (state === "HALF_OPEN" || this.consecutiveFailures >= this.failureThreshold) {
      this.openedUntilMs = now.getTime() + this.openDurationMs;
    }
  }
}
