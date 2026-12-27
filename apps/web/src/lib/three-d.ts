/**
 * Whether this build offers the 3D table. This is the one place it is decided.
 *
 * A developer turns the table on with NEXT_PUBLIC_RIVER_3D=on, and the carriage with
 * NEXT_PUBLIC_RIVER_3D_ROOM=train. A production build offers only the carriage, and only when
 * NEXT_PUBLIC_RIVER_3D_PUBLIC=on is set as well. All three are fixed when the app is built, which
 * is done only for a variable read by its whole name.
 *
 * A dynamic import of 3D code repeats the check on production beside itself: the bundler drops an
 * import only where it can see the answer, and it is not relied on to look in another file.
 */
export const THREE_D =
  process.env.NEXT_PUBLIC_RIVER_3D === 'on' &&
  (process.env.NODE_ENV !== 'production' ||
    (process.env.NEXT_PUBLIC_RIVER_3D_PUBLIC === 'on' &&
      process.env.NEXT_PUBLIC_RIVER_3D_ROOM === 'train'))

/** The carriage, which has a chair for every seat a table can have. The older room stops at eight. */
export const TRAIN_ROOM = THREE_D && process.env.NEXT_PUBLIC_RIVER_3D_ROOM === 'train'
