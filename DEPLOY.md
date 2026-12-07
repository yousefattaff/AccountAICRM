# Deployment Guide — AccountAI CRM (`n8n 2.44.6` + Supabase `pgvector`)

All 11 capstone workflows (`capstone01`–`capstone11`) and the product RAG ingestion workflow (`02-product-rag-ingest`) ship baked into `deploy/Dockerfile` and automatically import on first boot while preserving their deterministic workflow IDs.

Before deploying, verify your configuration locally with zero cloud side effects:

```powershell
node capstone/scripts/deploy-check.cjs --env .env --cloud
```

---

## Stage 1 — Prepare Supabase (CRM + Vector Store + n8n State)

1. Create a Supabase project with `pgvector` available.
2. Open **Supabase SQL Editor** and run all of [`capstone/supabase-schema.sql`](capstone/supabase-schema.sql) as `postgres`. This creates the 6 tables (`companies`, `contacts`, `deals`, `qualification_logs`, `error_logs`, `knowledgebase`), RLS policies, triggers, and 8 transactional RPCs.
3. **Cloud hosts only (Render / Railway):** Also run [`deploy/n8n-supabase-init.sql`](deploy/n8n-supabase-init.sql) to create the isolated `n8n` schema so stateless container restarts never lose workflows, credentials, or execution state.
4. From **Supabase → Project Settings → Database → Connection string (Session pooler, port `5432`)**, copy host, database (`postgres`), user (`postgres.<project-ref>`), and password for `DB_POSTGRESDB_*`.

---

## Stage 2 — Choose a Hosting Option

### Option A: Render Blueprint (Recommended for Public HTTPS Webhooks & MCP)

1. Push your repository to GitHub (or connect your fork).
2. In Render, choose **New + → Blueprint** and select [`render.yaml`](render.yaml).
3. Fill in the prompted `sync: false` secrets:
   - `WEBHOOK_URL` (`https://<your-service>.onrender.com`, no trailing slash) and `N8N_HOST` (`<your-service>.onrender.com`)
   - `DB_POSTGRESDB_HOST`, `DB_POSTGRESDB_DATABASE`, `DB_POSTGRESDB_USER`, `DB_POSTGRESDB_PASSWORD`
   - `SUPABASE_URL` (project root URL, no trailing slash), `ICP_FOLDER_ID`, `PUSHOVER_USER_KEY`, `FIRECRAWL_MCP_URL`
4. Deploy! Render builds `deploy/Dockerfile`, runs `n8n import:workflow` once, and passes health checks at `/healthz`.

*(On **Railway**, connect the repo directly—[`railway.json`](railway.json) automatically uses `deploy/Dockerfile` and `/healthz`. Set the exact same environment variables from `.env.example`.)*

### Option B: Local Docker Compose (+ Optional Cloudflare Tunnel)

Best for zero-cost testing on your own machine:

```powershell
cp .env.example .env
# Edit .env with your SUPABASE_URL, ICP_FOLDER_ID, PUSHOVER_USER_KEY, FIRECRAWL_MCP_URL, and N8N_ENCRYPTION_KEY
node capstone/scripts/deploy-check.cjs --env .env
docker compose up -d --build
```

Open [http://localhost:5678](http://localhost:5678). If ElevenLabs or Claude Desktop needs a public HTTPS URL temporarily, expose port `5678` with Cloudflare Tunnel (`cloudflared tunnel --url http://localhost:5678`) and set `WEBHOOK_URL` to the tunnel URL.

### Option C: Single VPS + Automatic HTTPS (Caddy)

```bash
cp .env.example .env
# Set DOMAIN=n8n.yourdomain.com, WEBHOOK_URL=https://n8n.yourdomain.com, N8N_HOST=n8n.yourdomain.com, N8N_PROTOCOL=https
docker compose --profile https up -d --build
```

[`deploy/Caddyfile`](deploy/Caddyfile) configures automatic TLS and `flush_interval -1` so Streamable HTTP MCP endpoints (`/mcp/*`) stream without buffering.

---

## Stage 3 — Verify Auto-Imported Workflows

Log into the n8n UI and confirm all **12 workflows** are listed (all imported inactive by design):

- `capstone01` through `capstone11`
- `02-product-rag-ingest`

Re-importing manually is never needed unless you set `FORCE_REIMPORT_WORKFLOWS=true` for a restart.

---

## Stage 4 — Connect Credentials & Ingest Knowledge Base

Because exported templates contain **zero secrets**, bind credentials once inside the n8n UI:

1. **OpenRouter API** → bind on every `OpenRouter Chat Model` node (free-tier or paid tool-capable model; default `meta-llama/llama-3.3-70b-instruct`).
2. **Supabase API** → project root URL (`SUPABASE_URL`, no `/rest/v1`) + `service_role` secret key (used by HTTP CRM nodes and the `knowledgebase` vector store).
3. **OpenAI API** → used for `text-embedding-3-small` (`1536`-dim) in `capstone06` and `02-product-rag-ingest`.
4. **Google Drive / Gmail / Calendar / Sheets OAuth2** → connect your Google account; set `https://<your-n8n-host>/rest/oauth2-credential/callback` as the OAuth redirect URI in Google Cloud Console.
5. **Pushover API** → application token (`PUSHOVER_USER_KEY` comes from env).
6. **HTTP Header Auth** (`capstone02` ElevenLabs voice webhook, e.g. `X-AccountAI-Secret`) and **HTTP Bearer Auth** (`capstone03` Firecrawl MCP + `capstone08`/`capstone09` MCP triggers).
7. **Product RAG ingest:** Copy `week2/Products.xlsx` to Google Sheets, update the Sheet ID in `02-product-rag-ingest`, and run it once to populate `public.knowledgebase`.

---

## Stage 5 — Ordered Smoke Tests & Go-Live

Follow the smoke payloads in [`capstone/README.md`](capstone/README.md#test-payloads-and-expected-checks) in this order before enabling production triggers:

1. `04 RevOps` (idempotent company/contact upsert)
2. `11 Global Error Handler` (verifies `error_logs` redaction + Pushover alert)
3. `06 Product Expert RAG` (verifies `grounded: true` vs unsupported `grounded: false`)
4. `02 Lead Qualifier` (BANT scoring + voice `speech` response)
5. `08` & `09` MCP Server tools (verify from Claude Desktop via `mcp-remote`)
6. `01 CRM Manager` (drop `capstone/assets/ICP.pdf` into your watched Drive folder)

Once verified, toggle **Active / Publish** on the 5 trigger workflows: **`01` (Drive)**, **`02` (Voice Webhook)**, **`08` & `09` (MCP Servers)**, and **`10` (Daily 09:00 Schedule)**. Sub-workflows `03`–`07` and error workflow `11` stay invoked by triggers/sub-calls.
