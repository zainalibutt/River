/**
 * Which way a player likes to see the table: drawn flat, or sat at in the carriage.
 *
 * The front page asks and remembers; the table reads the answer as it opens. The room is still
 * being built, so the question is only put where a developer has switched it on, and everywhere
 * else the answer is always the flat table.
 */
export type TableView = 'two' | 'three'

export const TABLE_VIEW_KEY = 'river:table-view'

export const TABLE_VIEW_CHOICE =
  process.env.NODE_ENV !== 'production' && process.env.NEXT_PUBLIC_RIVER_3D === 'on'

interface ViewStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

export function readTableView(
  storage: Pick<ViewStorage, 'getItem'>,
  offered: boolean = TABLE_VIEW_CHOICE,
): TableView {
  if (!offered) return 'two'
  try {
    return storage.getItem(TABLE_VIEW_KEY) === 'three' ? 'three' : 'two'
  } catch {
    return 'two'
  }
}

export function writeTableView(storage: Pick<ViewStorage, 'setItem'>, view: TableView): void {
  try {
    storage.setItem(TABLE_VIEW_KEY, view)
  } catch {
    // Storage is blocked or full: the choice lasts as long as the page.
  }
}
