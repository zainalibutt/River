import * as THREE from 'three'

/**
 * Gives something that is drawn many times over its colours from the start, all white. One that is given
 * them with its first picture has been made ready without them, and is built again there and then.
 */
export function coloured(mesh: THREE.InstancedMesh | null): void {
  if (mesh === null) return
  const { count } = mesh.instanceMatrix
  mesh.instanceColor ??= new THREE.InstancedBufferAttribute(new Float32Array(count * 3).fill(1), 3)
}
