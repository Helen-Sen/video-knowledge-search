/**
 * Performance benchmarks for MCP tools.
 * Requires a running PostgreSQL instance (supabase-pooler on localhost:5432).
 *
 * Run: npx tsx src/benchmarks/tools.bench.ts
 */

import { Bench } from "tinybench";
import { Pool } from "pg";
import { listFilters } from "../tools/listFilters.js";
import { searchVideos } from "../tools/search.js";

// ---------- DB connection ----------

// Supavisor (pooler) on port 5432 requires username in the format
// "postgres.{POOLER_TENANT_ID}" for tenant routing.
const tenantId = process.env.POOLER_TENANT_ID || "your-tenant-id";
const pool = new Pool({
  host: process.env.DB_HOST || "localhost",
  port: parseInt(process.env.DB_PORT || "5432"),
  database: process.env.DB_NAME || "postgres",
  user: `postgres.${tenantId}`,
  password: process.env.DB_PASSWORD || "e6a5e15fd8ed491fdbd57cd5f862347b",
});

// ---------- helpers ----------

function pad(s: string | number, n: number, right = false): string {
  const str = String(s);
  return right ? str.padEnd(n) : str.padStart(n);
}

function fmt(ms: number | undefined): string {
  if (ms === undefined || isNaN(ms)) return "—";
  return ms < 1 ? `${(ms * 1000).toFixed(0)} µs` : `${ms.toFixed(2)} ms`;
}

function printTable(results: Array<{
  name: string;
  iterations: number;
  min: number;
  max: number;
  avg: number;
  p99: number;
  hz: number;
}>) {
  const cols = {
    name: 30,
    iter: 6,
    min: 10,
    avg: 10,
    p99: 10,
    max: 10,
    hz: 12,
  };

  const sep = "─".repeat(
    cols.name + cols.iter + cols.min + cols.avg + cols.p99 + cols.max + cols.hz + 13
  );

  const header = [
    pad("Benchmark", cols.name, true),
    pad("Iter", cols.iter),
    pad("Min", cols.min),
    pad("Avg", cols.avg),
    pad("p99", cols.p99),
    pad("Max", cols.max),
    pad("ops/sec", cols.hz),
  ].join("  ");

  console.log("\n" + sep);
  console.log(header);
  console.log(sep);

  for (const r of results) {
    const row = [
      pad(r.name, cols.name, true),
      pad(r.iterations, cols.iter),
      pad(fmt(r.min), cols.min),
      pad(fmt(r.avg), cols.avg),
      pad(fmt(r.p99), cols.p99),
      pad(fmt(r.max), cols.max),
      pad(r.hz.toFixed(1), cols.hz),
    ].join("  ");
    console.log(row);
  }

  console.log(sep + "\n");
}

// ---------- main ----------

async function main() {
  // Warm-up: open the connection pool before benchmarking.
  await pool.query("SELECT 1");
  console.log("Connected to PostgreSQL. Starting benchmarks...\n");

  const bench = new Bench({ iterations: 20, warmupIterations: 3 });

  // Benchmark 1: list_filters — three parallel DISTINCT queries
  bench.add("list_filters (DISTINCT × 3)", async () => {
    await listFilters(pool);
  });

  // Benchmark 2: search_videos — light query (no filters)
  bench.add("search_videos (no filters)", async () => {
    await searchVideos(pool, { query: "programming for beginners" });
  });

  // Benchmark 3: search_videos — heavy query with grade + language filters
  bench.add("search_videos (grade=11, lang=Ukrainian)", async () => {
    await searchVideos(pool, {
      query: "how to write code",
      grade: 11,
      language: "Ukrainian",
      match_count: 5,
    });
  });

  // Benchmark 4: search_videos — high threshold (fewer candidates)
  bench.add("search_videos (threshold=0.7)", async () => {
    await searchVideos(pool, {
      query: "transistors electronics",
      match_threshold: 0.7,
      match_count: 3,
    });
  });

  await bench.run();

  // tinybench v6: metrics live in task.result.latency / task.result.throughput.
  // When a task errors, result.state === 'errored' and result.latency is absent.
  const rows = bench.tasks.map((task) => {
    const r = task.result;
    if (!r || r.state === "errored") {
      const err = r?.error as Error | undefined;
      console.error(`\nTask "${task.name}" errored: ${err?.message ?? "unknown"}`);
      return { name: task.name, iterations: 0, min: NaN, max: NaN, avg: NaN, p99: NaN, hz: NaN };
    }
    const lat = r.latency;
    return {
      name: task.name,
      iterations: lat.samplesCount,
      min: lat.min,
      max: lat.max,
      avg: lat.mean,
      p99: lat.p99,
      hz: r.throughput.mean,
    };
  });

  printTable(rows);
  await pool.end();
}

main().catch((err) => {
  console.error("Benchmark failed:", err);
  process.exit(1);
});
