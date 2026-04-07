# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Semantic search UI over a YouTube video analysis database. Stack: Vite + vanilla JS frontend, Supabase Edge Function as proxy to OpenAI embeddings, self-hosted Supabase (PostgreSQL + pgvector).

---

## Infrastructure

### Supabase (self-hosted via Docker Compose)

- **Location:** `/home/ilya/Supabase/supabase-project/`
- **Container (DB):** `supabase-db`
- **Container (Edge Functions):** `supabase-edge-functions`
- **Public API:** `http://localhost:8000`
- **Credentials:** `/home/ilya/Supabase/supabase-project/.env`
  - `ANON_KEY` → use as `VITE_SUPABASE_ANON_KEY`
  - `SUPABASE_PUBLIC_URL=http://localhost:8000` → use as `VITE_SUPABASE_URL`

### Connecting to the database

`psql` is NOT installed on the host. Always use `docker exec`.

**Two users with different ownership:**
- `postgres` — superuser, owns functions and schema DDL
- `supabase_admin` — owns all tables (including `video.youtube_video_analysis`); use for `ALTER TABLE`, `DROP TABLE`, `GRANT` on tables

```bash
# Run a migration file (most DDL — use postgres)
docker exec -i supabase-db psql -U postgres -d postgres -f - < supabase/migrations/<file>.sql

# Table ownership operations — use supabase_admin
docker exec supabase-db psql -U supabase_admin -d postgres -c "ALTER TABLE ..."

# One-off query
docker exec supabase-db psql -U postgres -d postgres -c "SELECT ..."
```

### Edge Functions

Functions are served from a volume mount — **no CLI deploy needed**. To add/update a function:

1. Write the function to `/home/ilya/Supabase/supabase-project/volumes/functions/<name>/index.ts`
2. Restart the container: `cd /home/ilya/Supabase/supabase-project && docker compose up -d functions`

**Secrets** (env vars for functions) are set via `docker-compose.yml` environment section, not via `supabase secrets set`. Workflow:
1. Add `VAR=value` to `.env` in the Supabase project dir
2. Add `VAR: ${VAR}` under the `functions` service `environment` in `docker-compose.yml`
3. `docker compose up -d functions`
4. Verify: `docker exec supabase-edge-functions env | grep VAR`

The `OPENAI_API_KEY` secret must be set this way before the `search` function will work.

---

## Database

### Key table: `video.youtube_video_analysis`

| Column | Type | Notes |
|---|---|---|
| `id` | uuid | PK |
| `url` | text | YouTube URL |
| `title` | text | |
| `channel` | text | |
| `published` | date | |
| `subject_gen` | text | AI-generated subject (e.g. `programming`, `electronics`, `other`) |
| `grade` | smallint | School grade 1–12; **NULL = general/non-grade-specific** |
| `language_gen` | text | Video language (values inconsistent: `Russian`, `Ukrainian`, `ukrainian`, etc.) |
| `summary_gen` | text | AI-generated summary |
| `embedding` | vector(1536) | text-embedding-3-small |

### SQL function: `match_videos`

Lives in `public`, queries `video.youtube_video_analysis`. Current signature (003_video_schema.sql):

```sql
match_videos(
  query_embedding  vector(1536),
  match_threshold  float    DEFAULT 0.3,
  match_count      int      DEFAULT 10,
  grade_filter     int      DEFAULT NULL,      -- exact grade 1-12; NULL = no filter
  subject_filter   text     DEFAULT NULL,      -- NULL = no filter
  grade_null_only  boolean  DEFAULT false,     -- true = only grade IS NULL ("Общее")
  language_filter  text     DEFAULT NULL       -- matched via ILIKE (case-insensitive)
)
```

Returns: `id, title, url, summary_gen, grade, subject_gen, language_gen, channel, published, similarity`.

---

## Migrations

- Files live in `supabase/migrations/`, named `NNN_description.sql`
- Apply immediately via `docker exec` after creating

| File | Applied |
|---|---|
| `001_match_videos.sql` | yes |
| `002_match_videos_language.sql` | yes |
| `003_video_schema.sql` | yes |

---

## Frontend (Vite + vanilla JS)

- Browser env vars use `import.meta.env` with `VITE_` prefix
- Required: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`
- `npm run dev` → `http://localhost:5173`
- `npm run build` → `dist/` for nginx

## Edge Function

- Source in repo: `supabase/functions/search/index.ts`
- Deploy: copy to `/home/ilya/Supabase/supabase-project/volumes/functions/search/index.ts`, then `docker compose up -d functions`
- Endpoint: `POST http://localhost:8000/functions/v1/search`
- Request body: `{ query, grade?, subject?, grade_null_only?, language?, mode? }`
- Calls OpenAI `text-embedding-3-small`, then calls `match_videos` via Supabase JS client

## MCP Server

- Source: `mcp-server/` in repo root
- Entry point: `mcp-server/src/index.ts` → compiled to `mcp-server/dist/index.js`
- Build: `cd mcp-server && npm run build`
- Cursor config: `.cursor/mcp.json` (contains DB creds + Supabase keys)
- Tools: `search_videos`, `search_by_title`, `list_filters`
- `search_videos` calls the Edge Function (which calls OpenAI); other tools query DB directly via `pg`
- Env vars needed: `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`
- **Supavisor username format**: `postgres.your-tenant-id` (not plain `postgres`)
- Edge Function response shape: `{ results: [...] }` — not a bare array

## Tests & Benchmarks (mcp-server)

- Unit tests: `src/tools/__tests__/` — Vitest, `npm test`, `npm run test:coverage`
- Coverage scope: `search.ts` + `listFilters.ts` only (100% all metrics)
- Benchmarks: `src/benchmarks/tools.bench.ts` — tinybench, `npm run bench`
  - Requires Docker running; connects via Supavisor (`postgres.your-tenant-id`)
  - Results: `list_filters` ~1 ms avg; `search_videos` ~150–270 ms avg (OpenAI dominates)

## Current Status

1. ✅ SQL функция `match_videos` с language_filter
2. ✅ Edge Function `search` — задеплоена, протестирована
3. ✅ Frontend UI — собран (`npm run build` чистый)
4. ✅ Схема `video` создана, таблица перенесена из `public`
5. ✅ MCP-сервер создан, скомпилирован, конфиг для Cursor готов
6. ✅ Unit-тесты (100% coverage) + performance benchmarks
