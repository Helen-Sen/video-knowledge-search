-- Create video schema and move youtube_video_analysis from public.
-- match_videos stays in public so supabase.rpc('match_videos') continues to work.

CREATE SCHEMA IF NOT EXISTS video;

-- Move table
ALTER TABLE public.youtube_video_analysis SET SCHEMA video;

-- Grant access to PostgREST roles
GRANT USAGE ON SCHEMA video TO anon, authenticated, service_role;
GRANT ALL ON video.youtube_video_analysis TO anon, authenticated, service_role;

-- Update match_videos in public to reference video.youtube_video_analysis
CREATE OR REPLACE FUNCTION public.match_videos(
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
  FROM video.youtube_video_analysis yva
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
