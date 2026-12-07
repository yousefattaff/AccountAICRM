-- Run this in Supabase SQL Editor alongside capstone/supabase-schema.sql
-- when hosting n8n in the cloud (Render / Railway / VPS) backed by Supabase Postgres.
--
-- Keeps n8n internal workflow/execution/credential tables isolated inside the
-- `n8n` schema while all AccountAI CRM and pgvector tables stay in `public`.

BEGIN;

CREATE SCHEMA IF NOT EXISTS n8n;

COMMIT;
