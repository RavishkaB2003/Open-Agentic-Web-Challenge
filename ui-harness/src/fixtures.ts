// @ui-harness
export interface SavingsLine {
  id: string; brand: string; generic: string; subtitle: string;
  brandCents: number; lowCents: number; allergyClass: string; isCopayHelp?: boolean;
}
export interface StaffTicket {
  id: string; maskedCode: string; status: "Reserved" | "Ready for Pickup" | "Completed" | "Cancelled";
  itemCount: number; totalCents: number; note: string; version: number;
}
export const CARE_PACKS = [
  { id: "diabetes", title: "Type 2 Diabetes", meds: "5 meds", estSave: "~$268/mo" },
  { id: "heart", title: "Heart & BP", meds: "6 meds", estSave: "~$184/mo" },
  { id: "asthma", title: "Asthma & Allergy", meds: "5 meds", estSave: "~$162/mo" },
  { id: "senior", title: "Senior Multi-Med", meds: "6 meds", estSave: "~$310/mo" },
] as const;

export const INITIAL_BASKET: SavingsLine[] = [
  { id: "atorva-20", brand: "Lipitor 20 mg", generic: "Atorvastatin 20 mg", subtitle: "FDA-Approved Generic • Public Price Guide", brandCents: 21400, lowCents: 760, allergyClass: "Statin" },
  { id: "metfor-500", brand: "Glucophage XR 500 mg", generic: "Metformin ER 500 mg", subtitle: "FDA-Approved Generic • Public Price Guide", brandCents: 6800, lowCents: 620, allergyClass: "Biguanide" },
  { id: "januvia-100", brand: "Januvia 100 mg (Brand)", generic: "Merck Helps Co-Pay Assistance", subtitle: "Free Medication Match • 150%–250% Poverty Level", brandCents: 54000, lowCents: 0, allergyClass: "DPP-4", isCopayHelp: true },
];

export const CIVICRX_CATALOG = [
  { id: "atorva-20", name: "Atorvastatin 20 mg Tablet (Generic for Lipitor)", drugClass: "Statin", unitPrice: "$0.12 / pill", monthly: "$3.60 / 30d", savingsPct: "96%", updated: "Nov 2026" },
  { id: "metfor-500", name: "Metformin ER 500 mg Tablet (Generic for Glucophage XR)", drugClass: "Biguanide", unitPrice: "$0.07 / pill", monthly: "$2.20 / 30d", savingsPct: "91%", updated: "Nov 2026" },
  { id: "sitag-100", name: "Sitagliptin 100 mg Tablet (Januvia — Co-Pay Help Eligible)", drugClass: "DPP-4", unitPrice: "$0.00 / mo", monthly: "$0.00 / mo with program", savingsPct: "100%", updated: "Nov 2026" },
];

export const GREENLEAF_SHELF = [
  { id: "atorva-20", name: "Atorvastatin 20 mg Tablet (30 tablets)", available: 240, wholesaleCents: 360, feeCents: 400, totalCents: 760 },
  { id: "metfor-500", name: "Metformin ER 500 mg Tablet (60 tablets)", available: 360, wholesaleCents: 420, feeCents: 400, totalCents: 820 },
  { id: "lisino-10", name: "Lisinopril 10 mg Tablet (30 tablets)", available: 300, wholesaleCents: 180, feeCents: 400, totalCents: 580 },
];

export const INITIAL_STAFF_TICKETS: StaffTicket[] = [
  { id: "t1", maskedCode: "GL-****2X", status: "Reserved", itemCount: 2, totalCents: 1580, note: "Held for 23h 58m", version: 1 },
  { id: "t2", maskedCode: "GL-****9P", status: "Ready for Pickup", itemCount: 1, totalCents: 760, note: "Bagged at Counter", version: 2 },
];

export const PERMISSION_PREVIEW_TEXT =
  "Check generic prices & savings programs for Lipitor 20mg and Glucophage XR 500mg (150%-250% income level, uninsured)";

export function formatUsd(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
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
