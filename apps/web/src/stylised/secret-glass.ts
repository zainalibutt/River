import * as THREE from 'three'
import { FAR, HALF, HEAD, NEAR, SILL } from './carriage'
import { COACH, ENGINE, FIRST, PASSENGER, PITCH } from './secret'

/**
 * What the other train looks like: one sheet just inside each window, worked out for the eye that is
 * looking through it, so it stands three paces off the glass and slides against the country behind.
 */

const n = (x: number) => x.toFixed(4)

export const ghostMaterial = () =>
  new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: {
      time: { value: 0 },
      sky: { value: 0 },
      train: { value: 0 },
      front: { value: 0 },
      hand: { value: 0 },
      hat: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorld;
      void main() { vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }
    `,
    fragmentShader: /* glsl */ `
      uniform float time, sky, train, front, hand, hat;
      varying vec3 vWorld;
      float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
      float hash2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(float x) { float i = floor(x); float f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(hash(i), hash(i + 1.0), f); }
      float noise2(vec2 p) {
        vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x), mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), f.x), f.y);
      }

      // Three curtains of light, each hung along its own fold and combed into rays.
      vec3 curtains(float across, float up) {
        vec3 sum = vec3(0.0);
        for (int i = 0; i < 3; i++) {
          float k = float(i);
          float x = across * (1.15 + 0.4 * k) + k * 7.3 + time * (0.014 + 0.008 * k);
          float fold = noise(x * 1.9 + time * 0.045) + 0.45 * noise(x * 4.7 - time * 0.08);
          float v = up - (0.045 + 0.05 * k + 0.11 * (fold - 0.62));
          float ray = 0.16 + 0.84 * pow(noise(x * 44.0 + 16.0 * fold + k * 5.0), 1.7);
          ray *= 0.45 + 0.75 * noise(x * 7.0 + time * 0.22 + k);
          float tall = 0.075 + 0.13 * noise(x * 8.0 + 3.0 + time * 0.12);
          float here = smoothstep(-0.014, 0.006, v) * exp(-max(v, 0.0) / tall);
          vec3 c = mix(vec3(0.16, 0.86, 0.62), vec3(0.34, 0.26, 0.86), smoothstep(0.02, 0.2, v));
          c = mix(c, vec3(0.72, 1.0, 0.9), 0.55 * exp(-abs(v) * 55.0));
          sum += c * here * ray * (1.0 - 0.2 * k);
        }
        return sum;
      }

      // Laid over a picture already made for the screen, faint light counts for far too much: only what is bright is let be bright.
      vec3 shone(vec3 c) { return c * c / (c + 0.26); }

      float box(vec2 p, vec2 half_, float r) { vec2 q = abs(p) - half_ + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
      float bar(vec2 p, vec2 a, vec2 b, float r) { vec2 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)) - r; }
      float egg(vec2 p, vec2 r) { float k = length(p / r); return (k - 1.0) * min(r.x, r.y); }
      float heart(vec2 p) {
        p.x = abs(p.x);
        float lobes = length(p - vec2(0.40, 0.28)) - 0.44;
        // Below the lobes, two straight sides down to the point.
        vec2 q = p - vec2(0.0, -0.86);
        float side = max(dot(q, vec2(0.785, -0.62)), p.y - 0.28);
        return min(lobes, max(side, -p.x - 1.0));
      }
      float foot(vec2 p) { return max(max(abs(p.x) - 0.07 - 0.26 * smoothstep(-0.35, -0.86, p.y), p.y + 0.1), -0.86 - p.y); }
      float suit(vec2 p, float which) {
        if (which < 0.5) return min(heart(vec2(p.x, -p.y + 0.04)), foot(p));
        if (which < 1.5) return heart(p + vec2(0.0, 0.08));
        if (which < 2.5) return (abs(p.x) / 0.66 + abs(p.y) / 0.9 - 1.0) * 0.53;
        float leaves = min(length(p - vec2(0.0, 0.42)), min(length(p - vec2(0.38, -0.12)), length(p - vec2(-0.38, -0.12)))) - 0.35;
        return min(min(leaves, length(p) - 0.2), foot(p));
      }

      // Somebody travelling alone, from the waist up, and a hat.
      float traveller(vec2 p) {
        vec2 head = vec2(0.0, 1.5 - 0.018 * hat);
        float d = egg(p - head, vec2(0.1, 0.132));
        d = min(d, box(p - vec2(0.0, 1.36), vec2(0.062, 0.09), 0.03));
        // A greatcoat: sloping shoulders, and the collar turned up.
        float slope = 1.27 - 0.95 * p.x * p.x - 0.4 * smoothstep(0.23, 0.34, abs(p.x));
        d = min(d, max(max(p.y - slope, abs(p.x) - 0.29 - 0.06 * (1.1 - p.y)), 0.6 - p.y) * 0.75);
        d = min(d, box(vec2(abs(p.x) - 0.08 - 0.25 * (p.y - 1.3), p.y - 1.3), vec2(0.024, 0.055), 0.018));
        // Off the head, out to the side, and tipped as it goes.
        vec2 at = head + vec2(0.0, 0.075) + vec2(0.215, 0.115) * hat;
        float turn = -0.62 * hat;
        vec2 h = p - at;
        h = vec2(cos(turn) * h.x + sin(turn) * h.y, -sin(turn) * h.x + cos(turn) * h.y);
        d = min(d, egg(h, vec2(0.205, 0.027)));
        d = min(d, box(h - vec2(0.0, 0.078), vec2(0.108 - 0.12 * h.y, 0.082), 0.03));
        vec2 grip = mix(vec2(0.2, 0.98), at + vec2(0.16, -0.012), hand);
        vec2 elbow = mix(vec2(0.32, 0.98), vec2(0.42, 1.2), hand);
        d = min(d, bar(p, vec2(0.23, 1.13), elbow, 0.068));
        d = min(d, bar(p, elbow, grip, 0.05));
        return d;
      }

      void main() {
        vec3 ray = normalize(vWorld - cameraPosition);
        float away = max(0.05, abs(ray.z));
        float up = ray.y / away;
        float across = ray.x / away;

        // The lights are over the mountains, and again in the lake, where the water breaks them up.
        const float SHORE = -0.023;
        vec3 light = curtains(across, up) * 0.5 * smoothstep(0.012, 0.085, up);
        float under = SHORE - up;
        if (under > 0.0) {
          float stir = noise2(vec2(across * 34.0 + time * 0.7, up * 260.0 + time * 1.5)) - 0.5;
          light += curtains(across + stir * 0.045, under * 1.25 + 0.035 + stir * 0.05) * 0.62 * smoothstep(0.19, 0.05, under) * (0.75 + 0.7 * stir);
        }
        light += vec3(0.08, 0.3, 0.27) * 0.42 * exp(-abs(up - SHORE) * 17.0);
        light *= sky;
        float solid = 0.0;
        vec3 body = vec3(0.0);

        if (vWorld.z < 0.0 && train > 0.0) {
          const float OFF = 2.35;
          const float DEEP = 0.62;
          vec2 at = vec2(vWorld.x + across * OFF, vWorld.y + up * OFF);
          vec2 in_ = at + vec2(across, up) * DEEP;
          float s = front - at.x;
          float y = at.y;
          float w = 0.006 + 1.2 * fwidth(y);
          float q = s - ${n(ENGINE)};
          float coach = floor(q / ${n(COACH)});
          float l = q - coach * ${n(COACH)};
          bool engine = s < ${n(ENGINE - 0.35)};
          const float LONG = ${n(COACH - 0.45)};
          float tail = ${n(ENGINE + 3 * COACH)};

          // The outline: a nose like a drop of water, then coaches with a rounded roof.
          float top = 2.46;
          float ends = 1.0;
          if (engine) {
            float k = clamp(1.0 - s / 3.6, 0.0, 1.0);
            top = 0.5 + 1.98 * sqrt(1.0 - k * k);
            ends = smoothstep(-w, w, s);
          } else {
            float e = min(l, LONG - l);
            top -= 0.2 * pow(clamp(1.0 - e / 0.5, 0.0, 1.0), 2.0);
            ends = smoothstep(-w, w, e) * step(0.0, q) * step(coach, 2.5);
          }
          float shell = ends * smoothstep(w, -w, y - top) * smoothstep(0.3, 0.52, y);
          float flow = noise2(vec2(s * 0.9 + time * 1.4, y * 5.0));
          body = mix(vec3(0.003, 0.010, 0.02), vec3(0.012, 0.045, 0.07), smoothstep(0.4, 2.5, y)) * (0.6 + 0.8 * flow);
          // Lines of light where metal would shine.
          float belt = exp(-abs(y - 0.79) * 95.0) + exp(-abs(y - 2.13) * 95.0);
          float rim = exp(-abs(y - top) * 34.0);
          vec3 lines = vec3(0.42, 0.86, 1.0) * ends * (belt * (0.35 + 0.65 * flow) * shell + 0.75 * rim);
          solid = shell * 0.86;

          vec3 glow = lines;
          if (engine) {
            // Slats swept back from the nose, and one round window for whoever drives.
            float slat = exp(-abs(fract((y - 0.95) * 5.2 + 0.02 * s) - 0.5) * 16.0) * smoothstep(1.2, 2.4, s) * smoothstep(5.4, 3.4, s) * step(0.95, y) * step(y, 1.9);
            glow += vec3(0.3, 0.7, 0.9) * slat * shell * 0.55;
            float port = length(vec2(s - 6.2, y - 1.5)) - 0.33;
            glow += vec3(0.62, 0.92, 1.0) * (0.75 * smoothstep(w, -w, port) + 0.6 * exp(-abs(port) * 40.0) + 0.16 * exp(-max(port, 0.0) * 5.0));
          } else if (coach < 2.5 && q > 0.0) {
            float pane = clamp(floor((l - ${n(FIRST - PITCH / 2)}) / ${n(PITCH)}), 0.0, 3.0);
            float mid = ${n(FIRST)} + pane * ${n(PITCH)};
            float d = box(vec2(l - mid, y - 1.4), vec2(0.76, 0.52), 0.2);
            float glass = smoothstep(w, -w, d);
            // Seen through that window, a little further off.
            vec2 p = vec2(in_.x - (front - ${n(ENGINE)} - coach * ${n(COACH)} - mid), in_.y);
            float own = coach * 4.0 + pane;
            float alone = 1.0 - step(0.5, abs(own - 5.0));
            float near = length((p - vec2(0.0, 1.78)) * vec2(0.75, 1.0));
            vec3 lit = mix(vec3(0.018, 0.075, 0.125), vec3(0.42, 0.74, 0.86), exp(-near * 2.3));
            vec3 warm = mix(vec3(0.085, 0.03, 0.01), vec3(0.95, 0.5, 0.17), exp(-length(p - vec2(-0.36, 1.36)) * 2.0));
            vec3 room = mix(lit, warm, alone);
            float drape = smoothstep(0.5, 0.7, abs(p.x) + 0.05 * sin(p.y * 7.0)) * (0.75 + 0.25 * sin(p.x * 70.0));
            room *= 1.0 - 0.62 * drape;
            if (own < 3.5) {
              float f = suit((p - vec2(0.0, 1.4)) / 0.43, own) * 0.43;
              float red = step(0.5, own) * step(own, 2.5);
              vec3 ink = mix(vec3(0.002, 0.008, 0.016), vec3(0.17, 0.006, 0.03), red);
              room = mix(room, ink, smoothstep(w, -w, f));
              room += mix(vec3(0.5, 0.9, 1.0), vec3(1.0, 0.42, 0.5), red) * 0.55 * exp(-abs(f) * 70.0);
            } else if (alone > 0.5) {
              float shade = max(abs(p.x + 0.44) - 0.06 - 0.12 * (1.42 - p.y), abs(p.y - 1.32) - 0.07);
              room += vec3(1.0, 0.62, 0.24) * (0.8 * smoothstep(w, -w, shade) + 0.22 * exp(-max(shade, 0.0) * 9.0));
              room = mix(room, vec3(0.05, 0.022, 0.012), smoothstep(w, -w, bar(p, vec2(-0.44, 1.26), vec2(-0.44, 0.9), 0.008)));
              float f = traveller(p);
              room = mix(room, vec3(0.007, 0.004, 0.005), smoothstep(w, -w, f));
              room += vec3(1.0, 0.6, 0.28) * 0.3 * exp(-abs(f) * 80.0) * smoothstep(0.35, -0.3, p.x);
            } else {
              // Nobody: an empty table and a lamp left on.
              room *= 0.3 + 0.3 * hash(own + 3.0);
              float chair = box(vec2(abs(p.x) - 0.42, p.y - 0.98), vec2(0.15, 0.26), 0.09);
              room = mix(room, vec3(0.01, 0.03, 0.05), 0.85 * smoothstep(w, -w, chair));
            }
            body = mix(body, room, glass);
            solid = max(solid, glass * ends * 0.94);
            vec3 tint = mix(vec3(0.42, 0.82, 1.0), vec3(1.0, 0.62, 0.28), alone);
            glow *= 1.0 - glass;
            glow += tint * ends * (0.6 * exp(-abs(d) * 60.0) + 0.17 * exp(-max(d, 0.0) * 5.5) * (1.0 - glass));
          }
          // The lamp on its nose, the cone it throws, and the one lantern hung on the back.
          vec2 nose = vec2(s - 0.42, y - 1.28);
          glow += vec3(0.8, 0.97, 1.0) * (1.5 * exp(-dot(nose, nose) * 60.0) + 0.5 * exp(-length(nose) * 3.2));
          if (s < 0.42) {
            float ahead = 0.42 - s;
            float wide = 0.1 + 0.2 * ahead;
            glow += vec3(0.4, 0.72, 0.85) * 0.42 * exp(-ahead * 0.3) * exp(-pow(nose.y / wide, 2.0)) * (0.75 + 0.5 * noise2(vec2(s * 1.5 - time * 3.0, y * 3.0)));
          }
          float lantern = length(vec2(s - tail - 0.12, y - 1.2));
          glow += vec3(1.0, 0.3, 0.12) * (1.3 * exp(-lantern * lantern * 160.0) + 0.42 * exp(-lantern * 4.0));
          // It has no wheels that anybody can see, only what it is running through; and steam.
          float along = smoothstep(-1.5, 1.5, s) * smoothstep(tail + 5.0, tail - 1.0, s);
          float mist = noise2(vec2(s * 0.8 + time * 2.6, y * 2.6 - time * 0.2)) * 0.6 + noise2(vec2(s * 2.1 + time * 4.0, y * 5.0)) * 0.4;
          glow += vec3(0.3, 0.6, 0.72) * along * mist * 0.75 * exp(-pow((y - 0.24) * 2.6, 2.0));
          float back = s - 1.6;
          float plume = smoothstep(0.0, 1.0, back) * exp(-back * 0.11) * exp(-pow((y - 2.75 - 0.05 * back) / (0.2 + 0.05 * back), 2.0));
          glow += vec3(0.5, 0.74, 0.86) * plume * 0.8 * noise2(vec2(back * 1.1 + time * 2.2, y * 3.5 - time * 0.5));
          // Snow it has lifted off the line.
          vec2 grid = vec2(s * 2.6 + time * 5.0, y * 5.0 + 0.6 * sin(s + time * 2.0));
          float flake = hash2(floor(grid));
          vec2 bit = fract(grid) - 0.5 - 0.6 * (vec2(hash2(floor(grid) + 3.0), hash2(floor(grid) + 7.0)) - 0.5);
          glow += vec3(0.7, 0.92, 1.0) * along * step(0.9, flake) * smoothstep(0.16, 0.03, length(bit * vec2(0.5, 1.0))) * 0.7 * smoothstep(2.6, 0.4, y);
          solid *= train;
          light = light * (1.0 - solid) + glow * train;
        }
        gl_FragColor = vec4(shone(light) + body * solid, solid);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })

/** One sheet inside each side's glass, clear of the country drawn on it and behind the frames. */
export function ghostSheets(): THREE.BufferGeometry {
  const [wide, tall, mid] = [HALF, (HEAD - SILL + 0.2) / 2, (SILL + HEAD) / 2]
  const at: number[] = []
  for (const [z, side] of [
    [FAR - 0.044, 1],
    [NEAR + 0.044, -1],
  ] as const) {
    const [a, b] = [-wide * side, wide * side]
    for (const [x, y] of [
      [a, -tall],
      [b, -tall],
      [b, tall],
      [a, -tall],
      [b, tall],
      [a, tall],
    ] as const)
      at.push(x, mid + y, z)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(at, 3))
  return geometry
}

/** Seconds at which each suit is level with somebody in the viewer's chair, for whoever is listening. */
export const SUITS = [0, 1, 2, 3].map((k) => ENGINE + FIRST + k * PITCH)
export { PASSENGER }
