---
schema_version: 1
document_status: TEMPLATE
---

# Release Policy

## Release identity

Every release has a stable ID, protected-branch source commit, immutable
artifact digest, configuration and migration digests, SBOM, provenance,
signatures, CI run, production-gate report and expiry.

## Promotion

Build once. Promote the same artifact through preview/staging/canary/production.
Do not rebuild a developer working tree for production.

## Rollout

Define canary population, duration, SLO/error/latency/saturation thresholds,
operator, halt condition, automatic rollback target, feature-flag state and
customer communication.

## Rollback

Record the provider-native known-good deployment ID and compatible
configuration/migration plan. Source-control reversal alone is not a runtime
rollback.
