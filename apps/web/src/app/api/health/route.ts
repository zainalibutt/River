export const dynamic = 'force-dynamic'

/**
 * Whether River is up. Asked plainly it is about this process alone, which is
 * what a deploy waits on. With `?deep=1` it also asks the database, and answers
 * 503 when nobody could sit down, which is what something watching the site wants.
 */
export async function GET(request: Request): Promise<Response> {
  if (new URL(request.url).searchParams.get('deep') !== '1') {
    return Response.json({ status: 'healthy' })
  }
  const database = await databaseAnswers()
  return Response.json(
    { status: database ? 'healthy' : 'unhealthy', database },
    { status: database ? 200 : 503, headers: { 'cache-control': 'no-store' } },
  )
}

async function databaseAnswers(): Promise<boolean> {
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return false
  try {
    const response = await fetch(`${url.replace(/\/$/, '')}/rest/v1/players?select=id&limit=1`, {
      headers: { apikey: key, authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(4_000),
      cache: 'no-store',
    })
    return response.ok
  } catch {
    return false
  }
}
