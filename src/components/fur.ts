import {
  BufferGeometry, Color, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry,
  Float32BufferAttribute, Mesh, ShaderMaterial, Vector3,
  type WebGLProgramParametersWithUniforms,
} from "three";
import { MeshSurfaceSampler } from "three/examples/jsm/math/MeshSurfaceSampler.js";

/** Shared by every furry part; updated once per frame in Mascot.tsx. */
export const furUniforms = {
  uTime: { value: 0 },
  /** World size of one pixel at distance 1. */
  uPixel: { value: 0.001 },
  /** Hair thickness; fewer hairs are drawn thicker to cover as much. */
  uThick: { value: 1 },
  uSway: { value: new Vector3() },
  uTouch: { value: new Vector3() },
  uTouchAmount: { value: 0 },
  uPull: { value: new Vector3() },
  uPullAt: { value: new Vector3() },
  /** Higher is a tighter pinch. */
  uFocus: { value: 1.9 },
  /** Mirror point on the opposite cheek, which gets squeezed. */
  uCounterAt: { value: new Vector3() },
  /** Centres of the eyes, which ride along with a stretch instead of smearing. */
  uEyeAt: { value: [new Vector3(), new Vector3()] },
  uWind: { value: 0.1 },
  uFur: { value: new Color("#ffffff") },
  uKeyLight: { value: new Vector3() },
  uSkyLight: { value: new Vector3() },
  uGroundLight: { value: new Vector3() },
  uKickerLight: { value: new Vector3() },
};

/** Everything a stretchy material needs. */
const stretchUniforms = {
  uPull: furUniforms.uPull,
  uPullAt: furUniforms.uPullAt,
  uFocus: furUniforms.uFocus,
  uCounterAt: furUniforms.uCounterAt,
  uEyeAt: furUniforms.uEyeAt,
};

/** Drags world-space points near the grabbed cheek along with the hand. */
const STRETCH = /* glsl */ `
  uniform vec3 uPull, uPullAt, uCounterAt, uEyeAt[2];
  uniform float uFocus;
  float follow(vec3 p) {
    vec3 d = p - uPullAt;
    // Skin ahead of the hand is pushed along further, so it never folds over.
    vec3 way = uPull / (length(uPull) + 0.25);
    d -= way * max(dot(d, way), 0.0) * 0.5;
    return exp(-dot(d, d) * uFocus);
  }
  vec3 stretch(vec3 p) {
    if (dot(uPull, uPull) < 1e-7) return p;
    vec3 c = p - uCounterAt;
    float wide = 1.0 - smoothstep(2.0, 2.2, uFocus);
    float amount = follow(p);
    for (int i = 0; i < 2; i++) {
      float inside = 1.0 - smoothstep(0.24, 0.62, distance(p, uEyeAt[i]));
      amount = mix(amount, follow(uEyeAt[i]) * 0.62, inside * 0.86 * wide);
    }
    return p + uPull * (amount + 0.2 * wide * exp(-dot(c, c) * 1.6));
  }
`;

/** Studio lighting shared by hair and the skin under it, so they blend. */
const LIGHT = /* glsl */ `
  const vec3 KEY = vec3(0.438, 0.613, 0.657);
  uniform vec3 uFur, uKeyLight, uSkyLight, uGroundLight, uKickerLight;
  vec3 furLight(vec3 albedo, vec3 n, float height) {
    // Frosty tips suit white fur; on a dyed coat they become a deeper shade of it.
    float dyed = 1.0 - min(uFur.r, min(uFur.g, uFur.b)) / max(uFur.r, max(uFur.g, uFur.b));
    float cool = clamp((albedo.b - albedo.r) * 6.0, 0.0, 1.0) * clamp(dyed * 5.0, 0.0, 1.0);
    albedo = mix(albedo, vec3(albedo.r, albedo.r * 0.94, albedo.r * 0.9), cool);
    float key = smoothstep(-0.4, 1.05, dot(n, KEY));
    vec3 light = uKeyLight * key;
    light += mix(uGroundLight, uSkyLight, n.y * 0.5 + 0.5);
    light += uKickerLight * smoothstep(0.25, 1.0, dot(n, vec3(-0.93, 0.12, -0.34)));
    light *= mix(0.55, 1.0, smoothstep(-1.65, -0.5, height));
    return albedo * uFur * light;
  }
  // Rolls highlights off gently so white fur never clips.
  vec3 shoulder(vec3 c) { return c / pow(1.0 + pow(max(c, 0.0), vec3(4.0)), vec3(0.25)); }
`;

