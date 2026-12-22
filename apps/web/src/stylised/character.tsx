'use client'

import { useGLTF } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { type RefObject, useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { type Drink, STYLISED_CAST, type StylisedId } from './cast'
import { drape, HEM } from './drape'
import { FACE, FACE_LIGHT, LAMP } from './light'
import {
  type Beat,
  dry,
  type Look,
  type Manner,
  type Pose,
  poseAt,
  SIP_AT,
  type Stand,
} from './motion'
import {
  CIGAR,
  HOLD,
  makeCigar,
  makeDish,
  makeDrink,
  makeHolder,
  SAUCER,
  SHARED,
  settle,
  TIP,
} from './props'
import { applyPose, brace, createRig, FELT, type Push, palmOf, RAIL } from './rig'
import { dress, type Wardrobe } from './wardrobe'

/** The numbers on a body that can be dressed. */
const DRESSED = 'uv1'

export interface Clock {
  /** Seconds into the performance. */
  now: number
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
const castSurface = () => {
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
  /** When they are on their feet. */
  stands?: readonly Stand[]
  onPose?: (pose: Pose) => void
  /** How they move, if not as the person they are drawn as. */
  manner?: Manner | undefined
  /** What never leaves their right hand, for somebody with no table to put it on. */
  carries?: Drink | undefined
  lit?: Lit | undefined
  /** Where their drink stands, in their own frame; null for nothing to drink. */
  drinkAt?: { x: number; z: number } | null
  /** Where the right hand holds things, filled each frame for the chips to follow. */
  hand?: Grip | undefined
  /** What the viewer has dressed them in, for a body that can be. */
  worn?: Wardrobe | undefined
  /** Somebody always on their feet, whose clothes hang as they would standing. */
  upright?: boolean | undefined
  /** The chips the hands are pushing at a moment, if any. */
  push?: ((t: number) => Push | null) | undefined
}

/**
 * A player's right hand as the chips see it: where the palm is, and how tall a pile it has to
 * keep clear beneath it. The chips write the height; the arm lifts to clear it.
 */
/** A cigar in somebody's hand, for the smoke to come off. */
export interface Lit {
  /** Its burning end, and the lips. */
  at: THREE.Vector3
  mouth: THREE.Vector3
}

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
  stands = SEATED,
  onPose,
  hand,
  push,
  worn,
  upright = false,
  manner: own,
  carries,
  lit,
  drinkAt: place = BY_HAND,
}: CharacterProps) {
  const member = STYLISED_CAST[id]
  const drinkAt = place ?? BY_HAND
  const drinks = carries ?? (place === null ? undefined : member.drink)
  const smokes = drinks === 'cigar'
  const away = own !== undefined
  const manner = useMemo(
    () => own ?? (drinks === undefined ? dry(member.manner) : member.manner),
    [own, drinks, member.manner],
  )
  const { scene } = useGLTF(member.asset)
  const { body, rig, drink, saucer, holder, head, mouth } = useMemo(() => {
    const body = clone(scene)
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
      mesh.material = clear ? glass : castSurface()
      // Nobody at the bar is under the lamp, which is the only light here that throws a shadow.
      mesh.castShadow = !clear && !away
      mesh.receiveShadow = !clear
      // Skinned bounds are those of the rest pose; a seated player never leaves the frame alone.
      mesh.frustumCulled = false
    })
    const rig = createRig(body)
    const head = rig.bones.get('head') ?? null
    const mouth = MOUTH
    const drink = drinks === undefined || smokes ? null : makeDrink(drinks)
    // A saucer stays where it stands; only the cup goes to the mouth.
    const saucer = drink?.getObjectByName(SAUCER) ?? null
    if (saucer !== null) drink?.remove(saucer)
    const stands = drinks !== undefined && carries === undefined
    const holder = !stands ? null : smokes ? makeDish() : makeHolder(drinks)
    return { body, rig, drink, saucer, holder, head, mouth }
  }, [scene, drinks, smokes, carries, away])
  useEffect(
    () => () => {
      // The geometry is the cache's; the skeleton, and the texture its bones are sent in, are ours.
      body.traverse((node) => {
        const mesh = node as THREE.SkinnedMesh
        if (!mesh.isSkinnedMesh) return
        mesh.skeleton.dispose()
        if (DRESSED in mesh.geometry.attributes) mesh.geometry.dispose()
      })
      // So is the drink, made here: its geometry, and its materials but the shared glass.
      for (const made of [drink, saucer, holder])
        made?.traverse((node) => {
          const mesh = node as THREE.Mesh
          if (!mesh.isMesh) return
          mesh.geometry.dispose()
          for (const material of [mesh.material].flat())
            if (!SHARED.has(material)) material.dispose()
        })
    },
    [body, drink, saucer, holder],
  )

  useEffect(() => {
    if (worn === undefined) return
    if (!upright) {
      dress(body, worn)
      return
    }
    const hip = rig.seat
    dress(body, worn, hip.y + HEM)
    const hung = drape(body, hip, worn)
    if (hung === null) return
    const cloth = new THREE.Mesh(hung, castSurface())
    cloth.castShadow = true
    cloth.receiveShadow = true
    cloth.frustumCulled = false
    rig.bones.get('pelvis')?.add(cloth)
    return () => {
      cloth.removeFromParent()
      hung.dispose()
    }
  }, [body, rig, worn, upright])

  const held = useMemo(
    () => ({
      hand: new THREE.Vector3(),
      turn: new THREE.Quaternion(),
      along: new THREE.Vector3(),
      back: new THREE.Vector3(),
      rest: new THREE.Vector3(),
      tilt: new THREE.Quaternion(),
      side: new THREE.Vector3(),
      foot: new THREE.Vector3(),
      lips: new THREE.Vector3(),
      toward: new THREE.Vector3(),
      rim: new THREE.Vector3(),
    }),
    [],
  )
  /** The drink in the hand as the arm now is: its foot in `held.hand`, its turn in its quaternion. */
  const grasp = (pose: Pose) => {
    if (drink === null) return
    const c = Math.cos(facing)
    const d = Math.sin(facing)
    body.updateMatrixWorld(true)
    const arm = rig.arms.r
    arm.hand.getWorldPosition(held.hand)
    arm.hand.getWorldQuaternion(held.turn)
    held.along.copy(arm.outAxis).applyQuaternion(held.turn)
    held.back.copy(arm.backAxis).applyQuaternion(held.turn)
    // Its axis in the curl of the fingers, a palm's thickness and its own radius off the hand,
    // and turned about the place the fingers close, not about its foot.
    const how = HOLD[drinks ?? 'tumbler']
    held.hand.addScaledVector(held.along, 0.045).addScaledVector(held.back, -(how.radius + 0.013))
    // It tips toward the mouth wherever the hand has brought it.
    held.side.set(c, 0, -d)
    if (head !== null && pose.tip > 0) {
      held.lips.copy(mouth)
      head.localToWorld(held.lips)
      held.toward.subVectors(held.lips, held.hand).setY(0)
      if (held.toward.lengthSq() > 1e-6) held.side.crossVectors(held.toward.normalize(), UP)
    }
    held.tilt.setFromAxisAngle(held.side, -pose.tip * TIP * how.tip)
    drink.quaternion.setFromAxisAngle(UP, facing).premultiply(held.tilt)
    held.foot.set(0, -how.grip, 0).applyQuaternion(drink.quaternion)
    held.hand.add(held.foot)
  }

  const cigar = useMemo(() => {
    if (!smokes) return null
    const [first, middle] = [body.getObjectByName('index2_r'), body.getObjectByName('middle2_r')]
    if (first === undefined || middle === undefined) return null
    const made = makeCigar()
    return { made, first, middle, glow: made.getObjectByName(CIGAR.glow) as THREE.Mesh }
  }, [body, smokes])
  useEffect(
    () => () =>
      cigar?.made.traverse((node) => {
        const mesh = node as THREE.Mesh
        if (!mesh.isMesh) return
        mesh.geometry.dispose()
        if (!SHARED.has(mesh.material as THREE.Material))
          (mesh.material as THREE.Material).dispose()
      }),
    [cigar],
  )
  /** Where a drink or a dish stands: on the rail, by the chair. */
  const standing = () => {
    const [c, d] = [Math.cos(facing), Math.sin(facing)]
    return held.rest.set(
      position[0] + drinkAt.x * c + drinkAt.z * d,
      STAND,
      position[2] - drinkAt.x * d + drinkAt.z * c,
    )
  }

  /** Between the first two fingers, across them, the mouth's end on the palm's side. */
  const smoke = () => {
    if (cigar === null) return
    body.updateMatrixWorld(true)
    const { made } = cigar
    const arm = rig.arms.r
    cigar.first.getWorldPosition(made.position)
    cigar.middle.getWorldPosition(held.rim)
    made.position.lerp(held.rim, 0.5)
    arm.hand.getWorldQuaternion(held.turn)
    held.back.copy(arm.backAxis).applyQuaternion(held.turn)
    held.along.copy(arm.outAxis).applyQuaternion(held.turn)
    held.back.addScaledVector(held.along, 0.35).normalize()
    made.quaternion.setFromUnitVectors(FORWARD, held.back)
    made.position.addScaledVector(held.back, 0.012)
    // Kept there while the hand does something else, it is pushed up through the fingers by the felt.
    const under = FELT + 0.004 - (made.position.y - held.back.y * CIGAR.mouth)
    if (under > 0 && held.back.y > 0.3)
      made.position.addScaledVector(held.back, under / held.back.y)
  }

  /** In its dish: across the lip, the lit end down in the brass and away from them, the other out for the hand. */
  const laid = () => {
    const [c, d] = [Math.cos(facing), Math.sin(facing)]
    held.along.set(-LAID.out * c + LAID.in * d, -LAID.down, LAID.out * d + LAID.in * c).normalize()
    held.tilt.setFromUnitVectors(FORWARD, held.along)
    return standing()
      .addScaledVector(held.along.setY(0), -LAID.back)
      .setY(STAND + LAID.high)
  }

  const fingers = useMemo(() => {
    const thumb = body.getObjectByName('thumb3_r')
    const first = body.getObjectByName('index3_r')
    return thumb === undefined || first === undefined ? null : ([thumb, first] as const)
  }, [body])

  /** The middle of a palm, against which chips are pushed. */
  const palm = (into: THREE.Vector3) => {
    body.updateMatrixWorld(true)
    palmOf(rig, 'r', into)
  }

  useFrame(() => {
    const pose = poseAt(manner, beats, looks, clock.current.now, stands)
    const [aside, down] = fixing(manner.seed, clock.current.now)
    pose.gy += aside
    pose.gp += down
    if (carries !== undefined) {
      pose.drum = 0
      pose.hold = 1
    }
    if (pose.reach > 0) {
      pose.rx += (drinkAt.x - SIP_AT.x) * pose.reach
      pose.rz += (drinkAt.z - SIP_AT.z) * pose.reach
    }
    applyPose(rig, pose)
    const out = Math.max(pose.hold, THREE.MathUtils.smoothstep(pose.reach, 0, 1))
    if (drink !== null && carries === undefined && out > 0 && pose.tip < 0.3) {
      // While it is on the felt the hand goes to the glass where it stands, wherever the chair has
      // put it, and is there before the fingers close: the gesture's own reach only brings the arm near.
      standing()
      const share = Math.min(1, out) * (1 - Math.max(0, pose.tip) / 0.3)
      for (let pass = 0; pass < 2; pass++) {
        grasp(pose)
        held.rim.subVectors(held.rest, held.hand).multiplyScalar(share)
        body.getWorldQuaternion(held.turn).invert()
        held.rim.applyQuaternion(held.turn)
        pose.rx += held.rim.x
        pose.ry += held.rim.y
        pose.rz += held.rim.z
        applyPose(rig, pose)
      }
    }
    if (drink !== null && head !== null && pose.tip > 0 && pose.hold > 0) {
      // The gesture brings the hand up; the rim is then taken the rest of the way to the lips by
      // moving the arm, measured on this pose, so every drink meets the mouth whatever its size.
      grasp(pose)
      const how = HOLD[drinks ?? 'tumbler']
      held.rim.set(0, how.rim, 0).applyQuaternion(drink.quaternion).add(held.hand)
      held.lips.copy(mouth)
      head.localToWorld(held.lips)
      // The near edge of the rim to the lip: its middle stands that far out from the face.
      held.toward.subVectors(held.rim, held.lips).setY(0)
      if (held.toward.lengthSq() > 1e-6)
        held.lips.addScaledVector(held.toward.normalize(), how.lip * 0.8)
      // A sip left off half way lets go of the lips as it lets go of the glass.
      const w = Math.min(1, pose.tip / 0.3) * THREE.MathUtils.smoothstep(pose.hold, 0, 1)
      held.lips.sub(held.rim).multiplyScalar(w)
      body.getWorldQuaternion(held.turn).invert()
      held.lips.applyQuaternion(held.turn)
      pose.rx += held.lips.x
      pose.ry += held.lips.y
      pose.rz += held.lips.z
      applyPose(rig, pose)
      // A small cup brings the fingers to the mouth with it: the hand keeps a fist's width off the
      // face, and the cup stops that much short of the lip rather than the knuckles going in.
      body.updateMatrixWorld(true)
      rig.arms.r.hand.getWorldPosition(held.rim)
      held.lips.copy(mouth)
      head.localToWorld(held.lips)
      held.toward.subVectors(held.rim, held.lips)
      const gap = held.toward.length()
      if (gap < CLEAR && gap > 1e-6) {
        held.toward.multiplyScalar(((CLEAR - gap) / gap) * w).applyQuaternion(held.turn)
        pose.rx += held.toward.x
        pose.ry += held.toward.y
        pose.rz += held.toward.z
        applyPose(rig, pose)
      }
    }
    if (cigar !== null) {
      // The fingers go to it where it lies, and take it back there.
      const near = carries === undefined ? THREE.MathUtils.smoothstep(pose.reach, 0, 1) : 0
      for (let pass = 0; near > 0 && pass < 3; pass++) {
        smoke()
        held.rim
          .subVectors(laid(), cigar.made.position)
          .multiplyScalar(near)
          .applyQuaternion(body.getWorldQuaternion(held.turn).invert())
        pose.rx += held.rim.x
        pose.ry += held.rim.y
        pose.rz += held.rim.z
        applyPose(rig, pose)
      }
      smoke()
      held.lips.copy(MOUTH)
      head?.localToWorld(held.lips)
      lit?.mouth.copy(held.lips)
      if (pose.tip > 0) {
        // Brought to the lips by its end, wherever the fingers have it.
        held.rim.set(0, 0, -CIGAR.mouth).applyQuaternion(cigar.made.quaternion)
        held.lips
          .sub(held.rim.add(cigar.made.position))
          .multiplyScalar(THREE.MathUtils.smoothstep(pose.tip, 0.4, 1))
        held.lips.applyQuaternion(body.getWorldQuaternion(held.turn).invert())
        pose.rx += held.lips.x
        pose.ry += held.lips.y
        pose.rz += held.lips.z
        applyPose(rig, pose)
        smoke()
      }
      const inHand = THREE.MathUtils.smoothstep(pose.hold, 0.3, 0.7)
      if (inHand < 1) {
        cigar.made.position.lerp(laid(), 1 - inHand)
        cigar.made.quaternion.slerp(held.tilt, 1 - inHand)
      }
      holder?.position.copy(standing())
      const drawn = THREE.MathUtils.smoothstep(pose.tip, 0.9, 1) * inHand
      const flicker = 1.1 + 0.35 * Math.sin(clock.current.now * 1.3)
      ;(cigar.glow.material as THREE.MeshBasicMaterial).color.setRGB(
        flicker + 0.9 * drawn,
        0.16 + 0.22 * drawn,
        0.02 + 0.03 * drawn,
      )
      lit?.at.set(0, 0, CIGAR.lit).applyQuaternion(cigar.made.quaternion).add(cigar.made.position)
    }
    if (hand !== undefined) {
      palm(hand.at)
      const pushed = push?.(clock.current.now) ?? null
      if (pushed !== null && pushed.w > 0) {
        brace(rig, pose, pushed, hand.under)
        palm(hand.at)
      } else if (hand.under > 0) {
        // On the way there and back the hand goes over what is still standing, not through it.
        const short = FELT + hand.under + PALM - hand.at.y
        if (short > 0) {
          pose.ry += Math.min(LIFT, short)
          applyPose(rig, pose)
          palm(hand.at)
        }
      }
      if (fingers !== null) {
        fingers[0].getWorldPosition(hand.pinch)
        fingers[1].getWorldPosition(held.rim)
        hand.pinch.lerp(held.rim, 0.5)
      }
      if (hand.left !== undefined) {
        palmOf(rig, 'l', hand.left)
        hand.holds = THREE.MathUtils.clamp(-pose.lr / 55, 0, 1)
      }
    }
    onPose?.(pose)
    if (drink === null) return
    // Where it stands, and where it would be in the hand: between them by how far it is held.
    standing()
    holder?.position.copy(held.rest)
    if (saucer !== null) {
      saucer.position.copy(held.rest)
      saucer.rotation.set(0, facing, 0)
    }
    const k = THREE.MathUtils.clamp(pose.hold, 0, 1)
    if (k <= 0.001) {
      drink.position.copy(held.rest)
      drink.quaternion.setFromAxisAngle(UP, facing)
      settle(drink, clock.current.now)
      return
    }
    grasp(pose)
    drink.position.lerpVectors(held.rest, held.hand, k)
    settle(drink, clock.current.now)
  })

  return (
    <>
      <primitive object={body} position={position} rotation={[0, facing, 0]} />
      {drink === null ? null : <primitive object={drink} />}
      {saucer === null ? null : <primitive object={saucer} />}
      {holder === null ? null : <primitive object={holder} />}
      {cigar === null ? null : <primitive object={cigar.made} />}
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
const FORWARD = new THREE.Vector3(0, 0, 1)
/** From the middle of the palm down to the top of what it passes over. */
const PALM = 0.014
/** The most the arm will rise for a pile. */
const LIFT = 0.16
/** Where a drink stands for somebody sitting alone: on the rail, by the right hand. */
const BY_HAND = { x: -0.34, z: 0.4 }
/** What a drink stands on: the floor of its holder. */
const STAND = RAIL.top + 0.002
/** How a cigar lies in its dish: which way its lit end points, how far back its middle is, and how high. */
const LAID = { out: 0.86, in: 0.5, down: 0.24, back: 0.04, high: 0.0245 }
/** How near the lips the hand's own pivot may come. */
const CLEAR = 0.085
/** The lower lip in the head bone's own frame, in metres. Measured on every member's pucker shape: within 7 mm of each other. */
const MOUTH: Readonly<THREE.Vector3> = new THREE.Vector3(0, 0.046, 0.116)

/** Whoever is at the table, and the man who deals to them, fetched while it is still empty. */
export function fetchCast(who: readonly StylisedId[]): void {
  for (const id of [...who, 'albin' as const]) useGLTF.preload(STYLISED_CAST[id].asset)
}
