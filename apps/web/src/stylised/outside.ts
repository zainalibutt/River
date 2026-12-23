import * as THREE from 'three'
import { POOLS, WALLS } from './light'

/**
 * The line the train runs on. It eases off twice every few minutes, past a country halt and then
 * a lamplit road, and what stands beside it there is where the light through the windows comes
 * from. All of it is worked out from the time alone.
 */

/** Seconds from one slow stretch to the next, when the first is, and how long it takes either side. */
const EVERY = 84
const FIRST = 30
const EASES = 22
/** How much of its speed the train gives up in the middle of one. */
const GIVES_UP = 0.55
/** Metres a second at full speed, for what stands right beside the line. */
const SPEED = 19
/** Lamp posts: metres apart, how many either side of the middle one, and where their light is. */
export const POSTS = { apart: 14, aside: 3, up: 2.72, out: 3.4 }

const nearest = (t: number) => Math.floor((t - FIRST + EVERY / 2) / EVERY)

/** Seconds' worth of country gone by: the time, less what was lost in slowing down. */
export function travelled(t: number): number {
  const n = nearest(t)
  const u = Math.max(-EASES, Math.min(EASES, t - FIRST - n * EVERY))
  const lost = 0.5 * (u + EASES + (EASES / Math.PI) * Math.sin((Math.PI * u) / EASES))
  return t - GIVES_UP * (n * EASES + lost)
}

/** Metres past the middle of the nearest halt, less than nothing before it; and which kind it is. */
export function haltAt(t: number): { past: number; station: boolean } {
  const n = nearest(t)
  return {
    past: SPEED * (travelled(t) - travelled(FIRST + n * EVERY)),
    station: ((n % 2) + 2) % 2 === 0,
  }
}

/** The lamp now going by: how far along the carriage it is, and how much of its light comes in. */
export function passingAt(t: number): { x: number; bright: number } {
  const { past } = haltAt(t)
  const post = Math.max(-POSTS.aside, Math.min(POSTS.aside, Math.round(past / POSTS.apart)))
  const x = post * POSTS.apart - past
  const near = Math.abs(x) / (POSTS.apart / 2)
  return { x, bright: near < 1 ? Math.cos((Math.PI / 2) * near) ** 2 : 0 }
}

/** The moon in and out of the trees, 0 to 1, slowly. */
export function moonAt(t: number): number {
  const s = travelled(t)
  return 0.62 + 0.2 * Math.sin(s * 0.43) + 0.18 * Math.sin(s * 0.97 + 2)
}

/** What the carriage's own surfaces share: the lamp outside, and how clear the moon is. */
export const OUTSIDE = {
  passing: { value: new THREE.Vector4(0, POSTS.up, -6, 0) },
  moon: { value: 0 },
}

/**
 * Light from outside, in the shape of the windows it comes through: a line from the surface back
 * to the lamp either goes through a pane or it does not. No shadow map, and nothing extra drawn.
 */
export function litThroughGlass(shader: THREE.WebGLProgramParametersWithUniforms) {
  shader.uniforms.passing = OUTSIDE.passing
  shader.uniforms.moonlit = OUTSIDE.moon
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vInside;')
    .replace(
      '#include <project_vertex>',
      '#include <project_vertex>\nvInside = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;',
    )
  shader.fragmentShader = shader.fragmentShader
    .replace(
      '#include <common>',
      /* glsl */ `#include <common>
      varying vec3 vInside;
      uniform vec4 passing;
      uniform float moonlit;
      float throughGlass( vec3 from, float soft, vec3 normal ) {
        float k = ( -1.95 - vInside.z ) / min( -0.01, from.z - vInside.z );
        vec2 at = mix( vInside.xy, from.xy, k );
        float pane = abs( at.x - 2.05 * clamp( floor( at.x / 2.05 + 0.5 ), -1.0, 1.0 ) ) - 0.70;
        float s = soft * ( 0.35 + k );
        float lit = smoothstep( s, -s, pane ) * smoothstep( s, -s, abs( at.y - 1.48 ) - 0.47 );
        lit *= 1.0 - 0.6 * smoothstep( 0.03 + s * 0.4, 0.0, abs( at.y - 1.74 ) );
        vec3 way = normalize( ( viewMatrix * vec4( from - vInside, 0.0 ) ).xyz );
        return lit * smoothstep( 0.05, 0.6, vInside.z + 1.95 ) * sqrt( clamp( dot( normal, way ), 0.0, 1.0 ) );
      }`,
    )
    .replace(
      '#include <emissivemap_fragment>',
      /* glsl */ `#include <emissivemap_fragment>
      if ( passing.w > 0.001 )
        totalEmissiveRadiance += diffuseColor.rgb * vec3( 1.0, 0.62, 0.30 ) * 2.4 * passing.w * throughGlass( passing.xyz, 0.16, normal );
      if ( moonlit > 0.001 )
        totalEmissiveRadiance += diffuseColor.rgb * vec3( 0.36, 0.54, 1.0 ) * moonlit * throughGlass( vInside + vec3( -11.0, 9.0, -24.0 ), 0.2, normal );`,
    )
}

/** The walls, the ceiling and everything fixed to them: the same, and the wall lamps' pools in the dark between. */
export function litInTheRoom(shader: THREE.WebGLProgramParametersWithUniforms) {
  litThroughGlass(shader)
  shader.uniforms.walls = WALLS
  shader.fragmentShader = shader.fragmentShader
    .replace('float throughGlass(', `uniform float walls;\n${POOLS}\nfloat throughGlass(`)
    .replace(
      '#include <aomap_fragment>',
      /* glsl */ `#include <aomap_fragment>
      float dark = gloom( vInside );
      reflectedLight.directDiffuse *= dark;
      reflectedLight.indirectDiffuse *= dark;
      reflectedLight.indirectSpecular *= dark;
      totalEmissiveRadiance += diffuseColor.rgb * pools( vInside, normalize( ( vec4( normal, 0.0 ) * viewMatrix ).xyz ) ) * walls;`,
    )
}
