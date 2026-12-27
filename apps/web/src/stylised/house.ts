/**
 * The two players of the house, Nyx and Midas, as they look and in nothing else.
 *
 * They are drawn as everybody is, in as many calls, but what they are made of is theirs alone: beaten
 * gold, cut stones, and thread that catches the light. It is all worked out where it falls, in the one
 * material, so a room without them in it never pays for it.
 */

import type * as THREE from 'three'
import { HOUSE_IDS, type StylisedId } from './cast'
import { FACE_LIGHT } from './light'

export type HouseId = (typeof HOUSE_IDS)[number]

/** Whose seat it is, by the name the table gives a player of the house, which nobody else can be given. */
const PLAYERS: Readonly<Record<string, HouseId>> = { 'bot:nell': 'nyx', 'bot:midas': 'midas' }
export const houseOf = (playerId: string | null | undefined): HouseId | null =>
  (playerId == null ? undefined : PLAYERS[playerId]) ?? null
export const isHouse = (id: string): id is HouseId => (HOUSE_IDS as readonly string[]).includes(id)

/** One room in this many has her in the thread that drifts through every colour. */
const RARE = 9
/** Whether a room is one of those. It is the room's own, so everybody in it sees the same, and goes by nothing else. */
export function rareIn(room: string): boolean {
  let seed = 2166136261
  for (let i = 0; i < room.length; i++) seed = Math.imul(seed ^ room.charCodeAt(i), 16777619)
  seed = Math.imul(seed ^ (seed >>> 15), 2246822519)
  return room !== '' && ((seed ^ (seed >>> 13)) >>> 0) % RARE === 0
}

const TIME = { value: 0 }
const DRIFT = { value: 0 }
/** The moment the thread is drawn at. */
export function shimmer(now: number): void {
  TIME.value = now
}
/** Which thread she has on. */
export function spin(rare: boolean): void {
  DRIFT.value = rare ? 1 : 0
}

/** What counts as skin for the lamp on the faces: hers is porcelain, and is lit as a face all the same. */
const SKIN = 'abs( vFinish.x - 0.62 )'
const LIFT = 'totalEmissiveRadiance += lift * faceLight;'
export const HOUSE_LIGHT = FACE_LIGHT.replace(
  SKIN,
  'min( abs( vFinish.x - 0.62 ), abs( vFinish.x - 0.36 ) )',
).replace(
  LIFT,
  // Gold gives back nothing that is not gold, and a face of it is worked to be looked at.
  `float metal = step( 0.9, vFinish.y );
  float open = 0.5 + 0.5 * dot( normal, ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz );
  lift = mix( lift, diffuseColor.rgb * ( lift * 1.1 + key * ( 0.10 + 0.42 * open * open ) ), metal );
  ${LIFT}`,
)

/** Dents a hammer has left: which way each place in them slopes, in a space where they are about one across. */
const HAMMER = /* glsl */ `
vec3 dent( vec3 p ) {
  vec3 cell = floor( p - 0.5 );
  vec4 sum = vec4( 0.0 );
  for ( int i = 0; i < 8; i ++ ) {
    vec3 at = cell + vec3( float( i & 1 ), float( ( i >> 1 ) & 1 ), float( i >> 2 ) );
    vec3 luck = fract( sin( vec3( dot( at, vec3( 127.1, 311.7, 74.7 ) ), dot( at, vec3( 269.5, 183.3, 246.1 ) ), dot( at, vec3( 113.5, 271.9, 124.6 ) ) ) ) * 43758.5453 );
    vec3 to = at + 0.5 + 0.55 * ( luck - 0.5 ) - p;
    // The nearest of them has most of the say and not all of it, so that one runs softly into the next.
    sum += vec4( to, 1.0 ) * exp( -13.0 * dot( to, to ) );
  }
  return - 2.0 * sum.xyz / max( sum.w, 1e-6 );
}`

/** Leans a surface by the dents in it, and lets them go where they are too small to be drawn. */
const BEATEN = /* glsl */ `
{
  float gold = step( 0.9, vFinish.y );
  float struck = gold * ( 1.0 - smoothstep( 0.02, 0.05, abs( vFinish.x - 0.30 ) ) );
  if ( struck > 0.0 ) {
    vec3 p = vRest * 74.0;
    float far = max( length( dFdx( p ) ), length( dFdy( p ) ) );
    vec3 slope = dent( p ) * 0.00125 * ( 1.0 - smoothstep( 0.35, 1.1, far ) );
    vec3 sx = dFdx( - vViewPosition ), sy = dFdy( - vViewPosition );
    vec3 r1 = cross( sy, normal ), r2 = cross( normal, sx );
    float det = dot( sx, r1 );
    vec3 lean = sign( det ) * ( dot( slope, dFdx( p ) ) * r1 + dot( slope, dFdy( p ) ) * r2 );
    normal = normalize( abs( det ) * normal - lean );
  }
}`

