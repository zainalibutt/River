import * as THREE from 'three'
import { BOARD_PITCH, TABLE } from './stage'

/** Every painted surface in the carriage, drawn in code: no image files and nothing licensed. */

function paint(
  w: number,
  h: number,
  draw: (g: CanvasRenderingContext2D) => void,
  repeat = false,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const g = canvas.getContext('2d')
  if (g !== null) draw(g)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  if (repeat) texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  return texture
}

/** The same numbers every time, so two captures of one frame are the same picture. */
function random(seed: number) {
  let s = seed
  return () => {
    s = (s * 16807) % 2147483647
    return s / 2147483647
  }
}

export const woodTexture = (base: string, dark: string, seed: number) =>
  paint(
    1024,
    512,
    (g) => {
      const r = random(seed)
      g.fillStyle = base
      g.fillRect(0, 0, 1024, 512)
      g.strokeStyle = dark
      for (let i = 0; i < 150; i++) {
        const y = r() * 512
        const sway = 3 + r() * 9
        const phase = r() * 6
        g.globalAlpha = 0.05 + r() * 0.2
        g.lineWidth = 0.6 + r() * 2.6
        for (const wrap of [-512, 0, 512]) {
          g.beginPath()
          for (let x = 0; x <= 1024; x += 32)
            g.lineTo(x, y + wrap + Math.sin((x / 1024) * Math.PI * 2 + phase) * sway)
          g.stroke()
        }
      }
    },
    true,
  )

export const feltTexture = () =>
  paint(2048, 1190, (g) => {
    const [cx, cy] = [1024, 595]
    const glow = g.createRadialGradient(cx, cy, 60, cx, cy, 1080)
    glow.addColorStop(0, '#1d6357')
    glow.addColorStop(0.6, '#164d47')
    glow.addColorStop(1, '#0d302f')
    g.fillStyle = glow
    g.fillRect(0, 0, 2048, 1190)
    const r = random(7)
    for (let i = 0; i < 46000; i++) {
      g.fillStyle = r() > 0.5 ? 'rgba(255,255,255,0.022)' : 'rgba(0,0,0,0.04)'
      g.fillRect(r() * 2048, r() * 1190, 2.5, 1.2)
    }
    const px = 1024 / TABLE.rx
    g.strokeStyle = '#c79a55'
    g.globalAlpha = 0.62
    const ring = (inset: number, width: number) => {
      g.lineWidth = width
      g.beginPath()
      for (let i = 0; i <= 180; i++) {
        const a = (i / 180) * Math.PI * 2
        const [x, z] = [Math.cos(a) * TABLE.rx, Math.sin(a) * TABLE.rz]
        const [nx, nz] = [x / TABLE.rx ** 2, z / TABLE.rz ** 2]
        const l = Math.hypot(nx, nz)
        g.lineTo(cx + (x - (nx / l) * inset) * px, cy + (z - (nz / l) * inset) * px)
      }
      g.stroke()
    }
    ring(0.315, 4)
    ring(0.327, 1.5)
    // Where the board goes.
    g.globalAlpha = 0.3
    g.lineWidth = 2
    for (let i = -2; i <= 2; i++) {
      g.beginPath()
      g.roundRect(
        cx + (i * BOARD_PITCH - 0.0555) * px,
        cy + (0.02 - 0.0765) * px,
        0.111 * px,
        0.153 * px,
        8,
      )
      g.stroke()
    }
    g.globalAlpha = 0.5
    g.fillStyle = '#c79a55'
    g.font = '500 34px Georgia, serif'
    g.textAlign = 'center'
    g.letterSpacing = '22px'
    g.fillText('THE NIGHT TRAIN', cx + 11, cy + 0.2 * px)
  })

