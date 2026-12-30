/** Small solid things with a colour to every corner of them, so that a whole table of them is one draw. */

import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

export function painter() {
  const all: THREE.BufferGeometry[] = []
  return {
    /** Adds a shape in a colour; `glow` is how much of that it gives off by itself. */
    put(geometry: THREE.BufferGeometry, colour: string, glow = 0) {
      const flat = geometry.index ? geometry.toNonIndexed() : geometry
      flat.deleteAttribute('uv')
      const c = new THREE.Color(colour)
      const count = flat.getAttribute('position').count
      const [colours, lit] = [new Float32Array(count * 3), new Float32Array(count)]
      for (let i = 0; i < count; i++) colours.set([c.r, c.g, c.b], i * 3)
      lit.fill(glow)
      flat.setAttribute('color', new THREE.BufferAttribute(colours, 3))
      flat.setAttribute('glow', new THREE.BufferAttribute(lit, 1))
      all.push(flat)
    },
    done: () => mergeGeometries(all),
  }
}

export const inTheirLight = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, side: THREE.DoubleSide }) // biome-ignore format: one thing
inTheirLight.onBeforeCompile = (shader) => {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nattribute float glow; varying float vGlow;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = glow;')
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying float vGlow;')
    .replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * vGlow;',
    )
}
inTheirLight.customProgramCacheKey = () => 'patience'
