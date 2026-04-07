import { Pool } from "pg";

export const listFiltersTool = {
  name: "list_filters",
  description:
    "Returns all available filter values for search_videos: subjects, languages, and grades present in the database.",
  inputSchema: {
    type: "object" as const,
    properties: {},
    required: [],
  },
};

export async function listFilters(pool: Pool): Promise<string> {
  const [subjects, languages, grades] = await Promise.all([
    pool.query<{ subject_gen: string }>(
      `SELECT DISTINCT subject_gen FROM video.youtube_video_analysis WHERE subject_gen IS NOT NULL ORDER BY subject_gen`
    ),
    pool.query<{ language_gen: string }>(
      `SELECT DISTINCT language_gen FROM video.youtube_video_analysis WHERE language_gen IS NOT NULL ORDER BY language_gen`
    ),
    pool.query<{ grade: number }>(
      `SELECT DISTINCT grade FROM video.youtube_video_analysis WHERE grade IS NOT NULL ORDER BY grade`
    ),
  ]);

  const subjectList = subjects.rows.map((r) => `"${r.subject_gen}"`).join(", ");
  const languageList = languages.rows
    .map((r) => `"${r.language_gen}"`)
    .join(", ");
  const gradeList = grades.rows.map((r) => r.grade).join(", ");

  return [
    "Available filter values for search_videos:",
    "",
    `**Subjects** (subject parameter):`,
    `  ${subjectList || "none"}`,
    "",
    `**Languages** (language parameter):`,
    `  ${languageList || "none"}`,
    "",
    `**Grades** (grade parameter, integer 1–12):`,
    `  ${gradeList || "none"}`,
    "",
    "Note: language filter uses case-insensitive matching (ILIKE), so 'russian' matches 'Russian'.",
  ].join("\n");
}
