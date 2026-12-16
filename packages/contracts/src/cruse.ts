import { z } from "zod";
import { ActionEffectSchema } from "./agent-actions.ts";
import { withSafeKeys } from "./common.ts";

export const CruseChoiceSchema = z.object({
  kind: z.literal("choice"),
  id: z.string().min(1).max(80),
  title: z.string().min(1).max(160),
  options: z.array(z.object({
    id: z.string().min(1).max(80),
    label: z.string().min(1).max(120),
    description: z.string().max(240).optional(),
    actionId: z.string().min(1).max(80),
  }).strict()).min(1).max(8),
}).strict();

export const CruseReportSchema = z.object({
  kind: z.literal("report"),
  id: z.string().min(1).max(80),
  title: z.string().min(1).max(160),
  summary: z.string().min(1).max(600),
  highlights: z.array(z.object({
    label: z.string().min(1).max(100),
    value: z.string().min(1).max(120),
  }).strict()).max(12),
}).strict();

export const CruseTableSchema = z.object({
  kind: z.literal("table"),
  id: z.string().min(1).max(80),
  caption: z.string().min(1).max(160),
  columns: z.array(z.object({
    key: z.string().min(1).max(64),
    header: z.string().min(1).max(80),
    numeric: z.boolean().optional(),
  }).strict()).min(1).max(8),
  rows: z.array(withSafeKeys(z.record(z.string(), z.string().max(200)))).max(50),
}).strict();

export const CruseFormFieldSchema = z.object({
  name: z.string().min(1).max(64),
  label: z.string().min(1).max(120),
  type: z.enum(["text", "number", "select", "checkbox"]),
  required: z.boolean().optional(),
  description: z.string().max(240).optional(),
  autocomplete: z.string().max(64).optional(),
  options: z.array(z.string().min(1).max(80)).max(20).optional(),
}).strict();

export const CruseFormSchema = z.object({
  kind: z.literal("form"),
  id: z.string().min(1).max(80),
  title: z.string().min(1).max(160),
  description: z.string().max(300).optional(),
  submitActionId: z.string().min(1).max(80),
  effect: ActionEffectSchema,
  bundledActionIds: z.array(z.string().min(1).max(80)).max(8).optional(),
  fields: z.array(CruseFormFieldSchema).max(12),
}).strict();

export const CruseNodeSchema = z.discriminatedUnion("kind", [
  CruseChoiceSchema,
  CruseReportSchema,
  CruseTableSchema,
  CruseFormSchema,
]);

export const SanitizedCrusePresentationSchema = z.object({
  nodes: z.array(CruseNodeSchema).max(12),
  strippedFieldCount: z.number().int().min(0),
  blockedReasons: z.array(z.string().min(1).max(200)).max(16),
}).strict();

export type CruseChoice = z.infer<typeof CruseChoiceSchema>;
export type CruseReport = z.infer<typeof CruseReportSchema>;
export type CruseTable = z.infer<typeof CruseTableSchema>;
export type CruseFormField = z.infer<typeof CruseFormFieldSchema>;
export type CruseForm = z.infer<typeof CruseFormSchema>;
export type CruseNode = z.infer<typeof CruseNodeSchema>;
export type SanitizedCrusePresentation = z.infer<typeof SanitizedCrusePresentationSchema>;
