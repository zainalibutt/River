import * as THREE from 'three'

/**
 * How the picture is lit and printed. The room is dark, warm at the table and blue at the glass;
 * the faces are not, whoever they belong to.
 */

/** The film the carriage is shot on: soft shoulders, blacks that keep a little night in them, amber lights. */
const PRINT = /* glsl */ `
vec3 CustomToneMapping( vec3 color ) {
  vec3 x = max( color * toneMappingExposure, 0.0 );
  vec3 c = clamp( ( x * ( 2.35 * x + 0.05 ) ) / ( x * ( 2.25 * x + 0.62 ) + 0.13 ), 0.0, 1.0 );
  float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
  c += vec3( 0.0006, 0.0018, 0.0042 ) * ( 1.0 - smoothstep( 0.0, 0.10, l ) );
  c *= mix( vec3( 0.93, 1.0, 1.10 ), vec3( 1.0 ), smoothstep( 0.0, 0.16, l ) );
  c *= mix( vec3( 1.0 ), vec3( 1.02, 1.0, 0.965 ), smoothstep( 0.22, 0.85, l ) );
  return clamp( mix( vec3( l ), c, 1.07 ), 0.0, 1.0 );
}`
const BLANK = 'vec3 CustomToneMapping( vec3 color ) { return color; }'
if (THREE.ShaderChunk.tonemapping_pars_fragment.includes(BLANK))
  THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(
    BLANK,
    PRINT,
  )

/** The name of whatever is only a sheet of light or shade: the lens finds no distance in it. */
export const FLAT = 'flat'

/** What a canvas needs to be printed that way. */
export const PRINTED = { toneMapping: THREE.CustomToneMapping, toneMappingExposure: 1.0 }

/** The lamps on the walls: on the piers of each long side, and where the ends have room for one. */
export const SCONCES: readonly (readonly [number, number, number])[] = [
  [-1.025, 1.52, -1.81],
  [1.025, 1.52, -1.81],
  [-1.025, 1.52, 2.96],
  [1.025, 1.52, 2.96],
  [-3.01, 1.6, -0.95],
  [-3.01, 1.6, 0.75],
  [3.01, 1.6, 1.0],
]
/** How far the wall lamps are up, for the pools they throw. */
export const WALLS = { value: 1 }

const vec = (at: readonly number[]) => `vec3( ${at.map((v) => v.toFixed(3)).join(', ')} )`
/**
 * What the wall lamps do to the wall behind them: each has a shade, so its light goes up and down in
 * two fans and not out into the room, and the panelling between is left dark. Worked out where it
 * falls, for the carriage's own surfaces only; nobody's face depends on it.
 */
export const POOLS = /* glsl */ `
const vec3 SCONCES[ ${SCONCES.length} ] = vec3[ ${SCONCES.length} ]( ${SCONCES.map(vec).join(', ')} );
vec3 pools( vec3 p, vec3 n ) {
  float sum = 0.0;
  for ( int i = 0; i < ${SCONCES.length}; i ++ ) {
    vec3 to = SCONCES[ i ] - p;
    float d2 = dot( to, to );
    vec3 way = to * inversesqrt( d2 );
    float fan = 0.10 + 0.90 * smoothstep( 0.42, 0.86, abs( way.y ) );
    sum += fan * ( 0.22 + 0.78 * clamp( dot( n, way ), 0.0, 1.0 ) ) / ( 0.045 + d2 * ( 1.0 + 1.6 * d2 ) );
  }
  return vec3( 1.0, 0.50, 0.19 ) * sum;
}
// The room's own light, where the lamp over the table does not reach: least in the corners and by the floor.
float gloom( vec3 p ) {
  float along = 1.0 - 0.45 * smoothstep( 1.7, 3.15, abs( p.x ) );
  return along * mix( 0.42, 1.0, smoothstep( 0.1, 1.5, p.y ) ) * mix( 1.0, 0.55, smoothstep( 1.95, 2.7, p.y ) );
}`

/**
 * The shape the lamp throws: a long pool, as long as the lamp is, brightest over the board, still good at
 * the chips, and gone soft and amber by the time it reaches the people. Their faces have their own lamp.
 */
