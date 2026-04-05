-- Function: match_videos
-- Performs semantic similarity search over youtube_video_analysis using pgvector.
-- grade_null_only=true selects videos where grade IS NULL ("Общее").

CREATE OR REPLACE FUNCTION match_videos(
  query_embedding  vector(1536),
  match_threshold  float    DEFAULT 0.3,
  match_count      int      DEFAULT 10,
  grade_filter     int      DEFAULT NULL,
  subject_filter   text     DEFAULT NULL,
  grade_null_only  boolean  DEFAULT false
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
    -- grade filter: null = no filter, specific int = exact match
    AND (grade_filter IS NULL OR yva.grade = grade_filter)
    -- grade_null_only: when true, restrict to videos with no grade ("Общее")
    AND (NOT grade_null_only OR yva.grade IS NULL)
    -- subject filter: null = no filter
    AND (subject_filter IS NULL OR yva.subject_gen = subject_filter)
  ORDER BY yva.embedding <=> query_embedding
  LIMIT match_count;
$$;
