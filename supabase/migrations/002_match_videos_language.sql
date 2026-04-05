-- Add language_filter parameter to match_videos.
-- language_gen values in the table are inconsistent (Russian, Ukrainian, ukrainian, etc.)
-- so we match case-insensitively via ILIKE.

CREATE OR REPLACE FUNCTION match_videos(
  query_embedding  vector(1536),
  match_threshold  float    DEFAULT 0.3,
  match_count      int      DEFAULT 10,
  grade_filter     int      DEFAULT NULL,
  subject_filter   text     DEFAULT NULL,
  grade_null_only  boolean  DEFAULT false,
  language_filter  text     DEFAULT NULL
)
RETURNS TABLE (
  id           uuid,
  title        text,
  url          text,
  summary_gen  text,
  grade        smallint,
  subject_gen  text,
  language_gen text,
  channel      text,
  published    date,
  similarity   float
)
LANGUAGE sql STABLE
AS $$
  SELECT
    yva.id,
    yva.title,
    yva.url,
    yva.summary_gen,
    yva.grade,
    yva.subject_gen,
    yva.language_gen,
    yva.channel,
    yva.published,
    1 - (yva.embedding <=> query_embedding) AS similarity
  FROM youtube_video_analysis yva
  WHERE
    yva.embedding IS NOT NULL
    AND 1 - (yva.embedding <=> query_embedding) > match_threshold
    AND (grade_filter IS NULL OR yva.grade = grade_filter)
    AND (NOT grade_null_only OR yva.grade IS NULL)
    AND (subject_filter IS NULL OR yva.subject_gen = subject_filter)
    AND (language_filter IS NULL OR yva.language_gen ILIKE language_filter)
  ORDER BY yva.embedding <=> query_embedding
  LIMIT match_count;
$$;
