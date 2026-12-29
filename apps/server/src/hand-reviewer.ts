import { Worker } from 'node:worker_threads'
import type { Card, HandRecord } from '@river/engine'
import type { HandReview } from './hand-review.js'

/** Works a finished hand out, or gives null where it could not. */
export interface HandReviewer {
  review(
    record: HandRecord,
    playerId: string,
    ownHole: readonly Card[],
  ): Promise<HandReview | null | 'busy'>
  close(): Promise<void>
}

/** Hands waiting beyond this are turned away, and asked for again by whoever still wants them. */
const MOST_WAITING = 12
const HAND_MS = 60_000
/** With nothing asked for this long the thread and its models are given back. */
const IDLE_MS = 120_000

/**
 * Reviews on one worker thread, one hand at a time, in the order they were
 * asked for. The thread starts with the first and goes when nobody wants one,
 * so a server where nobody asks pays nothing for it.
 */
export function workerHandReviewer(
  options: {
    readonly execArgv?: string[]
    /** The longest one decision may take, where the usual limit is too short to finish in. */
    readonly decisionMostMs?: number
  } = {},
): HandReviewer {
  let worker: Worker | null = null
  let idle: ReturnType<typeof setTimeout> | null = null
  let next = 0
  let waiting = 0
  let last: Promise<unknown> = Promise.resolve()

  const stop = async () => {
    const running = worker
    worker = null
    await running?.terminate()
  }
  const start = (): Worker => {
    const source = import.meta.url.endsWith('.ts')
      ? './hand-review-worker.ts'
      : './hand-review-worker.js'
    const created = new Worker(new URL(source, import.meta.url), {
      ...(options.execArgv === undefined ? {} : { execArgv: options.execArgv }),
      workerData: { decisionMostMs: options.decisionMostMs },
      resourceLimits: { maxOldGenerationSizeMb: 512 },
    })
    created.unref()
    created.on('error', () => {
      if (worker === created) worker = null
    })
    return created
  }
  const work = (record: HandRecord, playerId: string, ownHole: readonly Card[]) =>
    new Promise<HandReview | null>((resolve) => {
      worker ??= start()
      const running = worker
      const id = next
      next += 1
      const done = (review: HandReview | null) => {
        clearTimeout(timer)
        running.off('message', heard)
        running.off('exit', gone)
        resolve(review)
      }
      const heard = (message: { id: number; review: HandReview | null }) => {
        if (message.id === id) done(message.review)
      }
      const gone = () => {
        if (worker === running) worker = null
        done(null)
      }
      const timer = setTimeout(() => {
        // Whatever it is doing it is still doing, and the next hand should not wait for it.
        void stop()
        done(null)
      }, HAND_MS)
      running.on('message', heard)
      running.on('exit', gone)
      running.postMessage({ id, record, playerId, ownHole })
    })

  return {
    async review(record, playerId, ownHole) {
      if (waiting >= MOST_WAITING) return 'busy'
      waiting += 1
      if (idle !== null) clearTimeout(idle)
      const mine = last.then(() => work(record, playerId, ownHole))
      last = mine
      try {
        return await mine
      } finally {
        waiting -= 1
        if (waiting === 0) {
          idle = setTimeout(() => void stop(), IDLE_MS)
          idle.unref()
        }
      }
    },
    async close() {
      if (idle !== null) clearTimeout(idle)
      await stop()
    },
  }
}
