import type { FplBracket, InsuranceTier, ProgramType } from "@carebasket/contracts/drugs";
import type { Collection, Db, Document } from "mongodb";
import type { IAssistanceRepository } from "../../application/ports/repositories.ts";
import { AssistanceProgram } from "../../domain/entities/assistance-program.ts";
import { MoneyCents } from "../../domain/value-objects/money-cents.ts";
import { ASSISTANCE_PROGRAMS_COLLECTION } from "../../persistence/validators/index.ts";
import { assertSafeString, assertSafeStringArray } from "./mongo-query-guards.ts";

interface AssistanceDoc extends Document {
  programId: string; programName: string; programType: ProgramType; sponsorName: string;
  eligibleRxcuis: string[]; eligibleGenericGroupIds: string[];
  eligibleFplBrackets: FplBracket[]; eligibleInsuranceTiers: InsuranceTier[];
  estimatedMonthlyOutOfPocketCents: number; benefitSummary: string; officialUrl: string;
  requiredChecklistItems: string[]; ruleEffectiveDate: string; version: number;
}

function toDomain(doc: AssistanceDoc): AssistanceProgram {
  return new AssistanceProgram({
    programId: doc.programId, programName: doc.programName, programType: doc.programType,
    sponsorName: doc.sponsorName, eligibleFplBrackets: doc.eligibleFplBrackets,
    eligibleInsuranceTiers: doc.eligibleInsuranceTiers, coveredRxcuis: doc.eligibleRxcuis,
    eligibleGenericGroupIds: doc.eligibleGenericGroupIds,
    estimatedMonthlyCopayCapCents: MoneyCents.of(doc.estimatedMonthlyOutOfPocketCents),
    eligibilitySummary: doc.benefitSummary, checklistSteps: doc.requiredChecklistItems,
    officialProgramUrl: doc.officialUrl, ruleEffectiveDate: doc.ruleEffectiveDate, version: doc.version,
  });
}

export class MongoAssistanceRepository implements IAssistanceRepository {
  private readonly col: Collection<AssistanceDoc>;
  constructor(db: Db) { this.col = db.collection<AssistanceDoc>(ASSISTANCE_PROGRAMS_COLLECTION); }

  async findById(programId: string): Promise<AssistanceProgram | null> {
    const doc = await this.col.findOne({ programId: { $eq: assertSafeString(programId, "programId") } });
    return doc ? toDomain(doc) : null;
  }

  async findByRxcuisAndProfile(rxcuis: ReadonlyArray<string>, fplBracket: FplBracket, insuranceTier: InsuranceTier): Promise<AssistanceProgram[]> {
    const safeRxcuis = assertSafeStringArray(rxcuis, "rxcuis");
    const safeBracket = assertSafeString(fplBracket, "fplBracket") as FplBracket;
    const safeTier = assertSafeString(insuranceTier, "insuranceTier") as InsuranceTier;
    if (safeRxcuis.length === 0) return [];
    const docs = await this.col.find({ eligibleRxcuis: { $in: safeRxcuis }, eligibleFplBrackets: { $eq: safeBracket }, eligibleInsuranceTiers: { $eq: safeTier } }).toArray();
    return docs.map(toDomain);
  }

  async findByGroupIdsAndProfile(groupIds: ReadonlyArray<string>, fplBracket: FplBracket, insuranceTier: InsuranceTier): Promise<AssistanceProgram[]> {
    const safeGroups = assertSafeStringArray(groupIds, "groupIds");
    const safeBracket = assertSafeString(fplBracket, "fplBracket") as FplBracket;
    const safeTier = assertSafeString(insuranceTier, "insuranceTier") as InsuranceTier;
    if (safeGroups.length === 0) return [];
    const docs = await this.col.find({ eligibleGenericGroupIds: { $in: safeGroups }, eligibleFplBrackets: { $eq: safeBracket }, eligibleInsuranceTiers: { $eq: safeTier } }).toArray();
    return docs.map(toDomain);
  }
}