export const carpetTexture = () =>
  paint(
    512,
    512,
    (g) => {
      g.fillStyle = '#2a1015'
      g.fillRect(0, 0, 512, 512)
      for (let i = 0; i < 4; i++)
        for (let k = 0; k < 4; k++) {
          const [x, y] = [i * 128 + 64, k * 128 + 64]
          g.strokeStyle = (i + k) % 2 ? '#6b4527' : '#47202a'
          g.lineWidth = 5
          g.beginPath()
          g.moveTo(x, y - 54)
          g.lineTo(x + 54, y)
          g.lineTo(x, y + 54)
          g.lineTo(x - 54, y)
          g.closePath()
          g.stroke()
          g.fillStyle = '#5c3a26'
          g.fillRect(x - 5, y - 5, 10, 10)
        }
    },
    true,
  )

/** Soft noise that repeats on every side, for smoke: four sizes of it laid over each other. */
export function smokeTexture(): THREE.DataTexture {
  const SIZE = 256
  const next = random(41)
  const out = new Float32Array(SIZE * SIZE)
  let share = 0.5
  for (const cells of [5, 11, 23, 47]) {
    const grid = Array.from({ length: cells * cells }, next)
    const at = (x: number, y: number) => grid[(y % cells) * cells + (x % cells)] ?? 0
    for (let y = 0; y < SIZE; y++)
      for (let x = 0; x < SIZE; x++) {
        const [u, v] = [(x / SIZE) * cells, (y / SIZE) * cells]
        const [i, j] = [Math.floor(u), Math.floor(v)]
        const [a, b] = [u - i, v - j].map((k) => k * k * (3 - 2 * k)) as [number, number]
        const top = at(i, j) * (1 - a) + at(i + 1, j) * a
        const low = at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a
        out[y * SIZE + x] = (out[y * SIZE + x] ?? 0) + share * (top * (1 - b) + low * b)
      }
    share /= 2
  }
  const bytes = new Uint8Array(SIZE * SIZE * 4)
  out.forEach((k, i) => {
    bytes.fill(Math.round(Math.min(1, k / 0.9375) * 255), i * 4, i * 4 + 4)
  })
  const texture = new THREE.DataTexture(bytes, SIZE, SIZE)
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.magFilter = THREE.LinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  return texture
}

export const haloTexture = () =>
  paint(128, 128, (g) => {
    const glow = g.createRadialGradient(64, 64, 0, 64, 64, 64)
    glow.addColorStop(0, 'rgba(255,190,110,0.55)')
    glow.addColorStop(0.3, 'rgba(255,160,80,0.17)')
    glow.addColorStop(1, 'rgba(255,140,60,0)')
    g.fillStyle = glow
    g.fillRect(0, 0, 128, 128)
  })

/**
 * The country outside, all of it on the glass. Each layer is found by carrying the eye's own
 * ray on past the window to that layer's distance, so it has real depth as the camera moves.
 */