export function poolTexture(): THREE.DataTexture {
  const SIZE = 128
  const bytes = new Uint8Array(SIZE * SIZE * 4)
  const ease = (k: number) => {
    const c = Math.min(1, Math.max(0, k))
    return c * c * (3 - 2 * c)
  }
  for (let j = 0; j < SIZE; j++)
    for (let i = 0; i < SIZE; i++) {
      const [x, y] = [((i + 0.5) / SIZE) * 2 - 1, ((j + 0.5) / SIZE) * 2 - 1]
      // One is the edge of the felt.
      const r = Math.hypot(x / 0.41, y / 0.3)
      const core = 1 - 0.34 * ease((r - 0.15) / 0.95)
      const edge = 1 - ease((r - 0.95) / 1.15)
      const lit = core * (0.1 + 0.9 * edge)
      const warm = ease((r - 0.3) / 1.1)
      bytes.set(
        [lit, lit * (1 - 0.1 * warm), lit * (1 - 0.26 * warm), 1].map((k) => Math.round(k * 255)),
        (j * SIZE + i) * 4,
      )
    }
  const texture = new THREE.DataTexture(bytes, SIZE, SIZE)
  texture.minFilter = THREE.LinearFilter
  texture.magFilter = THREE.LinearFilter
  texture.needsUpdate = true
  return texture
}

/** How far the light on the faces is up, for a moment when the room goes down. */
export const FACE = { value: 1 }
/** Where that light hangs, in whichever room is being drawn. */
export const LAMP = { value: new THREE.Vector3(0, 1.42, 0) }

/**
 * The light a camera crew would put on a face, in the cast's own material: a big soft lamp over
 * the table that throws no shadow, an edge of light from behind to lift a dark jacket off a dark
 * wall, and more of both on darker skin, which gives back less. The same exposure for everybody
 * leaves some people as a pair of eyes, so nobody gets the same exposure: they get the same care.
 */
export const FACE_LIGHT = /* glsl */ `
{
  vec3 at = -vViewPosition;
  vec3 lamp = ( viewMatrix * vec4( faceLamp, 1.0 ) ).xyz - at;
  float away = length( lamp );
  lamp /= away;
  vec3 eye = normalize( vViewPosition );
  float near = 1.0 / ( 1.0 + 0.55 * away * away );
  float skin = ( 1.0 - smoothstep( 0.015, 0.03, abs( vFinish.x - 0.62 ) ) ) * ( 1.0 - vFinish.y );
  float pale = dot( diffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) );
  float deep = skin * ( 1.0 - smoothstep( 0.03, 0.20, pale ) );
  // Brown skin between the two loses most when a room goes down, and is given it back here.
  float brown = skin * ( 1.0 - smoothstep( 0.24, 0.64, pale ) );
  // Round the side of a face, not only square on to the lamp; and a card held up on the side away
  // from it for deep skin, which the film would otherwise print as black.
  float wrap = clamp( ( dot( normal, lamp ) + 0.45 ) / 1.45, 0.0, 1.0 );
  wrap = max( wrap, 0.10 ) + max( 0.50 * deep, 0.32 * brown ) * ( 1.0 - wrap );
  float care = mix( 0.77, 0.62, smoothstep( 0.18, 0.42, pale ) ) + 4.0 * deep + 0.40 * brown;
  vec3 key = vec3( 1.0, 0.87, 0.75 ) * wrap * near;
  vec3 lift = diffuseColor.rgb * key * ( skin * care * 1.15 + ( 1.0 - skin ) * 0.42 );
  // Darker skin shows its shape in what shines on it.
  float glance = pow( clamp( dot( normal, normalize( lamp + eye ) ), 0.0, 1.0 ), 14.0 );
  lift += vec3( 1.0, 0.86, 0.72 ) * glance * near * skin * mix( 0.62, 0.05, smoothstep( 0.03, 0.35, pale ) );
  // The edge: blue from the glass on the far side, amber from the lamp for whoever has it behind them.
  float edge = pow( 1.0 - clamp( dot( normal, eye ), 0.0, 1.0 ), 2.6 );
  vec3 glass = normalize( ( viewMatrix * vec4( -0.35, 0.55, -1.0, 0.0 ) ).xyz );
  float cool = clamp( dot( normal, glass ) * 0.8 + 0.2, 0.0, 1.0 );
  float warm = clamp( dot( normal, lamp ) * 0.8 + 0.2, 0.0, 1.0 ) * clamp( -dot( lamp, eye ) + 0.25, 0.0, 1.0 );
  lift += edge * ( vec3( 0.34, 0.52, 0.95 ) * cool * 0.34 + vec3( 1.0, 0.66, 0.34 ) * warm * near * 1.5 );
  // And the wall lamps behind and above whoever is being looked at: a thread of amber along the hair and
  // the shoulders, wherever they sit. Less of it on skin, which has the big lamp.
  vec3 wall = normalize( vec3( 0.5, 0.0, -0.45 ) + ( viewMatrix * vec4( 0.0, 0.8, 0.0, 0.0 ) ).xyz );
  float thread = pow( 1.0 - clamp( dot( normal, eye ), 0.0, 1.0 ), 4.4 ) * smoothstep( 0.05, 0.75, dot( normal, wall ) );
  lift += vec3( 1.0, 0.60, 0.27 ) * thread * mix( 0.42, 0.22, skin );
  totalEmissiveRadiance += lift * faceLight;
}`
