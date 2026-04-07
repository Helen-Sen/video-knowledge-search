import { Pool } from "pg";

export const searchByTitleTool = {
  name: "search_by_title",
  description:
    "Text search over YouTube videos by title or summary (ILIKE). Useful when you know part of the video name or want keyword-based search instead of semantic.",
  inputSchema: {
    type: "object" as const,
    properties: {
      query: {
        type: "string",
        description: "Keyword or phrase to search in title and summary",
      },
      limit: {
        type: "integer",
        description: "Maximum number of results. Default: 10",
        minimum: 1,
        maximum: 50,
      },
    },
    required: ["query"],
  },
};

export async function searchByTitle(
  pool: Pool,
  args: { query: string; limit?: number }
): Promise<string> {
  const limit = args.limit ?? 10;

  const result = await pool.query<{
    id: string;
    title: string;
    url: string;
    summary_gen: string;
    grade: number | null;
    subject_gen: string;
    language_gen: string;
    channel: string;
    published: string;
  }>(
    `SELECT id, title, url, summary_gen, grade, subject_gen, language_gen, channel, published
     FROM video.youtube_video_analysis
     WHERE title ILIKE '%' || $1 || '%'
        OR summary_gen ILIKE '%' || $1 || '%'
     LIMIT $2`,
    [args.query, limit]
  );

  if (result.rows.length === 0) {
    return `No videos found matching "${args.query}".`;
  }

  const formatted = result.rows
    .map((v, i) => {
      const grade = v.grade !== null ? `Grade ${v.grade}` : "General";
      return [
        `${i + 1}. **${v.title}**`,
        `   URL: ${v.url}`,
        `   Channel: ${v.channel} | ${grade} | ${v.subject_gen} | ${v.language_gen}`,
        `   Published: ${v.published}`,
        `   Summary: ${v.summary_gen?.slice(0, 200) ?? "—"}${(v.summary_gen?.length ?? 0) > 200 ? "…" : ""}`,
      ].join("\n");
    })
    .join("\n\n");

  return `Found ${result.rows.length} video(s) matching "${args.query}":\n\n${formatted}`;
}
