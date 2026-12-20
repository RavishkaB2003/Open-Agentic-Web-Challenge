import type { FplBracket, InsuranceTier, ProgramType } from "@carebasket/contracts/drugs";
import type { AssistanceProgram } from "../entities/assistance-program.ts";
import { ValidationError } from "../errors/domain-error.ts";

const VALID_BRACKETS = new Set<string>(["FPL_UNDER_135", "FPL_135_150", "FPL_150_250", "FPL_250_400", "FPL_OVER_400"]);
const VALID_TIERS = new Set<string>(["UNINSURED_CASH", "MEDICARE_PART_D", "COMMERCIAL_HIGH_DEDUCTIBLE", "MEDICAID_STATE"]);
const TYPE_RANK: Record<ProgramType, number> = { MEDICARE_LIS: 0, MANUFACTURER_PAP: 1, STATE_SPAP: 2 };

export class FplBracketPolicy {
  validateBracketAndTier(fplBracket: string, insuranceTier: string): { fplBracket: FplBracket; insuranceTier: InsuranceTier } {
    if (!VALID_BRACKETS.has(fplBracket)) throw new ValidationError(`Invalid FPL bracket "${fplBracket}"`);
    if (!VALID_TIERS.has(insuranceTier)) throw new ValidationError(`Invalid insurance tier "${insuranceTier}"`);
    return { fplBracket: fplBracket as FplBracket, insuranceTier: insuranceTier as InsuranceTier };
  }

  rankPrograms(programs: ReadonlyArray<AssistanceProgram>): AssistanceProgram[] {
    return [...programs].sort((a, b) =>
      a.props.estimatedMonthlyCopayCapCents.cents - b.props.estimatedMonthlyCopayCapCents.cents
      || TYPE_RANK[a.props.programType] - TYPE_RANK[b.props.programType]
      || (a.props.programId < b.props.programId ? -1 : a.props.programId > b.props.programId ? 1 : 0));
  }
}
