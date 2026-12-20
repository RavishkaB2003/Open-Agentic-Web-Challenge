import type { Db } from "mongodb";
import type { IOpenFdaClient, IRxNormClient } from "../application/ports/external-clients.ts";
import { DrugCatalogService } from "../application/services/civicrx/drug-catalog.service.ts";
import { McpJsonRpcService } from "../application/services/civicrx/mcp-json-rpc.service.ts";
import { SubsidyMatcherService } from "../application/services/civicrx/subsidy-matcher.service.ts";
import { CivicRxController } from "../http/controllers/civicrx.controller.ts";
import { HealthController } from "../http/controllers/health.controller.ts";
import { McpController } from "../http/controllers/mcp.controller.ts";
import { NihRxNormAdapter } from "../infrastructure/external/nih-rxnorm.adapter.ts";
import { OpenFdaAdapter } from "../infrastructure/external/open-fda.adapter.ts";
import { MongoAssistanceRepository } from "../infrastructure/mongo/mongo-assistance.repository.ts";
import { MongoDrugRepository } from "../infrastructure/mongo/mongo-drug.repository.ts";
import { MongoRxCacheRepository } from "../infrastructure/mongo/mongo-rx-cache.repository.ts";
import { DRUGS_NADAC_COLLECTION } from "../persistence/validators/index.ts";
import type { CoreContainer } from "./core.ts";

export interface CivicRxContainerOptions {
  core: CoreContainer;
  db: Db;
  rxNormClient?: IRxNormClient;
  openFdaClient?: IOpenFdaClient;
  getExtraMetrics?: () => Record<string, number>;
}

export function mountCivicRxContainer(opts: CivicRxContainerOptions) {
  const drugRepo = new MongoDrugRepository(opts.db);
  const rxCacheRepo = new MongoRxCacheRepository(opts.db);
  const assistanceRepo = new MongoAssistanceRepository(opts.db);
  const rxNormClient = opts.rxNormClient ?? new NihRxNormAdapter({ clock: opts.core.clock });
  const openFdaClient = opts.openFdaClient ?? new OpenFdaAdapter({ clock: opts.core.clock });
  const drugCatalogService = new DrugCatalogService({ drugRepo, rxCacheRepo, rxNormClient, openFdaClient, clock: opts.core.clock });
  const subsidyMatcherService = new SubsidyMatcherService({ drugRepo, assistanceRepo });
  const mcpService = new McpJsonRpcService({ drugCatalogService, subsidyMatcherService });

  const civicRxController = new CivicRxController({ drugCatalogService, subsidyMatcherService });
  const mcpController = new McpController(mcpService);
  const healthController = new HealthController({
    clock: opts.core.clock,
    pingMongo: async () => { const res = await opts.db.command({ ping: 1 }); return res.ok === 1; },
    countSeededDrugs: () => opts.db.collection(DRUGS_NADAC_COLLECTION).countDocuments(),
    getMetrics: () => ({
      rxCacheHitCount: drugCatalogService.rxCacheHitCount,
      rxCacheMissCount: drugCatalogService.rxCacheMissCount,
      ...(opts.getExtraMetrics ? opts.getExtraMetrics() : {}),
    }),
  });

  const { app, ipResolver, rateLimitGuard } = opts.core;
  app.get("/api/health/live", healthController.live);
  app.get("/api/health/ready", healthController.ready);
  app.get("/api/civicrx/drugs", ipResolver.resolve("civicrx"), rateLimitGuard.limitRoute("civicrx", 60, 60_000), civicRxController.searchDrugs);
  app.get("/api/civicrx/drugs/search", ipResolver.resolve("civicrx"), rateLimitGuard.limitRoute("civicrx", 60, 60_000), civicRxController.searchDrugs);
  app.get("/api/civicrx/drugs/:rxcui/equivalence", ipResolver.resolve("civicrx"), rateLimitGuard.limitRoute("civicrx", 60, 60_000), civicRxController.getEquivalence);
  app.post("/api/civicrx/subsidies/evaluate", ipResolver.resolve("civicrx"), rateLimitGuard.limitRoute("civicrx", 60, 60_000), civicRxController.evaluateSubsidies);
  app.post("/mcp", ipResolver.resolve("mcp"), rateLimitGuard.limitRoute("mcp", 60, 60_000), mcpController.handlePost);
  return { drugRepo, rxCacheRepo, assistanceRepo, drugCatalogService, subsidyMatcherService, mcpService };
}
