import { describe, it, expect, vi, beforeEach } from "vitest";
import { listFilters, listFiltersTool } from "../listFilters.js";
import type { Pool, QueryResult } from "pg";

// ---------- mock pg Pool ----------

const mockQuery = vi.hoisted(() => vi.fn());

vi.mock("pg", () => ({
  Pool: vi.fn().mockImplementation(() => ({ query: mockQuery })),
}));

// Build a typed QueryResult<T> with only rows populated.
function makeResult<T>(rows: T[]): QueryResult<T> {
  return {
    rows,
    command: "SELECT",
    rowCount: rows.length,
    oid: 0,
    fields: [],
  };
}

// Construct a minimal pool stub — mockQuery intercepts all .query() calls.
const pool = { query: mockQuery } as unknown as Pool;

// ---------- helpers ----------

function mockThreeQueries(
  subjects: { subject_gen: string }[],
  languages: { language_gen: string }[],
  grades: { grade: number }[]
) {
  mockQuery
    .mockResolvedValueOnce(makeResult(subjects))
    .mockResolvedValueOnce(makeResult(languages))
    .mockResolvedValueOnce(makeResult(grades));
}

beforeEach(() => {
  vi.clearAllMocks();
});

// ---------- tests ----------

describe("listFiltersTool — schema", () => {
  it("has no required parameters", () => {
    expect(listFiltersTool.inputSchema.required).toHaveLength(0);
  });
});

describe("listFilters — full data", () => {
  it("returns formatted output with subjects, languages, and grades", async () => {
    mockThreeQueries(
      [{ subject_gen: "electronics" }, { subject_gen: "programming" }],
      [{ language_gen: "Russian" }, { language_gen: "Ukrainian" }],
      [{ grade: 5 }, { grade: 9 }, { grade: 11 }]
    );

    const result = await listFilters(pool);

    expect(result).toContain('"electronics"');
    expect(result).toContain('"programming"');
    expect(result).toContain('"Russian"');
    expect(result).toContain('"Ukrainian"');
    expect(result).toContain("5, 9, 11");
  });

  it("always includes the ILIKE note about case-insensitivity", async () => {
    mockThreeQueries(
      [{ subject_gen: "other" }],
      [{ language_gen: "Russian" }],
      [{ grade: 7 }]
    );

    const result = await listFilters(pool);
    expect(result).toContain("ILIKE");
    expect(result).toContain("case-insensitive");
  });

  it("wraps each subject in double quotes", async () => {
    mockThreeQueries(
      [{ subject_gen: "programming" }],
      [{ language_gen: "Russian" }],
      []
    );

    const result = await listFilters(pool);
    expect(result).toContain('"programming"');
  });
});

describe("listFilters — empty data (boundary)", () => {
  it("shows 'none' for subjects when table has none", async () => {
    mockThreeQueries([], [{ language_gen: "Russian" }], [{ grade: 5 }]);
    const result = await listFilters(pool);
    // subjects section should say "none"
    const lines = result.split("\n");
    const subjectLine = lines.find((l) => l.includes("**Subjects**"));
    const subjectValueLine = lines[lines.indexOf(subjectLine!) + 1];
    expect(subjectValueLine.trim()).toBe("none");
  });

  it("shows 'none' for languages when table has none", async () => {
    mockThreeQueries([{ subject_gen: "programming" }], [], [{ grade: 5 }]);
    const result = await listFilters(pool);
    const lines = result.split("\n");
    const langLine = lines.find((l) => l.includes("**Languages**"));
    const langValueLine = lines[lines.indexOf(langLine!) + 1];
    expect(langValueLine.trim()).toBe("none");
  });

  it("shows 'none' for grades when table has none", async () => {
    mockThreeQueries([{ subject_gen: "programming" }], [{ language_gen: "Russian" }], []);
    const result = await listFilters(pool);
    const lines = result.split("\n");
    const gradeLine = lines.find((l) => l.includes("**Grades**"));
    const gradeValueLine = lines[lines.indexOf(gradeLine!) + 1];
    expect(gradeValueLine.trim()).toBe("none");
  });

  it("all sections show 'none' when DB is empty", async () => {
    mockThreeQueries([], [], []);
    const result = await listFilters(pool);
    const noneCount = (result.match(/\bnone\b/g) ?? []).length;
    expect(noneCount).toBe(3);
  });
});

describe("listFilters — equivalence partitioning: language values", () => {
  it("preserves exact language_gen value from DB (case matters in display)", async () => {
    mockThreeQueries(
      [],
      [{ language_gen: "Russian" }, { language_gen: "ukrainian" }],
      []
    );
    const result = await listFilters(pool);
    expect(result).toContain('"Russian"');
    expect(result).toContain('"ukrainian"');
  });
});

describe("listFilters — output structure", () => {
  it("includes the header line", async () => {
    mockThreeQueries([], [], []);
    const result = await listFilters(pool);
    expect(result).toContain("Available filter values for search_videos:");
  });

  it("makes exactly 3 pool.query calls", async () => {
    mockThreeQueries([], [], []);
    await listFilters(pool);
    expect(mockQuery).toHaveBeenCalledTimes(3);
  });

  it("queries subjects, languages, and grades in any order via Promise.all", async () => {
    mockThreeQueries([], [], []);
    await listFilters(pool);
    const calls = mockQuery.mock.calls.map((c: unknown[]) => c[0] as string);
    expect(calls.some((q) => q.includes("subject_gen"))).toBe(true);
    expect(calls.some((q) => q.includes("language_gen"))).toBe(true);
    expect(calls.some((q) => q.includes("grade"))).toBe(true);
  });
});
