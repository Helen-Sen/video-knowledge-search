import { Pool } from "pg";

export const searchVideosTool = {
  name: "search_videos",
  description:
    "Semantic search over YouTube video analysis database using vector embeddings via match_videos SQL function. Returns videos most relevant to the query.",
  inputSchema: {
    type: "object" as const,
    properties: {
      query: {
        type: "string",
        description: "Search query in natural language",
      },
      grade: {
        type: "integer",
        description: "School grade filter (1–12). Omit for no filter.",
        minimum: 1,
        maximum: 12,
      },
      subject: {
        type: "string",
        description:
          'Subject filter (e.g. "programming", "electronics", "other"). Use list_filters to see available values.',
      },
      language: {
        type: "string",
        description:
          'Language filter (e.g. "Russian", "Ukrainian"). Case-insensitive. Use list_filters to see available values.',
      },
      match_threshold: {
        type: "number",
        description: "Minimum similarity score (0–1). Default: 0.3",
        minimum: 0,
        maximum: 1,
      },
      match_count: {
        type: "integer",
        description: "Maximum number of results. Default: 10",
        minimum: 1,
        maximum: 50,
      },
    },
    required: ["query"],
  },
};

export async function searchVideos(
  pool: Pool,
  args: {
    query: string;
    grade?: number;
    subject?: string;
    language?: string;
    match_threshold?: number;
    match_count?: number;
  }
): Promise<string> {
  // Call the Edge Function to get embedding, then query DB directly
  // The match_videos function expects a vector embedding, so we call it via pg
  // We use the Supabase REST API to get the embedding from OpenAI via the search Edge Function
  const edgeFunctionUrl =
    process.env.SUPABASE_URL || "http://localhost:8000";
  const anonKey = process.env.SUPABASE_ANON_KEY || "";

  const response = await fetch(`${edgeFunctionUrl}/functions/v1/search`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${anonKey}`,
    },
    body: JSON.stringify({
      query: args.query,
      grade: args.grade,
      subject: args.subject,
      language: args.language,
      match_threshold: args.match_threshold ?? 0.3,
      match_count: args.match_count ?? 10,
    }),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Edge function error ${response.status}: ${text}`);
  }

  const { results } = (await response.json()) as {
    results: Array<{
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
    }>;
  };

  if (!results || results.length === 0) {
    return "No videos found matching your query.";
  }

  const formatted = results
    .map((v, i) => {
      const grade = v.grade !== null ? `Grade ${v.grade}` : "General";
      const sim = (v.similarity * 100).toFixed(1);
      return [
        `${i + 1}. **${v.title}**`,
        `   URL: ${v.url}`,
        `   Channel: ${v.channel} | ${grade} | ${v.subject_gen} | ${v.language_gen}`,
        `   Published: ${v.published} | Similarity: ${sim}%`,
        `   Summary: ${v.summary_gen?.slice(0, 200) ?? "—"}${(v.summary_gen?.length ?? 0) > 200 ? "…" : ""}`,
      ].join("\n");
    })
    .join("\n\n");

  return `Found ${results.length} video(s):\n\n${formatted}`;
}
