import type { IncomingMessage, ServerResponse } from 'node:http'

// Calls that read a body or an Authorization header, which serveApiRoutes does
// not: it passes a route the method and the address and nothing else.

const MAX_BODY_BYTES = 8 * 1024

export type Listener = (request: IncomingMessage, response: ServerResponse) => void

export interface JsonCall {
  method: string
  /** The address after the door's prefix, starting with a slash. */
  path: string
  authorization: string | undefined
  /** The JSON sent, or null for none. */
  body: unknown
}

export interface JsonAnswer {
  status: number
  body?: unknown
}

/** Answers every call under `prefix` and hands the rest on to `next` untouched. */
export function jsonDoor(
  prefix: string,
  answer: (call: JsonCall) => Promise<JsonAnswer>,
  next: Listener,
  onError?: (error: unknown) => void,
): Listener {
  return (incoming, outgoing) => {
    const { pathname } = new URL(incoming.url ?? '/', 'http://river.local')
    if (!pathname.startsWith(prefix)) {
      next(incoming, outgoing)
      return
    }
    readBody(incoming)
      .then((body): Promise<JsonAnswer> | JsonAnswer => {
        if (body === TOO_LARGE) return { status: 413, body: { error: 'request body too large' } }
        if (body === UNREADABLE) return { status: 400, body: { error: 'send a JSON body' } }
        return answer({
          method: incoming.method ?? 'GET',
          path: pathname.slice(prefix.length - 1),
          authorization: incoming.headers.authorization,
          body,
        })
      })
      .catch((error: unknown) => {
        onError?.(error)
        return { status: 500, body: { error: 'Something went wrong.' } }
      })
      .then(({ status, body }) => {
        const text = body === undefined ? '' : JSON.stringify(body)
        outgoing.writeHead(status, {
          'cache-control': 'no-store',
          'content-type': 'application/json',
          'content-length': String(Buffer.byteLength(text)),
        })
        outgoing.end(text)
      })
      .catch(() => outgoing.destroy())
  }
}

const TOO_LARGE = Symbol('too large')
const UNREADABLE = Symbol('unreadable')

async function readBody(incoming: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of incoming) {
    const buffer = chunk as Buffer
    size += buffer.length
    if (size > MAX_BODY_BYTES) return TOO_LARGE
    chunks.push(buffer)
  }
  if (size === 0) return null
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown
  } catch {
    return UNREADABLE
  }
}
