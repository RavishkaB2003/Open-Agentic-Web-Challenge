import { SubsidyEvaluateRequestSchema, type AssistanceProgramDto, type FplBracket, type InsuranceTier } from "@carebasket/contracts/drugs";
import type { IAssistanceRepository, IDrugRepository } from "../../ports/repositories.ts";
import type { AssistanceProgram } from "../../../domain/entities/assistance-program.ts";
import { FplBracketPolicy } from "../../../domain/policies/fpl-bracket-policy.ts";

export function toAssistanceProgramDto(program: AssistanceProgram): AssistanceProgramDto {
  const p = program.props;
  return {
    programId: p.programId, programName: p.programName, programType: p.programType, sponsorName: p.sponsorName,
    eligibleFplBrackets: [...p.eligibleFplBrackets], eligibleInsuranceTiers: [...p.eligibleInsuranceTiers],
    eligibleRxcuis: [...p.coveredRxcuis], eligibleGenericGroupIds: [...p.eligibleGenericGroupIds],
    estimatedMonthlyOutOfPocketCents: p.estimatedMonthlyCopayCapCents.cents, officialUrl: p.officialProgramUrl,
    benefitSummary: p.eligibilitySummary, requiredChecklistItems: [...p.checklistSteps], version: p.version,
  };
}

export interface SubsidyEvaluationResult {
  matches: AssistanceProgramDto[];
  fplBracket: FplBracket;
  insuranceTier: InsuranceTier;
  evaluatedRxcuis: string[];
}

export class SubsidyMatcherService {
  private readonly drugRepo: IDrugRepository;
  private readonly assistanceRepo: IAssistanceRepository;
  private readonly fplPolicy: FplBracketPolicy;

  constructor(deps: { drugRepo: IDrugRepository; assistanceRepo: IAssistanceRepository; fplPolicy?: FplBracketPolicy }) {
    this.drugRepo = deps.drugRepo;
    this.assistanceRepo = deps.assistanceRepo;
    this.fplPolicy = deps.fplPolicy ?? new FplBracketPolicy();
  }

  async evaluate(rawInput: unknown): Promise<SubsidyEvaluationResult> {
    const parsed = SubsidyEvaluateRequestSchema.parse(rawInput);
    const { fplBracket, insuranceTier } = this.fplPolicy.validateBracketAndTier(parsed.fplBracket, parsed.insuranceTier);
    const catalogDrugs = await this.drugRepo.findByRxcuis(parsed.rxcuis);
    const groupIds = [...new Set(catalogDrugs.map((d) => d.props.equivalenceGroupId))];
    const [byRxcui, byGroup] = await Promise.all([
      this.assistanceRepo.findByRxcuisAndProfile(parsed.rxcuis, fplBracket, insuranceTier),
      groupIds.length > 0 ? this.assistanceRepo.findByGroupIdsAndProfile(groupIds, fplBracket, insuranceTier) : Promise.resolve([]),
    ]);
    const dedup = new Map<string, AssistanceProgram>();
    for (const prog of [...byRxcui, ...byGroup]) dedup.set(prog.props.programId, prog);
    const ranked = this.fplPolicy.rankPrograms([...dedup.values()]);
    return { matches: ranked.map(toAssistanceProgramDto), fplBracket, insuranceTier, evaluatedRxcuis: [...parsed.rxcuis] };
  }
}
