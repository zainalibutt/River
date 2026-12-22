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

/** What a canvas needs to be printed that way. */
export const PRINTED = { toneMapping: THREE.CustomToneMapping, toneMappingExposure: 1.0 }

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
  float deep = skin * ( 1.0 - smoothstep( 0.02, 0.24, pale ) );
  // Round the side of a face, not only square on to the lamp; and a card held up on the side away
  // from it for deep skin, which the film would otherwise print as black.
  float wrap = clamp( ( dot( normal, lamp ) + 0.45 ) / 1.45, 0.0, 1.0 );
  wrap = max( wrap, 0.10 ) + 0.34 * deep * ( 1.0 - wrap );
  float care = mix( 0.77, 0.62, smoothstep( 0.18, 0.42, pale ) ) + 1.75 * deep;
  vec3 key = vec3( 1.0, 0.87, 0.75 ) * wrap * near;
  vec3 lift = diffuseColor.rgb * key * ( skin * care * 1.15 + ( 1.0 - skin ) * 0.42 );
  // Darker skin shows its shape in what shines on it.
  float glance = pow( clamp( dot( normal, normalize( lamp + eye ) ), 0.0, 1.0 ), 14.0 );
  lift += vec3( 1.0, 0.86, 0.72 ) * glance * near * skin * mix( 0.42, 0.05, smoothstep( 0.03, 0.35, pale ) );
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
