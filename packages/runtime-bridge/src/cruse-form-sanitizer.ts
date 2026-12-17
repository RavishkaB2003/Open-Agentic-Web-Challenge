import { CruseNodeSchema, SanitizedCrusePresentationSchema, type CruseNode, type SanitizedCrusePresentation } from "@carebasket/contracts/cruse";

const SENSITIVE_SUBSTRINGS = [
  "password", "passcode", "socialsecurity", "dateofbirth", "birthdate", "medicalrecord", "annualincome", "householdincome",
  "grossincome", "salary", "wages", "creditcard", "cardnumber", "email", "phonenumber", "telephone", "homeaddress",
  "streetaddress", "patientname", "fullname", "firstname", "lastname", "onetimecode", "pharmacisttoken", "apikey",
];
const SENSITIVE_TOKENS = new Set([
  "pin", "pincode", "pinnumber", "pickuppin", "userpin", "ssn", "dob", "mrn", "income", "tel", "phone", "mobile",
  "address", "cvv", "csc", "secret", "bday", "givenname", "familyname", "ccnumber", "username", "password", "passcode", "email",
]);
const SENSITIVE_OBFUSCATED_RES = [
  /(?<![a-z0-9])p[._\-\s/|:*+,]*i[._\-\s/|:*+,]*n(?:s)?(?![a-z0-9])/i,
  /(?<![a-z0-9])s[._\-\s/|:*+,]*s[._\-\s/|:*+,]*n(?:s)?(?![a-z0-9])/i,
  /(?<![a-z0-9])d[._\-\s/|:*+,]*o[._\-\s/|:*+,]*b(?:s)?(?![a-z0-9])/i,
  /(?<![a-z0-9])m[._\-\s/|:*+,]*r[._\-\s/|:*+,]*n(?:s)?(?![a-z0-9])/i,
  /(?<![a-z0-9])c[._\-\s/|:*+,]*v[._\-\s/|:*+,]*v(?![a-z0-9])/i,
];
const SENSITIVE_AC_EXACT = new Set([
  "name", "username", "email", "tel", "bday", "street-address", "postal-code", "organization", "new-password",
  "current-password", "one-time-code", "given-name", "family-name", "additional-name", "honorific-prefix", "honorific-suffix", "nickname", "sex",
]);
const SENSITIVE_AC_PREFIXES = ["tel-", "bday-", "cc-", "address-line", "address-level"];

const stripUnicodeNoise = (v: string): string => v.normalize("NFD").replace(/\p{Mn}/gu, "").normalize("NFKC").replace(/\p{Cf}/gu, "");
const splitIdentifierWords = (v: string): string => v.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2").replace(/([a-zA-Z])(\d)/g, "$1 $2").replace(/(\d)([a-zA-Z])/g, "$1 $2");

function isSensitiveAutocomplete(value: unknown): boolean {
  if (typeof value !== "string" || !value.trim()) return false;
  const tokens = stripUnicodeNoise(value).toLowerCase().trim().split(/\s+/);
  return tokens.some((t) => {
    if (SENSITIVE_AC_EXACT.has(t) || t.includes("password")) return true;
    return SENSITIVE_AC_PREFIXES.some((p) => t.startsWith(p));
  });
}

function isSensitiveText(value: unknown): boolean {
  if (typeof value !== "string" || !value.trim()) return false;
  const clean = stripUnicodeNoise(value);
  const split = splitIdentifierWords(clean);
  if (SENSITIVE_OBFUSCATED_RES.some((re) => re.test(split))) return true;
  const norm = clean.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (SENSITIVE_TOKENS.has(norm) || SENSITIVE_SUBSTRINGS.some((s) => norm.includes(s))) return true;
  return split.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).some((tok) =>
    SENSITIVE_TOKENS.has(tok)
    || (tok.endsWith("es") && SENSITIVE_TOKENS.has(tok.slice(0, -2)))
    || (tok.endsWith("s") && SENSITIVE_TOKENS.has(tok.slice(0, -1))),
  );
}

function isSensitiveField(raw: Record<string, unknown>): boolean {
  if (String(raw.format ?? "").toLowerCase() === "password" || String(raw.type ?? "").toLowerCase() === "password") return true;
  if (isSensitiveAutocomplete(raw.autocomplete)) return true;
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
        if (Array.isArray(candidate.bundledActionIds) && candidate.bundledActionIds.length > 0) {
          blockedReasons.push(candidate.effect === "irreversible" ? "BLOCKED_BUNDLED_IRREVERSIBLE_FORM" : "BLOCKED_BUNDLED_ACTION_FORM"); continue;
        }
        if (isSensitiveText(candidate.title) || isSensitiveText(candidate.description)) { blockedReasons.push("BLOCKED_SENSITIVE_FORM_METADATA"); continue; }
        const rawFields = Array.isArray(candidate.fields) ? candidate.fields : [];
        if (rawFields.length === 0) { blockedReasons.push("BLOCKED_EMPTY_FORM"); continue; }
        const keptFields: unknown[] = [];
        for (const f of rawFields) {
          if (f && typeof f === "object" && !Array.isArray(f) && isSensitiveField(f as Record<string, unknown>)) {
            strippedFieldCount += 1;
            const rawName = (f as Record<string, unknown>).name;
            blockedReasons.push(`STRIPPED_SENSITIVE_FIELD:${(typeof rawName === "string" ? rawName : "unknown").slice(0, 64)}`);
          } else { keptFields.push(f); }
        }
        if (keptFields.length === 0) { blockedReasons.push("BLOCKED_ALL_FIELDS_STRIPPED"); continue; }
        candidate.fields = keptFields;
      }
      const parsed = CruseNodeSchema.safeParse(candidate);
      if (!parsed.success) { blockedReasons.push("DROPPED_INVALID_CRUSE_NODE"); continue; }
      nodes.push(parsed.data);
    }
    return SanitizedCrusePresentationSchema.parse({ nodes: nodes.slice(0, 12), strippedFieldCount, blockedReasons: blockedReasons.slice(0, 16) });
  }
}
