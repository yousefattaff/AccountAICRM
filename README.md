# AccountAI CRM — Multi-Agent AI CRM, Voice & MCP Capstone

**An 11-workflow n8n AI CRM & outbound sales system backed by transactional Supabase PostgreSQL (`pgvector`), ElevenLabs voice qualification, Firecrawl MCP prospecting, Google Workspace automation, and Claude Desktop MCP tools—packaged for one-command Docker, Render, or Railway deployment.**

[![CI](https://github.com/yousefattaff/AccountAICRM/actions/workflows/ci.yml/badge.svg)](https://github.com/yousefattaff/AccountAICRM/actions/workflows/ci.yml)
![n8n 2.44.6](https://img.shields.io/badge/n8n-2.44.6-EA4B71)
![Supabase pgvector](https://img.shields.io/badge/Database-Supabase%20pgvector-3ECF8E)
![MCP](https://img.shields.io/badge/Protocol-MCP%20Client%20%26%20Server-111827)
![ElevenLabs](https://img.shields.io/badge/Voice-ElevenLabs%20Tool-000000)
![Docker](https://img.shields.io/badge/Deploy-Docker%20%7C%20Render%20%7C%20Railway-2496ED)

---

## Why I built it

Most low-code AI automations glue fragile LLM prompts onto spreadsheets with zero data integrity, no replay protection, and no offline verification. I built **AccountAI CRM** to prove that n8n workflows can hold production engineering guarantees:

1. **Transactional database integrity:** Multi-table CRM writes, BANT scoring, and idempotent deal creation execute inside atomic Supabase PostgreSQL RPCs with Row-Level Security (RLS) denying unauthenticated access.
2. **Evidence-grounded anti-hallucination:** Prospecting verifies that every returned URL and email appeared in actual Firecrawl/Hunter tool output; RevOps rejects invented emails not present in the source lead description; SDR drafts always pull recipient addresses from the CRM row.
3. **Deployable out of the box:** A custom Docker entrypoint auto-imports all workflows (`capstone01`–`capstone11` + RAG ingestion) on first boot, backed by `render.yaml`, `railway.json`, `docker-compose.yml`, and a preflight deployment validator.

I am **Yousef Alsayed**. This repository houses both my 3-week n8n engineering progression (`week1/`–`week3/`) and the flagship 11-workflow production capstone (`capstone/` + `deploy/`).

---

## Architecture

```mermaid
flowchart TD
    Drive["Google Drive: ICP.pdf"] --> M01["01 · CRM Manager Agent"]
    Voice["ElevenLabs Voice Tool"] --> W02["02 · Lead Qualifier"]
    M01 -->|toolWorkflow| W02
    M01 -->|toolWorkflow| W03["03 · Prospecting"]
    M01 -->|toolWorkflow| W04["04 · RevOps"]
    M01 -->|toolWorkflow| W05["05 · SDR Outreach"]
    M01 -->|toolWorkflow| W06["06 · Product Expert RAG"]
    M01 -->|toolWorkflow| W07["07 · Demo Booker"]

    W03 -->|"MCP Client"| Firecrawl["Firecrawl Search & Scrape"]
    W03 -. "Optional" .-> Hunter["Hunter Email Finder"]
    W02 & W04 & W05 --> CRM[("Supabase Postgres CRM<br/>(6 tables · 8 RPCs · RLS)")]
    W02 -->|Hot lead + date| W07
    W05 --> Gmail["Gmail Drafts"]
    W06 --> Vector[("Supabase pgvector<br/>(1536-dim knowledgebase)")]
    W07 --> Cal["Google Calendar + Gmail"]
    W07 --> CRM

    Claude["Claude Desktop / MCP Client"] --> M08["08 · lookup_contact MCP"] & M09["09 · create_deal MCP"]
    M08 & M09 --> CRM

    Cron["Daily 09:00 Africa/Cairo"] --> S10["10 · Stale Deal Follow-up"]
    S10 --> CRM & Gmail

    Fail["Unhandled / Catch Failures"] --> E11["11 · Global Error Handler"]
    E11 --> ErrDB[("error_logs")] & Push["Pushover Alerts"]
```

---

## 11-Workflow modular map

| ID | Workflow | Trigger / Channel | Core Responsibility |
|---|---|---|---|
| `capstone01` | [`01-crm-manager.json`](capstone/workflows/01-crm-manager.json) | Google Drive (`ICP.pdf`) / sub-call | Orchestrates prospecting, RevOps upserts, and scoped SDR drafting |
| `capstone02` | [`02-lead-qualifier.json`](capstone/workflows/02-lead-qualifier.json) | ElevenLabs Webhook (`X-AccountAI-Secret`) | Scores BANT (1–5), persists qualification, triggers booking, returns `speech` |
| `capstone03` | [`03-prospecting.json`](capstone/workflows/03-prospecting.json) | Sub-workflow tool | Firecrawl MCP search/scrape + URL/email evidence validator + optional Hunter |
| `capstone04` | [`04-revops.json`](capstone/workflows/04-revops.json) | Sub-workflow tool | Evidence-checked transactional `upsert_crm_contact` RPC |
| `capstone05` | [`05-sdr.json`](capstone/workflows/05-sdr.json) | Sub-workflow tool | UUID-scoped CRM lookup, header-injection checks, Gmail drafts + receipt |
| `capstone06` | [`06-product-expert-rag.json`](capstone/workflows/06-product-expert-rag.json) | Sub-workflow tool | `1536`-dim `pgvector` retrieval (`match_documents`) with grounded citations |
| `capstone07` | [`07-demo-booker.json`](capstone/workflows/07-demo-booker.json) | Sub-workflow tool | 5-business-day Calendar free/busy check, deterministic event ID, Gmail + CRM sync |
| `capstone08` | [`08-mcp-lookup-contact.json`](capstone/workflows/08-mcp-lookup-contact.json) | MCP Server Trigger (Bearer) | Exposes `lookup_contact` to Claude Desktop / remote MCP clients |
| `capstone09` | [`09-mcp-create-deal.json`](capstone/workflows/09-mcp-create-deal.json) | MCP Server Trigger (Bearer) | Exposes idempotent `create_deal` (`request_id`) to MCP clients |
| `capstone10` | [`10-stale-deal-followup.json`](capstone/workflows/10-stale-deal-followup.json) | Daily 09:00 / Manual | Finds open deals untouched >3 days and drafts follow-ups without resetting activity |
| `capstone11` | [`11-global-error-handler.json`](capstone/workflows/11-global-error-handler.json) | Error Trigger / explicit catch | Redacts secrets (`token=...`), logs to `error_logs`, alerts via Pushover |

---

## Engineering & reliability decisions

- **Transactional PostgreSQL RPCs & RLS (`capstone/supabase-schema.sql`):** All multi-table writes (`upsert_crm_contact`, `record_qualification`, `finalize_demo_booking`, `create_crm_deal`) run in transactions; `anon` and `authenticated` roles are denied while backend n8n calls use `service_role`.
- **SQL-generated BANT & non-masking stale triggers:** `composite_score` and `lead_category` (`hot` ≥ 14, `warm` 8–13, `cold` 4–7) are SQL `GENERATED ALWAYS` columns; `touch_deal_activity()` prevents follow-up draft receipts from refreshing `updated_at`.
- **Anti-hallucination & injection defenses (`capstone/tests/outbound-behavior.cjs`):** Rejects unsourced prospects, invented emails absent from tool/input evidence, CRLF email-header injection, and PostgREST UUID filter injection (`contact_ids="[]"` safely matches zero rows).
- **Idempotent booking & replay protection:** `request_id` deduplicates voice turns and MCP deal creation (rejecting conflicting payloads on replay), while demo booking generates deterministic Calendar event IDs and updates CRM to `demo_booked` only after event persistence.

---

## Deploy it in 15 minutes

The repository ships a complete containerized deployment stack pinned to `n8n 2.44.6`:

1. **Prepare Supabase:** Run [`capstone/supabase-schema.sql`](capstone/supabase-schema.sql) (CRM + `pgvector`) and [`deploy/n8n-supabase-init.sql`](deploy/n8n-supabase-init.sql) (`n8n` schema for cloud Postgres persistence).
2. **Validate your environment before launch:**
   ```bash
   cp .env.example .env
   node capstone/scripts/deploy-check.cjs --env .env
   ```
3. **Choose your host (see [`DEPLOY.md`](DEPLOY.md) for the full 5-stage walkthrough):**
   - **Local Docker Compose:** `docker compose up -d --build` (auto-imports all workflows on first boot)
   - **Render Blueprint:** Connect repo using [`render.yaml`](render.yaml) (Docker + Supabase Postgres `n8n` schema + `/healthz`)
   - **Railway:** Connect repo using [`railway.json`](railway.json)
   - **Single VPS + HTTPS:** `docker compose --profile https up -d --build` using [`deploy/Caddyfile`](deploy/Caddyfile) (`flush_interval -1` for MCP streaming)

> Live activation requires connecting your own credentials (OpenRouter, Supabase `service_role`, OpenAI embeddings, Google OAuth2, Pushover, Firecrawl MCP) inside the n8n UI after boot. See [`DEPLOY.md`](DEPLOY.md) and [`capstone/README.md`](capstone/README.md).

---

## Verification & automated tests

Every workflow, security invariant, SQL transaction, and deployment artifact is verified offline:

```bash
npm ci --prefix capstone
npm run test:ci --prefix capstone
```

| Suite | Command | What It Verifies |
|---|---|---|
| Workflow Graph & Schemas | `node capstone/scripts/validate-workflows.cjs --no-write` | All 11 JSON exports, node positions, connection channels, JS/expression syntax, sub-workflow input contracts, and installed `n8n 2.44.6` node schemas |
| Outbound Security & Logic | `npm run test:outbound --prefix capstone` | **12 checks:** unsourced prospect/URL/email rejection, Hunter failure preservation, PostgREST filter & CRLF header injection defense, partial batch counts |
| Real Postgres + `pgvector` | `npm run test:database --prefix capstone -- --no-write` | **13 checks** on unmodified `supabase-schema.sql` executed twice in PGlite (PostgreSQL 18.6 WASM): deduplication, BANT boundaries, rollback, replay protection, booking ownership, stale triggers, 1536-dim cosine search, RLS denial |
| Deploy Readiness | `npm run test:deploy --prefix capstone` | **4 checks:** deployment files, LF-only `entrypoint.sh`, valid `railway.json`, and `--cloud` env validation |

GitHub Actions (`.github/workflows/ci.yml`) runs all four suites automatically on pushes and pull requests.

---

## Repository layout

```text
AccountAICRM/
├── README.md                        # Project overview & architecture
├── DEPLOY.md                        # Step-by-step Render, Railway, Docker & Supabase go-live guide
├── docker-compose.yml               # Local / VPS stack (+ optional Caddy HTTPS profile)
├── render.yaml                      # Render Docker + Supabase Postgres Blueprint
├── railway.json                     # Railway Docker deployment config
├── .env.example                     # Grouped environment template
├── deploy/                          # Dockerfile (auto-import entrypoint), Caddyfile, n8n schema SQL
├── capstone/                        # Flagship 11-workflow CRM system
│   ├── workflows/                   # 01-crm-manager.json ... 11-global-error-handler.json
│   ├── supabase-schema.sql          # 6 tables, triggers, RLS, 8 RPCs, pgvector HNSW index
│   ├── scripts/                     # validate-workflows.cjs, test-database.cjs, deploy-check.cjs
│   ├── tests/                       # outbound-behavior.cjs, deploy-check.cjs
│   └── validation/                  # Recorded validation reports
├── workflows/                       # Product RAG ingestion & foundational templates
├── week1/ week2/ week3/             # 3-week learning progression & reference assets
└── n8n-extension/                   # Optional VS Code / Antigravity n8n canvas extension
```

---

## Limitations & roadmap

- **External account setup required for live runs:** Offline checks verify SQL, JS logic, and workflow schemas without mocking away credentials; live OpenRouter/Supabase/Google/Firecrawl calls require connecting credentials in n8n.
- **Cross-system non-atomicity:** Supabase transactions cannot atomically wrap Gmail/Calendar writes—booking uses deterministic Calendar event IDs and pre-write checks to minimize drift.
- **Roadmap:** Automated credential/webhook smoke runner post-deploy, env-configurable LLM model selection across workflow nodes, and a lightweight read-only CRM demo dashboard.

---

**Author:** **Yousef Alsayed** — [github.com/yousefattaff](https://github.com/yousefattaff)