export const furMaterial = new ShaderMaterial({
  uniforms: furUniforms,
  side: DoubleSide,
  vertexShader: STRETCH + /* glsl */ `
    attribute vec3 aRoot, aNormal, aComb, aColor;
    attribute vec2 aShape; // length, random
    uniform float uTime, uTouchAmount, uPixel, uThick, uWind;
    uniform vec3 uSway, uTouch;
    varying vec3 vColor, vNormalW, vView, vTangentW;
    varying float vT, vHeight;

    vec3 strand(float t, vec3 root, vec3 n, vec3 comb, vec3 push) {
      vec3 wave = cross(n, comb) * sin(t * 5.0 + aShape.y * 6.3) * 0.16;
      return root + aShape.x * (n * t * (1.0 - 0.35 * t) + (comb + wave + push) * t * t);
    }

    void main() {
      vec3 root = (modelMatrix * vec4(aRoot, 1.0)).xyz;
      vec3 n = normalize(mat3(modelMatrix) * aNormal);
      // Hair on the far side can't be seen: skip nearly all its work.
      if (dot(n, normalize(cameraPosition - root)) < -0.3) {
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        return;
      }
      // Hairs are solid, never see-through: phones draw partial cover as a grid.
      // One too thin for a pixel is cut short or left out instead, at random.
      float finest = uPixel * distance(cameraPosition, root) * 0.5;
      float thick = 0.0036 * uThick;
      float reach = clamp((1.0 - fract(aShape.y * 91.7) * finest / thick) / 0.85, 0.0, 1.0);
      if (reach < 0.08) {
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        return;
      }
      float t = position.y * reach;
      vec3 comb = mat3(modelMatrix) * aComb;

      // Gusts roll across him from the left.
      float gust = 0.55 + 0.45 * sin(uTime * 1.7 - root.x * 1.4 + sin(uTime * 0.6) * 2.0);
      vec3 wind = uWind * vec3(
        sin(uTime * 1.3 + root.y * 2.0 + aShape.y) + max(uWind - 0.1, 0.0) * 2.6 * gust,
        0.0,
        cos(uTime * 1.1 + root.x * 2.0));
      // Fur parts and flattens around the cursor.
      vec3 away = root - uTouch;
      float touch = exp(-dot(away, away) * 9.0) * uTouchAmount;
      vec3 push = wind + uSway + (normalize(away + 1e-4) * 1.2 - n * 0.45) * touch;

      vec3 rest = root;
      root = stretch(root);
      vec3 p = strand(t, root, n, comb, push);
      vec3 tangent = strand(t + 0.05, root, n, comb, push) - p;
      vec3 toCamera = cameraPosition - p;
      vec3 side = normalize(cross(tangent, toCamera) + 1e-6);
      // Stretched skin spreads its hairs apart, so each one covers more.
      float width = thick * (1.0 - t * 0.85) * (1.0 + 0.8 * distance(rest, root));
      p += side * position.x * max(width, finest);

      vColor = aColor * (0.93 + 0.12 * aShape.y);
      vNormalW = n;
      vView = toCamera;
      vTangentW = tangent;
      vHeight = root.y;
      vT = t;
      gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    }`,
  fragmentShader: LIGHT + /* glsl */ `
    varying vec3 vColor, vNormalW, vView, vTangentW;
    varying float vT, vHeight;
    void main() {
      vec3 n = normalize(vNormalW);
      vec3 v = normalize(vView);
      vec3 hair = normalize(vTangentW);
      float across = dot(hair, KEY);
      vec3 color = furLight(vColor, n, vHeight);
      color *= mix(0.94, 1.5, smoothstep(0.0, 0.8, vT)) * mix(0.9, 1.05, sqrt(max(1.0 - across * across, 0.0)));

      float lit = smoothstep(-0.3, 0.8, dot(n, KEY));
      float along = dot(hair, normalize(KEY + v));
      color += vColor * uFur * pow(max(1.0 - along * along, 0.0), 30.0) * lit * vT * 0.07;
      // Light passing through the outermost hairs.
      float rim = pow(1.0 - max(dot(n, v), 0.0), 2.5);
      vec3 back = mix(vec3(1.0, 0.72, 0.52), vec3(1.0, 0.98, 0.95), smoothstep(-0.5, 0.4, n.x));
      color += vColor * uFur * back * (uKeyLight.r + 0.32) * rim * vT * 0.22 * smoothstep(-1.5, 0.0, vHeight);
      gl_FragColor = vec4(shoulder(color), 1.0);
      #include <colorspace_fragment>
    }`,
});

