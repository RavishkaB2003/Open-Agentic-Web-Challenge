import { ValidationError } from "../errors/domain-error.ts";

export class BoundedSemaphore {
  readonly maxConcurrency: number;
  private active = 0;
  private readonly waiters: Array<() => void> = [];

  constructor(maxConcurrency = 4) {
    if (!Number.isSafeInteger(maxConcurrency) || maxConcurrency < 1) {
      throw new ValidationError("maxConcurrency must be a positive integer");
    }
    this.maxConcurrency = maxConcurrency;
  }

  activeCount(): number { return this.active; }
  queuedCount(): number { return this.waiters.length; }

  async runWithPermit<T>(fn: () => Promise<T>): Promise<T> {
    if (this.active < this.maxConcurrency) {
      this.active += 1;
    } else {
      await new Promise<void>((resolve) => { this.waiters.push(resolve); });
    }
    try {
      return await fn();
    } finally {
      const next = this.waiters.shift();
      if (next) next();
      else this.active -= 1;
    }
  }
}
