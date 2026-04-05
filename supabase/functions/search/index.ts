import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: CORS_HEADERS })
  }

  if (req.method !== 'POST') {
    return json({ error: 'Method not allowed' }, 405)
  }

  let body: {
    query: string
    grade?: number | null
    subject?: string | null
    grade_null_only?: boolean
    language?: string | null
    mode?: string
  }

  try {
    body = await req.json()
  } catch {
    return json({ error: 'Invalid JSON body' }, 400)
  }

  const { query, grade, subject, grade_null_only = false, language } = body

  if (!query || typeof query !== 'string' || query.trim() === '') {
    return json({ error: 'query is required' }, 400)
  }

  // 1. Get embedding from OpenAI
  const openaiKey = Deno.env.get('OPENAI_API_KEY')
  if (!openaiKey) {
    return json({ error: 'OPENAI_API_KEY not configured' }, 500)
  }

  let embedding: number[]
  try {
    const embRes = await fetch('https://api.openai.com/v1/embeddings', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${openaiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'text-embedding-3-small',
        input: query.trim(),
      }),
    })

    if (!embRes.ok) {
      const err = await embRes.text()
      console.error('OpenAI error:', err)
      return json({ error: 'OpenAI API error', detail: err }, 502)
    }

    const embData = await embRes.json()
    embedding = embData.data[0].embedding
  } catch (e) {
    console.error('OpenAI fetch failed:', e)
    return json({ error: 'Failed to get embedding' }, 502)
  }

  // 2. Query match_videos via Supabase
  const supabase = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
  )

  const { data, error } = await supabase.rpc('match_videos', {
    query_embedding: embedding,
    match_threshold: 0.3,
    match_count: 20,
    grade_filter: grade ?? null,
    subject_filter: subject ?? null,
    grade_null_only: grade_null_only,
    language_filter: language ?? null,
  })

  if (error) {
    console.error('match_videos error:', error)
    return json({ error: 'Database error', detail: error.message }, 500)
  }

  return json({ results: data })
})

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  })
}
