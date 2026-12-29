import { type ApiRoute, apiJson } from './api-routes.js'

/** Where somebody who only wants a game is sent, and all this route can see of the hub. */
export interface OpenTables {
  openTable(): { roomId: string; people: number }
  peoplePlaying(): number
}

/**
 * GET /api/tables/open - a table to sit down at with whoever else wants a game.
 *
 * `playing` is how many people are at open tables altogether, for the front page
 * to say. It is a number and never says who.
 */
export function openTableRoute(tables: OpenTables): ApiRoute {
  return {
    prefix: '/api/tables/open',
    async handle() {
      const { roomId, people } = tables.openTable()
      return apiJson({ roomId, people, playing: tables.peoplePlaying() })
    },
  }
}
