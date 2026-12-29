'use client'

import { useGLTF } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { type RefObject, useContext, useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { copyBody } from './body-copy'
import { type Drink, STYLISED_CAST, type StylisedId } from './cast'
import type { Walk } from './coming'
import { useFade } from './coming-fade'
import { movingAt, planted, walkBody, walkPose } from './coming-walk'
import { drape, HEM, onHips, plumb } from './drape'
import { makeCoin, perform } from './emote-body'
import { AtTable } from './emote-fan'
import { actOf, type Doing } from './emotes'
import { entranceLooks } from './entrance'
import { overHead } from './heads'
import { hold, holding, LIES } from './held'
import { partFingers } from './held-hand'
import { houseSurface, isHouse, shimmer } from './house'
import { overLap, rising } from './lap'
import { FACE, FACE_LIGHT, LAMP } from './light'
import { type Beat, dry, type Look, type Manner, type Pose, poseAt, type Stand } from './motion'
import {
  CIGAR,
  laidIn,
  makeCigar,
  makeDish,
  makeDrink,
  makeHolder,
  SAUCER,
  SHARED,
  settle,
} from './props'
import { applyPose, brace, createRig, FELT, type Push, palmOf, RAIL } from './rig'
import { dress, GOWNS, inFile, shown, type Wardrobe } from './wardrobe'

/** The numbers on a body that can be dressed. */
const DRESSED = 'uv1'

export interface Clock {
  /** Seconds into the performance. */
  now: number
  hush?: number
}

/**
 * One material for everybody. Colour is on the vertices, and the second pair of vertex
 * numbers is roughness and metalness, so skin, cloth, hair, gold and a wet eye are one draw.
 */
function castMaterial(): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 1,
    metalness: 1,
  })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.faceLight = FACE
    shader.uniforms.faceLamp = LAMP
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute vec2 finish;\nvarying vec2 vFinish;',
      )
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFinish = finish;')
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec2 vFinish;\nuniform float faceLight;\nuniform vec3 faceLamp;',
      )
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${FACE_LIGHT}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vFinish.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vFinish.y;')
  }
  material.customProgramCacheKey = () => 'river-cast'
  return material
}

/**
 * Which way each point of an eye faces as part of a ball. The iris is modelled flat, and would otherwise
 * catch the lamp all at once or not at all.
 */
function roundEyes(mesh: THREE.SkinnedMesh) {
  if (mesh.geometry.getAttribute('orb') !== undefined) return
  const { bones, boneInverses } = mesh.skeleton
  const middles = bones.flatMap((bone, i) => {
    const inverse = boneInverses[i]
    if (!/^eye_[lr]$/.test(bone.name) || inverse === undefined) return []
    const rest = inverse.clone().invert().premultiply(mesh.bindMatrixInverse)
    return [new THREE.Vector3().setFromMatrixPosition(rest)]
  })
  const at = mesh.geometry.getAttribute('position')
  const orb = new Float32Array(at.count * 3)
  const point = new THREE.Vector3()
  for (let i = 0; i < at.count; i++) {
    point.fromBufferAttribute(at, i)
    const middle = middles.reduce<THREE.Vector3 | null>(
      (best, one) =>
        best === null || one.distanceToSquared(point) < best.distanceToSquared(point) ? one : best,
      null,
    )
    if (middle !== null) point.sub(middle)
    point.normalize().toArray(orb, i * 3)
  }
  mesh.geometry.setAttribute('orb', new THREE.BufferAttribute(orb, 3))
}

