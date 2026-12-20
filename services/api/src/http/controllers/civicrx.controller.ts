import type { Request, Response } from "express";
import { DrugSearchQuerySchema } from "@carebasket/contracts/drugs";
import type { DrugCatalogService } from "../../application/services/civicrx/drug-catalog.service.ts";
import type { SubsidyMatcherService } from "../../application/services/civicrx/subsidy-matcher.service.ts";

export class CivicRxController {
  private readonly drugCatalogService: DrugCatalogService;
  private readonly subsidyMatcherService: SubsidyMatcherService;

  constructor(deps: { drugCatalogService: DrugCatalogService; subsidyMatcherService: SubsidyMatcherService }) {
    this.drugCatalogService = deps.drugCatalogService;
    this.subsidyMatcherService = deps.subsidyMatcherService;
  }

  searchDrugs = async (req: Request, res: Response): Promise<void> => {
    const raw: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(req.query)) {
      if (k === "limit" && typeof v === "string" && v.trim() !== "") raw[k] = Number(v);
      else raw[k] = v;
    }
    const parsed = DrugSearchQuerySchema.parse(raw);
    res.status(200).json(await this.drugCatalogService.searchDrugs(parsed));
  };

  getEquivalence = async (req: Request, res: Response): Promise<void> => {
    const rxcui = typeof req.params.rxcui === "string" ? req.params.rxcui : "";
    res.status(200).json(await this.drugCatalogService.lookupEquivalence(rxcui));
  };

  evaluateSubsidies = async (req: Request, res: Response): Promise<void> => {
    res.status(200).json(await this.subsidyMatcherService.evaluate(req.body));
  };
}
