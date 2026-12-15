---
schema_version: 1
document_status: DRAFT
baseline_digest: null
---

# Capacity, Scaling, and Cost — CareBasket Federated Ecosystem

## Workload model

| Scenario | RPS/jobs/users | Read/write mix | Payload/data | SLO | Growth |
|---|---:|---|---|---|---|
| Static 3-origin SPA + Agent Manifest/Bridge probes | `50 RPS` edge peak | `100%` read | `2–120 KB` gzipped | `99.9%`, `< 200 ms` TTFB | Edge CDN auto-scales |
| CivicRx Drug Search, Equivalence & `/mcp` | `15 RPS` peak | `98%` read / `2%` cache upsert | `1–12 KB` JSON | `p95 <= 150 ms` | Bounded by `rx_lookup_cache` 24h TTL |
| GreenLeaf OCC Pickup Holds & Counter Updates | `3 RPS` peak | `60%` read / `40%` OCC tx | `1–4 KB` JSON | `p95 <= 300 ms` | Bounded well under Atlas M0 `100 ops/sec` |
| GreenLeaf Live SSE Board (`/api/pharmacy/events`) | `<= 200` concurrent sockets | Push stream | `< 512 B` event | `<= 150 ms` flush | Hard cap `200` global / `5` per IP |
| Zero-Key LLM Gateway (`/api/llm/v1/chat/completions`) | `5 RPS` burst | Streaming SSE proxy | `<= 32 KB` request | `<= 4,000 ms` pre-delta TTFT | Capped at `<= 60k` tokens/IP/day & `<= \$5/day` global |
| `ReservationExpirySweeper` | 1 job / `60s` + boot + lazy | CAS tx sweep | `< 2 KB` / hold | `< 500 ms` cycle | Single-primary MVP (`replicas: 1`) |

- **Bottlenecks, pools & backpressure:** MongoDB Atlas M0 enforces `500` connections and `~100 ops/sec`; `services/api` pins `maxPoolSize: 10`, `minPoolSize: 2`, `BoundedSemaphore(4)` on `scrypt`, `65,536`-byte slow-socket SSE eviction, and in-memory 60s sliding-window IP throttles (`30 rpm` read / `10 rpm` write) so Atlas M0 stays `< 40%` saturation.
- **Scaling & horizontal path (`CTRL-17`):** Static CDN origins scale globally out of the box. `services/api` runs `replicas: 1` for hackathon MVP to guarantee zero-cost single-node SSE and sweeper coherence; horizontal scale-out (`replicas >= 2`) requires MongoDB Change Streams (`watch()`) for SSE fan-out and a distributed MongoDB sweeper lease (documented in `docs/architecture/SYSTEM.md` and `ADR-001`).

## Cost model

| Resource/provider | Unit driver | Expected | Peak | Monthly budget | Owner |
|---|---|---:|---:|---:|---|
| 3 Static CDN Origins (Vercel / Cloudflare Pages) | Bandwidth & static builds | `\$0` | `\$0` | `\$0` (Free Tier) | Ops Lead |
| Express API Container (Render / Railway / Fly) | 1 always-warm 512 MB Node 22 instance | `\$0–\$7` | `\$7` | `<= \$10` | Ops Lead |
| MongoDB Atlas M0 (3-node PSS, 512 MB storage) | `< 30 MB` peak storage, `< 12 MB` RAM indexes | `\$0` | `\$0` | `\$0` (Free Tier) | Data Lead |
| Mozilla Otari (Primary) + OpenRouter/Gemini (Failover) | Hackathon Otari credits + hard `<= \$5/day` cap | `\$0–\$15` | `\$150` | `<= \$150` (`\$5/day` cap) | AI Gateway Lead |
| NIH RxNorm & U.S. FDA openFDA APIs | Public zero-key federal REST endpoints | `\$0` | `\$0` | `\$0` | Civic Data Lead |

- **Anomaly & approval thresholds:** Automated alert fires at `80%` (`\$4.00`) of daily LLM token cap; `100%` sheds new publisher-funded calls with `429 text/plain` prompting optional BYOK. Any recurring spend increase above `\$20/month` infrastructure or `\$5/day` LLM cap requires explicit human approval (`AGENTS.md` §9).

## Portability

- **Database:** Standard MongoDB 7 wire protocol behind pure Layer 2 Repository Ports (`IDrugRepository`..`IRateLimitRepository`); portable to self-hosted MongoDB or AWS DocumentDB via `mongodump`/`mongorestore` (`< 2h` exit time).
- **LLM Gateway:** Standard OpenAI Chat Completions SSE interface behind `ILlmProviderClient` + `ModelAliasTranslator`; swapping providers requires only `.env` changes (`< 5 min`).
- **Frontend & Agentic Web:** Pure static Vite bundles + Neuro SAN `.network.json` + standard CORS headers; portable across Vercel, Cloudflare Pages, Netlify, or GitHub Pages (`< 15 min`).