/** Surface under the fur; geometry carries its colour in `aColor`. */
export const skinMaterial = new ShaderMaterial({
  uniforms: furUniforms,
  side: DoubleSide,
  vertexShader: STRETCH + /* glsl */ `
    attribute vec3 aColor;
    varying vec3 vColor, vNormalW;
    varying float vHeight;
    void main() {
      vec4 p = modelMatrix * vec4(position, 1.0);
      vColor = aColor;
      vHeight = p.y;
      vNormalW = mat3(modelMatrix) * normal;
      gl_Position = projectionMatrix * viewMatrix * vec4(stretch(p.xyz), 1.0);
    }`,
  fragmentShader: LIGHT + /* glsl */ `
    varying vec3 vColor, vNormalW;
    varying float vHeight;
    void main() {
      gl_FragColor = vec4(shoulder(furLight(vColor, normalize(vNormalW), vHeight) * 0.95), 1.0);
      #include <colorspace_fragment>
    }`,
});

/** onBeforeCompile hook that makes a built-in material stretch with the fur. */
export function soften(shader: WebGLProgramParametersWithUniforms) {
  Object.assign(shader.uniforms, stretchUniforms);
  shader.vertexShader = shader.vertexShader
    .replace("void main() {", STRETCH + "void main() {")
    .replace(
      "#include <project_vertex>",
      `vec4 mvPosition = viewMatrix * vec4(stretch((modelMatrix * vec4(transformed, 1.0)).xyz), 1.0);
      gl_Position = projectionMatrix * mvPosition;`,
    );
}

/** Eyes are spheres scaled by this; the shader needs it for normals. */
export const EYE_SCALE: [number, number, number] = [1.14, 1.24, 0.84];

/**
 * Wet eye with real depth: the view ray is refracted through the cornea onto
 * an iris disc set back inside, so it shifts as he turns like a lens does.
 */
