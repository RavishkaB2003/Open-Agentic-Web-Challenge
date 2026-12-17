import { CruseNodeSchema, SanitizedCrusePresentationSchema, type CruseNode, type SanitizedCrusePresentation } from "@carebasket/contracts/cruse";

const SENSITIVE_SUBSTRINGS = [
  "password", "passcode", "socialsecurity", "dateofbirth", "birthdate", "medicalrecord", "annualincome", "householdincome",
  "grossincome", "salary", "wages", "creditcard", "cardnumber", "email", "phonenumber", "telephone", "homeaddress",
  "streetaddress", "patientname", "fullname", "firstname", "lastname", "onetimecode", "pharmacisttoken", "apikey",
];
const SENSITIVE_TOKENS = new Set([
  "pin", "pincode", "pinnumber", "pickuppin", "userpin", "ssn", "dob", "mrn", "income", "tel", "phone", "mobile",
  "address", "cvv", "secret", "bday", "givenname", "familyname", "ccnumber",
]);
const SENSITIVE_AUTOCOMPLETE = new Set([
  "name", "givenname", "familyname", "email", "tel", "bday", "streetaddress", "postalcode", "ccnumber", "currentpassword", "newpassword", "onetimecode",
]);

const normalizeKey = (v: unknown): string => (typeof v === "string" ? v.normalize("NFKC").toLowerCase().replace(/[^a-z0-9]/g, "") : "");

function isSensitiveText(value: unknown): boolean {
  if (typeof value !== "string" || !value.trim()) return false;
  const clean = value.normalize("NFKC").replace(/[\u200B-\u200D\uFEFF\u00AD]/g, "");
  const deob = clean.replace(/(?<![a-z0-9])([a-z0-9])(?:[._\-\s]+([a-z0-9]))+(?![a-z0-9])/gi, (m) => m.replace(/[^a-z0-9]/gi, ""));
  const norm = normalizeKey(deob);
  if (SENSITIVE_TOKENS.has(norm) || SENSITIVE_SUBSTRINGS.some((s) => norm.includes(s))) return true;
  return deob.toLowerCase().split(/[^a-z0-9]+/).some((tok) => SENSITIVE_TOKENS.has(tok));
}

function isSensitiveField(raw: Record<string, unknown>): boolean {
  if (String(raw.format ?? "").toLowerCase() === "password" || String(raw.type ?? "").toLowerCase() === "password") return true;
  if (SENSITIVE_AUTOCOMPLETE.has(normalizeKey(raw.autocomplete))) return true;
  const xUi = raw["x-ui"] && typeof raw["x-ui"] === "object" ? (raw["x-ui"] as Record<string, unknown>) : undefined;
  const texts = [raw.name, raw.label, raw.title, raw.description, ...(Array.isArray(xUi?.enumLabels) ? xUi.enumLabels : []), ...(Array.isArray(raw.options) ? raw.options : [])];
  return texts.some((item) => isSensitiveText(item));
}

export class CruseFormSanitizer {
  sanitize(rawCruse: unknown): SanitizedCrusePresentation {
    const rawList = Array.isArray(rawCruse)
      ? rawCruse
      : rawCruse && typeof rawCruse === "object" && Array.isArray((rawCruse as { nodes?: unknown }).nodes)
        ? (rawCruse as { nodes: unknown[] }).nodes
        : rawCruse && typeof rawCruse === "object" ? [rawCruse] : [];
    const nodes: CruseNode[] = [];
    const blockedReasons: string[] = [];
    let strippedFieldCount = 0;

    for (const entry of rawList) {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) { blockedReasons.push("DROPPED_INVALID_CRUSE_NODE"); continue; }
      const candidate = { ...(entry as Record<string, unknown>) };
      if (candidate.kind === "form") {
        if (candidate.effect === "irreversible" && Array.isArray(candidate.bundledActionIds) && candidate.bundledActionIds.length > 0) {
          blockedReasons.push("BLOCKED_BUNDLED_IRREVERSIBLE_FORM"); continue;
        }
        if (isSensitiveText(candidate.title) || isSensitiveText(candidate.description)) {
          blockedReasons.push("BLOCKED_SENSITIVE_FORM_METADATA"); continue;
        }
        const rawFields = Array.isArray(candidate.fields) ? candidate.fields : [];
        const keptFields: unknown[] = [];
        for (const f of rawFields) {
          if (f && typeof f === "object" && !Array.isArray(f) && isSensitiveField(f as Record<string, unknown>)) {
            strippedFieldCount += 1;
            blockedReasons.push(`STRIPPED_SENSITIVE_FIELD:${String((f as Record<string, unknown>).name ?? "unknown").slice(0, 64)}`);
          } else { keptFields.push(f); }
        }
        if (rawFields.length > 0 && keptFields.length === 0) { blockedReasons.push("BLOCKED_ALL_FIELDS_STRIPPED"); continue; }
        candidate.fields = keptFields;
      }
      const parsed = CruseNodeSchema.safeParse(candidate);
      if (!parsed.success) { blockedReasons.push("DROPPED_INVALID_CRUSE_NODE"); continue; }
      nodes.push(parsed.data);
    }
    return SanitizedCrusePresentationSchema.parse({ nodes: nodes.slice(0, 12), strippedFieldCount, blockedReasons: blockedReasons.slice(0, 16) });
  }
}
