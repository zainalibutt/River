import type { HandAction, Street } from '@river/engine'
import type { HandReview, ReviewedDecision, SharedHand } from '@river/server'

/** Going back over a finished hand with River's solver, and links to one. */

export type HandToken = () => Promise<string>

/** What went wrong, in words that can be shown. */
export class HandCallError extends Error {}

async function call(method: string, path: string, token: HandToken, body?: object) {
  let response: Response
  try {
    response = await fetch(`/api/hands/${path}`, {
      method,
      headers: { authorization: `Bearer ${await token()}`, 'content-type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
  } catch {
    throw new HandCallError('River could not be reached. Try again in a moment.')
  }
  const answer =
    response.status === 204 ? null : ((await response.json().catch(() => null)) as unknown)
  if (response.ok) return answer
  // A hand is saved a moment after it ends, so the newest may not be there yet.
  if (response.status === 404 && method === 'POST') {
    throw new HandCallError('That hand is not in your record yet. Try again in a moment.')
  }
  const said = (answer as { error?: unknown } | null)?.error
  throw new HandCallError(typeof said === 'string' ? said : 'Something went wrong. Try again.')
}

export const askReview = async (handId: string, token: HandToken) =>
  (await call('POST', 'review', token, { handId })) as HandReview

export const makeLink = async (handId: string, token: HandToken) =>
  ((await call('POST', 'share', token, { handId })) as { id: string }).id

export const takeLinkDown = async (id: string, token: HandToken) => {
  await call('DELETE', `share/${id}`, token)
}

export const sharedHandPath = (id: string) => `/h/${id}`

/** The hand behind a link, or null where there is none. */
export async function readSharedHand(
  id: string,
  request: typeof fetch = fetch,
): Promise<SharedHand | null> {
  const response = await request(`/api/hands/shared/${encodeURIComponent(id)}`, {
    cache: 'no-store',
  })
  if (response.status === 404) return null
  if (!response.ok) throw new Error(`shared hand answered ${response.status}`)
  return (await response.json()) as SharedHand
}

type Amount = (chips: number) => string
type Action = HandAction['action']

/** An action by its name, as a thing to do: a first bet is a bet, and one over it a raise. */
export function actionWords(action: Action, decision: ReviewedDecision, amount: Amount): string {
  if (action.kind === 'raiseTo') {
    return `${decision.currentBet === 0 ? 'Bet' : 'Raise to'} ${amount(action.to)}`
  }
  if (action.kind === 'call') return `Call ${amount(decision.toCall)}`
  return { fold: 'Fold', check: 'Check', allIn: 'All in' }[action.kind]
}

export function tookWords(decision: ReviewedDecision, amount: Amount, who = 'You'): string {
  const { took } = decision
  if (took.kind === 'raiseTo') {
    return `${who} ${decision.currentBet === 0 ? 'bet' : 'raised to'} ${amount(took.to)}`
  }
  if (took.kind === 'call') return `${who} called ${amount(decision.toCall)}`
  return `${who} ${{ fold: 'folded', check: 'checked', allIn: 'went all in' }[took.kind]}`
}

const bold = (action: Action) => action.kind === 'raiseTo' || action.kind === 'allIn'

/** How often the solver does the same kind of thing: bets and raises of every size count as one. */
export function sameKindShare(decision: ReviewedDecision): number {
  return (decision.choices ?? [])
    .filter(({ action }) =>
      bold(decision.took) ? bold(action) : action.kind === decision.took.kind,
    )
    .reduce((sum, { share }) => sum + share, 0)
}

/** What was done beside what the solver does. It mixes, so being different is not being wrong. */
export function comparison(decision: ReviewedDecision, who = 'you'): string {
  if (decision.why === 'many') {
    return 'More than two players were still in. The solver only works out two.'
  }
  if (decision.choices === null || decision.choices.length === 0) {
    return 'The solver has no answer for this spot.'
  }
  const share = sameKindShare(decision)
  const did = bold(decision.took)
    ? decision.currentBet === 0
      ? 'bets'
      : 'raises'
    : { fold: 'folds', check: 'checks', call: 'calls' }[
        decision.took.kind as 'fold' | 'check' | 'call'
      ]
  if (share >= 0.95) return `The solver ${did} here too.`
  if (share >= 0.5) return `The solver mostly ${did} here too.`
  if (share >= 0.15) return `The solver ${did} here some of the time.`
  if (share >= 0.02) return `The solver rarely ${did} here.`
  return `The solver does not do what ${who} did here.`
}

export const STREET_IN: Record<Street, string> = {
  preflop: 'Before the flop',
  flop: 'On the flop',
  turn: 'On the turn',
  river: 'On the river',
}

export const percent = (share: number) =>
  share > 0 && share < 0.01 ? 'under 1%' : `${Math.round(share * 100)}%`