export const makeEyeMaterial = (side: number) =>
  new ShaderMaterial({
    uniforms: {
      ...stretchUniforms,
      uKeyLight: furUniforms.uKeyLight,
      uSkyLight: furUniforms.uSkyLight,
      uGaze: { value: new Vector3(0, 0, 1) },
      uIris: { value: new Color("#8a4a1c") },
      uPupil: { value: 1 },
      uSparkle: { value: 0 },
      /** Height of the upper lid's edge, for the shadow it casts. */
      uLidEdge: { value: 1 },
      /** -1 left, 1 right: tells the inner corner from the outer. */
      uSide: { value: side },
      uTime: furUniforms.uTime,
    },
    vertexShader: STRETCH + /* glsl */ `
      varying vec3 vDir, vNormalW, vView, vViewLocal;
      void main() {
        vec3 scale = vec3(${EYE_SCALE.map((v) => v.toFixed(3)).join(", ")});
        vec3 p = stretch((modelMatrix * vec4(position, 1.0)).xyz);
        vDir = position;
        vNormalW = mat3(modelMatrix) * (position / (scale * scale));
        vView = cameraPosition - p;
        vViewLocal = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz - position;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      const vec3 KEY = vec3(0.438, 0.613, 0.657);
      uniform vec3 uGaze, uIris, uKeyLight, uSkyLight;
      uniform float uPupil, uSparkle, uLidEdge, uSide, uTime;
      varying vec3 vDir, vNormalW, vView, vViewLocal;

      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }
      // Four-pointed glint.
      float star(vec2 p, float size) {
        p = abs(p) / size;
        return smoothstep(1.0, 0.0, pow(p.x, 0.55) + pow(p.y, 0.55));
      }

      void main() {
        const float DEPTH = 0.46;
        const float RADIUS = 0.888; // sqrt(1 - DEPTH^2)
        vec3 dir = normalize(vDir);
        vec3 n = normalize(vNormalW);
        vec3 v = normalize(vView);
        vec3 inward = refract(-normalize(vViewLocal), dir, 1.0 / 1.34);

        // Where the bent ray lands on the iris disc.
        float t = max((DEPTH - dot(dir, uGaze)) / min(dot(inward, uGaze), -0.05), 0.0);
        vec3 landed = dir + inward * t - uGaze * DEPTH;
        landed -= uGaze * dot(landed, uGaze);
        float rho = length(landed) / RADIUS;
        vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), uGaze));
        vec2 at = vec2(dot(landed, right), dot(landed, cross(uGaze, right))) / RADIUS;
        vec2 ray = at / max(rho, 1e-4);

        // Iris: two layers of radial fibres, a bright collar, a dark outer ring.
        float fine = noise(ray * 34.0 + rho * 2.0);
        float broad = noise(ray * 11.0 + 7.0 + rho * 1.2);
        // Threads wander and split instead of running dead straight.
        vec2 bent = ray + 0.05 * vec2(noise(at * 9.0), noise(at * 9.0 + 4.0));
        float thread = noise(bent * 70.0 + rho * 3.0);
        float fibres = 0.4 + 0.6 * fine * mix(0.7, 1.2, broad) + 0.32 * thread * thread;
        // Darker hollows between the threads.
        fibres *= 1.0 - 0.4 * smoothstep(0.62, 0.85, noise(at * vec2(8.0, 8.0) + ray * 5.0));
        float pupil = 0.56 * uPupil;
        float collar = smoothstep(pupil, pupil + 0.07, rho) * smoothstep(pupil + 0.3, pupil + 0.08, rho);
        vec3 iris = mix(uIris * 1.25, uIris * 0.42, smoothstep(pupil, 0.98, rho)) * fibres;
        iris += uIris * vec3(1.5, 1.25, 0.9) * collar * (0.25 + 0.4 * broad);
        // Warm flecks scattered through the middle.
        iris += (uIris + vec3(0.16, 0.1, 0.02)) * 0.9 * smoothstep(0.74, 0.92, noise(at * 17.0 + 3.0)) * smoothstep(pupil, pupil + 0.1, rho) * smoothstep(0.95, 0.75, rho);
        // Light entering top right pools on the far side of the iris.
        float pool = smoothstep(0.1, 1.0, dot(at, normalize(vec2(-0.55, -0.83)))) * smoothstep(1.02, 0.7, rho);
        iris += (uIris * 1.7 + 0.03) * pool * (0.55 + 0.6 * fine);
        iris *= 1.0 - 0.88 * smoothstep(0.8, 1.0, rho);
        iris = mix(vec3(0.004, 0.003, 0.005), iris, smoothstep(pupil - 0.035, pupil + 0.045, rho + (fine - 0.5) * 0.03));

        vec3 white = mix(vec3(0.7, 0.7, 0.73), vec3(0.62, 0.42, 0.4), smoothstep(0.55, 1.0, abs(dir.x)) * 0.6);
        // Faint veins creep in from the corners; the inner one ends in moist pink.
        float corner = smoothstep(0.5, 0.95, abs(dir.x));
        float vein = 1.0 - smoothstep(0.0, 0.07, abs(noise(vec2(dir.x * 6.0, dir.y * 15.0)) - 0.5));
        white = mix(white, vec3(0.72, 0.3, 0.3), vein * corner * 0.28);
        float duct = 1.0 - smoothstep(0.08, 0.3, length((dir.xy - vec2(-uSide * 0.86, -0.2)) * vec2(1.0, 0.8)));
        white = mix(white, vec3(0.8, 0.34, 0.36), duct * 0.85);
        vec3 color = mix(iris, white, smoothstep(0.97, 1.05, rho + step(dot(dir, uGaze), DEPTH)));
        color *= 0.45 + uKeyLight * 0.75 + uSkyLight * 0.6;

        // Shadow from the lid and lashes, and the socket all round.
        color *= 1.0 - 0.72 * smoothstep(uLidEdge - 0.62, uLidEdge - 0.02, dir.y);
        color *= 1.0 - 0.75 * smoothstep(0.8, 1.0, length(dir.xy));

        // Wet surface.
        vec3 bounce = reflect(-v, n);
        float fresnel = 0.03 + 0.55 * pow(1.0 - max(dot(n, v), 0.0), 4.0);
        color += mix(uSkyLight * 2.0, uSkyLight * 3.2, smoothstep(-0.4, 0.5, bounce.y)) * fresnel;
        vec3 boxRight = normalize(cross(vec3(0.0, 1.0, 0.0), KEY));
        vec2 box = abs(vec2(dot(bounce, boxRight), dot(bounce, cross(KEY, boxRight)))) / vec2(0.33, 0.4);
        float panel = 1.0 - smoothstep(0.82, 1.0, pow(pow(box.x, 3.5) + pow(box.y, 3.5), 1.0 / 3.5));
        color = mix(color, vec3(1.0), panel * step(0.0, dot(bounce, KEY)) * 0.97);
        color += vec3(0.75) * smoothstep(0.965, 0.985, dot(bounce, normalize(vec3(-0.62, -0.42, 0.66))));
        color += vec3(0.3) * smoothstep(0.988, 0.995, dot(bounce, normalize(vec3(-0.35, -0.68, 0.64))));
        // Tear line resting on the lower lid.
        color += vec3(0.5, 0.52, 0.55) * exp(-pow((dir.y + 0.8) / 0.045, 2.0)) * smoothstep(0.75, 0.2, abs(dir.x)) * 0.55;

        float twinkle = 0.8 + 0.2 * sin(uTime * 5.0);
        color += vec3(1.0, 0.97, 0.92) * uSparkle * twinkle *
          (star(dir.xy - uGaze.xy * 0.8 - vec2(-0.34, 0.2), 0.24) + star(dir.xy - uGaze.xy * 0.8 - vec2(0.3, -0.38), 0.17));
        gl_FragColor = vec4(min(color, 1.0), 1.0);
        #include <colorspace_fragment>
      }`,
  });

