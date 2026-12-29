import type { DeskPage, ReportOutcomeKind } from '@river/server'

/** What was done about a report, once it has been. */
export const DONE: Record<ReportOutcomeKind, string> = {
  removed: 'Player removed',
  name: 'Name taken away',
  nothing: 'No action',
}

type Token = () => Promise<string>

async function ask(path: string, token: Token, method = 'GET', body?: object): Promise<Response> {
  return fetch(`/api/desk/${path}`, {
    method,
    cache: 'no-store',
    headers: { authorization: `Bearer ${await token()}`, 'content-type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
}

/** Every report, or null for somebody who may not read them. */
export async function readReports(token: Token): Promise<DeskPage | null> {
  const response = await ask('reports', token)
  if (response.status === 404) return null
  if (!response.ok) throw new Error(`reports answered ${response.status}`)
  return (await response.json()) as DeskPage
}

async function act(path: string, token: Token, body?: object): Promise<void> {
  const response = await ask(path, token, 'POST', body)
  if (response.ok) return
  const said = ((await response.json().catch(() => null)) as { error?: unknown } | null)?.error
  throw new Error(typeof said === 'string' ? said : 'That did not go through. Try again.')
}

export const settleReport = (id: number, outcome: ReportOutcomeKind, token: Token) =>
  act(`reports/${id}`, token, { outcome })

export const letBack = (playerId: string, token: Token) => act(`players/${playerId}/return`, token)
