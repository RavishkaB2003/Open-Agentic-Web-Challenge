export interface CarePackOption {
  id: string;
  title: string;
  meds: string;
  estSave: string;
}

export interface SavingsLine {
  id: string;
  brand: string;
  generic: string;
  subtitle: string;
  brandCents: number;
  lowCents: number;
  allergyClass: string;
  isCopayHelp?: boolean;
}

export interface HoldRecoveryResult {
  status: "found" | "pending" | "none" | "error";
  code?: string;
  message: string;
}

export function computeTotalSavingsCents(items: readonly SavingsLine[]): number {
  return items.reduce((sum, x) => sum + Math.max(0, x.brandCents - x.lowCents), 0);
}

export function redactNoteEphemeral(raw: string): { redacted: string; foundMeds: string[]; blockedPii: boolean } {
  const piiRe = /(\b\d{3}[-.\s]?\d{3}[-.\s]?\d{4}\b|\b\d{3}-\d{2}-\d{4}\b|[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})/gi;
  const blockedPii = piiRe.test(raw);
  const redacted = raw.replace(piiRe, "[removed privately]");
  const known = ["Lipitor 20 mg", "Metformin ER 500 mg", "Januvia 100 mg", "Amoxicillin 500 mg"];
  const foundMeds = known.filter((m) => raw.toLowerCase().includes(m.split(" ")[0].toLowerCase()));
  return { redacted, foundMeds, blockedPii };
}