export type Coat = {
  count: number;
  seed: number;
  /** Curve resolution of each hair. */
  segments?: number;
  /** How unruly the hairs are, and how strongly tips gather into tufts. */
  wild?: number;
  tuft?: number;
  /** Strand length at a surface point; 0 leaves it bare. */
  length: (p: Vector3) => number;
  /** Writes the fur colour at a surface point. */
  color: (p: Vector3, out: Color) => void;
  /** Writes the direction the fur lies in. */
  comb: (p: Vector3, out: Vector3) => void;
};

/** Size of one tuft of fur. */
const TUFT = 0.13;

export function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Lightens the picture until the device keeps up: fewer but thicker hairs
 * first, then a lower resolution. Hairs are in random order, so any share works.
 */
class FurQuality {
  /** Part of the screen's full sharpness in use. */
  sharpness = 1;
  private coats = new Map<InstancedBufferGeometry, number>();
  private share = 1;
  private thick = 1;
  private frame = 1 / 60;
  private wait = 3;
  private steps = 0;

  /** Hair thickness to start from. */
  begin(thick: number) {
    this.thick = thick;
    furUniforms.uThick.value = thick * this.share ** -0.75;
  }

  add(geometry: InstancedBufferGeometry) {
    this.coats.set(geometry, geometry.instanceCount);
    geometry.instanceCount = Math.round(geometry.instanceCount * this.share);
  }

  update(delta: number) {
    // A long gap is a hidden tab or a one-off load, not a slow device.
    if (delta > 0.25) return;
    this.frame += (delta - this.frame) * 0.04;
    this.wait -= delta;
    if (this.wait > 0 || this.frame < 1 / 45 || this.steps >= 7) return;
    this.wait = 1.2;
    if (this.steps++ % 3 === 2) {
      this.sharpness *= 0.82;
      return;
    }
    this.share *= 0.8;
    this.begin(this.thick);
    this.coats.forEach((full, geometry) => (geometry.instanceCount = Math.round(full * this.share)));
  }
}

