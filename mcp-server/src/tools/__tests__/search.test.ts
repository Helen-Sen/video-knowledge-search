import { describe, it, expect, vi, beforeEach } from "vitest";
import { searchVideos, searchVideosTool } from "../search.js";
import type { Pool } from "pg";

// searchVideos does not use pool — it calls fetch (Edge Function).
// We pass a dummy pool and mock global fetch.
const dummyPool = {} as Pool;

const mockFetch = vi.fn();
vi.stubGlobal("fetch", mockFetch);

// ---------- helpers ----------

function makeVideo(overrides: Partial<{
  id: string;
  title: string;
  url: string;
  summary_gen: string;
  grade: number | null;
  subject_gen: string;
  language_gen: string;
  channel: string;
  published: string;
  similarity: number;
}> = {}) {
  return {
    id: "uuid-1",
    title: "Test Video",
    url: "https://youtube.com/watch?v=test",
    summary_gen: "Short summary.",
    grade: null,
    subject_gen: "programming",
    language_gen: "Russian",
    channel: "TestChannel",
    published: "2024-01-01",
    similarity: 0.85,
    ...overrides,
  };
}

// Edge Function wraps results: { results: [...] }
function mockOkFetch(results: unknown) {
  mockFetch.mockResolvedValueOnce({
    ok: true,
    json: () => Promise.resolve({ results }),
  });
}

function mockErrorFetch(status: number, message: string) {
  mockFetch.mockResolvedValueOnce({
    ok: false,
    status,
    text: () => Promise.resolve(message),
  });
}

// ---------- tests ----------

beforeEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
});

describe("searchVideosTool — schema", () => {
  it("requires query field", () => {
    expect(searchVideosTool.inputSchema.required).toContain("query");
  });

  it("grade has min=1 and max=12", () => {
    const grade = searchVideosTool.inputSchema.properties.grade;
    expect(grade.minimum).toBe(1);
    expect(grade.maximum).toBe(12);
  });
});

describe("searchVideos — empty / no results", () => {
  it("returns 'no videos found' when API returns empty array", async () => {
    mockOkFetch([]);
    const result = await searchVideos(dummyPool, { query: "robots" });
    expect(result).toBe("No videos found matching your query.");
  });

  it("returns 'no videos found' when API returns null", async () => {
    mockOkFetch(null);
    const result = await searchVideos(dummyPool, { query: "robots" });
    expect(result).toBe("No videos found matching your query.");
  });
});

describe("searchVideos — grade boundary values", () => {
  it("grade=null is displayed as 'General'", async () => {
    mockOkFetch([makeVideo({ grade: null })]);
    const result = await searchVideos(dummyPool, { query: "test" });
    expect(result).toContain("General");
    expect(result).not.toMatch(/Grade null/);
  });

  it("grade=1 (lower boundary) is displayed as 'Grade 1'", async () => {
    mockOkFetch([makeVideo({ grade: 1 })]);
    const result = await searchVideos(dummyPool, { query: "test" });
    expect(result).toContain("Grade 1");
  });

  it("grade=12 (upper boundary) is displayed as 'Grade 12'", async () => {
    mockOkFetch([makeVideo({ grade: 12 })]);
    const result = await searchVideos(dummyPool, { query: "test" });
    expect(result).toContain("Grade 12");
  });

  // Out-of-range values: schema validation is the MCP SDK's responsibility.
  // The function itself formats whatever number it receives — verify it doesn't crash.
  it("grade=0 (below range) is formatted without crashing", async () => {
    mockOkFetch([makeVideo({ grade: 0 })]);
    const result = await searchVideos(dummyPool, { query: "test" });
    expect(result).toContain("Grade 0");
  });

  it("grade=13 (above range) is formatted without crashing", async () => {
    mockOkFetch([makeVideo({ grade: 13 })]);
    const result = await searchVideos(dummyPool, { query: "test" });
    expect(result).toContain("Grade 13");
  });
});

