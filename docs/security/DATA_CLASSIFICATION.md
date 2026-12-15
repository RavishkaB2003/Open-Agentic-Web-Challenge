---
schema_version: 1
document_status: DRAFT
baseline_digest: null
---

# Data Classification — CareBasket Federated Ecosystem

Classes:

- `PUBLIC`
- `INTERNAL`
- `CONFIDENTIAL`
- `RESTRICTED`

| Data set/field | Class | PII/sensitive | Subjects | Purpose | Storage | Transit | Access | Logs | Region |
|---|---|---|---|---|---|---|---|---|---|
| `drugs_nadac`, `assistance_programs`, `rx_lookup_cache` | `PUBLIC` | No | None (public federal benchmarks) | Brand→generic & subsidy lookup | MongoDB Atlas M0 (encrypted at rest) | HTTPS TLS 1.3 | Public read (`R1`–`R6`) | Safe metadata only | US-East |
| `pharmacy_inventory` | `PUBLIC` | No | Reference pharmacy SKUs | Stock & transparent NADAC+`\$4.00` pricing | MongoDB Atlas M0 | HTTPS TLS 1.3 | Public read; tx-only stock updates | Aggregated counts only | US-East |
| `pickup_reservations.boardEntryId`, `maskedCode` (`GL-****XX`), `status` | `PUBLIC` | No | Anonymous hold projection | Live SSE Pharmacist Pickup Board | MongoDB Atlas M0 (`purgeAt = expiresAt + 72h`) | HTTPS SSE | Public board view | Allowed | US-East |
| `pickup_reservations.reservationCode` (`GL-XXXXXXXX`), `clientAttemptId`, `pinSalt`, `pinScryptHash` | `CONFIDENTIAL` | Capability credential (non-PII) | Anonymous hold bearer | Counter pickup verification & unknown-outcome recovery | MongoDB Atlas M0 (hashed PIN only; full code never in SSE) | HTTPS TLS 1.3 (never sent to LLMs) | Bearer + Server API only | **PROHIBITED** (redacted) | US-East |
| `rate_limit_buckets` (`ipHmac`), `pinLockoutsByIp[].ipHmac` | `INTERNAL` | Pseudonymous daily-salted HMAC | Network callers | Abuse throttling & scoped PIN lockout | MongoDB Atlas M0 (`48h` TTL) / RAM (`60s`) | Internal only | Server API only | **PROHIBITED** (raw IP never logged) | US-East |
| Visitor `SlyDataVault` (`household_income`, `household_size`, `insurance_tier`, `allergyClassTags`) | `RESTRICTED` | Yes (personal financial & health context) | Patient / Caregiver | Browser-local FPL bracket & allergy class checks | **Browser RAM ONLY** (`0` bytes in MongoDB/cookies) | **NEVER TRANSMITTED** (`allow_sly_data: []`) | Local tab JS only | **PROHIBITED** | Visitor device |
| Visitor pasted prescription note text | `RESTRICTED` | Yes (potential PHI/PII) | Patient / Caregiver | Ephemeral local medication name extraction | **React local `useState` ONLY** (wiped on submit/cancel/unmount) | **NEVER TRANSMITTED** | Local tab JS only | **PROHIBITED** | Visitor device |
| Visitor optional BYOK API key | `RESTRICTED` | Secret credential | Visitor | Optional Tenet 3 direct router calls | Browser origin `localStorage` (deletable in 1 click) | HTTPS directly to visitor-chosen `byok_router` only | Local tab JS only | **PROHIBITED** | Visitor device |
| Server secrets (`OTARI_API_KEY`, `BACKUP_LLM_API_KEY`, `MONGODB_URI`, `IP_HMAC_SALT_SECRET`, `EDGE_PROXY_SECRET`, `DEMO_PHARMACIST_TOKEN`) | `RESTRICTED` | Infrastructure secrets | Platform operator | Server gateway, DB, proxy auth, counter override | Host Secret Manager / `.env` (never committed) | HTTPS TLS 1.3 | Server process only | **PROHIBITED** | US-East |

## Class Handling Controls
- **Encryption & Key Ownership:** TLS 1.3 mandatory in transit; MongoDB Atlas M0 disk encryption at rest; `IP_HMAC_SALT_SECRET` rotated per incident/schedule; `scrypt` (`N=16384, r=8, p=1`) per-record 16-byte CSPRNG salt on 4-digit PINs.
- **Masking & Logging Prohibition:** Structured logger redacts `authorization`, `pin`, `reservationCode`, `apiKey`, `x-pharmacist-token`, `x-edge-proxy-secret`, `messages`, `prompt`, and raw IPs.
- **Backup & Environment Rules:** Production personal or restricted data must not be copied to development or test. Because MongoDB contains zero patient PII/PHI, 6-hourly `mongodump` backups contain strictly public catalogs and anonymous hashed holds; local/test environments use deterministic synthetic seeds (`services/api/src/seeds/`).
