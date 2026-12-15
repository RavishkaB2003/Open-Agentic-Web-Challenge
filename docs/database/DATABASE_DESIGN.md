---
schema_version: 1
document_status: RECONCILED
document_id: CB-DB-DESIGN-001
baseline_digest: pending-human-approval
---

# Database & Persistence Design — CareBasket Federated Prescription Savings Ecosystem (`CB-DB-DESIGN-001`)

## 1. Document Control & Upstream Reconciliation Alignment

| Field | Value |
|---|---|
| **Document ID** | `CB-DB-DESIGN-001` |
| **Canonical Target Path** | `docs/database/DATABASE_DESIGN.md` |
| **Companion Architecture Data Model** | [DATA_MODEL.md](../architecture/DATA_MODEL.md) |
| **Upstream Reconciled Baselines** | [SRS.md](../specifications/SRS.md) (`CB-SPEC-SRS-001` §7.2 & §7.4), [SYSRS.md](../specifications/SYSRS.md) (`SYS-010`–`SYS-021`), [SYSTEM.md](../architecture/SYSTEM.md) (`CB-ARCH-SYS-001`), [TENANCY.md](../architecture/TENANCY.md), [ADR-004](../architecture/adr/ADR-004-cross-origin-write-window-occ-and-leased-idempotency.md), [CODE_STRUCTURE_AND_CLASSES.md](../engineering/CODE_STRUCTURE_AND_CLASSES.md) (`CB-ENG-CLASSES-001`), [REUSABILITY_GUIDE.md](../engineering/REUSABILITY_GUIDE.md) (`CB-ENG-REUSE-001`), [DEBATE_LEDGER.md](../reviews/DEBATE_LEDGER.md) (`CB-DEBATE-LEDGER-001`) |
| **Database Engine & Tier** | MongoDB Atlas M0 Shared Replica Set (MongoDB 7.0+ / 8.0 WiredTiger, **3-node PSS cluster**: 1 `PRIMARY` + 2 `SECONDARY` data-bearing members) |
| **Persistence Driver & Boundary** | Node.js 22+ LTS official `mongodb` v6 driver (`services/api/src/infrastructure/mongo/`, `Layer 4` implementing `Layer 2` repository ports) |
| **Validation & Slicing Strategy** | MongoDB `$jsonSchema` (`validationLevel: "strict"`, `validationAction: "error"`) + Zod `.strict()` + BSON `Int32` integer arithmetic + `<= 80 LOC` per-collection/per-pack slices (`services/api/src/persistence/validators/*.validator.ts`, `services/api/src/seeds/packs/*.seed.ts`) |

### 1.1 Upstream Invariants Preserved & Harmonized

