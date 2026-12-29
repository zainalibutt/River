import { type ApiRoute, apiJson } from './api-routes.js'
import type { KeptApart } from './player-blocks.js'

/** Where somebody who only wants a game is sent, and all this route can see of the hub. */
export interface OpenTables {
  openTable(apart?: ReadonlySet<string>): { roomId: string; people: number }
  peoplePlaying(): number
}

/**
 * GET /api/tables/open - a table to sit down at with whoever else wants a game.
 * Somebody who says who they are is not sent to anybody they blocked, or who blocked them.
 *
 * `playing` is how many people are at open tables altogether, for the front page
 * to say. It is a number and never says who.
 */
export function openTableRoute(tables: OpenTables, keptApart?: KeptApart): ApiRoute {
  return {
    prefix: '/api/tables/open',
    async handle(request) {
      const apart = await keptApart?.(request.headers.get('authorization'))
      const { roomId, people } = tables.openTable(apart)
      return apiJson({ roomId, people, playing: tables.peoplePlaying() })
    },
  }
}