describe("searchVideos — equivalence partitioning: language filter", () => {
  it("passes language='Russian' to edge function unchanged", async () => {
    mockOkFetch([makeVideo({ language_gen: "Russian" })]);
    await searchVideos(dummyPool, { query: "test", language: "Russian" });
    const body = JSON.parse(mockFetch.mock.calls[0][1].body);
    expect(body.language).toBe("Russian");
  });

  it("passes language='english' (lowercase) to edge function unchanged — ILIKE is server-side", async () => {
    mockOkFetch([makeVideo({ language_gen: "English" })]);
    await searchVideos(dummyPool, { query: "test", language: "english" });
    const body = JSON.parse(mockFetch.mock.calls[0][1].body);
    expect(body.language).toBe("english");
  });

  it("result includes language_gen value from response", async () => {
    mockOkFetch([makeVideo({ language_gen: "Ukrainian" })]);
    const result = await searchVideos(dummyPool, { query: "test" });
    expect(result).toContain("Ukrainian");
  });
});

describe("searchVideos — default parameters", () => {
  it("sends match_threshold=0.3 and match_count=10 when not specified", async () => {
    mockOkFetch([]);
    await searchVideos(dummyPool, { query: "test" });
    const body = JSON.parse(mockFetch.mock.calls[0][1].body);
    expect(body.match_threshold).toBe(0.3);
    expect(body.match_count).toBe(10);
  });

  it("overrides defaults when provided", async () => {
    mockOkFetch([]);
    await searchVideos(dummyPool, { query: "test", match_threshold: 0.7, match_count: 5 });
    const body = JSON.parse(mockFetch.mock.calls[0][1].body);
    expect(body.match_threshold).toBe(0.7);
    expect(body.match_count).toBe(5);
  });

  it("passes all filters to edge function", async () => {
    mockOkFetch([]);
    await searchVideos(dummyPool, { query: "q", grade: 9, subject: "programming", language: "Russian" });
    const body = JSON.parse(mockFetch.mock.calls[0][1].body);
    expect(body.grade).toBe(9);
    expect(body.subject).toBe("programming");
    expect(body.language).toBe("Russian");
  });
});

describe("searchVideos — summary truncation", () => {
  it("truncates summary longer than 200 chars and appends '…'", async () => {
    const longSummary = "A".repeat(250);
    mockOkFetch([makeVideo({ summary_gen: longSummary })]);
    const result = await searchVideos(dummyPool, { query: "test" });
    expect(result).toContain("A".repeat(200) + "…");
    expect(result).not.toContain("A".repeat(201));
  });

  it("does not truncate summary of exactly 200 chars", async () => {
    const exactSummary = "B".repeat(200);
    mockOkFetch([makeVideo({ summary_gen: exactSummary })]);
    const result = await searchVideos(dummyPool, { query: "test" });
    expect(result).toContain(exactSummary);
    expect(result).not.toContain("…");
  });

  it("shows '—' when summary_gen is null/undefined", async () => {
    mockOkFetch([makeVideo({ summary_gen: undefined as unknown as string })]);
    const result = await searchVideos(dummyPool, { query: "test" });
    expect(result).toContain("—");
  });
});

describe("searchVideos — similarity formatting", () => {
  it("formats similarity as percentage with 1 decimal place", async () => {
    mockOkFetch([makeVideo({ similarity: 0.873 })]);
    const result = await searchVideos(dummyPool, { query: "test" });
    expect(result).toContain("87.3%");
  });
});

describe("searchVideos — edge function errors", () => {
  it("throws on HTTP 500", async () => {
    mockErrorFetch(500, "Internal Server Error");
    await expect(searchVideos(dummyPool, { query: "test" })).rejects.toThrow(
      "Edge function error 500: Internal Server Error"
    );
  });

  it("throws on HTTP 401 with message", async () => {
    mockErrorFetch(401, "Unauthorized");
    await expect(searchVideos(dummyPool, { query: "test" })).rejects.toThrow(
      "Edge function error 401: Unauthorized"
    );
  });
});

describe("searchVideos — multiple results", () => {
  it("numbers results starting from 1", async () => {
    mockOkFetch([makeVideo({ title: "First" }), makeVideo({ title: "Second" })]);
    const result = await searchVideos(dummyPool, { query: "test" });
    expect(result).toContain("1. **First**");
    expect(result).toContain("2. **Second**");
    expect(result).toMatch(/^Found 2 video\(s\)/);
  });
});

describe("searchVideos — env vars", () => {
  it("uses SUPABASE_URL env var for edge function URL", async () => {
    vi.stubEnv("SUPABASE_URL", "http://custom-host:9000");
    mockOkFetch([]);
    await searchVideos(dummyPool, { query: "test" });
    expect(mockFetch.mock.calls[0][0]).toContain("http://custom-host:9000");
  });
});