/** Her black takes the lamp without going brown under it: what little shines on it is the colour of the night. */
const BLACK = /* glsl */ `
{
  float suit = ( 1.0 - smoothstep( 0.02, 0.04, abs( vFinish.x - 0.54 ) ) ) * ( 1.0 - vFinish.y );
  float plate = ( 1.0 - smoothstep( 0.01, 0.02, abs( vFinish.x - 0.40 ) ) ) * ( 1.0 - vFinish.y );
  vec3 night = suit * vec3( 0.012, 0.014, 0.024 ) + plate * vec3( 0.016, 0.018, 0.032 ) + ( 1.0 - suit - plate ) * material.specularColor;
  material.specularColor = night;
  material.specularF90 = mix( 1.0, 0.16, min( 1.0, suit + plate ) );
  material.specularColorBlended = mix( night, material.specularColorBlended, step( 0.9, vFinish.y ) );
}`

const SHINE = /* glsl */ `
{
  vec3 eye = normalize( vViewPosition );
  vec3 lamp = normalize( ( viewMatrix * vec4( faceLamp + vec3( 0.0, 0.5, 0.0 ), 1.0 ) ).xyz + vViewPosition );
  float glance = clamp( dot( normal, normalize( lamp + eye ) ), 0.0, 1.0 );
  float thread = step( 0.3, vFinish.y ) * step( vFinish.y, 0.7 );
  float stone = ( 1.0 - step( 0.14, vFinish.x ) ) * ( 1.0 - step( 0.3, vFinish.y ) );
  if ( thread > 0.0 ) {
    // Silk, not neon: a low glow of its own, more where the lamp runs along it, and a slow gleam going down it.
    vec3 silk = diffuseColor.rgb;
    float along = vRest.y * 1.7 + abs( vRest.x ) * 1.1 + vRest.z * 0.6;
    vec3 wheel = 0.5 + 0.5 * cos( 6.28318 * ( along * 0.55 - threadTime * 0.028 + vec3( 0.0, 0.67, 0.33 ) ) );
    silk = mix( silk, mix( vec3( 0.42 ), wheel * wheel, 0.86 ), threadDrift );
    float gleam = pow( 0.5 + 0.5 * sin( along * 5.5 + threadTime * 0.55 ), 10.0 );
    totalEmissiveRadiance += silk * ( 0.30 + 0.85 * pow( glance, 9.0 ) + 0.40 * gleam ) * mix( 0.8, 1.0, faceLight );
    diffuseColor.rgb = silk * 0.45;
  }
  if ( stone > 0.0 ) {
    // A cut stone gives back light from inside it, a facet at a time.
    float deep = pow( clamp( dot( reflect( -eye, normal ), lamp ), 0.0, 1.0 ), 3.0 );
    float fire = pow( glance, 40.0 );
    totalEmissiveRadiance += ( diffuseColor.rgb * ( 0.10 + 1.5 * deep ) + vec3( 1.0, 0.92, 0.85 ) * fire * 0.7 ) * faceLight;
  }
}`

let made: THREE.MeshStandardMaterial | null = null
/** What the two of them are made of: the cast's own material, with their metals, stones and thread added. */
export function houseSurface(cast: () => THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  if (made !== null) return made
  const material = cast()
  const { onBeforeCompile } = material
  material.onBeforeCompile = (shader, renderer) => {
    onBeforeCompile.call(material, shader, renderer)
    shader.uniforms.threadTime = TIME
    shader.uniforms.threadDrift = DRIFT
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRest;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position;')
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\nvarying vec3 vRest;\nuniform float threadTime;\nuniform float threadDrift;\n${HAMMER}`,
      )
      .replace(
        '#include <lights_physical_fragment>',
        `#include <lights_physical_fragment>\n${BLACK}`,
      )
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${BEATEN}`)
      .replace(FACE_LIGHT, `${HOUSE_LIGHT}\n${SHINE}`)
      .replace(
        'float metalnessFactor = vFinish.y;',
        'float metalnessFactor = step( 0.7, vFinish.y );',
      )
  }
  material.customProgramCacheKey = () => 'river-house'
  made = material
  return material
}

/**
 * Who comes in when somebody new takes a chair that somebody else has left. Everybody at the table has a
 * body of their own, and whoever has just gone does not walk straight back in under another name.
 */
export function newcomer(
  company: readonly StylisedId[],
  here: readonly StylisedId[],
  gone: StylisedId | undefined,
  turn: number,
): StylisedId | null {
  const free = company.filter((id) => id !== gone && !here.includes(id))
  return free[turn % Math.max(1, free.length)] ?? null
}
