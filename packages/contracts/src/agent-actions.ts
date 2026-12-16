import { z } from "zod";
import { hasUniqueStrings, MoneyCentsSchema, PositiveVersionSchema, RxCuiSchema, SafeUnknownSchema, UuidV4Schema } from "./common.ts";

export const ACTION_EFFECTS = ["read", "write", "irreversible"] as const;
export const WEBSITE_ACTION_NAMES = [
  "get_workspace_state",
  "upsert_medication_basket",
  "apply_savings_plan",
  "compile_doctor_subsidy_packet",
  "get_pickup_board_summary",
] as const;
export const BRIDGE_ACTION_NAMES = [
  "get_civicrx_page_facts",
  "check_stock_and_price",
  "reserve_pickup_basket",
] as const;
export const ACTION_REFUSAL_CODES = [
  "SPECIALIST_WRITE_FORBIDDEN",
  "VISITOR_DECLINED_CHANGE",
  "EGRESS_FIREWALL_BLOCKED",
  "ORIGIN_DENIED",
  "STALE_BASKET_VERSION",
] as const;

export const ActionEffectSchema = z.enum(ACTION_EFFECTS);
export const WebsiteActionNameSchema = z.enum(WEBSITE_ACTION_NAMES);
export const BridgeActionNameSchema = z.enum(BRIDGE_ACTION_NAMES);
export const ActionRefusalCodeSchema = z.enum(ACTION_REFUSAL_CODES);

export const DiffRowSchema = z.object({
  label: z.string().min(1).max(160),
  beforeValue: z.string().max(160),
  afterValue: z.string().max(160),
  deltaCents: z.number().int().optional(),
}).strict();

export const PendingDiffProposalSchema = z.object({
  proposalId: UuidV4Schema,
  actionName: z.enum(["upsert_medication_basket", "apply_savings_plan"]),
  summaryText: z.string().min(1).max(240),
  expectedBasketVersion: PositiveVersionSchema,
  diffRows: z.array(DiffRowSchema).min(1).max(12),
}).strict();

export const WebsiteActionResultSchema = z.union([
  z.object({ ok: z.literal(true), data: SafeUnknownSchema }).strict(),
  z.object({ ok: z.literal(false), errorCode: ActionRefusalCodeSchema, message: z.string().min(1).max(300) }).strict(),
]);

export const UpsertMedicationBasketInputSchema = z.object({
  rxcuis: z.array(RxCuiSchema).min(1).max(6).refine(hasUniqueStrings, "Duplicate rxcui values are forbidden"),
  expectedBasketVersion: PositiveVersionSchema,
}).strict();

export const ApplySavingsPlanInputSchema = z.object({
  expectedBasketVersion: PositiveVersionSchema,
  switches: z.array(z.object({ fromRxcui: RxCuiSchema, toRxcui: RxCuiSchema }).strict()).max(6),
  matchedProgramIds: z.array(z.string().regex(/^[a-z0-9_-]{4,80}$/)).max(10),
}).strict();

export const CompileDoctorPacketInputSchema = z.object({
  expectedBasketVersion: PositiveVersionSchema,
  quotedTotalCents: MoneyCentsSchema,
}).strict();

export type ActionEffect = z.infer<typeof ActionEffectSchema>;
export type WebsiteActionName = z.infer<typeof WebsiteActionNameSchema>;
export type BridgeActionName = z.infer<typeof BridgeActionNameSchema>;
export type ActionRefusalCode = z.infer<typeof ActionRefusalCodeSchema>;
export type PendingDiffProposal = z.infer<typeof PendingDiffProposalSchema>;
export type WebsiteActionResult = z.infer<typeof WebsiteActionResultSchema>;