export const furQuality = new FurQuality();

/** Bakes a colour onto a surface for `skinMaterial`. */
export function tint(surface: BufferGeometry, color: Coat["color"]) {
  const { position } = surface.attributes;
  const data = new Float32Array(position.count * 3);
  const p = new Vector3(), c = new Color();
  for (let i = 0; i < position.count; i++) {
    color(p.fromBufferAttribute(position, i), c);
    c.toArray(data, i * 3);
  }
  return surface.setAttribute("aColor", new Float32BufferAttribute(data, 3));
}

/** Scatters tapered strands over a surface as a single instanced draw call. */
export function growFur(surface: BufferGeometry, coat: Coat) {
  const { count, segments = 3, wild = 0.4, tuft = 0.2 } = coat;
  const random = seeded(coat.seed);
  // setRandomGenerator exists at runtime but is missing from @types/three.
  const sampler = new MeshSurfaceSampler(new Mesh(surface)) as MeshSurfaceSampler & {
    setRandomGenerator(fn: () => number): void;
  };
  sampler.setRandomGenerator(random);
  sampler.build();
  const root = new Float32Array(count * 3);
  const normal = new Float32Array(count * 3);
  const comb = new Float32Array(count * 3);
  const color = new Float32Array(count * 3);
  const shape = new Float32Array(count * 2);
  const p = new Vector3(), n = new Vector3(), c = new Vector3(), shade = new Color();
  const gather = (v: number, o: number) => {
    const cell = Math.floor(v / TUFT);
    return (cell + 0.5 + Math.sin(cell * 12.9 + o) * 0.3) * TUFT - v;
  };

  let grown = 0;
  for (let i = 0; i < count; i++) {
    sampler.sample(p, n);
    const length = coat.length(p) * (0.6 + random() * 0.6);
    if (length < 0.004) continue;
    n.normalize();
    coat.comb(p, c);
    c.normalize().addScaledVector(n, -c.dot(n));
    // Ease off where the coat has no clear direction, so no bald parting forms.
    c.multiplyScalar(0.75 / Math.max(c.length(), 0.45));
    // Neighbouring tips lean together into tufts, as real fur does.
    const pinch = tuft / Math.max(length, 0.08);
    c.x += (random() - 0.5) * wild * 2 + gather(p.x, p.y * 3) * pinch;
    c.y += (random() - 0.5) * wild * 2 + gather(p.y, p.z * 3) * pinch;
    c.z += (random() - 0.5) * wild * 2 + gather(p.z, p.x * 3) * pinch;
    coat.color(p, shade);
    // Tufts catch the light in the middle and fall into shade between them.
    const apart = Math.hypot(gather(p.x, p.y * 3), gather(p.y, p.z * 3), gather(p.z, p.x * 3)) / TUFT;
    if (length > 0.06) shade.multiplyScalar(1.04 - 0.16 * Math.min(apart, 1) ** 2);
    p.toArray(root, grown * 3);
    n.toArray(normal, grown * 3);
    c.toArray(comb, grown * 3);
    shade.toArray(color, grown * 3);
    shape[grown * 2] = length;
    shape[grown * 2 + 1] = random();
    grown++;
  }

  const blade: number[] = [];
  const index: number[] = [];
  for (let s = 0; s <= segments; s++) {
    blade.push(-1, s / segments, 0, 1, s / segments, 0);
    if (s < segments) index.push(s * 2, s * 2 + 1, s * 2 + 2, s * 2 + 1, s * 2 + 3, s * 2 + 2);
  }
  const geometry = new InstancedBufferGeometry();
  geometry.instanceCount = grown;
  geometry.setIndex(index);
  geometry.setAttribute("position", new Float32BufferAttribute(blade, 3));
  geometry.setAttribute("aRoot", new InstancedBufferAttribute(root, 3));
  geometry.setAttribute("aNormal", new InstancedBufferAttribute(normal, 3));
  geometry.setAttribute("aComb", new InstancedBufferAttribute(comb, 3));
  geometry.setAttribute("aColor", new InstancedBufferAttribute(color, 3));
  geometry.setAttribute("aShape", new InstancedBufferAttribute(shape, 2));
  furQuality.add(geometry);
  return geometry;
}
