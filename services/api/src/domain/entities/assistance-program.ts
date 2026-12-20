import type { FplBracket, InsuranceTier, ProgramType } from "@carebasket/contracts/drugs";
import type { MoneyCents } from "../value-objects/money-cents.ts";
import type { RxCui } from "../value-objects/rx-cui.ts";

export interface AssistanceProgramProps {
  programId: string;
  programName: string;
  programType: ProgramType;
  sponsorName: string;
  eligibleFplBrackets: ReadonlyArray<FplBracket>;
  eligibleInsuranceTiers: ReadonlyArray<InsuranceTier>;
  coveredRxcuis: ReadonlyArray<string>;
  eligibleGenericGroupIds: ReadonlyArray<string>;
  estimatedMonthlyCopayCapCents: MoneyCents;
  eligibilitySummary: string;
  checklistSteps: ReadonlyArray<string>;
  officialProgramUrl: string;
  ruleEffectiveDate: string;
  version: number;
}

export class AssistanceProgram {
  readonly props: AssistanceProgramProps;
  readonly ruleVersion: string;

  constructor(props: AssistanceProgramProps) {
    this.props = props;
    this.ruleVersion = `v${props.version}`;
  }

  matches(rxcui: RxCui, fplBracket: FplBracket, insuranceTier: InsuranceTier, groupId?: string): boolean {
    if (!this.props.eligibleFplBrackets.includes(fplBracket)) return false;
    if (!this.props.eligibleInsuranceTiers.includes(insuranceTier)) return false;
    return this.props.coveredRxcuis.includes(rxcui.value)
      || (groupId !== undefined && this.props.eligibleGenericGroupIds.includes(groupId));
  }
}
