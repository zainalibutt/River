import type { ServerMessage } from '@river/server/wire'
import { describe, expect, it } from 'vitest'
import { type ReportAnswer, reportCopy, sendReport } from './report'
import type { RiverMessageListener, RiverSocketStateListener } from './socket'

function line(report: () => string = () => 'mine') {
  const heard = new Set<RiverMessageListener>()
  const watched = new Set<RiverSocketStateListener>()
  return {
    report,
    subscribe: (listener: RiverMessageListener) => {
      heard.add(listener)
      return () => heard.delete(listener)
    },
    subscribeState: (listener: RiverSocketStateListener) => {
      watched.add(listener)
      return () => watched.delete(listener)
    },
    says: (message: ServerMessage) => {
      for (const listener of [...heard]) listener(message)
    },
    drops: () => {
      for (const listener of [...watched]) listener('closed')
    },
    listening: () => heard.size + watched.size,
  }
}

describe('sending a report', () => {
  it('waits for the answer to its own and then stops listening', async () => {
    const socket = line()
    const answer = sendReport(socket, 'rude', 'abuse', '')
    socket.says({ kind: 'report', requestId: 'another', outcome: { kind: 'recorded' } })
    socket.says({
      kind: 'report',
      requestId: 'mine',
      outcome: { kind: 'refused', reason: 'too-many' },
    })
    expect(await answer).toEqual({ kind: 'refused', reason: 'too-many' })
    expect(socket.listening()).toBe(0)
  })

  it('never takes silence for a yes', async () => {
    expect(await sendReport(line(), 'rude', 'abuse', '', 5)).toEqual({ kind: 'unanswered' })
    const dropped = line()
    const answer = sendReport(dropped, 'rude', 'abuse', '')
    dropped.drops()
    expect(await answer).toEqual({ kind: 'unanswered' })
    const shut = line(() => {
      throw new Error('not open')
    })
    expect(await sendReport(shut, 'rude', 'abuse', '')).toEqual({ kind: 'unsent' })
    expect(await sendReport(null, 'rude', 'abuse', '')).toEqual({ kind: 'unsent' })
  })

  it('says it was recorded only when it was', () => {
    const others: ReportAnswer[] = [
      { kind: 'unsent' },
      { kind: 'unanswered' },
      { kind: 'refused', reason: 'too-many' },
      { kind: 'refused', reason: 'not-here' },
      { kind: 'refused', reason: 'unavailable' },
    ]
    expect(reportCopy({ kind: 'recorded' }, 'Ava')).toContain('Your report was recorded')
    for (const answer of others) {
      expect(reportCopy(answer, 'Ava')).toMatch(/not (be|have been) recorded|Not recorded/)
      expect(reportCopy(answer, 'Ava')).toContain('Ava is muted for you.')
    }
  })
})
