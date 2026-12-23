import type * as THREE from 'three'

/** The longest anything is kept waiting for: drawn half ready it is only slow, and never drawn it is broken. */
const LONGEST = 20000

/**
 * Waits until everything that has been asked for can be drawn. It asks after the programs there
 * are now and not the ones there were, since something may be put away while the rest is being waited for.
 */
export async function ready(gl: THREE.WebGLRenderer): Promise<void> {
  const from = performance.now()
  const waiting = () =>
    (gl.info.programs ?? []).some(
      (program) => !(program as unknown as { isReady: () => boolean }).isReady(),
    )
  while (waiting() && performance.now() - from < LONGEST)
    await new Promise((resolve) => setTimeout(resolve, 12))
}
