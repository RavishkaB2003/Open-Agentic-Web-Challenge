import { z } from "zod";
import { IsoTimestampSchema, Sha256HexSchema } from "./common.ts";

export const CONSENT_DECISIONS = [
  "ALLOW_ONCE",
  "ALWAYS_ALLOW_SESSION",
  "DECLINED",
  "FIREWALL_BLOCKED",
] as const;

export const ConsentDecisionSchema = z.enum(CONSENT_DECISIONS);

export const PrivacyLedgerEntrySchema = z.object({
  seq: z.number().int().min(1),
  timestampIso: IsoTimestampSchema,
  destinationOrigin: z.string().url().refine((u) => /^https?:\/\//i.test(u), "Expected http(s) origin"),
  actionOrPeerName: z.string().min(1).max(120),
  outboundPayload: z.string().max(140),
  withheldSlyDataFields: z.array(z.string().min(1).max(64)).max(16),
  consentDecision: ConsentDecisionSchema,
}).strict();

export const SignedPrivacyReceiptSchema = z.object({
  schemaVersion: z.literal(1),
  generatedAtIso: IsoTimestampSchema,
  zeroPiiConfirmed: z.literal(true),
  ledgerEntries: z.array(PrivacyLedgerEntrySchema).max(200),
  canonicalPreimageJson: z.string().min(2).max(65_536),
  sha256Digest: Sha256HexSchema,
}).strict();

export type ConsentDecision = z.infer<typeof ConsentDecisionSchema>;
export type PrivacyLedgerEntry = z.infer<typeof PrivacyLedgerEntrySchema>;
export type SignedPrivacyReceipt = z.infer<typeof SignedPrivacyReceiptSchema>;
