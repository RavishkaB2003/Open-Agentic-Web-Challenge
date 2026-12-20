import type { Request, Response } from "express";
import type { IClock } from "../../application/ports/runtime-ports.ts";
import { DependencyNotReadyError } from "../../domain/errors/domain-error.ts";

export interface ReadinessDeps {
  clock: IClock;
  pingMongo: () => Promise<boolean>;
  countSeededDrugs: () => Promise<number>;
  getMetrics?: () => Record<string, number>;
}

export class HealthController {
  private readonly deps: ReadinessDeps;
  constructor(deps: ReadinessDeps) { this.deps = deps; }

  live = (_req: Request, res: Response): void => {
    res.status(200).json({ status: "ok", service: "carebasket-api", timestamp: this.deps.clock.now().toISOString() });
  };

  ready = async (_req: Request, res: Response): Promise<void> => {
    let mongoOk = false;
    let seededDrugCount = 0;
    try {
      mongoOk = await this.deps.pingMongo();
      if (mongoOk) seededDrugCount = await this.deps.countSeededDrugs();
    } catch { mongoOk = false; }
    const seedOk = mongoOk && seededDrugCount >= 44;
    if (!mongoOk || !seedOk) {
      throw new DependencyNotReadyError("Service dependencies are not ready", {
        details: { mongodb: mongoOk ? "ok" : "degraded", seedCatalog: seedOk ? "ok" : "degraded", seededDrugCount },
      });
    }
    res.status(200).json({
      status: "ready", timestamp: this.deps.clock.now().toISOString(),
      checks: { mongodb: "ok", seedCatalog: "ok", seededDrugCount },
      metrics: this.deps.getMetrics ? this.deps.getMetrics() : {},
    });
  };
}
