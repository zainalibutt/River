import type * as THREE from 'three'

/** The head of whoever is in each chair, for whatever is written over it. */
export const heads = new Map<number, THREE.Object3D>()

/** Says whose head it is; what comes back says that it no longer is. */
export function overHead(place: number, head: THREE.Object3D): () => void {
  heads.set(place, head)
  return () => {
    // Somebody else may have sat down there before this one had quite gone.
    if (heads.get(place) === head) heads.delete(place)
  }
}