1. **Zero-PII Persistence (`PRIV-001`–`PRIV-008`, `TENANCY.md`):** MongoDB persists zero patient names, emails, phone numbers, dates of birth, street addresses, SSNs, MRNs, insurance member IDs, raw or redacted clinical notes (`0` bytes in `sly_data` or MongoDB), exact household dollar incomes, LLM prompts/responses, BYOK keys, raw client IP addresses, or plaintext pickup PINs.
2. **Strict 4-Layer OOP DIP (`CODE_STRUCTURE_AND_CLASSES.md` §3):** `Layer 4` (`Mongo*Repository`, `MongoSessionTransactionManager`) implements pure `Layer 2` interfaces (`IDrugRepository`, `IRxCacheRepository`, `IAssistanceRepository`, `IInventoryRepository`, `IReservationRepository`, `IIdempotencyRepository`, `IRateLimitRepository`, `ITransactionManager`) accepting/returning `Layer 3` domain entities over an opaque `TxContext` without leaking `ClientSession` into `Layer 2`.
3. **MongoDB-Safe Indexing & Real Multi-Key Rules (`OPP-S1-007`, `OPP-S2-008`, `OPP-S4-005`):** MongoDB prohibits compound indexes spanning multiple array fields (`CannotIndexParallelArrays`, code `171`). Therefore `assistance_programs` separates array indexes (`{ eligibleRxcuis: 1, version: 1 }` and `{ eligibleGenericGroupIds: 1, version: 1 }`), and `drugs_nadac` indexes compact normalized word/RxCUI `searchTokens` (`maxItems: 24`) queried via `$elemMatch` prefix range `{ $gte: q, $lt: nextPrefixBound(q) }`.
4. **Integer Monetary Precision (`NFR-008`):** Every monetary field, fee, unit count, and version counter is persisted as BSON `Int32` (`bsonType: "int"`) or `Int64` (`bsonType: "long"`), strictly rejecting IEEE-754 floating-point `"double"` values at `$jsonSchema` validation.
5. **Atlas M0 Pool, `100 ops/sec` Throttle & Rate-Limit Budget (`NFR-008`, `OPP-S4-006`):** Connection pool parameters strictly honor `NFR-008` (`maxPoolSize: 10`, `minPoolSize: 2`, `maxIdleTimeMS: 30000`, `serverSelectionTimeoutMS: 5000`, `waitQueueTimeoutMS: 4000` — `2.0%` of Atlas M0's `500`-connection limit). Short-lived `60`-second sliding-window per-IP throttles execute in-memory inside `RateLimitGuard` (`replicas: 1` MVP) to eliminate per-request MongoDB write amplification under Atlas M0's **`100 CRUD ops/sec`** cap, reserving MongoDB `rate_limit_buckets` exclusively for durable UTC daily quotas.

---

## 2. Zero-PII Persistence Boundary & Atlas M0 Storage/Throughput Budget

### 2.1 Zero-PII & Zero-PHI Persistence Proof

Every piece of user-originated data passes through an explicit architectural transformation before reaching `services/api` or MongoDB:

| Sensitive Data Class | Architectural Origin | Structural Transformation / Exclusion Mechanism | Persisted Representation in MongoDB |
|---|---|---|---|
| **Patient Name, DOB, SSN, MRN, Phone, Email, Street Address** | Browser clipboard / visitor context | `NoteRedactorPanel` + `ClinicalNoteRedactor` strip PII into ephemeral React `useState` (`<= 50 ms`) and drop raw input (`0` bytes in `sly_data`/storage); Zod `.strict()` rejects unknown fields on all endpoints | **None (`0` bytes)** |
| **Exact Household Income & Household Size** | `CareBasket` `SlyDataVault` sliders | `FplBracketNormalizer` quantizes locally into 5 coarse brackets (`FPL_UNDER_135`..`FPL_OVER_400`); `SubsidyEvaluateRequestSchema` rejects `household_income` (`400`) | **None (`0` bytes)**; only public eligibility brackets exist in `assistance_programs` |
| **Patient Allergies** | `CareBasket` `SlyDataVault` | Evaluated locally via `DrugCatalogItem.matchesAllergyTags`; never included in MongoDB write DTOs | **None (`0` bytes)**; only public drug class tags (`allergyClassTags[]`) live in `drugs_nadac` |
| **LLM Prompts, Chat History, BYOK Keys** | `CareBasket` browser tab (`runtime/index.js`) | `LlmGatewayService` proxies streaming deltas in-memory; logs contain `{ correlationId, route, statusCode, durationMs, errorCode }` only; BYOK keys remain browser-local | **None (`0` bytes)**; `rate_limit_buckets` stores daily integer `requestCount` and `tokenCount` only |
| **Client IP Address** | Express HTTP ingress / `/mcp` edge proxy | `EdgeProxyIpResolver` computes `HMAC-SHA256(clientIp, UTC_YYYY_MM_DD + IP_HASH_PEPPER)` with `IClock` | **Daily Salted 64-Hex HMAC (`callerIpHmac`)** in `rate_limit_buckets` (daily LLM quota) and `pickup_reservations.pinLockoutsByIp[]`; raw IP discarded |
| **4-Digit Pickup PIN** | `GreenLeaf` `write-window.js` (`window.top === window`) | `ScryptPinHasherAdapter` behind `BoundedSemaphore(4)` computes `crypto.scrypt(pin, salt16, 32, { N: 16384, r: 8, p: 1 })` | **`pinSalt` (32-hex) + `pinScryptHash` (64-hex)** only; plaintext PIN zeroed after verification |
| **Pickup Counter Initials & Hold Receipt** | `write-window.js` optional field (`^[A-Z]{2,3}$`) | Restricted to 2–3 uppercase letters (`null` if omitted); full `GL-XXXXXXXX` masked to `GL-****XX` on public board/SSE | **Pseudonymous `boardEntryId` (UUID v4) + `maskedCode` + optional 2–3 char `counterInitials`** |

### 2.2 Atlas M0 Cluster Constraints, Throughput Budget & Connection Pool

| Atlas M0 Parameter | Cluster Hard Ceiling | Configured `services/api` Value | Capacity Headroom & Rationale |
|---|---|---|---|
| **Replica Set Topology** | **3-node PSS** (`PRIMARY` + 2 `SECONDARY`) | All 3 nodes data-bearing (`PSS`) | Supports `w: "majority"` (`j: true`) and `readConcern: "snapshot"` inside multi-document ACID transactions with zero arbiter limitation (`OPP-S4-007`) |
| **Storage Quota** | `512 MB` data + indexes | `< 150 MB` operational ceiling (`~21.19 MB` 30-day peak) | `> 362 MB` (`> 70%`) free headroom; readiness alert at `>= 120 MB` (`80%` of ceiling) |
| **CRUD Operations Throttle** | **`100 ops/sec`** combined read+write (1s cooldown penalty if exceeded) | Nominal `~18 ops/sec`; 50-visitor burst `<= 68 ops/sec` (`< 70%`) | 60-second sliding-window IP rate limits run in-memory (`RateLimitGuard`), saving `40–80 writes/sec` on autocomplete/MCP bursts; migrations/restores throttle to `<= 25 ops/sec` |
| **Network Data Transfer** | **`10 GB / 7-day`** rolling transfer | `~0.4 GB / 7-day` nominal (`<= 1.8 GB / 7-day` burst) | `> 80%` egress headroom (`< 18%` of 7d transfer cap) via lean projections and compact documents |
| **Concurrent Connections** | `500` total cluster connections | **`maxPoolSize: 10`**, `minPoolSize: 2` (`replicas: 1`, `NFR-008`) | `10 / 500` (`2.0%` steady state); `20 / 500` (`4.0%`) during blue/green overlap (`max 4` concurrent `scrypt` permits leave `6` pool sockets free for reads/sweeps) |
| **Idle & Selection Timeouts** | Atlas shared NAT socket drop | `maxIdleTimeMS: 30000`, `serverSelectionTimeoutMS: 5000`, `socketTimeoutMS: 10000`, `connectTimeoutMS: 5000`, `waitQueueTimeoutMS: 4000` | Prevents stale TCP sockets while failing fast (`<= 5s`) on primary step-downs (`RTO <= 15m`) |
| **Default Durability & Reads** | Majority commit across PSS members | `writeConcern: { w: "majority", j: true, wtimeoutMS: 5000 }`, `readConcern: { level: "majority" }`, `readPreference: "primary"`, `retryWrites: true`, `retryReads: true` | `RPO = 0` for committed holds; elevated to `readConcern: "snapshot"` inside explicit `startTransaction` blocks |
| **Database Roles** | Least-privilege runtime vs admin | App runtime: **`readWrite@carebasket`**; bootstrap/migrations: **`dbAdmin@carebasket`** | `collMod` / `createCollection` requires `dbAdmin` (`OPP-S4-007`), never granted to the HTTP API runtime user |
| **Server-Side Triggers / Cron** | Unavailable on M0 Free Tier | In-process 3-tier `ReservationExpirySweeper` (`boot` + `60s` + lazy CAS) | Zero dependency on paid Atlas Triggers while guaranteeing `< 60s` expired-hold restoration |

### 2.3 Per-Collection Document Byte Estimates & 30-Day Storage Volume Table

Estimates measure raw uncompressed BSON document footprint plus WiredTiger prefix-compressed B-tree index footprint across **Nominal Hackathon Steady State** and **30-Day Peak Burst Volume** (`500` holds/day, `1,500` external cache fills/day, `10,000` idempotent mutations/day, `1,500` daily IP/global quota buckets/day, honoring strict `24h` and `expiresAt + 72h` TTL auto-purges):

| Collection | Retention / TTL Policy | Avg BSON Doc Bytes | Avg Index Bytes / Doc | Nominal Docs | Nominal Total Size | 30-Day Peak Steady-State Docs | 30-Day Peak Data + Index Size |
|---|---|---|---|---:|---:|---:|---:|
| `drugs_nadac` | Permanent versioned catalog | `860 B` | `390 B` | `44` | `55.0 KB` | `150` | `187.5 KB` |
| `rx_lookup_cache` | `24h` TTL (`expiresAt`) | `1,650 B` | `190 B` | `120` | `220.8 KB` | `1,500` | `2.76 MB` |
| `assistance_programs` | Permanent versioned rules | `1,240 B` | `340 B` | `10` | `15.8 KB` | `35` | `55.3 KB` |
| `pharmacy_inventory` | Permanent storefront SKUs | `310 B` | `110 B` | `23` | `9.7 KB` | `100` | `42.0 KB` |
| `pickup_reservations` | `24h` expiry + `72h` grace (`96h` TTL `purgeAt`) | `1,560 B` | `520 B` | `80` | `166.4 KB` | `2,000` | `4.16 MB` |
| `idempotency_records` | `24h` TTL (`expiresAt`) | `1,150 B` | `240 B` | `200` | `278.0 KB` | `10,000` | `13.90 MB` |
| `rate_limit_buckets` | `24h` TTL (`expiresAt`, daily quotas only) | `210 B` | `140 B` | `45` | `15.8 KB` | `1,500` | `525.0 KB` |
| **Total Across All 7 Collections** | — | — | — | **`522`** | **`~761.5 KB` (`0.74 MB`)** | **`15,285`** | **`~21.63 MB` (`14.4%` of `150 MB` limit)** |

Even under a sustained `4x` peak burst (`2,000` holds/day -> `8,000` resident reservations, `40,000` idempotency keys, `6,000` daily rate-limit buckets), total storage reaches `~77.4 MB`, staying well below the `150 MB` project cap (`NFR-008`) and preserving `> 84%` free space on Atlas M0 (`512 MB`).

---

## 3. Entity-Relationship Diagram (`erDiagram`)

The diagram below models all 7 MongoDB collections alongside embedded subdocument structures inside `pickup_reservations` (`reservation_line_item`, `ip_pin_lockout`) and `idempotency_records` (`idempotency_response_snapshot`, `OPP-S4-011`).

```mermaid
erDiagram
  drugs_nadac {
    objectId _id PK
    string rxcui UK "2..12 digit RxNorm CUI"
    string ndc11 UK "11-digit FDA NDC"
    string displayName
    string activeIngredient
    array_string brandExamples
    string strength
    string doseForm
    boolean isBrand
    string orangeBookRating "AB or NONE"
    string genericGroupId "Equivalence group key"
    int nadacUnitPriceCents "Integer cents >= 0"
    int typicalRetailUnitPriceCents "Integer cents >= 0"
    string pricingUnit "EA | ML | GM"
    string nadacEffectiveDate "YYYY-MM-DD"
    int defaultQty "30 | 60 | 90"
    array_string carePackIds "Max 6 items per pack"
    array_string allergyClassTags "NONE alone or 1..8 classes"
    array_string searchTokens "Normalized lower words <= 24"
    int schemaVersion
  }

  rx_lookup_cache {
    objectId _id PK
    string cacheKey UK "Lowercase rxnorm|openfda:kind:query"
    string upstreamSource "NIH_RXNORM | OPENFDA"
    object payload "Normalized federal JSON"
    date fetchedAt
    date expiresAt "24h TTL index"
    int schemaVersion
  }

  assistance_programs {
    objectId _id PK
    string programId UK
    string programName
    string programType "MEDICARE_LIS | MANUFACTURER_PAP | STATE_SPAP"
    string sponsorName
    array_string eligibleRxcuis "FK logical to drugs_nadac"
    array_string eligibleGenericGroupIds
    array_string eligibleFplBrackets
    array_string eligibleInsuranceTiers
    int estimatedMonthlyOutOfPocketCents "Integer cents >= 0"
    string benefitSummary
    string officialUrl
    array_string requiredChecklistItems
    string ruleEffectiveDate "YYYY-MM-DD"
    int version
    int schemaVersion
  }

  pharmacy_inventory {
    objectId _id PK
    string pharmacyId "Composite UK part 1: greenleaf-001"
    string rxcui FK "Composite UK part 2"
    string displayName
    string strength
    string doseForm
    int availableUnits "OCC >= 0"
    int reservedUnits "Locked >= 0"
    int unitNadacCents "Integer cents >= 0"
    int dispensingFeeCents "400 cents"
    int version "OCC monotonic >= 1"
    date updatedAt
    int schemaVersion
  }

  pickup_reservations {
    objectId _id PK
    string reservationCode UK "40-bit Crockford GL-XXXXXXXX"
    string boardEntryId UK "UUID v4 public board id"
    string maskedCode "GL-****XX"
    string clientAttemptId UK "UUID v4 capability / Idempotency-Key"
    string requestHash "64-hex SHA-256 JCS request hash"
    string pharmacyId FK "greenleaf-001"
    string status "RESERVED | READY_FOR_PICKUP | COMPLETED | CANCELLED | EXPIRED"
    string stagedBy "BOARD_VIEWER | PHARMACIST_OPERATOR | null"
    string counterInitials "Optional ^[A-Z]{2,3}$ or null"
    array_object lineItems "Embedded 1..12 items"
    int lockedTotalCents "Integer cents >= 400"
    string pinSalt "32-hex 16-byte CSPRNG salt"
    string pinScryptHash "64-hex scrypt N=16384"
    int globalFailedPinAttempts "0..20"
    date pinGlobalLockedUntil "Nullable date"
    array_object pinLockoutsByIp "Embedded 0..100 HMAC lockouts"
    int version "OCC monotonic >= 1"
    date createdAt
    date updatedAt
    date expiresAt "createdAt + 24h"
    date purgeAt "expiresAt + 72h TTL"
    int schemaVersion
  }

  reservation_line_item {
    string rxcui FK "Sorted ascending lexicographically"
    string displayName
    int quantity "30 | 60 | 90"
    int lockedUnitNadacCents "Integer cents >= 0"
    int lockedDispensingFeeCents "400 cents"
    int lockedLineTotalCents "qty * unit + fee"
  }

  ip_pin_lockout {
    string callerIpHmac "64-hex daily salted HMAC-SHA256"
    int failedAttempts "1..5"
    date windowStartedAt "15-min sliding start"
    date lockedUntil "Nullable unlock timestamp"
  }

  idempotency_records {
    objectId _id PK
    string scopedKey UK "endpointScope:clientKey"
    string endpointScope "Route mutation discriminator"
    string clientKey "Idempotency-Key 16..128 ASCII"
    string requestHash "64-hex SHA-256 JCS (method + canonicalPath + ifMatch + body) hash"
    string state "IN_FLIGHT | COMPLETED"
    string leaseToken "UUID v4 fencing token"
    date leaseExpiresAt "now + 15000 ms"
    int httpStatus "Nullable 200 or 201"
    object responseHeaders "Nullable header map"
    object responseBody "Nullable cached JSON DTO"
    date createdAt
    date expiresAt "24h TTL index"
    int schemaVersion
  }

  idempotency_response_snapshot {
    string boardEntryId "Optional UUID v4"
    string reservationCode "Optional GL-XXXXXXXX"
    string maskedCode "Optional GL-****XX"
    string status "Optional HoldStatus"
    int reservationVersion "Optional integer >= 1"
    string stagedBy "Optional BOARD_VIEWER | PHARMACIST_OPERATOR | null"
    string counterInitials "Optional ^[A-Z]{2,3}$ | null"
    int lockedTotalCents "Optional integer cents"
    string createdAt "Optional ISO-8601 timestamp"
    string expiresAt "Optional ISO-8601 timestamp"
    array_object lineItems "Optional committed line items"
  }

  rate_limit_buckets {
    objectId _id PK
    string bucketKey UK "rl:llm_day:<UTC_YYYY_MM_DD>:<hmac> or llm:global:<UTC_YYYY_MM_DD>"
    date windowStart
    int requestCount "Atomic >= 0"
    long tokenCount "Atomic >= 0 LLM budget tokens"
    date expiresAt "24h TTL index"
    int schemaVersion
  }

  drugs_nadac ||--o| pharmacy_inventory : "stocks shelf SKU via rxcui"
  drugs_nadac }o--o{ assistance_programs : "covered by eligibleRxcuis"
  drugs_nadac |o--o{ rx_lookup_cache : "cached enrichment source"
  pharmacy_inventory ||--o{ reservation_line_item : "reserves stock via rxcui"
  pickup_reservations ||--|{ reservation_line_item : "embeds 1..12 sorted items"
  pickup_reservations ||--o{ ip_pin_lockout : "tracks 0..100 IP lockouts"
  pickup_reservations |o--o{ idempotency_records : "fenced by scoped mutation keys"
  idempotency_records ||--o| idempotency_response_snapshot : "caches replay body"
```

---

## 4. Collection Specifications, Strict `$jsonSchema` Validators & Verified Sample Documents

All 7 collections enforce MongoDB `validationLevel: "strict"` and `validationAction: "error"`. Every top-level validator sets `additionalProperties: false` alongside `"_id": { "bsonType": "objectId" }` and uses strictly valid MongoDB Draft 4 BSON `$jsonSchema` keywords (`bsonType`, `enum`, `oneOf`, zero unsupported JSON Schema `format` or `const` keywords). Source definitions live in `<= 80 LOC` per-collection modules under `services/api/src/persistence/validators/*.validator.ts`, bootstrapped idempotently by `services/api/src/persistence/mongo-schema-bootstrap.ts`.

### 4.1 Persistence-to-Domain & Upstream `SRS.md` §7.4 Crosswalk

| Collection | Canonical BSON Storage Field | `Layer 3` Domain / `SRS.md` §7.4 Identifier | `Layer 4` Repository Translation Rule |
|---|---|---|---|
| `drugs_nadac` | `doseForm`, `isBrand`, `genericGroupId`, `nadacUnitPriceCents`, `typicalRetailUnitPriceCents`, `carePackIds` | `DrugCatalogItem`: `dosageForm`, `isGeneric`, `equivalenceGroupId`, `unitNadacCents`, `typicalRetailBrandMonthCents`, `carePackTags` | `isGeneric = !doc.isBrand`; `typicalRetailBrandMonthCents = doc.typicalRetailUnitPriceCents * doc.defaultQty`; 1-to-1 rename mapping in `MongoDrugRepository` |
| `assistance_programs` | `eligibleRxcuis`, `estimatedMonthlyOutOfPocketCents`, `benefitSummary`, `officialUrl`, `requiredChecklistItems`, `version` | `AssistanceProgram`: `coveredRxcuis`, `estimatedMonthlyCopayCapCents`, `eligibilitySummary`, `officialProgramUrl`, `checklistSteps`, `ruleVersion` | `ruleVersion = "v" + doc.version`; direct array/string mappings in `MongoAssistanceRepository` |
| `pickup_reservations` | `clientAttemptId`, `requestHash`, `pinSalt`, `pinScryptHash`, `globalFailedPinAttempts` | `PickupReservationAggregate`: `idempotencyKey`, `requestHash`, `pinSaltHex`, `pinHashHex`, `globalFailedPinCount` | `findByIdempotencyKey(idempotencyKey)` queries `{ clientAttemptId }` via unique index `idx_res_attempt_uniq` |
| `idempotency_records` | `scopedKey`, `endpointScope`, `clientKey`, `requestHash`, `leaseExpiresAt`, `httpStatus` | `SRS.md` §7.4: `scopedKey`, `endpointScope`, `requestHash`, `leaseExpiresAt`, `httpStatus` | `scopedKey = "${endpointScope}:${clientKey}"` normalized inside `MongoIdempotencyRepository` |
| `rate_limit_buckets` | `bucketKey`, `windowStart`, `requestCount`, `tokenCount`, `expiresAt` | `SRS.md` §7.4: `bucketKey`, `windowResetAt`, `requestCount`, `tokenCount`, `expiresAt` | `windowResetAt = new Date(doc.windowStart.getTime() + 86_400_000)` computed by `MongoRateLimitRepository` |

---

### 4.2 Collection 1: `drugs_nadac`

- **Owner Repository:** `MongoDrugRepository` (`IDrugRepository`)
- **Validator Module (`<= 70 LOC`):** `services/api/src/persistence/validators/drugs-nadac.validator.ts`
- **Cardinality & Relationships:** Authoritative catalog (`44` seeded `Active` NIH RxNorm `SCD`/`SBD` records); maps `1:0..1` to `pharmacy_inventory.rxcui` and `N:M` to `assistance_programs.eligibleRxcuis` / `eligibleGenericGroupIds`.
- **Search & Allergy Invariants (`OPP-S4-005`):**
  - `searchTokens` stores normalized lowercase words, hyphen-split segments, strength tokens, and `rxcui` (`maxItems: 24`, e.g., `["atorvastatin", "20mg", "oral", "tablet", "lipitor", "617310"]`) queried via `{ searchTokens: { $elemMatch: { $gte: q, $lt: nextPrefixBound(q) } } }` over `idx_drugs_search_tokens`, supporting arbitrary `2..40`-character autocomplete prefixes without edge-ngram overflow!
  - `allergyClassTags` uses `$jsonSchema` `oneOf` so `"NONE"` can **never** co-occur with active drug classes (`["NONE"]` OR `1..8` unique allergen classes).

```javascript
db.createCollection("drugs_nadac", {
  validationLevel: "strict",
  validationAction: "error",
  validator: {
    $jsonSchema: {
      bsonType: "object",
      additionalProperties: false,
      required: [
        "rxcui", "ndc11", "displayName", "activeIngredient", "brandExamples",
        "strength", "doseForm", "isBrand", "orangeBookRating", "genericGroupId",
        "nadacUnitPriceCents", "typicalRetailUnitPriceCents", "pricingUnit",
        "nadacEffectiveDate", "defaultQty", "carePackIds", "allergyClassTags",
        "searchTokens", "schemaVersion"
      ],
      properties: {
        _id: { bsonType: "objectId" },
        rxcui: { bsonType: "string", pattern: "^[0-9]{2,12}$" },
        ndc11: { bsonType: "string", pattern: "^[0-9]{11}$" },
        displayName: { bsonType: "string", minLength: 3, maxLength: 160 },
        activeIngredient: { bsonType: "string", minLength: 2, maxLength: 120 },
        brandExamples: {
          bsonType: "array",
          minItems: 0,
          maxItems: 10,
          items: { bsonType: "string", minLength: 2, maxLength: 80 }
        },
        strength: { bsonType: "string", minLength: 1, maxLength: 64 },
        doseForm: { bsonType: "string", minLength: 2, maxLength: 64 },
        isBrand: { bsonType: "bool" },
        orangeBookRating: { bsonType: "string", enum: ["AB", "NONE"] },
        genericGroupId: { bsonType: "string", pattern: "^GRP-[A-Z0-9-]{3,80}$" },
        nadacUnitPriceCents: { bsonType: "int", minimum: 0, maximum: 10000000 },
        typicalRetailUnitPriceCents: { bsonType: "int", minimum: 0, maximum: 10000000 },
        pricingUnit: { bsonType: "string", enum: ["EA", "ML", "GM"] },
        nadacEffectiveDate: { bsonType: "string", pattern: "^[0-9]{4}-[0-9]{2}-[0-9]{2}$" },
        defaultQty: { bsonType: "int", enum: [30, 60, 90] },
        carePackIds: {
          bsonType: "array",
          maxItems: 4,
          uniqueItems: true,
          items: {
            bsonType: "string",
            enum: ["care_pack_diabetes", "care_pack_cardio", "care_pack_respiratory", "care_pack_senior"]
          }
        },
        allergyClassTags: {
          oneOf: [
            {
              bsonType: "array",
              minItems: 1,
              maxItems: 1,
              items: { bsonType: "string", enum: ["NONE"] }
            },
            {
              bsonType: "array",
              minItems: 1,
              maxItems: 8,
              uniqueItems: true,
              items: {
                bsonType: "string",
                enum: [
                  "PENICILLIN_BETA_LACTAM", "CEPHALOSPORIN_BETA_LACTAM",
                  "SULFONAMIDE", "NSAID_SALICYLATE", "STATIN", "ACE_INHIBITOR",
                  "BETA_BLOCKER", "MACROLIDE"
                ]
              }
            }
          ]
        },
        searchTokens: {
          bsonType: "array",
          minItems: 1,
          maxItems: 24,
          uniqueItems: true,
          items: { bsonType: "string", pattern: "^[a-z0-9-]{2,40}$" }
        },
        schemaVersion: { bsonType: "int", minimum: 1, maximum: 100 }
      }
    }
  }
});
```

**Verified Sample Document (`drugs_nadac` — NIH RxNorm `SCD` `617310` & Verified `ndc11` `00093505910`):**

```json
{
  "_id": { "$oid": "67562a110000000000000101" },
  "rxcui": "617310",
  "ndc11": "00093505910",
  "displayName": "Atorvastatin 20 MG Oral Tablet",
  "activeIngredient": "Atorvastatin",
  "brandExamples": ["Lipitor"],
  "strength": "20 MG",
  "doseForm": "Oral Tablet",
  "isBrand": false,
  "orangeBookRating": "AB",
  "genericGroupId": "GRP-ATORVASTATIN-20MG-TAB",
  "nadacUnitPriceCents": 9,
  "typicalRetailUnitPriceCents": 265,
  "pricingUnit": "EA",
  "nadacEffectiveDate": "2026-11-20",
  "defaultQty": 30,
  "carePackIds": ["care_pack_diabetes", "care_pack_cardio", "care_pack_senior"],
  "allergyClassTags": ["STATIN"],
  "searchTokens": ["atorvastatin", "20mg", "oral", "tablet", "lipitor", "617310"],
  "schemaVersion": 1
}
```

---

### 4.3 Collection 2: `rx_lookup_cache`

- **Owner Repository:** `MongoRxCacheRepository` (`IRxCacheRepository`)
- **Validator Module (`<= 30 LOC`):** `services/api/src/persistence/validators/rx-lookup-cache.validator.ts`
- **Cardinality & Relationships:** Ephemeral lookup cache keyed strictly by **lowercase normalized** query key (`^(rxnorm|openfda):[a-z0-9:_-]{2,160}$`, harmonized with `TENANCY.md` §3, `OPP-S4-005`), accelerating NIH RxNorm and openFDA fallback paths (`FR-014`).
- **Retention:** Strict `24h` TTL (`expiresAt` with `expireAfterSeconds: 0`, `PRIV-007`).

```javascript
db.createCollection("rx_lookup_cache", {
  validationLevel: "strict",
  validationAction: "error",
  validator: {
    $jsonSchema: {
      bsonType: "object",
      additionalProperties: false,
      required: ["cacheKey", "upstreamSource", "payload", "fetchedAt", "expiresAt", "schemaVersion"],
      properties: {
        _id: { bsonType: "objectId" },
        cacheKey: { bsonType: "string", pattern: "^(rxnorm|openfda):[a-z0-9:_-]{2,160}$" },
        upstreamSource: { bsonType: "string", enum: ["NIH_RXNORM", "OPENFDA"] },
        payload: { bsonType: "object", additionalProperties: true },
        fetchedAt: { bsonType: "date" },
        expiresAt: { bsonType: "date" },
        schemaVersion: { bsonType: "int", minimum: 1, maximum: 100 }
      }
    }
  }
});
```

**Verified Sample Document (`rx_lookup_cache`):**

```json
{
  "_id": { "$oid": "67562a220000000000000201" },
  "cacheKey": "rxnorm:related:861007",
  "upstreamSource": "NIH_RXNORM",
  "payload": {
    "rxcui": "861007",
    "ingredient": "Metformin",
    "relatedConceptIds": ["860975", "860977", "861004"],
    "sourceMode": "LIVE_UPSTREAM"
  },
  "fetchedAt": { "$date": "2026-12-08T14:00:00.000Z" },
  "expiresAt": { "$date": "2026-12-09T14:00:00.000Z" },
  "schemaVersion": 1
}
```

---

### 4.4 Collection 3: `assistance_programs`

- **Owner Repository:** `MongoAssistanceRepository` (`IAssistanceRepository`)
- **Validator Module (`<= 55 LOC`):** `services/api/src/persistence/validators/assistance-programs.validator.ts`
- **Cardinality & Relationships:** Versioned Medicare Part D Extra Help (LIS), Manufacturer PAP, and State SPAP eligibility rules (`N:M` with `drugs_nadac` via `eligibleRxcuis[]` and `eligibleGenericGroupIds[]`). Matched strictly against coarse browser-normalized FPL brackets (`PRIV-003`).
- **Retention:** Permanent versioned rules (`version >= 1`, `schemaVersion: 1`).

```javascript
db.createCollection("assistance_programs", {
  validationLevel: "strict",
  validationAction: "error",
  validator: {
    $jsonSchema: {
      bsonType: "object",
      additionalProperties: false,
      required: [
        "programId", "programName", "programType", "sponsorName",
        "eligibleRxcuis", "eligibleGenericGroupIds", "eligibleFplBrackets",
        "eligibleInsuranceTiers", "estimatedMonthlyOutOfPocketCents",
        "benefitSummary", "officialUrl", "requiredChecklistItems",
        "ruleEffectiveDate", "version", "schemaVersion"
      ],
      properties: {
        _id: { bsonType: "objectId" },
        programId: { bsonType: "string", pattern: "^[a-z0-9_-]{4,80}$" },
        programName: { bsonType: "string", minLength: 3, maxLength: 160 },
        programType: { bsonType: "string", enum: ["MEDICARE_LIS", "MANUFACTURER_PAP", "STATE_SPAP"] },
        sponsorName: { bsonType: "string", minLength: 2, maxLength: 120 },
        eligibleRxcuis: {
          bsonType: "array",
          maxItems: 100,
          uniqueItems: true,
          items: { bsonType: "string", pattern: "^[0-9]{2,12}$" }
        },
        eligibleGenericGroupIds: {
          bsonType: "array",
          maxItems: 50,
          uniqueItems: true,
          items: { bsonType: "string", pattern: "^GRP-[A-Z0-9-]{3,80}$" }
        },
        eligibleFplBrackets: {
          bsonType: "array",
          minItems: 1,
          maxItems: 5,
          uniqueItems: true,
          items: {
            bsonType: "string",
            enum: ["FPL_UNDER_135", "FPL_135_150", "FPL_150_250", "FPL_250_400", "FPL_OVER_400"]
          }
        },
        eligibleInsuranceTiers: {
          bsonType: "array",
          minItems: 1,
          maxItems: 4,
          uniqueItems: true,
          items: {
            bsonType: "string",
            enum: ["UNINSURED_CASH", "MEDICARE_PART_D", "COMMERCIAL_HIGH_DEDUCTIBLE", "MEDICAID_STATE"]
          }
        },
        estimatedMonthlyOutOfPocketCents: { bsonType: "int", minimum: 0, maximum: 500000 },
        benefitSummary: { bsonType: "string", minLength: 10, maxLength: 400 },
        officialUrl: { bsonType: "string", pattern: "^https://.{5,240}$" },
        requiredChecklistItems: {
          bsonType: "array",
          minItems: 1,
          maxItems: 10,
          items: { bsonType: "string", minLength: 5, maxLength: 240 }
        },
        ruleEffectiveDate: { bsonType: "string", pattern: "^[0-9]{4}-[0-9]{2}-[0-9]{2}$" },
        version: { bsonType: "int", minimum: 1, maximum: 10000 },
        schemaVersion: { bsonType: "int", minimum: 1, maximum: 100 }
      }
    }
  }
});
```

**Verified Sample Document (`assistance_programs` — Exact Rule `#1` from §7.2.B, `OPP-S4-008`):**

```json
{
  "_id": { "$oid": "67562a330000000000000301" },
  "programId": "medicare-lis-full-2026",
  "programName": "Medicare Part D Full Extra Help (Low-Income Subsidy)",
  "programType": "MEDICARE_LIS",
  "sponsorName": "U.S. Social Security Administration & CMS",
  "eligibleRxcuis": [
    "861007", "861004", "310488", "1545664", "2200658", "1488569", "1486977",
    "2709603", "665036", "617310", "617318", "314076", "104377", "197361",
    "212549", "979492", "200032", "866436", "859747", "859749", "1364447",
    "855332", "309362", "200224", "153892", "997420", "997422", "198145",
    "1091839", "1091843", "308460", "892246", "966250", "198051", "310429",
    "310431", "308191", "309114", "198335", "152695", "197806", "966222"
  ],
  "eligibleGenericGroupIds": [
    "GRP-METFORMIN-500MG-TAB", "GRP-METFORMIN-1000MG-TAB", "GRP-GLIPIZIDE-10MG-TAB",
    "GRP-EMPAGLIFLOZIN-10MG", "GRP-SEMAGLUTIDE-7MG-TAB", "GRP-DAPAGLIFLOZIN-10MG",
    "GRP-SITAGLIPTIN-100MG", "GRP-ATORVASTATIN-20MG-TAB", "GRP-LISINOPRIL-10MG-TAB",
    "GRP-AMLODIPINE-5MG-TAB", "GRP-LOSARTAN-50MG-TAB", "GRP-CARVEDILOL-12-5MG",
    "GRP-METOPROLOL-ER-50MG", "GRP-ROSUVASTATIN-10MG", "GRP-APIXABAN-5MG-TAB",
    "GRP-WARFARIN-5MG-TAB", "GRP-CLOPIDOGREL-75MG", "GRP-MONTELUKAST-10MG",
    "GRP-FEXOFENADINE-180MG", "GRP-PREDNISONE-10MG", "GRP-ROFLUMILAST-500MCG",
    "GRP-AZITHROMYCIN-250MG", "GRP-LEVOTHYROXINE-100MCG", "GRP-LEVOTHYROXINE-75MCG",
    "GRP-OMEPRAZOLE-20MG-DR", "GRP-FUROSEMIDE-20MG", "GRP-GABAPENTIN-300MG",
    "GRP-AMOXICILLIN-500MG", "GRP-CEPHALEXIN-500MG", "GRP-SMX-TMP-800-160",
    "GRP-MELOXICAM-15MG", "GRP-IBUPROFEN-600MG"
  ],
  "eligibleFplBrackets": ["FPL_UNDER_135"],
  "eligibleInsuranceTiers": ["MEDICARE_PART_D"],
  "estimatedMonthlyOutOfPocketCents": 510,
  "benefitSummary": "Caps Part D covered generic fills near USD 5.10 and brand fills near USD 12.65 with zero Part D deductible and zero late-enrollment penalty.",
  "officialUrl": "https://www.ssa.gov/medicare/part-d-extra-help",
  "requiredChecklistItems": [
    "Confirm active Medicare Part A or Part B enrollment",
    "Verify household income falls under 135% Federal Poverty Level",
    "Submit SSA Form SSA-1020 online at ssa.gov/medicare/part-d-extra-help"
  ],
  "ruleEffectiveDate": "2026-01-01",
  "version": 2,
  "schemaVersion": 1
}
```

---

### 4.5 Collection 4: `pharmacy_inventory`

- **Owner Repository:** `MongoInventoryRepository` (`IInventoryRepository`)
- **Validator Module (`<= 35 LOC`):** `services/api/src/persistence/validators/pharmacy-inventory.validator.ts`
- **Cardinality & Relationships:** `1` shelf-stock row per `(pharmacyId, rxcui)` (`greenleaf-001` for MVP, `23` stocked SKUs `>= 180` units each). Authoritative source for `availableUnits`, `reservedUnits`, `unitNadacCents`, `dispensingFeeCents` (`400`), and OCC `version` (`>= 1`).
- **Accounting Invariant:** `availableUnits >= 0` AND `reservedUnits >= 0`, and `sum(non-terminal pickup_reservations.lineItems.quantity for rxcui) === reservedUnits`.

```javascript
db.createCollection("pharmacy_inventory", {
  validationLevel: "strict",
  validationAction: "error",
  validator: {
    $jsonSchema: {
      bsonType: "object",
      additionalProperties: false,
      required: [
        "pharmacyId", "rxcui", "displayName", "strength", "doseForm",
        "availableUnits", "reservedUnits", "unitNadacCents",
        "dispensingFeeCents", "version", "updatedAt", "schemaVersion"
      ],
      properties: {
        _id: { bsonType: "objectId" },
        pharmacyId: { bsonType: "string", pattern: "^[a-z0-9-]{4,40}$" },
        rxcui: { bsonType: "string", pattern: "^[0-9]{2,12}$" },
        displayName: { bsonType: "string", minLength: 3, maxLength: 160 },
        strength: { bsonType: "string", minLength: 1, maxLength: 64 },
        doseForm: { bsonType: "string", minLength: 2, maxLength: 64 },
        availableUnits: { bsonType: "int", minimum: 0, maximum: 1000000 },
        reservedUnits: { bsonType: "int", minimum: 0, maximum: 1000000 },
        unitNadacCents: { bsonType: "int", minimum: 0, maximum: 10000000 },
        dispensingFeeCents: { bsonType: "int", enum: [400] },
        version: { bsonType: "int", minimum: 1, maximum: 2147483647 },
        updatedAt: { bsonType: "date" },
        schemaVersion: { bsonType: "int", minimum: 1, maximum: 100 }
      }
    }
  }
});
```

**Verified Sample Document (`pharmacy_inventory` — Generic Atorvastatin `617310`):**

```json
{
  "_id": { "$oid": "67562a440000000000000401" },
  "pharmacyId": "greenleaf-001",
  "rxcui": "617310",
  "displayName": "Atorvastatin 20 MG Oral Tablet",
  "strength": "20 MG",
  "doseForm": "Oral Tablet",
  "availableUnits": 330,
  "reservedUnits": 30,
  "unitNadacCents": 9,
  "dispensingFeeCents": 400,
  "version": 8,
  "updatedAt": { "$date": "2026-12-08T14:32:00.000Z" },
  "schemaVersion": 1
}
```

---

### 4.6 Collection 5: `pickup_reservations`

- **Owner Repository:** `MongoReservationRepository` (`IReservationRepository`)
- **Validator Modules (`<= 65 LOC` each):** `services/api/src/persistence/validators/pickup-reservation-items.validator.ts` (embedded subschemas) & `pickup-reservations.validator.ts`
- **Cardinality & Relationships:** Aggregate root owning `1..12` embedded `lineItems` (strictly sorted ascending by `rxcui`, unique within a hold) and `0..100` embedded `pinLockoutsByIp` entries. Stores `requestHash` (`64-hex` SHA-256) so replays between hours `24–96` (after `idempotency_records` `24h` TTL) still validate request payload equality deterministically (`OPP-S4-003`).
- **State Machine & Retention:**
  - `RESERVED -> READY_FOR_PICKUP` (`stageReadyWithOcc`, preserves `reservedUnits`)
  - `RESERVED | READY_FOR_PICKUP -> COMPLETED` (PIN or `X-Pharmacist-Token`, decrements `reservedUnits`, requires `expiresAt > now`)
  - `RESERVED | READY_FOR_PICKUP -> CANCELLED` (PIN or `X-Pharmacist-Token`, requires `expiresAt > now` or lazily expires to `EXPIRED`, restores `availableUnits` + decrements `reservedUnits`)
  - `RESERVED | READY_FOR_PICKUP -> EXPIRED` (3-tier CAS sweeper when `expiresAt <= now`, restores `availableUnits` + decrements `reservedUnits`)
  - Terminal states (`COMPLETED`, `CANCELLED`, `EXPIRED`) accept **zero** outgoing transitions.
  - Transactional expiry at `expiresAt = createdAt + 24h`; MongoDB TTL deletion at `purgeAt = expiresAt + 72h` (`PRIV-007`).

```javascript
db.createCollection("pickup_reservations", {
  validationLevel: "strict",
  validationAction: "error",
  validator: {
    $jsonSchema: {
      bsonType: "object",
      additionalProperties: false,
      required: [
        "reservationCode", "boardEntryId", "maskedCode", "clientAttemptId",
        "requestHash", "pharmacyId", "status", "stagedBy", "counterInitials",
        "lineItems", "lockedTotalCents", "pinSalt", "pinScryptHash",
        "globalFailedPinAttempts", "pinGlobalLockedUntil", "pinLockoutsByIp",
        "version", "createdAt", "updatedAt", "expiresAt", "purgeAt", "schemaVersion"
      ],
      properties: {
        _id: { bsonType: "objectId" },
        reservationCode: {
          bsonType: "string",
          pattern: "^GL-[0-9A-HJKMNP-TV-Z]{8}$"
        },
        boardEntryId: {
          bsonType: "string",
          pattern: "^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$"
        },
        maskedCode: {
          bsonType: "string",
          pattern: "^GL-\\*\\*\\*\\*[0-9A-HJKMNP-TV-Z]{2}$"
        },
        clientAttemptId: {
          bsonType: "string",
          pattern: "^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$"
        },
        requestHash: { bsonType: "string", pattern: "^[0-9a-f]{64}$" },
        pharmacyId: { bsonType: "string", pattern: "^[a-z0-9-]{4,40}$" },
        status: {
          bsonType: "string",
          enum: ["RESERVED", "READY_FOR_PICKUP", "COMPLETED", "CANCELLED", "EXPIRED"]
        },
        stagedBy: {
          bsonType: ["string", "null"],
          enum: ["BOARD_VIEWER", "PHARMACIST_OPERATOR", null]
        },
        counterInitials: {
          bsonType: ["string", "null"],
          pattern: "^[A-Z]{2,3}$"
        },
        lineItems: {
          bsonType: "array",
          minItems: 1,
          maxItems: 12,
          items: {
            bsonType: "object",
            additionalProperties: false,
            required: [
              "rxcui", "displayName", "quantity",
              "lockedUnitNadacCents", "lockedDispensingFeeCents", "lockedLineTotalCents"
            ],
            properties: {
              rxcui: { bsonType: "string", pattern: "^[0-9]{2,12}$" },
              displayName: { bsonType: "string", minLength: 3, maxLength: 160 },
              quantity: { bsonType: "int", enum: [30, 60, 90] },
              lockedUnitNadacCents: { bsonType: "int", minimum: 0, maximum: 10000000 },
              lockedDispensingFeeCents: { bsonType: "int", enum: [400] },
              lockedLineTotalCents: { bsonType: "int", minimum: 400, maximum: 1000000000 }
            }
          }
        },
        lockedTotalCents: { bsonType: "int", minimum: 400, maximum: 2147483647 },
        pinSalt: { bsonType: "string", pattern: "^[0-9a-f]{32}$" },
        pinScryptHash: { bsonType: "string", pattern: "^[0-9a-f]{64}$" },
        globalFailedPinAttempts: { bsonType: "int", minimum: 0, maximum: 20 },
        pinGlobalLockedUntil: { bsonType: ["date", "null"] },
        pinLockoutsByIp: {
          bsonType: "array",
          minItems: 0,
          maxItems: 100,
          items: {
            bsonType: "object",
            additionalProperties: false,
            required: ["callerIpHmac", "failedAttempts", "windowStartedAt", "lockedUntil"],
            properties: {
              callerIpHmac: { bsonType: "string", pattern: "^[0-9a-f]{64}$" },
              failedAttempts: { bsonType: "int", minimum: 1, maximum: 5 },
              windowStartedAt: { bsonType: "date" },
              lockedUntil: { bsonType: ["date", "null"] }
            }
          }
        },
        version: { bsonType: "int", minimum: 1, maximum: 2147483647 },
        createdAt: { bsonType: "date" },
        updatedAt: { bsonType: "date" },
        expiresAt: { bsonType: "date" },
        purgeAt: { bsonType: "date" },
        schemaVersion: { bsonType: "int", minimum: 1, maximum: 100 }
      }
    }
  }
});
```

**Verified Sample Document (`pickup_reservations`):**

```json
{
  "_id": { "$oid": "67562a550000000000000501" },
  "reservationCode": "GL-7K4M9P2X",
  "boardEntryId": "a13b8e4a-8d70-4cb1-9e12-3f9b2a104c88",
  "maskedCode": "GL-****2X",
  "clientAttemptId": "3e4c9f72-5218-4f6c-9c83-64b0f218c901",
  "requestHash": "b8c4e12f8a34d9c20e1274a66a901c8812d0f4e1b993a845d018f22c9a11b5d7",
  "pharmacyId": "greenleaf-001",
  "status": "RESERVED",
  "stagedBy": null,
  "counterInitials": "MC",
  "lineItems": [
    {
      "rxcui": "617310",
      "displayName": "Atorvastatin 20 MG Oral Tablet",
      "quantity": 30,
      "lockedUnitNadacCents": 9,
      "lockedDispensingFeeCents": 400,
      "lockedLineTotalCents": 670
    }
  ],
  "lockedTotalCents": 670,
  "pinSalt": "9f82d1a044b6c301e7f9103c5d8a2241",
  "pinScryptHash": "4e6b1d0c9a2f8341c90a7b113f5d6690e4219a0c8d771e2349bc8f0177a42e11",
  "globalFailedPinAttempts": 0,
  "pinGlobalLockedUntil": null,
  "pinLockoutsByIp": [],
  "version": 1,
  "createdAt": { "$date": "2026-12-08T14:32:00.000Z" },
  "updatedAt": { "$date": "2026-12-08T14:32:00.000Z" },
  "expiresAt": { "$date": "2026-12-09T14:32:00.000Z" },
  "purgeAt": { "$date": "2026-12-12T14:32:00.000Z" },
  "schemaVersion": 1
}
```

---

### 4.7 Collection 6: `idempotency_records`

- **Owner Repository:** `MongoIdempotencyRepository` (`IIdempotencyRepository`)
- **Validator Module (`<= 45 LOC`):** `services/api/src/persistence/validators/idempotency-records.validator.ts`
- **Cardinality & Relationships:** Deduplicates mutating pharmacy operations (`POST /reservations`, `PATCH /board/:id/stage-ready`, `PATCH /reservations/:code/status`) using CSPRNG `leaseToken` fencing (`15,000 ms` `IN_FLIGHT` lease) and atomic `IN_FLIGHT -> COMPLETED` transition inside the same transaction. `requestHash` is the SHA-256 of RFC 8785 `JCS({ method, canonicalPath, ifMatchVersion, body })` (`OPP-S4-004`), binding `:boardEntryId`, `:code`, and `If-Match` so cross-resource or cross-version key reuse deterministically returns `422 IDEMPOTENCY_PAYLOAD_MISMATCH`.
- **Retention:** Strict `24h` TTL (`expiresAt` with `expireAfterSeconds: 0`).

```javascript
db.createCollection("idempotency_records", {
  validationLevel: "strict",
  validationAction: "error",
  validator: {
    $jsonSchema: {
      bsonType: "object",
      additionalProperties: false,
      required: [
        "scopedKey", "endpointScope", "clientKey", "requestHash", "state",
        "leaseToken", "leaseExpiresAt", "httpStatus", "responseHeaders",
        "responseBody", "createdAt", "expiresAt", "schemaVersion"
      ],
      properties: {
        _id: { bsonType: "objectId" },
        scopedKey: { bsonType: "string", minLength: 20, maxLength: 220 },
        endpointScope: {
          bsonType: "string",
          enum: [
            "POST:/api/pharmacy/reservations",
            "PATCH:/api/pharmacy/board/stage-ready",
            "PATCH:/api/pharmacy/reservations/status"
          ]
        },
        clientKey: { bsonType: "string", minLength: 16, maxLength: 128 },
        requestHash: { bsonType: "string", pattern: "^[0-9a-f]{64}$" },
        state: { bsonType: "string", enum: ["IN_FLIGHT", "COMPLETED"] },
        leaseToken: {
          bsonType: "string",
          pattern: "^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$"
        },
        leaseExpiresAt: { bsonType: "date" },
        httpStatus: { bsonType: ["int", "null"], enum: [200, 201, null] },
        responseHeaders: { bsonType: ["object", "null"], additionalProperties: true },
        responseBody: { bsonType: ["object", "null"], additionalProperties: true },
        createdAt: { bsonType: "date" },
        expiresAt: { bsonType: "date" },
        schemaVersion: { bsonType: "int", minimum: 1, maximum: 100 }
      }
    }
  }
});
```

**Verified Sample Document (`idempotency_records`):**

```json
{
  "_id": { "$oid": "67562a660000000000000601" },
  "scopedKey": "POST:/api/pharmacy/reservations:3e4c9f72-5218-4f6c-9c83-64b0f218c901",
  "endpointScope": "POST:/api/pharmacy/reservations",
  "clientKey": "3e4c9f72-5218-4f6c-9c83-64b0f218c901",
  "requestHash": "b8c4e12f8a34d9c20e1274a66a901c8812d0f4e1b993a845d018f22c9a11b5d7",
  "state": "COMPLETED",
  "leaseToken": "c9f11420-77aa-4821-b410-2a8e4201f3d9",
  "leaseExpiresAt": { "$date": "2026-12-08T14:32:15.000Z" },
  "httpStatus": 201,
  "responseHeaders": { "Content-Type": "application/json" },
  "responseBody": {
    "boardEntryId": "a13b8e4a-8d70-4cb1-9e12-3f9b2a104c88",
    "reservationCode": "GL-7K4M9P2X",
    "maskedCode": "GL-****2X",
    "status": "RESERVED",
    "reservationVersion": 1,
    "stagedBy": null,
    "counterInitials": "MC",
    "lockedTotalCents": 670,
    "createdAt": "2026-12-08T14:32:00.000Z",
    "expiresAt": "2026-12-09T14:32:00.000Z",
    "lineItems": [
      {
        "rxcui": "617310",
        "displayName": "Atorvastatin 20 MG Oral Tablet",
        "quantity": 30,
        "lockedLineTotalCents": 670,
        "newInventoryVersion": 8
      }
    ]
  },
  "createdAt": { "$date": "2026-12-08T14:32:00.000Z" },
  "expiresAt": { "$date": "2026-12-09T14:32:00.000Z" },
  "schemaVersion": 1
}
```

---

### 4.8 Collection 7: `rate_limit_buckets`

- **Owner Repository:** `MongoRateLimitRepository` (`IRateLimitRepository`)
- **Validator Module (`<= 30 LOC`):** `services/api/src/persistence/validators/rate-limit-buckets.validator.ts`
- **Cardinality & Workload Split (`OPP-S4-006`):**
  - **60-Second Sliding-Window Per-IP Limits (`SEC-004`, `SEC-012`):** Executed in-memory inside `RateLimitGuard` using a bounded timestamp ring (`<= 10,000` active IP HMAC keys, `< 2 MB` RAM) on `replicas: 1` MVP — eliminating fixed `:00` calendar-minute `2x` boundary bursts AND keeping autocomplete/MCP reads/writes at **`0`** extra MongoDB CRUD ops under Atlas M0's `100 ops/sec` throttle. (`CTRL-17` scale-out past `replicas: 1` swaps to a Redis/MongoDB sliding-log store.)
  - **MongoDB `rate_limit_buckets`:** Persists strictly durable **UTC daily** quotas surviving container restarts: per-IP LLM daily caps (`rl:llm_day:<UTC_YYYY_MM_DD>:<callerIpHmac>`, `150 req/day`, `<= 60,000` tokens/IP/day) and the global daily publisher spend cap (`llm:global:<UTC_YYYY_MM_DD>`, default `<= \$5.00/day` equivalent token ceiling).
- **Retention:** Strict `24h` TTL (`expiresAt` with `expireAfterSeconds: 0`).

```javascript
db.createCollection("rate_limit_buckets", {
  validationLevel: "strict",
  validationAction: "error",
  validator: {
    $jsonSchema: {
      bsonType: "object",
      additionalProperties: false,
      required: ["bucketKey", "windowStart", "requestCount", "tokenCount", "expiresAt", "schemaVersion"],
      properties: {
        _id: { bsonType: "objectId" },
        bucketKey: {
          bsonType: "string",
          pattern: "^(rl:llm_day:[0-9]{4}-[0-9]{2}-[0-9]{2}:[0-9a-f]{64}|llm:global:[0-9]{4}-[0-9]{2}-[0-9]{2})$"
        },
        windowStart: { bsonType: "date" },
        requestCount: { bsonType: "int", minimum: 0, maximum: 2147483647 },
        tokenCount: { bsonType: ["int", "long"], minimum: 0 },
        expiresAt: { bsonType: "date" },
        schemaVersion: { bsonType: "int", minimum: 1, maximum: 100 }
      }
    }
  }
});
```

**Verified Sample Document (`rate_limit_buckets`):**

```json
{
  "_id": { "$oid": "67562a770000000000000701" },
  "bucketKey": "llm:global:2026-12-08",
  "windowStart": { "$date": "2026-12-08T00:00:00.000Z" },
  "requestCount": 412,
  "tokenCount": 298400,
  "expiresAt": { "$date": "2026-12-09T23:59:59.000Z" },
  "schemaVersion": 1
}
```

---

## 5. ACID Multi-Document Transaction, OCC & Concurrency Protocols

### 5.1 Explicit `MongoSessionTransactionManager` Loop (`OPP-S4-003`)

Node.js MongoDB driver's built-in `session.withTransaction()` runs an internal `120,000 ms` retry loop that overrides bounded transaction budgets (`SYS-019` `3,000 ms` ceiling). Therefore `services/api/src/infrastructure/mongo/mongo-session-tx-manager.ts` **explicitly bans `session.withTransaction()`** and drives `session.startTransaction(CANONICAL_TX_OPTIONS)` / `commitTransaction()` / `abortTransaction()` directly inside a bounded `maxConflictRetries = 2` (`<= 3` total attempts within `3,000 ms` wall clock):

```ts
export const CANONICAL_TX_OPTIONS: TransactionOptions = {
  readConcern: { level: "snapshot" },
  writeConcern: { w: "majority", j: true, wtimeoutMS: 5000 },
  readPreference: ReadPreference.primary,
  maxCommitTimeMS: 5000,
};

// Inside MongoSessionTransactionManager.withTransaction<T>(work, maxConflictRetries = 2):
// 1. Track deadlineMs = clock.nowMs() + 3000.
// 2. For attempt = 0..maxConflictRetries:
//    - session.startTransaction(CANONICAL_TX_OPTIONS)
//    - try:
//        result = await work(new MongoTxContext(session))
//        commit loop: while (clock.nowMs() < deadlineMs) -> await session.commitTransaction(), break;
//          if commit throws hasErrorLabel("UnknownTransactionCommitResult") and remaining > 0 -> retry commit
//        return result
//    - catch (err):
//        if (session.inTransaction()) await session.abortTransaction().catch(() => {})
//        if (err instanceof DomainError) throw err // never retry deterministic domain errors
//        if ((err.code === 112 || err.hasErrorLabel("TransientTransactionError"))
//            && attempt < maxConflictRetries && clock.nowMs() < deadlineMs):
//          await sleep(15 + crypto.randomInt(0, 31))
//          continue
//        if (err.code === 112 || err.hasErrorLabel("TransientTransactionError")):
//          throw new TransactionConflictExhaustedError("Write conflict retries exhausted", err)
//        throw err
```

- **Post-Abort `currentResource` Hydration (`SRS.md` §7.2.6):** Because `MongoSessionTransactionManager` holds only `MongoClient` (not domain repositories), exhausted transient conflicts throw `TransactionConflictExhaustedError`. Each `Layer 2` caller (`HoldTransactionRunner`, `StageBoardReadyUseCase`, `UpdateHoldStatusUseCase`) catches `TransactionConflictExhaustedError`, executes a fresh post-abort read (`inventoryRepo.findByRxcuis` / `reservationRepo.findByBoardEntryId` / `findByFullCode`), and throws `OccVersionConflictError` with populated `currentResource`!
- **Zero Side-Effects Inside Retry Callbacks:** No SSE broadcast (`ISseBroker.publish`), no `crypto.scrypt`, and no external HTTP calls run inside `work(tx)`.

---

### 5.2 Protocol 1: `createHoldTransaction` (`ReservationHoldService` + `HoldTransactionRunner`)

```mermaid
sequenceDiagram
  autonumber
  participant C as "ReservationHoldService"
  participant L as "IdempotencyLeaseCoordinator"
  participant S as "Scrypt Semaphore (max 4)"
  participant T as "HoldTransactionRunner (Explicit Tx)"
  participant D as "MongoDB Atlas M0"
  participant B as "SingleNodeSseBroker"

  C->>C: "RxCui.sortAndDeduplicateItems(items) + Compute requestHash"
  C->>L: "acquireLease(POST_RES, canonicalPath, null, key, requestHash, leaseToken)"
  L->>D: "findOneAndUpdate expired IN_FLIGHT (matching requestHash) OR insertOne w/ nulls"
  alt "Payload Hash Mismatch"
    L-->>C: "Throw 422 IDEMPOTENCY_PAYLOAD_MISMATCH"
  else "Already COMPLETED"
    L-->>C: "Replay Cached 201 Receipt (0 DB Writes)"
  else "Active IN_FLIGHT Lease"
    L-->>C: "Throw 409 IDEMPOTENCY_IN_FLIGHT"
  end
  C->>D: "Pre-Tx check reservationRepo.findByIdempotencyKey(clientAttemptId) [24h-96h safety]"
  C->>S: "hashPin(pickupPin) outside TX (scrypt N=16384)"
  C->>T: "executeCreateHoldTx(sortedItems, pinSalt, pinScryptHash, requestHash, leaseToken)"
  T->>D: "session.startTransaction(snapshot, w:majority, 3000ms budget)"
  loop "Each item in sortedItems (Ascending rxcui Lock Order)"
    T->>D: "findOneAndUpdate pharmacy_inventory (version=expected, available>=qty, price=quoted)"
  end
  alt "Stock/Version/Price Predicate Misses or Conflict Exhausted"
    T->>D: "abortTransaction -> Post-Abort Read currentResource"
    T-->>C: "Throw 409 OCC_VERSION_CONFLICT / INSUFFICIENT_STOCK / QUOTED_PRICE_MISMATCH"
    C->>L: "releaseLeaseOnFailure({ scopedKey, state: IN_FLIGHT, leaseToken })"
  else "All Sorted Items Locked & Server Sum Matches"
    T->>D: "insert pickup_reservations (retry <=3 on reservationCode/boardEntryId E11000)"
    T->>D: "update idempotency_records { scopedKey, IN_FLIGHT, leaseToken } -> COMPLETED"
    T->>D: "commitTransaction()"
    T-->>C: "Return 201 Receipt"
    C->>B: "Post-Commit SSE publish(reservation.created [GL-****XX] + inventory.updated)"
  end
```

**Exact Step-by-Step Execution Algorithm:**

1. **Duplicate Rejection, Ascending Lock Order & Request Digest:** Zod `.strict()` rejects duplicate `rxcui` lines (`400 VALIDATION_ERROR`). `RxCui.sortAndDeduplicateItems(items)` sorts `items` lexicographically (`a.rxcui < b.rxcui ? -1 : 1`). Compute `requestHash = SHA-256(JCS({ method: "POST", canonicalPath: "/api/pharmacy/reservations", ifMatchVersion: null, body }))`.
2. **Fenced `IN_FLIGHT` Lease Acquisition (`MongoIdempotencyRepository.acquireOrReplayLease`):**
   - `scopedKey = "POST:/api/pharmacy/reservations:" + idempotencyKey`.
   - Atomic expired-lease takeover (`OPP-S4-004` requires matching `requestHash`!):
     Filter `{ scopedKey, state: "IN_FLIGHT", leaseExpiresAt: { $lte: now }, requestHash }` -> `$set: { leaseToken, leaseExpiresAt: new Date(now.getTime() + 15_000) }`.
   - If missed, insert complete strict-schema document (`OPP-S4-005` includes explicit nullable fields):
     `{ scopedKey, endpointScope: "POST:/api/pharmacy/reservations", clientKey: idempotencyKey, requestHash, state: "IN_FLIGHT", leaseToken, leaseExpiresAt: new Date(now.getTime() + 15_000), httpStatus: null, responseHeaders: null, responseBody: null, createdAt: now, expiresAt: new Date(now.getTime() + 86_400_000), schemaVersion: 1 }`.
   - On `E11000`, read `existing` by `{ scopedKey }`:
     - If `existing.requestHash !== requestHash` -> throw `422 IDEMPOTENCY_PAYLOAD_MISMATCH`.
     - If `existing.state === "COMPLETED"` -> return `{ kind: "REPLAY", httpStatus, responseHeaders, responseBody }`.
     - If `existing.state === "IN_FLIGHT"` and `existing.leaseExpiresAt > now` -> throw `409 IDEMPOTENCY_IN_FLIGHT`.
     - Otherwise retry expired-lease takeover once.
3. **24h–96h Post-TTL Pre-Check & External `scrypt` Hash (`OPP-S4-003`):**
   - Check `reservationRepo.findByIdempotencyKey(idempotencyKey)` before running `scrypt`: if a hold already exists between hours 24 and 96 (after `idempotency_records` `24h` TTL deleted its record), invoke `releaseLeaseOnFailure(lease)` first, assert `existing.requestHash === requestHash` (`422` on mismatch), and return `201`-equivalent receipt if matched!
   - Otherwise hash `pickupPin` via `BoundedSemaphore(4)` -> `16-byte` `pinSalt` + `32-byte` `pinScryptHash` **outside** any MongoDB transaction.
4. **Inside Explicit Transaction (`HoldTransactionRunner.executeCreateHoldTx`):**
   - Wrap all DB writes inside `txManager.withTransaction(async (tx) => { ... }, 2)`.
   - Lock each `item` in `sortedItems` via `pharmacy_inventory.findOneAndUpdate({ pharmacyId: "greenleaf-001", rxcui: item.rxcui, version: item.expectedVersion, availableUnits: { $gte: item.quantity }, unitNadacCents: item.quotedUnitNadacCents }, { $inc: { availableUnits: -item.quantity, reservedUnits: item.quantity, version: 1 }, $set: { updatedAt: now } }, { session, returnDocument: "after" })`. On `null`, read current stock, throw domain conflict (`404` / `409`) so transaction aborts cleanly.
   - Verify `sum(unitNadacCents * quantity + 400) === input.quotedTotalCents`.
   - Mint `boardEntryId = crypto.randomUUID()`, 40-bit Crockford `reservationCode` (`GL-XXXXXXXX`), `maskedCode` (`GL-****XX`), `requestHash`, `expiresAt = now + 24h`, `purgeAt = expiresAt + 72h`, and insert into `pickup_reservations`.
   - **Targeted `E11000` Handling (`OPP-S4-003`):**
     - If `err.keyPattern?.reservationCode || err.keyPattern?.boardEntryId`: abort transaction, mint a fresh `ClaimCode`/`boardEntryId`, and retry (`<= 3` times).
     - If `err.keyPattern?.clientAttemptId`: abort transaction, release `IN_FLIGHT` lease via `releaseLeaseOnFailure`, read `pickup_reservations` by `clientAttemptId`, verify `existing.requestHash === requestHash` (`422` if mismatched), and replay `201` receipt if matched.
   - Update `idempotency_records` `{ scopedKey, state: "IN_FLIGHT", leaseToken }` -> `COMPLETED` (`httpStatus: 201`) inside the same transaction (`modifiedCount !== 1` aborts).
   - If `TransactionConflictExhaustedError` catches persistent `code 112`, read current `pharmacy_inventory` post-abort and throw `409 OCC_VERSION_CONFLICT` with `currentResource`.
5. **Fenced Lease Cleanup & Post-Commit SSE:** Any `4xx`/`5xx` thrown after lease acquisition invokes `releaseLeaseOnFailure({ scopedKey, state: "IN_FLIGHT", leaseToken })` in `finally`/`catch`. Post-commit emits `reservation.created` (`GL-****XX`) and `inventory.updated`.

---

### 5.3 Protocol 2: `transitionStatus` & `lookupByIdempotency` (`OPP-S4-004`, `OPP-S4-010`)

Every Protocol 2 path computes `requestHash = SHA-256(JCS({ method: "PATCH", canonicalPath, ifMatchVersion: expectedVersion, body }))` (preserving `:boardEntryId` / `:code` inside `canonicalPath`!), acquires the `15,000 ms` lease (`requestHash`-verified), and **ALWAYS wraps post-lease execution in `try { ... } catch (err) { await leaseCoordinator.releaseLeaseOnFailure(lease); throw err; }`** so `401`/`403`/`404`/`409`/`429`/`5xx` outcomes release the `IN_FLIGHT` lease immediately!

1. **Path A — Non-Destructive Board Staging (`PATCH /api/pharmacy/board/:boardEntryId/stage-ready` via `StageBoardReadyUseCase`):**
   - Inside `try`: run `ReservationExpirySweeper.expireByBoardEntryIfNeeded(boardEntryId, now)` -> throws `409 RESERVATION_EXPIRED` if `expiresAt <= now`.
   - Inside `txManager.withTransaction<PublicBoardEntryDto>`:
     - `pickup_reservations.findOneAndUpdate({ boardEntryId, status: "RESERVED", version: expectedVersion, expiresAt: { $gt: now } }, { $set: { status: "READY_FOR_PICKUP", stagedBy, updatedAt: now }, $inc: { version: 1 } }, { session, returnDocument: "after" })`.
     - If `null` (or `TransactionConflictExhaustedError`), read post-abort reservation -> classify `404 RESOURCE_NOT_FOUND`, `409 RESERVATION_EXPIRED`, or `409 OCC_VERSION_CONFLICT` with `currentResource`.
     - Atomically mark `idempotency_records` `{ scopedKey, state: "IN_FLIGHT", leaseToken }` -> `COMPLETED` (`httpStatus: 200`) inside the same transaction.
   - `catch (err)`: `await leaseCoordinator.releaseLeaseOnFailure(lease); throw err`. Post-commit emits `reservation.updated` (`maskedCode`).

2. **Path B — Terminal Transitions & Lockout Reset (`PATCH /api/pharmacy/reservations/:code/status` via `UpdateHoldStatusUseCase`):**
   - Inside `try`: fetch hold by full `reservationCode` (`404` if missing).
   - **Unconditional Lazy Expiry Check (`OPP-S4-010`):** If `hold.status in ["RESERVED", "READY_FOR_PICKUP"] && now >= hold.expiresAt`, execute `ReservationExpirySweeper.expireByBoardEntryIfNeeded(hold.boardEntryId, now)` **regardless of whether target `nextStatus` is `COMPLETED`, `READY_FOR_PICKUP`, or `CANCELLED`** (and before wasting `scrypt` CPU!), throwing `409 RESERVATION_EXPIRED` (handled cleanly by `catch` releasing the lease!).
   - **Verification Gate (Outside & Before Transaction):**
     - `PICKUP_PIN`: `PinLockoutService.verifyPinOrThrow` checks IP/global lockout, acquires `BoundedSemaphore(4)` for `scrypt`, and on mismatch runs Protocol 4 non-tx update returning `403 PIN_INVALID` or `429 PIN_LOCKED_OUT` (and `catch` releases the idempotency lease!).
     - `PHARMACIST_OVERRIDE`: verifies `cmd.operatorVerified === true` (`401`/`403` otherwise); if `cmd.action === "UNLOCK_PIN_LOCKOUT"`, calls `resetLockoutByOperator`, marks idempotency `COMPLETED`, and returns `200`.
   - **Inside `txManager.withTransaction`:**
     - `pickup_reservations.findOneAndUpdate({ reservationCode: fullCode, version: expectedVersion, status: { $in: ["RESERVED", "READY_FOR_PICKUP"] }, expiresAt: { $gt: now } }, { $set: { status: nextStatus, ...(nextStatus === "READY_FOR_PICKUP" ? { stagedBy } : {}), updatedAt: now }, $inc: { version: 1 } }, { session, returnDocument: "after" })`.
     - **Post-`null` Classification (`OPP-S4-010`):** If `null`, inspect current hold post-abort: if `current.status === "EXPIRED"` or `current.expiresAt <= now`, throw `409 RESERVATION_EXPIRED`; otherwise throw `409 OCC_VERSION_CONFLICT` with `currentResource`.
     - **Inventory Conservation (Ascending `rxcui` Order):**
       - `COMPLETED`: decrement `reservedUnits` (`availableUnits` unchanged).
       - `CANCELLED`: increment `availableUnits` and decrement `reservedUnits`.
     - Complete `idempotency_records` `{ scopedKey, state: "IN_FLIGHT", leaseToken } -> COMPLETED` inside the same transaction.
   - `catch (err)`: `await leaseCoordinator.releaseLeaseOnFailure(lease); throw err`. Post-commit emits `reservation.updated` and (on `CANCELLED`) `inventory.updated`.

3. **Capability Recovery Query (`ReservationQueryService.lookupByIdempotency(clientAttemptId, now)`):**
   - Validate UUID v4 (`400` otherwise).
   - Query `pickup_reservations` by `clientAttemptId` (`idx_res_attempt_uniq`). If present, return `200` `{ found: true, boardEntryId, reservationCode, maskedCode, status, lockedTotalCents, expiresAt, lineItems }`.
   - Else query `idempotency_records` by `scopedKey = "POST:/api/pharmacy/reservations:" + clientAttemptId`:
     - If `record && record.state === "IN_FLIGHT" && record.leaseExpiresAt > now` -> return `202` `{ found: false, pending: true, status: "IN_FLIGHT", retryAfterMs: 2000 }`.
     - Otherwise (missing, expired `leaseExpiresAt <= now` after worker crash, or rolled-back/released) -> return `200` `{ found: false, pending: false }` (`OPP-S4-010`).

---

### 5.4 Protocol 3: `sweepExpiredHolds` (3-Tier CAS Transactional Sweep + Post-Commit SSE, `OPP-S4-010`)

Runs at boot (`main.ts` before `listen()`), every `60,000 ms` under `isSweeping` mutex (`limit: 25` oldest holds), and lazily on read/patch:

```ts
// Inside ReservationExpirySweeper.expireHold(boardEntryId, now):
const txOutcome = await txManager.withTransaction(async (tx) => {
  const claimedHold = await reservationRepo.markExpiredCas(boardEntryId, now, tx);
  if (!claimedHold) return null; // Another tier/cancel/complete won CAS race -> 0 stock credit!

  const sortedItems = RxCui.sortByRxcui(claimedHold.lineItems);
  const updatedInventory = await inventoryRepo.restoreStockBatch(claimedHold.pharmacyId, sortedItems, now, tx);
  return { claimedHold, updatedInventory };
});

// CRITICAL POST-COMMIT SSE + METRICS (OPP-S4-010):
if (txOutcome) {
  sseBroker.publish("reservation.updated", txOutcome.claimedHold.toPublicBoardProjection());
  for (const inv of txOutcome.updatedInventory) {
    sseBroker.publish("inventory.updated", inv.toSseDelta(now));
  }
  metrics.expirySweepReleasedUnits += txOutcome.claimedHold.totalUnits();
}
```

`purgeAt = expiresAt + 72 hours` provides `4,320` 60-second sweep cycles before MongoDB's TTL reaper deletes the document (`PRIV-007`).

---

### 5.5 Protocol 4: Out-of-Transaction Atomic Failed-PIN Lockout (`OPP-S4-002`)

`MongoReservationRepository.recordFailedPinAttemptNonTx(fullCode: string, callerIpHmac: string, attemptedAt: Date): Promise<PinAttemptOutcome | null>` executes outside any transaction using an atomic aggregation-pipeline `findOneAndUpdate`, explicitly guarding **active 15-minute `lockedUntil` deadlines (`$_prevIpEntry.lockedUntil > now`)** and using `$eq: [{ $type: "$_prevIpEntry" }, "object"]` rather than fragile `missing != null` checks:

```ts
const now = attemptedAt;
const windowCutoff = new Date(now.getTime() - 15 * 60 * 1000);
const lockUntilTs = new Date(now.getTime() + 15 * 60 * 1000);
const globalLockSentinel = new Date("9999-12-31T23:59:59.000Z");

const updatedDoc = await reservationsCol.findOneAndUpdate(
  { reservationCode: fullCode },
  [
    {
      $set: {
        _prevIpEntry: {
          $first: {
            $filter: {
              input: "$pinLockoutsByIp",
              as: "e",
              cond: { $eq: ["$$e.callerIpHmac", callerIpHmac] }
            }
          }
        },
        _otherEntries: {
          $filter: {
            input: "$pinLockoutsByIp",
            as: "e",
            cond: {
              $and: [
                { $ne: ["$$e.callerIpHmac", callerIpHmac] },
                {
                  $or: [
                    { $gt: ["$$e.lockedUntil", now] },
                    { $gt: ["$$e.windowStartedAt", windowCutoff] }
                  ]
                }
              ]
            }
          }
        },
        globalFailedPinAttempts: {
          $min: [20, { $add: ["$globalFailedPinAttempts", 1] }]
        }
      }
    },
    {
      $set: {
        _prevIsObj: { $eq: [{ $type: "$_prevIpEntry" }, "object"] },
        _prevIsLocked: {
          $and: [
            { $eq: [{ $type: "$_prevIpEntry" }, "object"] },
            { $ne: ["$_prevIpEntry.lockedUntil", null] },
            { $gt: ["$_prevIpEntry.lockedUntil", now] }
          ]
        },
        _prevInWindow: {
          $and: [
            { $eq: [{ $type: "$_prevIpEntry" }, "object"] },
            { $gt: ["$_prevIpEntry.windowStartedAt", windowCutoff] }
          ]
        }
      }
    },
    {
      $set: {
        _nextFailuresForIp: {
          $cond: [
            "$_prevIsLocked",
            "$_prevIpEntry.failedAttempts",
            {
              $cond: [
                "$_prevInWindow",
                { $min: [5, { $add: ["$_prevIpEntry.failedAttempts", 1] }] },
                1
              ]
            }
          ]
        },
        _nextWindowStart: {
          $cond: [
            { $or: ["$_prevIsLocked", "$_prevInWindow"] },
            "$_prevIpEntry.windowStartedAt",
            now
          ]
        },
        _nextLockedUntil: {
          $cond: [
            "$_prevIsLocked",
            "$_prevIpEntry.lockedUntil",
            {
              $cond: [
                {
                  $and: [
                    "$_prevInWindow",
                    { $gte: [{ $add: ["$_prevIpEntry.failedAttempts", 1] }, 5] }
                  ]
                },
                lockUntilTs,
                null
              ]
            }
          ]
        }
      }
    },
    {
      $set: {
        pinLockoutsByIp: {
          $slice: [
            {
              $concatArrays: [
                "$_otherEntries",
                [
                  {
                    callerIpHmac: callerIpHmac,
                    failedAttempts: "$_nextFailuresForIp",
                    windowStartedAt: "$_nextWindowStart",
                    lockedUntil: "$_nextLockedUntil"
                  }
                ]
              ]
            },
            -100
          ]
        },
        pinGlobalLockedUntil: {
          $cond: [
            { $gte: ["$globalFailedPinAttempts", 20] },
            globalLockSentinel,
            "$pinGlobalLockedUntil"
          ]
        },
        updatedAt: now
      }
    },
    {
      $unset: [
        "_prevIpEntry", "_otherEntries", "_prevIsObj", "_prevIsLocked",
        "_prevInWindow", "_nextFailuresForIp", "_nextWindowStart", "_nextLockedUntil"
      ]
    }
  ],
  { returnDocument: "after" }
);
```

- **Concurrent Race Proof (`OPP-S4-002`):** If Req A triggers attempt `5` at `windowStartedAt + 14m59.99s` (`lockedUntil = +15m`) and concurrent Req B executes `20 ms` later (`windowStartedAt <= windowCutoff`), Stage 2 evaluates `_prevIsLocked === true`, preserving `failedAttempts: 5`, `windowStartedAt`, and `lockedUntil` untouched while `PinLockoutService` inspects the returned `PinAttemptOutcome` (`lockedOut: true`) and returns **`429 PIN_LOCKED_OUT`**!

---

## 6. Query Workload & ESR Index Justification Matrix

Index definitions live in `<= 55 LOC` modules under `services/api/src/persistence/indexes/{catalog,pharmacy,ops}.indexes.ts` provisioned idempotently by `mongo-schema-bootstrap.ts`.

| Collection | Index Name & Exact Key Spec | Flags / Partial / TTL | Owning Repository Method(s) & Query Pattern | ESR & Selectivity Justification | Est. Index RAM (`30d` Peak) |
|---|---|---|---|---|---|
| `drugs_nadac` | `idx_drugs_rxcui_uniq`<br>`{ rxcui: 1 }` | `unique: true` | `MongoDrugRepository.findByRxcui`, `findByRxcuis`, `upsertSeed` | **E:** exact 1:1 `rxcui` lookup (`selectivity = 1.0`) | `16 KB` |
| `drugs_nadac` | `idx_drugs_ndc11_uniq`<br>`{ ndc11: 1 }` | `unique: true` | `MongoDrugRepository.findByNdc11` | **E:** exact 11-digit FDA NDC (`selectivity = 1.0`) | `16 KB` |
| `drugs_nadac` | `idx_drugs_group_esr`<br>`{ genericGroupId: 1, isBrand: 1, nadacUnitPriceCents: 1 }` | Compound scalar | `MongoDrugRepository.findEquivalenceGroup` | **E:** `genericGroupId`, **S:** `isBrand` asc, `nadacUnitPriceCents` asc | `24 KB` |
| `drugs_nadac` | `idx_drugs_search_tokens`<br>`{ searchTokens: 1, isBrand: 1 }` | Multikey (`1` array) | `MongoDrugRepository.searchByQuery` (`$elemMatch: { $gte: q, $lt: nextPrefixBound(q) }`) | Bounded prefix `IXSCAN` over normalized `searchTokens` (`2..40` chars, `<= 24` tokens/doc) | `44 KB` |
| `drugs_nadac` | `idx_drugs_carepack`<br>`{ carePackIds: 1 }` | Multikey (`1` array) | `MongoDrugRepository.findByCarePackId` | Single-array multikey equality (`5–6` docs `<= 6`) | `10 KB` |
| `drugs_nadac` | `idx_drugs_allergy_tags`<br>`{ allergyClassTags: 1 }` | Multikey (`1` array) | `MongoDrugRepository.findByAllergyClass` | Powers CivicRx public allergy-class explorer (`FR-011`) | `10 KB` |
| `rx_lookup_cache` | `idx_rxcache_key_uniq`<br>`{ cacheKey: 1 }` | `unique: true` | `MongoRxCacheRepository.findByKey`, `upsertCache` | **E:** exact lowercase `cacheKey` lookup (`1.0` selectivity) | `140 KB` |
| `rx_lookup_cache` | `idx_rxcache_ttl`<br>`{ expiresAt: 1 }` | `expireAfterSeconds: 0` | MongoDB TTL Reaper | Automatic 24h cache eviction (`PRIV-007`) | `90 KB` |
| `assistance_programs` | `idx_assist_program_uniq`<br>`{ programId: 1 }` | `unique: true` | `MongoAssistanceRepository.upsertSeed`, `findById` | **E:** deterministic rule identity (`1.0` selectivity) | `8 KB` |
| `assistance_programs` | `idx_assist_rxcuis`<br>`{ eligibleRxcuis: 1, version: 1 }` | Multikey (`1` array only) | `MongoAssistanceRepository.findByRxcuisAndProfile` | **E:** `eligibleRxcuis: { $in: rxcuis }`; avoids `CannotIndexParallelArrays` (`171`) | `18 KB` |
| `assistance_programs` | `idx_assist_groups`<br>`{ eligibleGenericGroupIds: 1, version: 1 }` | Multikey (`1` array only) | `MongoAssistanceRepository.findByGroupIdsAndProfile` | **E:** `eligibleGenericGroupIds: { $in: groupIds }`; separates 2nd array index cleanly | `18 KB` |
| `pharmacy_inventory` | `idx_inv_pharmacy_rxcui_uniq`<br>`{ pharmacyId: 1, rxcui: 1 }` | `unique: true` | `MongoInventoryRepository.listAll`, `findByRxcuis`, `tryOccDecrement`, `restoreStockBatch` | **E:** `pharmacyId` (+ `rxcui`), pruned redundant `{ rxcui: 1 }` and `{ pharmacyId, rxcui, version }` | `16 KB` |
| `pickup_reservations` | `idx_res_code_uniq`<br>`{ reservationCode: 1 }` | `unique: true` | `MongoReservationRepository.findByFullCode`, `updateStatusWithOcc`, `recordFailedPinAttemptNonTx`, `resetPinLockoutNonTx` | **E:** exact 40-bit claim code (`1.0` selectivity) | `180 KB` |
| `pickup_reservations` | `idx_res_board_uniq`<br>`{ boardEntryId: 1 }` | `unique: true` | `MongoReservationRepository.findByBoardEntryId`, `stageReadyWithOcc`, `markExpiredCas` | **E:** public UUID v4 `boardEntryId` (`1.0` selectivity) | `190 KB` |
| `pickup_reservations` | `idx_res_attempt_uniq`<br>`{ clientAttemptId: 1 }` | `unique: true` | `MongoReservationRepository.findByIdempotencyKey` | **E:** 128-bit capability recovery lookup (`1.0` selectivity) | `190 KB` |
| `pickup_reservations` | `idx_res_board_esr`<br>`{ pharmacyId: 1, status: 1, createdAt: -1 }` | Compound ESR | `MongoReservationRepository.findPublicBoard` | **E:** `pharmacyId`, `status` (`$in`), **S:** `createdAt: -1` (zero blocking `SORT`) | `240 KB` |
| `pickup_reservations` | `idx_res_expiry_partial`<br>`{ expiresAt: 1 }` | Partial: `{ status: { $in: ["RESERVED", "READY_FOR_PICKUP"] } }` | `MongoReservationRepository.findExpiredIds` | **S/R:** active holds only; terminal docs excluded from index | `35 KB` |
| `pickup_reservations` | `idx_res_purge_ttl`<br>`{ purgeAt: 1 }` | `expireAfterSeconds: 0` | MongoDB TTL Reaper | Automatic deletion at `expiresAt + 72h` | `140 KB` |
| `idempotency_records` | `idx_idem_scoped_uniq`<br>`{ scopedKey: 1 }` | `unique: true` | `MongoIdempotencyRepository.acquireOrReplayLease`, `completeInTx`, `releaseLeaseOnFailure`, `findByScopedKey` | **E:** `${endpointScope}:${clientKey}` (`1.0` selectivity) | `1.35 MB` |
| `idempotency_records` | `idx_idem_ttl`<br>`{ expiresAt: 1 }` | `expireAfterSeconds: 0` | MongoDB TTL Reaper | Automatic 24h cleanup | `1.05 MB` |
| `rate_limit_buckets` | `idx_rl_bucket_uniq`<br>`{ bucketKey: 1 }` | `unique: true` | `MongoRateLimitRepository.incrementDailyQuota`, `incrementLlmDailyTokens` | **E:** daily IP HMAC or `llm:global:<date>` (`1.0` selectivity) | `140 KB` |
| `rate_limit_buckets` | `idx_rl_ttl`<br>`{ expiresAt: 1 }` | `expireAfterSeconds: 0` | MongoDB TTL Reaper | Automatic 24h cleanup | `80 KB` |

- **Total Projected Index Working Set (`30d` Peak):** **`~4.01 MB`** (`<< 12 MB` budget; fits entirely inside Atlas M0 WiredTiger cache).
- **`explain("executionStats")` Verification Gate (CI Integration Test Suite):** Every repository method above MUST assert `"IXSCAN"` (zero `"COLLSCAN"`), `totalDocsExamined <= nReturned + 1` on point lookups, and zero blocking `"SORT"` stages on `findPublicBoard` / `findExpiredIds`.

---

## 7. Expand/Contract Migrations, Vertical Slice Seed Catalog (`<= 80 LOC`) & Atlas M0 Disaster Recovery

### 7.1 Zero-Downtime Expand/Contract Migration Policy (`schemaVersion`)

Executed using a **`dbAdmin@carebasket`** credential (while `services/api` runtime runs with least-privilege **`readWrite@carebasket`**):

1. **Phase 1 — Expand:** Apply `collMod` with `validationLevel: "moderate"` updating `$jsonSchema` while `Layer 4` mappers read both `vN` and `vN+1` cleanly.
2. **Phase 2 — Throttled Backfill:** `services/api/src/seeds/migration-runner.ts` updates `{ schemaVersion: { $lt: N + 1 } }` in `batchSize: 100` chunks with `50 ms` pauses (`<= 25 ops/sec`, staying safely under Atlas M0's `100 ops/sec` throttle; `< 20 seconds` for `~2,000` holds, zero table locks).
3. **Phase 3 — Enforce:** Verify `countDocuments({ schemaVersion: { $lt: N + 1 } }) === 0` and execute `collMod` restoring `validationLevel: "strict"`, `validationAction: "error"`, then run `mongo-schema-bootstrap.ts`.
4. **Phase 4 — Contract:** After one full verified release window and rollback window clearance, drop legacy `Layer 4` mappers, `$unset` retired fields in throttled `100`-doc batches, and `dropIndex` obsolete indexes.

### 7.2 Vertical Slice Persistence & Seed Layout (`git-pr-guard.mjs --strict`, `OPP-S4-009`)

Because `.agents/scripts/git-pr-guard.mjs --strict` exempts `migrations/` and lockfiles—and does **not** exempt `seeds/` or `validators/`—every validator, index group, and seed module splits into `<= 80 LOC` vertical slices:

- **Validators (`services/api/src/persistence/validators/*.validator.ts`, `<= 70 LOC` each):**
  `drugs-nadac.validator.ts`, `rx-lookup-cache.validator.ts`, `assistance-programs.validator.ts`, `pharmacy-inventory.validator.ts`, `pickup-reservation-items.validator.ts`, `pickup-reservations.validator.ts`, `idempotency-records.validator.ts`, `rate-limit-buckets.validator.ts`, `index.ts`.
- **Indexes & Bootstrap (`services/api/src/persistence/indexes/*.indexes.ts` + `mongo-schema-bootstrap.ts`, `<= 55 LOC` each):**
  `catalog.indexes.ts`, `pharmacy.indexes.ts`, `ops.indexes.ts`, `mongo-schema-bootstrap.ts` (creates/modifies all 7 `$jsonSchema` validators + all 22 indexes idempotently).
- **Modular Seed Packs (`services/api/src/seeds/packs/*.seed.ts`, `<= 75 LOC` each):**
  - `seed-helpers.ts` (`<= 50 LOC`): builds normalized lowercase `searchTokens` (`buildSearchTokens`) algorithmically from `(displayName, activeIngredient, brandExamples, strength, rxcui)` — avoiding hardcoded token arrays!
  - `diabetes-pack.seed.ts` (rows 1–10), `cardio-pack.seed.ts` (rows 11–24), `respiratory-pack.seed.ts` (rows 25–33), `senior-safety-pack.seed.ts` (rows 34–44).
  - `assistance-lis-spap.seed.ts` (rules `#1`, `#2`, `#9`, `#10`), `assistance-pap.seed.ts` (rules `#3`–`#8`).
  - `greenleaf-inventory.seed.ts` (`23` `(rxcui, initialAvailableUnits)` tuples hydrating metadata from catalog rows).
  - `seed-runner.ts` (`<= 75 LOC`): runs `mongo-schema-bootstrap.ts` across all 7 collections -> prunes orphaned retired catalog docs (`deleteMany({ rxcui: { $nin: seededRxcuis } })` on `drugs_nadac` and on `pharmacy_inventory` ONLY where `reservedUnits === 0`) -> resolves any `ndc11` reassignments across `rxcui`s prior to bulk upserts -> upserts `drugs_nadac` & `assistance_programs` (`ordered: false`, `$set`) -> upserts `pharmacy_inventory` using `$setOnInsert` (`{ availableUnits, reservedUnits: 0, version: 1 }`) and `$set` (`{ displayName, strength, doseForm, unitNadacCents, dispensingFeeCents, updatedAt: now, schemaVersion: 1 }`, `OPP-S4-008`!).

#### A. Verified 44-Medication `drugs_nadac` Catalog & 23-SKU `pharmacy_inventory` Stock Table (`OPP-S4-001`)

All **44** `rxcui`s and **44** `ndc11`s below are **100% live-verified** against `https://rxnav.nlm.nih.gov/REST/` (`status=Active`, `tty=SCD` when `isBrand=false` / `tty=SBD` when `isBrand=true`, bidirectional `ndcproperties.json` match). All medications use oral tablet/capsule `EA` dispensing aligned to `30 | 60 | 90` supply quantities, and every Care Pack tags **`<= 6` items** (`diabetes: 5`, `cardio: 6`, `respiratory: 5`, `senior: 6`) with all 17 pack items stocked (`>= 180` units each) among GreenLeaf's **23** stocked SKUs:

| # | `rxcui` | `ndc11` | `displayName` | `isBrand` | `OB` | `genericGroupId` | `nadacCents` | `retailCents` | `defQty` | `carePackIds` | `allergyClassTags` | GreenLeaf Stock (`units`) |
|---:|---|---|---|---|---|---|---:|---:|---:|---|---|---:|
| 1 | `861007` | `00378718505` | Metformin HCl 500 MG Oral Tablet | `false` | `AB` | `GRP-METFORMIN-500MG-TAB` | `2` | `95` | `60` | `diabetes`, `senior` | `NONE` | `600` |
| 2 | `861004` | `00378718705` | Metformin HCl 1000 MG Oral Tablet | `false` | `AB` | `GRP-METFORMIN-1000MG-TAB` | `4` | `145` | `60` | — | `NONE` | — |
| 3 | `310488` | `00378111001` | Glipizide 10 MG Oral Tablet | `false` | `AB` | `GRP-GLIPIZIDE-10MG-TAB` | `5` | `110` | `30` | `diabetes` | `SULFONAMIDE` | `240` |
| 4 | `1545664` | `00597015207` | Jardiance 10 MG Oral Tablet | `true` | `NONE` | `GRP-EMPAGLIFLOZIN-10MG` | `1985` | `2450` | `30` | `diabetes` | `NONE` | `180` |
| 5 | `2200658` | `00169430701` | Rybelsus 7 MG Oral Tablet | `true` | `NONE` | `GRP-SEMAGLUTIDE-7MG-TAB` | `3150` | `3690` | `30` | — | `NONE` | — |
| 6 | `1488569` | `00480352805` | Dapagliflozin 10 MG Oral Tablet | `false` | `AB` | `GRP-DAPAGLIFLOZIN-10MG` | `980` | `1950` | `30` | — | `NONE` | `180` |
| 7 | `1486977` | `00310621030` | Farxiga 10 MG Oral Tablet | `true` | `AB` | `GRP-DAPAGLIFLOZIN-10MG` | `1940` | `2380` | `30` | — | `NONE` | — |
| 8 | `2709603` | `00480260910` | Sitagliptin Phosphate 100 MG Oral Tablet | `false` | `AB` | `GRP-SITAGLIPTIN-100MG` | `840` | `1890` | `30` | — | `NONE` | `180` |
| 9 | `665036` | `00006027702` | Januvia 100 MG Oral Tablet | `true` | `AB` | `GRP-SITAGLIPTIN-100MG` | `1895` | `2310` | `30` | — | `NONE` | — |
| 10 | `617310` | `00093505910` | Atorvastatin 20 MG Oral Tablet | `false` | `AB` | `GRP-ATORVASTATIN-20MG-TAB` | `9` | `265` | `30` | `diabetes`, `cardio`, `senior` | `STATIN` | `360` |
| 11 | `617318` | `58151015677` | Lipitor 20 MG Oral Tablet | `true` | `AB` | `GRP-ATORVASTATIN-20MG-TAB` | `1490` | `1720` | `30` | — | `STATIN` | — |
| 12 | `314076` | `00093111310` | Lisinopril 10 MG Oral Tablet | `false` | `AB` | `GRP-LISINOPRIL-10MG-TAB` | `3` | `120` | `30` | `diabetes`, `cardio`, `senior` | `ACE_INHIBITOR` | `450` |
| 13 | `104377` | `24979024007` | Zestril 10 MG Oral Tablet | `true` | `AB` | `GRP-LISINOPRIL-10MG-TAB` | `460` | `590` | `30` | — | `ACE_INHIBITOR` | — |
| 14 | `197361` | `00378520905` | Amlodipine 5 MG Oral Tablet | `false` | `AB` | `GRP-AMLODIPINE-5MG-TAB` | `4` | `135` | `30` | `cardio`, `senior` | `NONE` | `420` |
| 15 | `212549` | `58151035430` | Norvasc 5 MG Oral Tablet | `true` | `AB` | `GRP-AMLODIPINE-5MG-TAB` | `780` | `940` | `30` | — | `NONE` | — |
| 16 | `979492` | `00054012422` | Losartan Potassium 50 MG Oral Tablet | `false` | `AB` | `GRP-LOSARTAN-50MG-TAB` | `6` | `185` | `30` | `cardio` | `NONE` | `330` |
| 17 | `200032` | `00093729501` | Carvedilol 12.5 MG Oral Tablet | `false` | `AB` | `GRP-CARVEDILOL-12-5MG` | `6` | `170` | `60` | — | `BETA_BLOCKER` | `240` |
| 18 | `866436` | `00378459610` | 24 HR Metoprolol Succinate 50 MG ER Oral Tablet | `false` | `AB` | `GRP-METOPROLOL-ER-50MG` | `11` | `215` | `30` | `cardio` | `BETA_BLOCKER` | `270` |
| 19 | `859747` | `00378220377` | Rosuvastatin Calcium 10 MG Oral Tablet | `false` | `AB` | `GRP-ROSUVASTATIN-10MG` | `10` | `310` | `30` | — | `STATIN` | `210` |
| 20 | `859749` | `00310757090` | Crestor 10 MG Oral Tablet | `true` | `AB` | `GRP-ROSUVASTATIN-10MG` | `1190` | `1410` | `30` | — | `STATIN` | — |
| 21 | `1364447` | `00003089421` | Eliquis 5 MG Oral Tablet | `true` | `NONE` | `GRP-APIXABAN-5MG-TAB` | `945` | `1180` | `60` | `cardio` | `NONE` | `180` |
| 22 | `308416` | `00363025514` | Aspirin 81 MG Delayed Release Oral Tablet | `false` | `AB` | `GRP-ASPIRIN-81MG-DR` | `2` | `45` | `30` | — | `NSAID_SALICYLATE` | — |
| 23 | `855332` | `00093172101` | Warfarin Sodium 5 MG Oral Tablet | `false` | `AB` | `GRP-WARFARIN-5MG-TAB` | `14` | `160` | `30` | — | `NONE` | — |
| 24 | `309362` | `00093731405` | Clopidogrel 75 MG Oral Tablet | `false` | `AB` | `GRP-CLOPIDOGREL-75MG` | `12` | `310` | `30` | — | `NONE` | `180` |
| 25 | `200224` | `00054025922` | Montelukast 10 MG Oral Tablet | `false` | `AB` | `GRP-MONTELUKAST-10MG` | `12` | `340` | `30` | `respiratory` | `NONE` | `270` |
| 26 | `153892` | `78206017201` | Singulair 10 MG Oral Tablet | `true` | `AB` | `GRP-MONTELUKAST-10MG` | `845` | `1020` | `30` | — | `NONE` | — |
| 27 | `1014678` | `00113945813` | Cetirizine HCl 10 MG Oral Tablet | `false` | `AB` | `GRP-CETIRIZINE-10MG` | `3` | `80` | `30` | `respiratory` | `NONE` | `300` |
| 28 | `997420` | `00113057122` | Fexofenadine HCl 180 MG Oral Tablet | `false` | `AB` | `GRP-FEXOFENADINE-180MG` | `28` | `140` | `30` | `respiratory` | `NONE` | `240` |
| 29 | `997422` | `41167041200` | Allegra 180 MG Oral Tablet | `true` | `AB` | `GRP-FEXOFENADINE-180MG` | `110` | `195` | `30` | — | `NONE` | — |
| 30 | `198145` | `00054001720` | Prednisone 10 MG Oral Tablet | `false` | `AB` | `GRP-PREDNISONE-10MG` | `12` | `95` | `30` | `respiratory` | `NONE` | `240` |
| 31 | `1091839` | `00378190577` | Roflumilast 0.5 MG Oral Tablet | `false` | `AB` | `GRP-ROFLUMILAST-500MCG` | `420` | `1450` | `30` | `respiratory` | `NONE` | `180` |
| 32 | `1091843` | `00310009530` | Daliresp 0.5 MG Oral Tablet | `true` | `AB` | `GRP-ROFLUMILAST-500MCG` | `1495` | `1820` | `30` | — | `NONE` | — |
| 33 | `308460` | `00378153356` | Azithromycin 250 MG Oral Tablet | `false` | `AB` | `GRP-AZITHROMYCIN-250MG` | `45` | `380` | `30` | — | `MACROLIDE` | — |
| 34 | `892246` | `00378180977` | Levothyroxine Sodium 0.1 MG (100 MCG) Oral Tablet | `false` | `AB` | `GRP-LEVOTHYROXINE-100MCG` | `15` | `195` | `30` | `senior` | `NONE` | `300` |
| 35 | `966250` | `00074662472` | Synthroid 0.1 MG (100 MCG) Oral Tablet | `true` | `AB` | `GRP-LEVOTHYROXINE-100MCG` | `165` | `240` | `30` | — | `NONE` | — |
| 36 | `198051` | `00093521156` | Omeprazole 20 MG Delayed Release Oral Capsule | `false` | `AB` | `GRP-OMEPRAZOLE-20MG-DR` | `7` | `180` | `30` | `senior` | `NONE` | `360` |
| 37 | `310429` | `00054429725` | Furosemide 20 MG Oral Tablet | `false` | `AB` | `GRP-FUROSEMIDE-20MG` | `4` | `90` | `30` | `senior` | `SULFONAMIDE` | `240` |
| 38 | `310431` | `00378542701` | Gabapentin 300 MG Oral Capsule | `false` | `AB` | `GRP-GABAPENTIN-300MG` | `8` | `165` | `30` | — | `NONE` | — |
| 39 | `308191` | `00093310901` | Amoxicillin 500 MG Oral Capsule | `false` | `AB` | `GRP-AMOXICILLIN-500MG` | `11` | `190` | `30` | — | `PENICILLIN_BETA_LACTAM` | `240` |
| 40 | `309114` | `00093314701` | Cephalexin 500 MG Oral Capsule | `false` | `AB` | `GRP-CEPHALEXIN-500MG` | `16` | `215` | `30` | — | `CEPHALOSPORIN_BETA_LACTAM` | — |
| 41 | `198335` | `00093008901` | Sulfamethoxazole 800 MG / Trimethoprim 160 MG Oral Tablet | `false` | `AB` | `GRP-SMX-TMP-800-160` | `15` | `240` | `30` | — | `SULFONAMIDE` | — |
| 42 | `152695` | `00378108905` | Meloxicam 15 MG Oral Tablet | `false` | `AB` | `GRP-MELOXICAM-15MG` | `6` | `195` | `30` | — | `NSAID_SALICYLATE` | — |
| 43 | `197806` | `00615831039` | Ibuprofen 600 MG Oral Tablet | `false` | `AB` | `GRP-IBUPROFEN-600MG` | `7` | `120` | `30` | — | `NSAID_SALICYLATE` | — |
| 44 | `966222` | `00378180577` | Levothyroxine Sodium 0.075 MG (75 MCG) Oral Tablet | `false` | `AB` | `GRP-LEVOTHYROXINE-75MCG` | `14` | `190` | `30` | — | `NONE` | — |

*(All 44 entries use `pricingUnit: "EA"`, `nadacEffectiveDate: "2026-11-20"`, `schemaVersion: 1`. `855332` Warfarin + `308416` Aspirin / `197806` Ibuprofen exercise `UAC-012` NSAID-anticoagulant warnings; `198051` Omeprazole 20 MG DR + `309362` Clopidogrel exercise CYP2C19 interaction checks; `308191` Amoxicillin, `309114` Cephalexin, `310488` Glipizide, `310429` Furosemide, `198335` SMX/TMP, `152695` Meloxicam, and `197806` Ibuprofen exercise class-allergy warnings.)*

#### B. Seeded 10 `assistance_programs` Rules (`>= 10` Required by `OPS-003`, `OPP-S4-008`)

Every seeded rule populates all 15 required `$jsonSchema` fields (`ruleEffectiveDate: "2026-01-01"`, `version: 1|2`, `schemaVersion: 1`, non-empty `benefitSummary`, `requiredChecklistItems[]`, `eligibleRxcuis[]`, and `eligibleGenericGroupIds[]`):

| # | `programId` | `programType` | `sponsorName` | `eligibleRxcuis` / `eligibleGenericGroupIds` Scope | `eligibleFplBrackets` | `eligibleInsuranceTiers` | `copayCapCents` | `officialUrl` & Summary / Checklist |
|---:|---|---|---|---|---|---|---:|---|
| 1 | `medicare-lis-full-2026` | `MEDICARE_LIS` | U.S. SSA & CMS | All `42` Rx Part D catalog RxCUIs & `32` groups | `FPL_UNDER_135` | `MEDICARE_PART_D` | `510` | `https://www.ssa.gov/medicare/part-d-extra-help` — Full LIS (`\$5.10` generic / `\$12.65` brand, `v2`); checklist: Medicare A/B, `<135%` FPL, SSA-1020 |
| 2 | `medicare-lis-partial-2026` | `MEDICARE_LIS` | U.S. SSA & CMS | All `42` Rx Part D catalog RxCUIs & `32` groups | `FPL_135_150` | `MEDICARE_PART_D` | `1265` | `https://www.medicare.gov/basics/costs/help/pharmaceutical-assistance-program` — Partial LIS (`\$12.65` cap); checklist: Medicare D card, `<=150%` FPL, SSA-1020 |
| 3 | `boehringer-cares-jardiance-pap` | `MANUFACTURER_PAP` | Boehringer Ingelheim Cares | `["1545664"]` / `["GRP-EMPAGLIFLOZIN-10MG"]` | `FPL_UNDER_135`, `FPL_135_150`, `FPL_150_250` | `UNINSURED_CASH`, `MEDICARE_PART_D` | `0` | `https://www.boehringer-ingelheim.us/our-responsibility/patient-assistance-program` — `\$0` Jardiance supply; checklist: U.S. residency, Rx + prescriber signature |
| 4 | `novocare-rybelsus-pap` | `MANUFACTURER_PAP` | Novo Nordisk NovoCare | `["2200658"]` / `["GRP-SEMAGLUTIDE-7MG-TAB"]` | `FPL_UNDER_135`, `FPL_135_150`, `FPL_150_250`, `FPL_250_400` | `UNINSURED_CASH`, `MEDICARE_PART_D` | `0` | `https://www.novocare.com/diabetes/resources/patient-assistance-program.html` — `\$0` Rybelsus tablets; checklist: `<=400%` FPL verification, NovoCare enrollment form |
| 5 | `bmspaf-eliquis-assistance` | `MANUFACTURER_PAP` | Bristol Myers Squibb Foundation | `["1364447"]` / `["GRP-APIXABAN-5MG-TAB"]` | `FPL_UNDER_135`, `FPL_135_150`, `FPL_150_250` | `UNINSURED_CASH`, `MEDICARE_PART_D` | `0` | `https://www.bmspaf.org/` — `\$0` Eliquis 5mg supply; checklist: BMSPAF application, Part D spend/uninsured proof |
| 6 | `azandme-farxiga-daliresp-pap` | `MANUFACTURER_PAP` | AstraZeneca AZ&Me | `["1486977", "859749", "1091843"]` / `["GRP-DAPAGLIFLOZIN-10MG", "GRP-ROSUVASTATIN-10MG", "GRP-ROFLUMILAST-500MCG"]` | `FPL_UNDER_135`, `FPL_135_150`, `FPL_150_250` | `UNINSURED_CASH`, `MEDICARE_PART_D` | `0` | `https://www.azandme.com/` — `\$0` Farxiga/Crestor/Daliresp; checklist: AZ&Me application + prescriber Rx |
| 7 | `merck-helps-januvia-pap` | `MANUFACTURER_PAP` | Merck Helps | `["665036"]` / `["GRP-SITAGLIPTIN-100MG"]` | `FPL_UNDER_135`, `FPL_135_150`, `FPL_150_250` | `UNINSURED_CASH`, `MEDICARE_PART_D` | `0` | `https://www.merckhelps.com/` — `\$0` Januvia 100mg supply; checklist: Merck Patient Assistance form + income attestation |
| 8 | `abbvie-synthroid-assist` | `MANUFACTURER_PAP` | AbbVie Patient Assist | `["966250"]` / `["GRP-LEVOTHYROXINE-100MCG"]` | `FPL_UNDER_135`, `FPL_135_150`, `FPL_150_250` | `UNINSURED_CASH` | `0` | `https://www.abbvie.com/patients/patient-support/patient-assistance.html` — `\$0` Synthroid supply; checklist: myAbbVie Assist form + uninsured attestation |
| 9 | `medicaid-state-statutory-copay` | `STATE_SPAP` | State Medicaid Pharmacy Benefit | All `42` Rx Part D catalog RxCUIs & `32` groups | `FPL_UNDER_135`, `FPL_135_150` | `MEDICAID_STATE` | `400` | `https://www.medicaid.gov/medicaid/prescription-drugs/index.html` — Preferred formulary statutory copay cap (`<= \$4.00`); checklist: active state Medicaid ID |
| 10 | `state-spap-senior-rx-relief` | `STATE_SPAP` | State Pharmaceutical Assistance Program | `26` chronic maintenance generics & Part D RxCUIs | `FPL_135_150`, `FPL_150_250` | `MEDICARE_PART_D`, `UNINSURED_CASH` | `1500` | `https://www.medicare.gov/plan-compare/#/pharmaceutical-assistance-program` — State Senior SPAP copay cap (`<= \$15.00`/fill); checklist: state age/residency + Part D card |

### 7.3 Atlas M0 Backup, Restore & Conservation Reconciliation Protocol (`OPP-S4-007`)

Because **MongoDB Atlas M0 Free Tier omits native Cloud Backup snapshots and `--oplog` PITR**, disaster recovery enforces strict database-scoped logical backups, 7-collection schema bootstrap, throttled restores, and explicit conservation reconciliation (`RTO <= 15 minutes`, `RPO = 0` for civic catalogs/rules):

1. **Database-Scoped Logical Backup (`mongodump`):**
   - Scheduled every `6 hours` during a brief maintenance/read-only window (or paused hold creation) so `pharmacy_inventory` and `pickup_reservations` remain snapshot-consistent, explicitly scoping `--db="$MONGODB_DB"` (never reading `admin`/`local`, which Atlas M0 denies!):
     ```bash
     mongodump --uri="$MONGODB_URI" --db="$MONGODB_DB" \
       --excludeCollection=rx_lookup_cache \
       --excludeCollection=idempotency_records \
       --excludeCollection=rate_limit_buckets \
       --gzip --archive="carebasket-m0-${UTC_ISO}.archive.gz"
     ```
2. **Restore & 7-Collection Schema Bootstrap Sequence (`dbAdmin` Role):**
   - Provision fresh Atlas M0 cluster (`3-node PSS`), TLS, IP allowlist, **`dbAdmin`** role for bootstrap/restore, and least-privilege **`readWrite`** role for `services/api`.
   - Restore durable collections throttled cleanly under Atlas M0's `100 ops/sec` cap (`--numInsertionWorkersPerCollection=1`):
     ```bash
     mongorestore --uri="$TARGET_ADMIN_URI" --db="$MONGODB_DB" \
       --drop --numInsertionWorkersPerCollection=1 \
       --gzip --archive="carebasket-m0-${UTC_ISO}.archive.gz"
     ```
   - Execute `pnpm --filter @carebasket/api seed` (which runs `mongo-schema-bootstrap.ts` FIRST across **all 7 collections** — restoring `$jsonSchema` `validationLevel: "strict"` and TTL indexes on `rx_lookup_cache`, `idempotency_records`, and `rate_limit_buckets`, which were excluded from the archive — and then idempotently reconciles `drugs_nadac`, `assistance_programs`, and `pharmacy_inventory`).
   - Run `ReservationExpirySweeper` once on startup to settle holds whose `expiresAt` elapsed during downtime (`RESERVED|READY_FOR_PICKUP -> EXPIRED`).
   - Execute `reconcileReservedUnitsFromHolds` across all stocked SKUs (setting `pharmacy_inventory.reservedUnits` to the exact sum of non-terminal `pickup_reservations.lineItems.quantity` if a hot pre-pause dump drifted, adjusting `availableUnits` proportionally under operator audit log) before lifting maintenance mode!
3. **Post-Restore Verification Drill Assertions:**
   - `GET /api/health/ready` returns `200 READY` (`drugsSeeded >= 40`, `inventorySeeded >= 20`).
   - `db.getCollectionInfos()` confirms `validationLevel: "strict"` and `validationAction: "error"` across **all 7 collections**.
   - Conservation invariant confirms `sum(non-terminal pickup_reservations.lineItems.quantity for rxcui) === pharmacy_inventory.reservedUnits` for all 23 stocked SKUs (`0` drift).
