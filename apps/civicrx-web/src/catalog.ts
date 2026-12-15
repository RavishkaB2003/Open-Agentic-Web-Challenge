export interface CivicRxEntry {
  id: string;
  name: string;
  drugClass: string;
  unitPrice: string;
  monthly: string;
  savingsPct: string;
  updated: string;
}

export const CIVICRX_VERIFIED_CATALOG: readonly CivicRxEntry[] = [
  { id: "atorva-20", name: "Atorvastatin 20 mg Tablet (Generic for Lipitor)", drugClass: "Statin", unitPrice: "$0.12 / pill", monthly: "$3.60 / 30d", savingsPct: "96%", updated: "Nov 2026" },
  { id: "metfor-500", name: "Metformin ER 500 mg Tablet (Generic for Glucophage XR)", drugClass: "Biguanide", unitPrice: "$0.07 / pill", monthly: "$2.20 / 30d", savingsPct: "91%", updated: "Nov 2026" },
  { id: "sitag-100", name: "Sitagliptin 100 mg Tablet (Januvia — Co-Pay Help Eligible)", drugClass: "DPP-4", unitPrice: "$0.00 / mo", monthly: "$0.00 / mo with program", savingsPct: "100%", updated: "Nov 2026" },
];

const API_BASE =
  typeof import.meta !== "undefined" && import.meta.env && typeof import.meta.env.VITE_API_BASE_URL === "string"
    ? import.meta.env.VITE_API_BASE_URL.replace(/\/+$/, "")
    : "";

export async function fetchCivicRxCatalog(): Promise<{ items: readonly CivicRxEntry[]; offlineFallback: boolean }> {
  if (!API_BASE) return { items: CIVICRX_VERIFIED_CATALOG, offlineFallback: false };
  try {
    const res = await fetch(`${API_BASE}/api/civicrx/drugs`);
    if (!res.ok) return { items: CIVICRX_VERIFIED_CATALOG, offlineFallback: true };
    const data = (await res.json()) as { items?: CivicRxEntry[] };
    return { items: data.items?.length ? data.items : CIVICRX_VERIFIED_CATALOG, offlineFallback: false };
  } catch {
    return { items: CIVICRX_VERIFIED_CATALOG, offlineFallback: true };
  }
}
