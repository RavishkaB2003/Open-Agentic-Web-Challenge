---
schema_version: 1
document_status: DRAFT
baseline_digest: null
---

# Backup, Restore, and Disaster Recovery — CareBasket Federated Ecosystem

- **RTO:** `<= 15 minutes`
- **RPO:** `0` for deterministic reference catalogs (`drugs_nadac`, `assistance_programs`, baseline `pharmacy_inventory` via version-controlled idempotent seed pipeline); `<= 6 hours` for active `pickup_reservations` on Atlas M0
- **Critical services/data:** MongoDB Atlas M0 `carebasket` database (`7` collections), Express API container (`services/api`), and 3 static CDN origins (`CareBasket`, `CivicRx Commons`, `GreenLeaf Pharmacy`)
- **Backup frequency/retention:** Scheduled GitHub Actions / cron job runs scoped `mongodump --db="$MONGODB_DB" --gzip --archive` every `6` hours (compensating for Atlas M0's lack of native Cloud Backups), retaining encrypted archives for `7` days
- **Encryption and key recovery:** Backup archives encrypted at rest (AES-256 / artifact store encryption) and contain **zero patient PII/PHI** (`DATA_CLASSIFICATION.md`); secrets (`MONGODB_URI`, LLM keys, `IP_HMAC_SALT_SECRET`, `EDGE_PROXY_SECRET`, `DEMO_PHARMACIST_TOKEN`) backed up in operator password manager / host secret vault
- **Separate account/region:** Encrypted `mongodump` archives stored outside Atlas M0 in separate CI/object storage; static CDN builds reproducible directly from Git `HEAD`
- **Restore environment:** Ephemeral MongoDB 7 replica set (for DR drills) or fresh Atlas M0 cluster (for production failover)
- **Failover owner:** Data Lead / Operations Lead

## Restore procedure

1. **Freeze Writes (Paused-Write Window):** Put `services/api` into read-only/maintenance mode or scale to `0` so live reservations cannot drift during restore.
2. **Verify Backup Integrity:** Download target `.archive.gz` and verify SHA-256 checksum recorded at dump time.
3. **Bootstrap All 7 Schemas & Indexes:** Run `node services/api/dist/persistence/mongo-schema-bootstrap.js` with `dbAdmin` credentials to establish all `7` `$jsonSchema` validators (`drugs_nadac`, `rx_lookup_cache`, `assistance_programs`, `pharmacy_inventory`, `pickup_reservations`, `idempotency_records`, `rate_limit_buckets`) and ESR/TTL indexes.
4. **Restore Scoped Database:** Execute `mongorestore --uri="$MONGODB_URI" --nsInclude="${MONGODB_DB}.*" --gzip --archive=<backup.archive.gz> --drop --numInsertionWorkersPerCollection=1`.
5. **Re-Verify Deterministic Seeds & Reconcile Inventory Conservation:** Run `node services/api/dist/seeds/run-seeds.js` (idempotent `$setOnInsert` on stock) followed by `reconcileReservedUnitsFromHolds` to guarantee `pharmacy_inventory.reservedUnits === sum(active RESERVED|READY_FOR_PICKUP lineItems)` across all `23` SKUs.
6. **Restore Traffic & Verify Health:** Start `services/api`, verify `GET /api/health/ready` returns `200`, confirm `ReservationExpirySweeper` boot sweep completes, and verify live SSE `snapshot` event on Origin 3.

## Drill evidence

| Drill ID | Date | Scenario | Backup | Result | Actual RTO/RPO | Findings |
|---|---|---|---|---|---|---|
| `DR-001` | Pending `MOD-004` build | Ephemeral MongoDB 7 `mongodump` -> `mongorestore` + `reconcileReservedUnitsFromHolds` | Synthetic CI archive | `PLANNED` | Target `<= 15m` / `0` catalog | Tracked by `SLICE-M4-27` |

A backup job's success is not recovery evidence. Production readiness requires a current restore drill for critical data and services.
