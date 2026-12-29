import { parentPort } from 'node:worker_threads'
import type { BotPolicy, Card, HandRecord } from '@river/engine'
import { pokerGuardPolicy } from './bot-poker-guard.js'
import { releasePolicyHand } from './bot-policy-hand.js'
import { tablePreflopPolicy } from './bot-preflop-tables.js'
import { RIVER_CANDIDATE_TUNING, riverSolverPolicy } from './bot-river-policy.js'
import { setSolveDeadline } from './bot-river-solver.js'
import { V9GP_POLICY_OPTIONS, type V9gNetworks, v9gPolicy } from './bot-v9g-policy.js'
import { reviewHand } from './hand-review.js'

// One thread, and no more under it: a review can wait, and a hand being played cannot.
process.env.RIVER_VALUE_THREADS = '1'
/** The most one decision may take. The solver gives the answer it has when it runs out. */
const DECISION_MS = 6_000

// With the models on this server every street of a two-player hand is worked out. Without
// them it is the hands before the flop, from tables, and the river, which needs no model.
let networks: V9gNetworks | undefined
let plain: BotPolicy | undefined
try {
  networks = v9gPolicy(V9GP_POLICY_OPTIONS.v9gp).networks
} catch {
  networks = undefined
}

function solver(): BotPolicy {
  // A fresh one for each hand, so nothing it kept from the last can be mistaken for this one.
  if (networks !== undefined) return v9gPolicy(V9GP_POLICY_OPTIONS.v9gp, networks).policy
  plain ??= tablePreflopPolicy(
    riverSolverPolicy(pokerGuardPolicy, 'river-solver', 1, RIVER_CANDIDATE_TUNING).policy,
  ).policy
  return plain
}

parentPort?.on(
  'message',
  (asked: { id: number; record: HandRecord; playerId: string; ownHole: readonly Card[] }) => {
    let review = null
    try {
      const policy = solver()
      review = reviewHand(asked.record, asked.playerId, asked.ownHole, policy, () => {
        const at = performance.now() + DECISION_MS
        setSolveDeadline(at, 0.5, at)
      })
      releasePolicyHand(policy, 'review', asked.record.handNumber)
    } catch {
      review = null
    }
    setSolveDeadline(undefined)
    parentPort?.postMessage({ id: asked.id, review })
  },
)