export const countryMaterial = () =>
  new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec3 vWorld;
      void main() { vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }
    `,
    fragmentShader: /* glsl */ `
      uniform float time;
      varying vec3 vWorld;
      float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
      float noise(float x) { float i = floor(x); float f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(hash(i), hash(i + 1.0), f); }
      float hills(float x) { return noise(x) * 0.6 + noise(x * 2.3 + 7.0) * 0.28 + noise(x * 5.1 + 3.0) * 0.12; }
      // Straight edges, so the land outside is cut from the same stuff as the people inside.
      float facet(float x) { float i = floor(x); return mix(hash(i), hash(i + 1.0), fract(x)); }
      void main() {
        vec3 ray = normalize(vWorld - cameraPosition);
        float away = max(0.05, abs(ray.z));
        float up = ray.y / away;
        float across = ray.x / away;
        float level = cameraPosition.y;
        vec3 colour = mix(vec3(0.052, 0.085, 0.155), vec3(0.008, 0.014, 0.036), smoothstep(-0.05, 0.6, up));
        // A moon behind thin cloud. It keeps its place while the country goes by.
        vec2 m = vec2(across + 0.43, up - 0.088);
        float d = length(m);
        float cloud = hills(across * 2.0 + time * 0.004 + up * 5.0);
        colour += vec3(0.16, 0.21, 0.3) * exp(-d * 5.5) * (0.6 + 0.6 * cloud);
        colour = mix(colour, vec3(0.85, 0.88, 0.86), smoothstep(0.034, 0.031, d) * (0.75 + 0.25 * cloud));
        vec2 grid = vec2(across, up) * 70.0;
        vec2 cell = floor(grid);
        float star = hash(cell.x + cell.y * 57.0);
        colour += step(0.993, star) * 0.3 * smoothstep(0.1, 0.4, up) * smoothstep(0.5, 0.0, length(fract(grid) - 0.5));
        // Mountains, hills, a tree line, then the poles beside the track.
        float x = vWorld.x + across * 90.0 + time * 7.0;
        float h = (facet(x * 0.045) * 0.65 + facet(x * 0.13 + 9.0) * 0.35) * 8.5 + 1.0 - level;
        float y = up * 90.0;
        colour = mix(colour, vec3(0.032, 0.052, 0.092) + 0.035 * facet(x * 0.13 + 2.0), smoothstep(0.35, -0.35, y - h));
        x = vWorld.x + across * 34.0 + time * 11.0;
        h = hills(x * 0.055 + 20.0) * 4.6 - 1.2 - level;
        y = up * 34.0;
        colour = mix(colour, vec3(0.014, 0.026, 0.044), smoothstep(0.12, -0.12, y - h));
        // A few farms still have a light on.
        float plot = floor(x / 9.0);
        vec2 lamp = vec2(x - (plot + 0.2 + 0.6 * hash(plot)) * 9.0, y - h + 0.9 + hash(plot + 4.0));
        colour += vec3(1.0, 0.55, 0.2) * step(0.62, hash(plot + 2.0)) * (0.9 * smoothstep(0.17, 0.05, length(lamp)) + 0.12 * exp(-length(lamp) * 2.0));
        x = vWorld.x + across * 13.0 + time * 15.0;
        float tree = floor(x / 1.5);
        float tall = 0.6 + 2.7 * hash(tree + 11.0) * step(0.3, hash(tree * 0.37 + 5.0));
        float w = abs(fract(x / 1.5) - 0.5) * 2.0;
        h = tall * (1.0 - w) * (0.85 + 0.15 * facet(x * 4.0)) + 0.25 - level;
        y = up * 13.0;
        colour = mix(colour, vec3(0.006, 0.011, 0.018), smoothstep(0.06, -0.06, y - h));
        // Poles go by too fast to have edges.
        x = vWorld.x + across * 4.5 + time * 19.0;
        float pole = abs(mod(x, 34.0) - 17.0);
        colour = mix(colour, vec3(0.004, 0.006, 0.01), smoothstep(0.34, 0.0, pole) * 0.9);
        // The carriage in its own window: warm and faint.
        float shade = exp(-pow(vWorld.x * 0.8, 2.0)) * exp(-pow((vWorld.y - 1.82) * 7.0, 2.0));
        colour += vec3(0.5, 0.27, 0.1) * (0.10 * shade + 0.018);
        gl_FragColor = vec4(colour, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })

/** Etched glass in the corridor door, lit from the other side. */
export const paneTexture = () =>
  paint(256, 448, (g) => {
    const light = g.createRadialGradient(128, 120, 10, 128, 200, 330)
    light.addColorStop(0, '#b98348')
    light.addColorStop(0.5, '#6e4322')
    light.addColorStop(1, '#2b170d')
    g.fillStyle = light
    g.fillRect(0, 0, 256, 448)
    g.strokeStyle = 'rgba(255,226,170,0.4)'
    g.lineWidth = 3
    g.strokeRect(18, 18, 220, 412)
    for (const [r, w] of [
      [70, 3],
      [58, 1.5],
      [22, 2],
    ] as const) {
      g.lineWidth = w
      g.beginPath()
      for (let i = 0; i <= 8; i++)
        g.lineTo(128 + Math.cos((i * Math.PI) / 4) * r, 224 + Math.sin((i * Math.PI) / 4) * r * 1.5)
      g.stroke()
    }
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4
      g.beginPath()
      g.moveTo(128 + Math.cos(a) * 22, 224 + Math.sin(a) * 33)
      g.lineTo(128 + Math.cos(a) * 58, 224 + Math.sin(a) * 87)
      g.stroke()
    }
  })