/** Eyes take no shadow from the lids and brow round them, and give back a little light of their own: a set-in eye is otherwise a dark one. */
function eyeMaterial(): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.32,
    metalness: 0,
  })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.faceLight = FACE
    shader.uniforms.faceLamp = LAMP
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 orb;\nvarying vec3 vOrb;')
      .replace(
        '#include <skinnormal_vertex>',
        `#include <skinnormal_vertex>
        vec3 ball = orb;
        #ifdef USE_SKINNING
          ball = ( skinMatrix * vec4( ball, 0.0 ) ).xyz;
        #endif
        vOrb = normalMatrix * ball;`,
      )
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      '#include <common>\nvarying vec3 vOrb;\nuniform float faceLight;\nuniform vec3 faceLamp;',
    )
    // The white of an eye is not white: warmer and quieter than a shirt, or it is all anybody sees.
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      float white = smoothstep(0.35, 0.7, min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b)));
      diffuseColor.rgb *= mix(vec3(1.0), vec3(0.8, 0.745, 0.68), white);
      vec3 up = ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz;
      vec3 look = normalize( vViewPosition );
      vec3 ball = normalize( vOrb );
      float high = dot( ball, up );
      // The lid and its lashes keep the lamp off the top of the eye, softly.
      diffuseColor.rgb *= 1.0 - 0.45 * smoothstep( 0.08, 0.5, high );
      totalEmissiveRadiance += diffuseColor.rgb * 0.24;
      // The lamp itself, where it would be seen in a wet ball: it stays with the lamp when the eye turns.
      vec3 lamp = normalize( ( viewMatrix * vec4( faceLamp, 1.0 ) ).xyz + vViewPosition );
      float seen = dot( ball, normalize( lamp + look ) );
      float glint = smoothstep( 0.988, 0.993, seen ) + 0.025 * smoothstep( 0.90, 0.99, seen );
      // And the wet line along the lower lid.
      float wet = smoothstep( -0.16, -0.36, high ) * ( 0.35 + 0.65 * smoothstep( 0.5, 0.95, seen ) );
      totalEmissiveRadiance += ( vec3( 1.0, 0.9, 0.76 ) * glint * 0.95 + vec3( 0.9, 0.8, 0.72 ) * wet * 0.16 ) * faceLight;`,
    )
  }
  material.customProgramCacheKey = () => 'river-eyes'
  return material
}

let eyes: THREE.MeshStandardMaterial | null = null
let shared: THREE.MeshStandardMaterial | null = null
export const castSurface = () => {
  shared ??= castMaterial()
  return shared
}

const glass = new THREE.MeshPhysicalMaterial({
  color: '#dfeef0',
  transparent: true,
  opacity: 0.1,
  roughness: 0.05,
  metalness: 0,
  depthWrite: false,
})

export interface CharacterProps {
  id: StylisedId
  position: readonly [number, number, number]
  facing: number
  clock: RefObject<Clock>
  beats: readonly Beat[]
  looks: readonly Look[]
  doing?: readonly Doing[]
  /** When they are on their feet. */
  stands?: readonly Stand[]
  onPose?: (pose: Pose) => void
  /** How they move, if not as the person they are drawn as. */
  manner?: Manner | undefined
  /** What never leaves their right hand, for somebody with no table to put it on. */
  carries?: Drink | undefined
  /** Where their drink stands, in their own frame; null for nothing to drink. */
  drinkAt?: { x: number; z: number } | null
  /** Something of theirs to smoke when they like, and never of their own accord. */
  cigar?: boolean | undefined
  /** Where the right hand holds things, filled each frame for the chips to follow. */
  hand?: Grip | undefined
  /** What the viewer has dressed them in, for a body that can be. */
  worn?: Wardrobe | undefined
  /** Somebody always on their feet, whose clothes hang as they would standing. */
  upright?: boolean | undefined
  /** The chips the hands are pushing at a moment, if any. */
  push?: ((t: number) => Push | null) | undefined
  /** Everybody's comings and goings, and which of the places is theirs. */
  walks?: readonly Walk[] | undefined
  seat?: number | undefined
  /** Brought softly into view, for a viewer who has asked for less movement. */
  fades?: boolean | undefined
  /** Whether they have given up their seat, and are to be faded out of it. */
  leaving?: boolean | undefined
}

/**
 * The hand a player acts with, as the chips see it: where the palm is, and how tall a pile it has to
 * keep clear beneath it. The chips write the height; the arm lifts to clear it. It is the right hand,
 * unless that has a glass or a cigar in it.
 */
export interface Grip {
  at: THREE.Vector3
  under: number
  /** Between the thumb and the first finger, where a card is held. */
  pinch: THREE.Vector3
  /** For whoever deals: the left palm, and how far a deck is in it. */
  left?: THREE.Vector3
  holds?: number
}

const SEATED: readonly Stand[] = []

export function Character({
  id,
  position,
  facing,
  clock,
  beats,
  looks,
  doing: requested,
  stands = SEATED,
  onPose,
  hand,
  push,
  worn,
  upright = false,
  manner: own,
  carries,
  walks,
  seat,
  fades = false,
  leaving = false,
  drinkAt: place = BY_HAND,
  cigar = false,
}: CharacterProps) {
  const member = STYLISED_CAST[id]
  const drinkAt = place ?? BY_HAND
  const drinks = carries ?? (place === null ? undefined : cigar ? 'cigar' : member.drink)
  const smokes = drinks === 'cigar'
  // Moving as somebody else, and at no place of the table: one of those at the bar.
  const away = own !== undefined && seat === undefined
  const manner = useMemo(
    () => own ?? (drinks === undefined || cigar ? dry(member.manner) : member.manner),
    [own, drinks, cigar, member.manner],
  )
  const { playing, moment } = useContext(AtTable)
  const doing =
    requested ?? (seat !== undefined ? playing.get(seat) : id === 'albin' ? moment?.cap : undefined)
  const glances = useMemo(
    () => (seat === undefined ? looks : entranceLooks(looks, seat, moment)),
    [looks, seat, moment],
  )
  const plans = useMemo(() => {
    if (!doing?.length) return { beats, doing: [] }
    // An empty beat puts down a drink and keeps idle hands free for the performance.
    const busy: Beat[] = doing.map(({ name, at, until }) => ({
      at,
      gesture: 'nod',
      keys: [
        [0, {}],
        [Math.min(actOf(name).length, (until ?? Infinity) - at + 0.3) * manner.tempo, {}],
      ],
    }))
    const all = [...beats, ...busy].sort((a, b) => a.at - b.at)
    return {
      beats: all,
      doing: doing.flatMap((one) => {
        let at = one.at
        if (drinks) {
          for (; at < one.at + 5; at += 0.05) {
            const { reach, hold, lift, near } = poseAt(manner, all, glances, at, stands)
            if (Math.max(reach, hold, lift, near) <= 0) break
          }
        }
        return at >= (one.until ?? Infinity) ? [] : [{ ...one, at, seated: true }]
      }),
    }
  }, [beats, doing, manner, drinks, glances, stands])
  const { scene } = useGLTF(member.asset)
  const { body, rig, has, made, saucer, holder, parted } = useMemo(() => {
    const body = copyBody(scene)
    body.traverse((node) => {
      const mesh = node as THREE.SkinnedMesh
      if (!mesh.isSkinnedMesh) return
      const clear = (mesh.material as THREE.Material).name === 'glass'
      // One that is dressed here has its colours to itself.
      if (DRESSED in mesh.geometry.attributes) mesh.geometry = mesh.geometry.clone()
      if (mesh.name.endsWith('_eyes')) {
        eyes ??= eyeMaterial()
        roundEyes(mesh)
        mesh.material = eyes
        mesh.frustumCulled = false
        return
      }
      if (!clear && mesh.geometry.getAttribute('finish') === undefined)
        mesh.geometry.setAttribute('finish', mesh.geometry.getAttribute('uv'))
      mesh.material = clear ? glass : isHouse(id) ? houseSurface(castMaterial) : castSurface()
      // Nobody at the bar is under the lamp, which is the only light here that throws a shadow.
      mesh.castShadow = !clear && !away
      mesh.receiveShadow = !clear
      // Skinned bounds are those of the rest pose; a seated player never leaves the frame alone.
      mesh.frustumCulled = false
    })
    body.userData.person = seat ?? -1
    const rig = createRig(body)
    const has = drinks === undefined ? null : holding(rig, drinks, id)
    const made = drinks === undefined ? null : smokes ? makeCigar() : makeDrink(drinks, has?.ear)
    // Something goes between two fingers that were modelled as one.
    let parted: THREE.BufferGeometry | null = null
    if (smokes)
      body.traverse((node) => {
        const mesh = node as THREE.SkinnedMesh
        if (!mesh.isSkinnedMesh || !mesh.name.endsWith('_body')) return
        const cut = partFingers(mesh, rig)
        if (cut === mesh.geometry) return
        parted = cut
        mesh.geometry = cut
      })
    // A saucer stays where it stands; only the cup goes to the mouth.
    const saucer = made?.getObjectByName(SAUCER) ?? null
    if (saucer !== null) made?.remove(saucer)
    const stands = drinks !== undefined && carries === undefined
    const holder = !stands ? null : smokes ? makeDish() : makeHolder(drinks)
    return { body, rig, has, made, saucer, holder, parted: parted as THREE.BufferGeometry | null }
  }, [scene, id, drinks, smokes, carries, away, seat])
  useEffect(
    () => () => {
      // The geometry is the cache's; the skeleton, and the texture its bones are sent in, are ours.
      body.traverse((node) => {
        const mesh = node as THREE.SkinnedMesh
        if (!mesh.isSkinnedMesh) return
        mesh.skeleton.dispose()
        if (DRESSED in mesh.geometry.attributes || mesh.geometry === parted) mesh.geometry.dispose()
      })
      // So is the drink, made here: its geometry, and its materials but the shared glass.
      for (const thing of [made, saucer, holder])
        thing?.traverse((node) => {
          const mesh = node as THREE.Mesh
          if (!mesh.isMesh) return
          mesh.geometry.dispose()
          for (const material of [mesh.material].flat())
            if (!SHARED.has(material)) material.dispose()
        })
    },
    [body, made, saucer, holder, parted],
  )

  useEffect(() => {
    const head = rig.bones.get('head')
    if (seat === undefined || leaving || head === undefined) return
    return overHead(seat, head)
  }, [rig, seat, leaving])

  /** What hangs from somebody standing. */
  const skirt = useRef<THREE.Object3D | null>(null)
  /** The skirt of somebody who sits, on their way up. */
  const gown = useRef<ReturnType<typeof rising>>(null)
  const feet = useMemo(
    () => ['foot_l', 'foot_r'].flatMap((name) => rig.bones.get(name) ?? []),
    [rig],
  )
  useEffect(() => {
    if (worn === undefined) return
    if (!upright) {
      dress(body, worn)
      const cloth = GOWNS.includes(inFile(body, worn).outfit)
        ? overLap(body, rig.seat, worn, castSurface())
        : null
      if (cloth === null) return
      // The body was measured with its clothes on. Now what the skirt covers comes out from under it.
      dress(body, worn, rig.seat.y + HEM)
      const risen = rising(cloth, body, rig.seat)
      gown.current = risen
      for (const part of [cloth, risen?.cloth]) {
        if (part === undefined) continue
        part.castShadow = true
        part.receiveShadow = true
        part.frustumCulled = false
        rig.root.add(part)
      }
      return () => {
        gown.current = null
        for (const part of [cloth, risen?.cloth]) {
          part?.removeFromParent()
          part?.geometry.dispose()
        }
      }
    }
    const hip = rig.seat
    dress(body, worn, hip.y + HEM)
    const hung = drape(body, hip, worn)
    if (hung === null) return
    const pelvis = rig.bones.get('pelvis')
    if (pelvis === undefined) return
    const long = onHips(hung, body, castSurface())
    const cloth = long?.cloth ?? new THREE.Mesh(hung, castSurface())
    cloth.castShadow = true
    cloth.receiveShadow = true
    cloth.frustumCulled = false
    pelvis.add(cloth)
    if (long !== null) pelvis.add(long.hangs)
    skirt.current = long?.hangs ?? null
    return () => {
      skirt.current = null
      cloth.removeFromParent()
      long?.hangs.removeFromParent()
      long?.cloth.skeleton.dispose()
      hung.dispose()
    }
  }, [body, rig, worn, upright])

  const coin = useMemo(() => {
    const mesh = new THREE.Mesh(
      makeCoin(),
      new THREE.MeshStandardMaterial({
        color: '#f0c05a',
        metalness: 0.85,
        roughness: 0.3,
        flatShading: true,
      }),
    )
    mesh.visible = false
    return mesh
  }, [])
  useEffect(() => {
    rig.root.add(coin)
    return () => {
      coin.removeFromParent()
      coin.geometry.dispose()
      coin.material.dispose()
    }
  }, [rig, coin])

  const held = useMemo(
    () => ({
      /** Where it stands, or lies, when nobody has it: in the sitter's own frame. */
      place: new THREE.Vector3(),
      laid: new THREE.Quaternion(),
      /** Which way the body faces, and where it is; and the way its chair does. */
      root: new THREE.Vector3(),
      square: new THREE.Quaternion().setFromAxisAngle(UP, facing),
      turn: new THREE.Quaternion().setFromAxisAngle(UP, facing),
      back: new THREE.Quaternion(),
      thing: { position: new THREE.Vector3(), quaternion: new THREE.Quaternion() },
      other: new THREE.Vector3(),
      glow: made?.getObjectByName(CIGAR.glow) as THREE.Mesh | undefined,
    }),
    [facing, made],
  )
  useFade([body, made, saucer, holder], fades, leaving)
  /** From the sitter's own frame to the room's. */
  const inRoom = (point: THREE.Vector3) => {
    point.applyQuaternion(held.turn)
    return point.add(held.root)
  }

  const fingers = useMemo(() => {
    const pinch = (side: 'l' | 'r') =>
      [body.getObjectByName(`thumb3_${side}`), body.getObjectByName(`index3_${side}`)] as const
    return { l: pinch('l'), r: pinch('r') }
  }, [body])

  /** The middle of a palm, against which chips are pushed. */
  const palm = (into: THREE.Vector3, side: 'l' | 'r') => {
    body.updateMatrixWorld(true)
    palmOf(rig, side, into)
  }

  useFrame(() => {
    const pose = poseAt(manner, plans.beats, glances, clock.current.now, stands)
    const [aside, down] = fixing(manner.seed, clock.current.now)
    shimmer(clock.current.now)
    pose.gy += aside
    pose.gp += down
    if (carries !== undefined) {
      pose.drum = 0
      pose.reach = pose.hold = pose.lift = 1
    }
    const { now } = clock.current
    const moving = walks === undefined || seat === undefined ? null : movingAt(walks, seat, now)
    const where = moving ?? { x: position[0], z: position[2], facing }
    held.root.set(where.x, position[1], where.z)
    held.turn.setFromAxisAngle(UP, where.facing)
    body.position.copy(held.root)
    body.quaternion.copy(held.turn)
    for (const thing of [body, made]) if (thing !== null) thing.visible = moving?.hidden !== true
    if (moving === null) planted(rig)
    else walkPose(rig, pose, moving, now, has !== null)
    applyPose(rig, pose)
    if (moving !== null) walkBody(rig, pose, moving)
    // What a drink stands in comes with it.
    for (const under of [holder, saucer])
      if (under !== null) under.visible = moving === null || pose.lift < 0.3
    if (has !== null && made !== null) {
      held.place.set(drinkAt.x, STAND, drinkAt.z)
      if (smokes) {
        laidIn(LIES, held.laid, held.other)
        held.place.add(held.other)
      }
      if (moving !== null) {
        // From the chair's frame into that of somebody not yet in it.
        held.place.applyQuaternion(held.square)
        held.place.x += position[0] - held.root.x
        held.place.z += position[2] - held.root.z
        held.place.applyQuaternion(held.back.copy(held.turn).invert())
        held.laid.premultiply(held.square).premultiply(held.back)
      }
      hold(rig, pose, has, held.place, held.laid, held.thing)
      const stood = held.other.set(drinkAt.x, STAND, drinkAt.z).applyQuaternion(held.square)
      stood.x += position[0]
      stood.y += position[1]
      stood.z += position[2]
      for (const under of [holder, saucer]) {
        under?.position.copy(stood)
        under?.rotation.set(0, facing + (smokes ? LIES : 0), 0)
      }
      if (held.glow !== undefined) {
        const drawn = THREE.MathUtils.smoothstep(pose.tip, 0.9, 1)
        const flicker = 1.1 + 0.35 * Math.sin(clock.current.now * 1.3)
        ;(held.glow.material as THREE.MeshBasicMaterial).color.setRGB(
          flicker + 0.9 * drawn,
          0.16 + 0.22 * drawn,
          0.02 + 0.03 * drawn,
        )
      }
    }
    if (hand !== undefined) {
      const side = pose.left > 0.5 ? 'l' : 'r'
      palm(hand.at, side)
      const pushed = push?.(clock.current.now) ?? null
      if (pushed !== null && pushed.w > 0) {
        brace(rig, pose, pushed, hand.under, side === 'l')
        palm(hand.at, side)
      } else if (hand.under > 0) {
        // On the way there and back the hand goes over what is still standing, not through it.
        const short = FELT + hand.under + PALM - hand.at.y
        if (short > 0) {
          pose[`${side}y`] += Math.min(LIFT, short)
          applyPose(rig, pose)
          palm(hand.at, side)
        }
      }
      // The body has moved under a hand that is still holding something.
      if (has !== null && (pose.reach > 0 || pose.lift > 0 || pose.near > 0))
        hold(rig, pose, has, held.place, held.laid, held.thing)
      const [thumb, first] = fingers[side]
      if (thumb !== undefined && first !== undefined) {
        thumb.getWorldPosition(hand.pinch)
        first.getWorldPosition(held.other)
        hand.pinch.lerp(held.other, 0.5)
      }
      if (hand.left !== undefined) {
        palmOf(rig, 'l', hand.left)
        hand.holds = THREE.MathUtils.clamp(-pose.lr / 55, 0, 1)
      }
    }
    // Last of all, where the hand has ended up with it.
    if (made !== null) {
      made.position.copy(inRoom(held.thing.position))
      made.quaternion.copy(held.turn).multiply(held.thing.quaternion)
      if (!smokes) settle(made, now)
    }
    if (moving === null && !upright && !leaving && plans.doing.length && pose.rise === 0) {
      const hat =
        worn && shown(worn).hat !== 'none'
          ? rig.bones.get('head')?.children.find((node) => node.userData.fitted)
          : undefined
      if (pose.reach === 0 && pose.near === 0 && pose.lift === 0)
        perform(rig, pose, plans.doing, now, coin, hat)
      else coin.visible = false
    } else coin.visible = false
    const pelvis = rig.bones.get('pelvis')
    if (skirt.current !== null && pelvis !== undefined) plumb(skirt.current, pelvis, rig.root, feet)
    gown.current?.follow(rig.root, feet, pose.rise)
    onPose?.(pose)
  })

  return (
    <>
      <primitive object={body} position={position} rotation={[0, facing, 0]} />
      {made === null ? null : <primitive object={made} />}
      {saucer === null ? null : <primitive object={saucer} />}
      {holder === null ? null : <primitive object={holder} />}
    </>
  )
}

const UP = THREE.Object3D.DEFAULT_UP

/**
 * Eyes that look at something are not painted on: every second or so they settle a hair's breadth from
 * where they were, in a twentieth of a second, and are quite still in between. In degrees.
 */
export function fixing(seed: number, t: number): readonly [aside: number, down: number] {
  const luck = (n: number, k: number) => {
    const x = Math.sin(n * 12.9898 + k * 78.233 + seed * 37.719) * 43758.5453
    return x - Math.floor(x)
  }
  const every = 0.95 + (seed % 7) * 0.06
  const n = Math.floor(t / every)
  const k = THREE.MathUtils.smoothstep(t - (n + 0.55 * luck(n, 3)) * every, 0, 0.05)
  const from = (i: number, way: number) => (luck(i, way) - 0.5) * (way === 1 ? 2.2 : 1.3)
  return [
    THREE.MathUtils.lerp(from(n - 1, 1), from(n, 1), k),
    THREE.MathUtils.lerp(from(n - 1, 2), from(n, 2), k),
  ]
}
/** From the middle of the palm down to the top of what it passes over. */
const PALM = 0.014
/** The most the arm will rise for a pile. */
const LIFT = 0.16
/** Where a drink stands for somebody sitting alone: on the rail, by the right hand. */
const BY_HAND = { x: -0.34, z: 0.4 }
/** What a drink stands on: the floor of its holder. */
const STAND = RAIL.top + 0.002
/** Whoever is at the table, and the man who deals to them, fetched while it is still empty. */
/** What the players of the house are made of, for whoever gets it ready before they come. */
export const houseCloth = () => houseSurface(castMaterial)

export function fetchCast(who: readonly StylisedId[]): void {
  for (const id of [...who, 'albin' as const]) useGLTF.preload(STYLISED_CAST[id].asset)
}
