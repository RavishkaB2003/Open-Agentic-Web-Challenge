import type { Express } from "express";
import type { MongoClient } from "mongodb";
import type { ILlmProviderClient, IOpenFdaClient, IRxNormClient } from "./application/ports/external-clients.ts";
import type { IClock, IPinHasher } from "./application/ports/runtime-ports.ts";
import type { ReservationExpirySweeper } from "./application/services/reservation/reservation-expiry-sweeper.ts";
import type { EnvConfig } from "./config/env-config.ts";
import { mountCivicRxContainer } from "./container/civicrx.ts";
import { createCoreContainer } from "./container/core.ts";
import { mountLlmContainer } from "./container/llm.ts";
import { mountPharmacyContainer } from "./container/pharmacy.ts";
import type { StructuredSafeLogger } from "./http/middleware/error-boundary.middleware.ts";
import type { SingleNodeSseBroker } from "./infrastructure/sse/single-node-sse-broker.ts";

export interface ApiContainerOverrides {
  clock?: IClock; logger?: StructuredSafeLogger;
  rxNormClient?: IRxNormClient; openFdaClient?: IOpenFdaClient;
  primaryLlmClient?: ILlmProviderClient; backupLlmClient?: ILlmProviderClient;
  pinHasher?: IPinHasher; pharmacyReadCap?: number; pharmacyWriteCap?: number;
  llmPerMinuteCap?: number; preDeltaTimeoutMs?: number; totalStreamTimeoutMs?: number; sseHeartbeatMs?: number;
}

export class ApiContainer {
  readonly app: Express;
  readonly sweeper: ReservationExpirySweeper;
  readonly sseBroker: SingleNodeSseBroker;

  private constructor(app: Express, sweeper: ReservationExpirySweeper, sseBroker: SingleNodeSseBroker) {
    this.app = app; this.sweeper = sweeper; this.sseBroker = sseBroker;
  }

  static create(env: EnvConfig, mongoClient: MongoClient, overrides: ApiContainerOverrides = {}): ApiContainer {
    const db = mongoClient.db(env.MONGODB_DB);
    const core = createCoreContainer({ env, db, clock: overrides.clock, logger: overrides.logger, llmPerMinuteCap: overrides.llmPerMinuteCap });
    const pharmacy = mountPharmacyContainer({
      core, mongoClient, db, pinHasher: overrides.pinHasher,
      pharmacyReadCap: overrides.pharmacyReadCap, pharmacyWriteCap: overrides.pharmacyWriteCap, sseHeartbeatMs: overrides.sseHeartbeatMs,
    });
    const llm = mountLlmContainer({
      core, env, primaryClient: overrides.primaryLlmClient, backupClient: overrides.backupLlmClient,
      preDeltaTimeoutMs: overrides.preDeltaTimeoutMs, totalStreamTimeoutMs: overrides.totalStreamTimeoutMs,
    });
    mountCivicRxContainer({
      core, db, rxNormClient: overrides.rxNormClient, openFdaClient: overrides.openFdaClient,
      getExtraMetrics: () => ({
        expirySweepReleasedUnits: pharmacy.sweeper.expirySweepReleasedUnits,
        activeSseClients: pharmacy.sseBroker.getActiveClientCount(),
        llmPrimaryRequests: llm.llmGatewayService.llmPrimaryRequests,
        llmFailoverRequests: llm.llmGatewayService.llmFailoverRequests,
      }),
    });
    core.mountErrorBoundary();
    return new ApiContainer(core.app, pharmacy.sweeper, pharmacy.sseBroker);
  }

  async dispose(): Promise<void> {
    this.sweeper.stop();
    this.sseBroker.closeAll();
  }
}
