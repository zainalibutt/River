import * as THREE from 'three'
import { haltAt, POSTS, passingAt, travelled } from './outside'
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

/**
 * The hide on the table's rail: a seam across it every so often and a row of stitches along each side.
 * Anything with no lie of its own reads the bottom left corner, which is plain hide.
 */
export const hideTexture = () =>
  paint(
    1024,
    256,
    (g) => {
      const r = random(19)
      g.fillStyle = '#7a4238'
      g.fillRect(0, 0, 1024, 256)
      for (let i = 0; i < 2600; i++) {
        g.fillStyle = r() > 0.5 ? 'rgba(255,220,190,0.035)' : 'rgba(0,0,0,0.06)'
        g.fillRect(12 + r() * 1000, r() * 238, 3 + r() * 7, 2 + r() * 4)
      }
      const line = (y: number) => {
        g.fillStyle = 'rgba(0,0,0,0.42)'
        g.fillRect(0, y - 3, 1024, 7)
        g.fillStyle = '#e0a878'
        for (let x = 5; x < 1024; x += 32) g.fillRect(x, y - 2, 20, 4)
      }
      line(58)
      line(190)
      g.fillStyle = 'rgba(0,0,0,0.6)'
      g.fillRect(509, 0, 6, 256)
      g.fillStyle = 'rgba(255,220,190,0.12)'
      g.fillRect(516, 0, 5, 256)
      g.fillStyle = '#e0a878'
      for (const x of [499, 524]) for (let y = 6; y < 256; y += 22) g.fillRect(x, y, 3, 13)
    },
    true,
  )

/** Glass with the shelf lights behind it and the lamp in front: bright at its edges, sharp on its faces. */
export function glassMaterial(): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.14,
    envMapIntensity: 1.3,
  })
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      float rim = 1.0 - abs( dot( normal, normalize( vViewPosition ) ) );
      totalEmissiveRadiance += vColor.rgb * ( 0.05 + 0.34 * rim * rim );`,
    )
  }
  return material
}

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
        cx + (i * BOARD_PITCH - 0.066) * px,
        cy + (0.02 - 0.091) * px,
        0.132 * px,
        0.182 * px,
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
export const countryMaterial = () => {
  // Whoever draws it only ever says what time it is; how far that is down the line follows.
  const time = { value: 0 }
  const told = <T>(what: (t: number) => T) => ({
    get value() {
      return what(time.value)
    },
  })
  const lamp = new THREE.Vector2()
  return new THREE.ShaderMaterial({
    uniforms: {
      // Off for the front page's film: seen for three pictures, one of them is a hitch and not a pole.
      poles: { value: 1 },
      time,
      travel: told(travelled),
      halt: told((t) => haltAt(t).past),
      station: told((t) => (haltAt(t).station ? 1 : 0)),
      lamp: told((t) => {
        const { x, bright } = passingAt(t)
        return lamp.set(x, bright)
      }),
      frost: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorld;
      void main() { vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }
    `,
    fragmentShader: /* glsl */ `
      uniform float time;
      uniform float travel;
      uniform float halt;
      uniform float station;
      uniform vec2 lamp;
      uniform float frost;
      uniform float poles;
      varying vec3 vWorld;
      float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
      float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(float x) { float i = floor(x); float f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(hash(i), hash(i + 1.0), f); }
      float noise2(vec2 p) {
        vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x), mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      float drift(vec2 p) { return noise2(p) * 0.55 + noise2(p * 2.1 + 5.0) * 0.28 + noise2(p * 4.3 + 11.0) * 0.17; }
      float hills(float x) { return noise(x) * 0.6 + noise(x * 2.3 + 7.0) * 0.28 + noise(x * 5.1 + 3.0) * 0.12; }
      // Straight edges, so the land outside is cut from the same stuff as the people inside.
      float facet(float x) { float i = floor(x); return mix(hash(i), hash(i + 1.0), fract(x)); }
      float slope(float x) { float i = floor(x); return hash(i + 1.0) - hash(i); }
      const vec2 MOON = vec2(-0.40, 0.035);

      // A row of firs, tier over tier. Gives how much of one is here, and which side of it.
      vec2 firs(float x, float y, float cell, float tallest, float some, float seed, float soft) {
        vec2 found = vec2(0.0);
        for (int k = 0; k < 2; k++) {
          float s = seed + float(k) * 31.0;
          float at = x / cell + float(k) * 0.5;
          float n = floor(at);
          float tall = tallest * (0.42 + 0.58 * hash(n + s)) * step(hash(n * 0.73 + s + 4.0), some);
          if (tall <= 0.0) continue;
          float v = y / tall;
          if (v < 0.0) continue;
          float off = (fract(at) - 0.5 - 0.22 * (hash(n + s + 9.0) - 0.5)) * cell;
          float tiers = 4.0 + floor(3.0 * hash(n + s + 2.0));
          float reach = tall * 0.25 * (1.0 - v) * (0.5 + 0.62 * (1.0 - fract(v * tiers + 0.12 * sign(off))));
          reach = max(reach, 0.022 * tall * step(v, 0.2));
          float here = smoothstep(soft, -soft, abs(off) - reach) * step(v, 1.0);
          if (here > found.x) found = vec2(here, clamp(0.5 - off / max(reach, 0.01) * 0.5, 0.0, 1.0));
        }
        return found;
      }

      // One range of mountains: bare rock facing away from the moon, snow facing it.
      vec3 range(vec3 behind, float x, float y, float h, float grain, vec3 rock, vec3 snow, float low, float soft) {
        float line = h - y;
        // The arete between a lit face and a dark one runs down at a slant from its peak.
        float down = x + line * (0.9 * sin(floor(x * grain) * 2.4) + 0.5 * sin(x * grain * 9.0));
        float lit = clamp(0.42 + 1.2 * slope(down * grain) + 0.6 * slope(down * grain * 3.1 + 9.0), 0.0, 1.0);
        // Ribs run down from the ridge, and the snow with them.
        float rib = facet(x * grain * 5.0 + line * 0.35) * 0.6 + facet(x * grain * 9.0 - line * 0.5) * 0.4;
        float white = smoothstep(low * (0.35 + 1.1 * rib), low * (0.1 + 0.8 * rib), line) * (0.12 + 0.88 * lit);
        vec3 face = rock * (0.7 + 0.6 * lit * rib);
        return mix(behind, mix(face, snow, white), smoothstep(soft, -soft, -line));
      }

      // The halt, and the lamplit road that takes turns with it. This is close enough to be solid: a
      // snowy platform seen from above, a row of posts, and somebody's lit windows behind them.
      const float APART = ${POSTS.apart.toFixed(1)};
      float beside(float x) { return x - APART * clamp(floor(x / APART + 0.5), -${POSTS.aside.toFixed(1)}, ${POSTS.aside.toFixed(1)}); }
      vec3 stop(vec3 behind, float across, float up) {
        if (abs(halt) > 95.0) return behind;
        vec3 colour = behind;
        const float WALL = 8.0;
        const float POST = ${POSTS.out.toFixed(1)};
        const vec3 GLOW = vec3(1.0, 0.60, 0.26);
        float top = mix(0.12, 0.5, station);
        float x = vWorld.x + across * WALL + halt;
        float y = vWorld.y + up * WALL;
        float d = beside(x);
        if (station > 0.5) {
          vec3 wall = vec3(0.030, 0.022, 0.021) * (0.75 + 0.25 * smoothstep(0.03, 0.09, abs(fract(x * 1.6) - 0.5)));
          wall += GLOW * 0.10 * exp(-d * d * 0.09 - pow((y - 1.9) * 0.55, 2.0));
          float bay = mod(x, 3.2) - 1.6;
          float which = floor(x / 3.2);
          vec2 w = abs(vec2(bay, y - 1.62)) - vec2(0.52, 0.62);
          float pane = smoothstep(0.02, -0.02, max(w.x, w.y));
          float bars = smoothstep(0.018, 0.034, abs(bay)) * smoothstep(0.018, 0.034, abs(y - 1.78));
          float awake = step(0.3, hash(which + 6.0));
          vec3 inside = GLOW * (0.52 + 0.3 * noise2(vec2(x * 1.7, y * 2.0))) * (0.75 + 0.25 * smoothstep(1.0, 2.2, y));
          wall = mix(wall, mix(vec3(0.02, 0.028, 0.045), inside, awake), pane * bars);
          wall += vec3(0.11, 0.13, 0.17) * smoothstep(0.03, 0.0, abs(y - 0.97)) * step(w.x, 0.08);
          wall += GLOW * 0.07 * awake * exp(-max(0.0, max(w.x, w.y)) * 3.5);
          // Snow along the eaves, and icicles off it.
          float eave = 3.0 - 0.22 * pow(noise(x * 9.0), 3.0);
          wall = mix(wall, vec3(0.13, 0.155, 0.21) + GLOW * 0.10 * exp(-d * d * 0.12), smoothstep(eave, eave + 0.04, y));
          colour = mix(colour, wall, smoothstep(23.0, 22.9, abs(x)) * smoothstep(3.42, 3.36, y + 0.05 * noise(x * 1.3)));
        }
        // The ground in front of it, where the ray comes down.
        float out_ = (vWorld.y - top) / max(0.001, -up);
        if (up < 0.0 && out_ < mix(16.0, WALL, station) && out_ > 1.3) {
          x = vWorld.x + across * out_ + halt;
          d = beside(x);
          vec2 to = vec2(d, out_ - POST);
          float pool = 1.0 / (1.0 + 0.42 * dot(to, to));
          float tread = noise2(vec2(x * 1.3, out_ * 2.2));
          vec3 snowy = vec3(0.050, 0.066, 0.100) * (0.7 + 0.5 * tread) + GLOW * pool * pool * (0.46 + 0.16 * tread);
          // From the windows, on the snow under them.
          float bay = mod(x, 3.2) - 1.6;
          snowy += GLOW * 0.13 * station * step(0.3, hash(floor(x / 3.2) + 6.0)) * smoothstep(0.75, 0.35, abs(bay)) * smoothstep(4.2, 7.6, out_) * step(abs(x), 23.0);
          snowy *= 1.0 - 0.45 * station * smoothstep(1.62, 1.54, out_);
          float ends = smoothstep(56.0, 44.0, abs(x)) * mix(smoothstep(16.0, 9.0, out_), 1.0, station);
          colour = mix(colour, snowy, ends);
        }
        // Somebody under a lamp with a case, waiting for a different train.
        if (station > 0.5) {
          x = vWorld.x + across * 4.6 + halt - 1.5;
          y = vWorld.y + up * 4.6 - top;
          float broad = mix(mix(0.25, 0.155, smoothstep(0.1, 0.95, y)), 0.215, smoothstep(0.95, 1.28, y));
          broad *= 1.0 - 0.6 * smoothstep(1.30, 1.46, y);
          float body = max(abs(x) - broad, y - 1.47);
          body = min(body, length(vec2(x, y - 1.60)) - 0.105);
          body = min(body, max(abs(x) - 0.19, abs(y - 1.67) - 0.014));
          body = min(body, max(abs(x) - 0.105, abs(y - 1.73) - 0.06));
          body = min(body, max(abs(x - 0.46) - 0.20, abs(y - 0.17) - 0.15));
          vec3 coat = vec3(0.012, 0.012, 0.016) + GLOW * 0.16 * smoothstep(-0.075, -0.005, body) * smoothstep(0.1, -0.25, x);
          colour = mix(colour, coat, smoothstep(0.012, -0.012, body) * step(-0.02, y));
        }
        // The posts, and the air lit round each lantern.
        x = vWorld.x + across * POST + halt;
        y = vWorld.y + up * POST;
        d = beside(x);
        float post = step(abs(x), 48.0);
        float shaft = 0.028 + 0.03 * smoothstep(top + 0.35, top, y);
        colour = mix(colour, vec3(0.010, 0.012, 0.017), post * smoothstep(shaft + 0.012, shaft - 0.006, abs(d)) * step(top - 0.02, y) * step(y, ${POSTS.up.toFixed(2)}));
        float r = length(vec2(d, y - ${POSTS.up.toFixed(2)}));
        colour += GLOW * post * (1.5 * smoothstep(0.15, 0.07, r) + 0.27 * exp(-r * 2.2) + 0.035 * exp(-r * 0.5));
        return colour;
      }

      // Falling snow, at three distances; the nearer, the more the speed of the train draws it out.
      vec3 snow(float across, float up) {
        float some = 0.45 + 0.55 * smoothstep(0.3, 0.7, noise(time * 0.021 + 3.0));
        float found = 0.0;
        for (int k = 0; k < 3; k++) {
          float n = float(k);
          float away = 1.1 + 2.6 * n + 1.4 * n * n;
          float cell = 0.30 + 0.14 * n;
          vec2 p = vec2(vWorld.x + across * away + travel * (5.0 + 2.5 * n), vWorld.y + up * away + time * (0.62 + 0.1 * n));
          p.x += 0.12 * sin(p.y * 2.3 + n * 4.0);
          p.y += 7.7 * hash(floor(p.y / cell) + n);
          vec2 at = floor(p / cell);
          float seed = hash2(at + n * 17.0);
          vec2 off = (fract(p / cell) - 0.5 - 0.5 * (vec2(hash2(at + 4.0), hash2(at + 8.0)) - 0.5)) * cell;
          float size = (0.009 + 0.008 * hash2(at + 2.0)) * (1.0 + 0.55 * n);
          off.x *= 0.34 + 0.14 * n;
          found += step(0.52, seed) * smoothstep(size, size * 0.2, length(off)) * (0.55 - 0.1 * n);
        }
        return found * some * (vec3(0.27, 0.33, 0.43) + vec3(0.42, 0.24, 0.10) * lamp.y);
      }

      // Frost, grown in from the edges of each pane and thickest in the corners.
      vec3 rime(vec3 colour) {
        if (frost <= 0.0) return colour;
        float pane = 2.05 * clamp(floor(vWorld.x / 2.05 + 0.5), -1.0, 1.0);
        vec2 edge = vec2(0.80 - abs(vWorld.x - pane), min(vWorld.y - 0.99, 1.98 - vWorld.y));
        vec2 p = vWorld.xy * vec2(13.0, 11.0);
        float fern = 1.0 - abs(noise2(p + 2.0 * noise2(p * 0.6)) * 2.0 - 1.0);
        float leaf = 1.0 - abs(noise2(p * 2.7 + 3.0 * fern) * 2.0 - 1.0);
        float reach = exp(-max(edge.x, 0.0) * 9.0) + 0.92 * exp(-max(edge.y, 0.0) * 13.0);
        float grown = smoothstep(0.42, 1.25, reach * (0.66 + 0.55 * fern + 0.25 * leaf));
        vec3 ice = vec3(0.13, 0.165, 0.23) * (0.62 + 0.34 * leaf * leaf * fern) + vec3(0.05, 0.028, 0.012) * leaf;
        ice += vec3(0.16, 0.10, 0.045) * lamp.y * leaf * fern;
        return mix(colour, ice, grown * 0.66 * frost);
      }

      vec3 sky(float across, float up) {
        vec3 colour = mix(vec3(0.075, 0.115, 0.19), vec3(0.012, 0.021, 0.052), smoothstep(-0.02, 0.36, up));
        vec2 m = vec2(across, up) - MOON;
        float d = length(m);
        const float R = 0.0245;
        // Two sheets of cloud, sliding over one another and catching the light near the moon.
        float cloud = smoothstep(0.42, 0.78, drift(vec2(across * 3.2 + time * 0.006, up * 17.0)));
        float wisp = smoothstep(0.45, 0.85, drift(vec2(across * 6.5 + time * 0.011 + 40.0, up * 42.0)));
        vec2 grid = vec2(across, up) * 90.0;
        vec2 cell = floor(grid);
        float star = hash2(cell);
        vec2 where = fract(grid) - 0.5 - 0.5 * (vec2(hash2(cell + 3.0), hash2(cell + 7.0)) - 0.5);
        float twinkle = 0.75 + 0.25 * sin(time * (1.0 + 3.0 * hash2(cell + 1.0)) + star * 90.0);
        colour += step(0.972, star) * twinkle * vec3(0.6, 0.66, 0.78) * smoothstep(0.16, 0.02, length(where)) * smoothstep(0.02, 0.07, up) * smoothstep(0.05, 0.16, d) * (1.0 - cloud);
        colour += vec3(0.17, 0.23, 0.33) * (exp(-d * 5.0) * 0.95 + exp(-d * 22.0) * 1.1);
        colour += vec3(0.10, 0.12, 0.15) * exp(-pow((d - 0.098) / 0.012, 2.0)) * (1.0 - 0.6 * cloud);
        // Seas and craters, and the edge a little darker than the middle.
        vec2 p = m / R;
        float seas = smoothstep(0.4, 0.68, drift(p * 1.35 + 12.3));
        float pits = smoothstep(0.62, 0.8, noise2(p * 5.0 + 3.0)) * 0.5;
        float limb = sqrt(max(0.0, 1.0 - dot(p, p)));
        vec3 face = vec3(0.98, 0.96, 0.88) * (0.62 + 0.42 * limb) * (1.0 - 0.34 * seas - 0.16 * pits);
        colour = mix(colour, face, smoothstep(R, R - 0.0016, d));
        vec3 edge = vec3(0.10, 0.135, 0.205) + vec3(0.42, 0.46, 0.5) * exp(-d * 13.0);
        colour = mix(colour, edge, cloud * 0.62);
        return mix(colour, edge * 1.1, wisp * 0.34);
      }

      void main() {
        vec3 ray = normalize(vWorld - cameraPosition);
        float away = max(0.05, abs(ray.z));
        float up = ray.y / away;
        float across = ray.x / away;
        float level = cameraPosition.y;
        vec3 colour = sky(across, up);
        const vec3 MIST = vec3(0.105, 0.145, 0.215);

        float x = vWorld.x + across * 190.0 + travel * 4.0;
        float y = up * 190.0;
        float peak = facet(x * 0.034) * 0.66 + facet(x * 0.105 + 9.0) * 0.34;
        float h = peak * peak * 12.5 + 0.5 - level;
        colour = range(colour, x, y, h, 0.034, vec3(0.056, 0.08, 0.132), vec3(0.25, 0.315, 0.42), 6.5, 0.4);
        x = vWorld.x + across * 90.0 + travel * 7.0;
        y = up * 90.0;
        peak = facet(x * 0.05 + 40.0) * 0.6 + facet(x * 0.15 + 9.0) * 0.4;
        h = peak * peak * 5.6 - 0.4 - level;
        colour = range(colour, x, y, h, 0.05, vec3(0.026, 0.041, 0.072), vec3(0.15, 0.195, 0.27), 2.4, 0.2);
        colour = mix(colour, MIST, 0.5 * smoothstep(0.012, -0.022, up) * (0.55 + 0.45 * noise(x * 0.05 + time * 0.05)));

        // The lake: what is above it upside down, broken up, and the moon laid across it in pieces.
        float shore = -0.021 - 0.006 * facet(x * 0.05 + 3.0);
        if (up < shore + 0.002) {
          float dist = (level + 7.0) / max(0.02, -up);
          float ripple = noise2(vec2((vWorld.x + across * dist) * 0.35 + time * 2.0, dist * 0.55 - time * 0.5));
          vec3 water = mix(MIST * 0.62, vec3(0.018, 0.032, 0.066), smoothstep(-0.02, -0.12, up));
          water *= 0.82 + 0.3 * ripple;
          float wide = 0.035 + 0.62 * (shore - up);
          float column = exp(-pow((across - MOON.x) / wide, 2.0));
          float far = log(dist);
          float dash = noise2(vec2(across * 52.0 + time * 0.35, far * 46.0 + time * 0.9));
          float fine = noise2(vec2(across * 120.0 - time * 0.5, far * 105.0 + time * 1.6));
          float glint = smoothstep(0.56, 0.74, dash * 0.62 + fine * 0.38);
          water += vec3(0.30, 0.37, 0.47) * exp(-pow((across - MOON.x) / (wide * 2.6), 2.0)) * 0.34;
          water += vec3(0.98, 0.95, 0.82) * column * (0.10 + 1.15 * glint);
          colour = mix(colour, water, smoothstep(shore + 0.002, shore - 0.001, up));
        }
        // Woods along the far side of it, with somebody still up here and there.
        x = vWorld.x + across * 62.0 + travel * 8.5;
        y = (up - shore) * 62.0;
        vec2 wood = firs(x, y + 0.25, 0.75, 1.5, 0.9, 3.0, 0.05);
        colour = mix(colour, vec3(0.016, 0.028, 0.046) + 0.02 * wood.y, wood.x);
        float plot = floor(x / 13.0);
        vec2 lamp = vec2(x - (plot + 0.2 + 0.6 * hash(plot)) * 13.0, y - 0.3);
        float awake = step(0.5, hash(plot + 2.0));
        colour += vec3(1.0, 0.56, 0.2) * awake * (smoothstep(0.17, 0.05, length(lamp)) + 0.16 * exp(-length(lamp) * 1.6));
        colour += vec3(1.0, 0.5, 0.18) * awake * 0.3 * step(lamp.y, -0.2) * exp(lamp.y * 0.9) * smoothstep(0.22, 0.0, abs(lamp.x + 0.09 * sin(lamp.y * 14.0 + time * 3.0)));

        // The near bank rises and falls, so the water comes and goes behind it.
        x = vWorld.x + across * 30.0 + travel * 11.0;
        y = up * 30.0;
        h = hills(x * 0.045 + 20.0) * 5.0 - 4.3 - level;
        vec2 bank = firs(x, y - h + 0.15, 1.25, 2.3, 0.62, 17.0, 0.035);
        colour = mix(colour, vec3(0.009, 0.017, 0.029) + vec3(0.022, 0.032, 0.046) * bank.y * bank.y, bank.x);
        float ground = smoothstep(0.08, -0.08, y - h);
        colour = mix(colour, vec3(0.012, 0.022, 0.034) + 0.026 * exp(-abs(y - h) * 1.8), ground);
        colour = mix(colour, MIST * 0.8, 0.22 * exp(-abs(y - h) * 0.8) * noise(x * 0.12 + time * 0.1));

        // Firs beside the line, in stands with open country between them.
        x = vWorld.x + across * 11.0 + travel * 15.0;
        y = up * 11.0 + level;
        vec2 near = firs(x, y + 0.35, 1.7, 3.9, 0.95 * smoothstep(0.42, 0.62, noise(x * 0.035 + 2.0)), 51.0, 0.03);
        colour = mix(colour, vec3(0.004, 0.008, 0.014) + vec3(0.02, 0.03, 0.043) * pow(near.y, 3.0), near.x);
        colour = mix(colour, vec3(0.005, 0.009, 0.014), smoothstep(0.1, -0.1, y - 0.12 - 0.3 * noise(x * 0.7)));

        // Poles go by too fast to have edges, and the wires between them dip and rise.
        x = vWorld.x + across * 4.5 + travel * 19.0;
        y = up * 4.5 + level;
        float span = abs(mod(x, 34.0) - 17.0);
        float sag = 2.35 - 0.34 * (1.0 - pow(1.0 - span / 17.0, 2.0));
        colour *= 1.0 - 0.45 * smoothstep(0.02, 0.0, abs(y - sag)) - 0.45 * smoothstep(0.02, 0.0, abs(y - sag - 0.16));
        colour = mix(colour, vec3(0.004, 0.006, 0.01), smoothstep(0.75, 0.0, span) * 0.55 * poles);

        colour = stop(colour, across, up);
        colour += snow(across, up);
        colour = rime(colour);
        // From inside a lit room the night is a dark thing with a cold edge, and does not ask to be looked at.
        colour *= mix(vec3(1.0), vec3(0.62, 0.70, 0.84), frost);

        // The carriage in its own window: warm and faint.
        float shade = exp(-pow(vWorld.x * 0.8, 2.0)) * exp(-pow((vWorld.y - 1.82) * 7.0, 2.0));
        colour += vec3(0.5, 0.27, 0.1) * (0.10 * shade + 0.014);
        gl_FragColor = vec4(colour, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
}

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
