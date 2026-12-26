import { BufferGeometry, CatmullRomCurve3, Color, MathUtils, SphereGeometry, TubeGeometry, Vector3 } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { growFur, tint, type Coat } from "./fur";

const { smoothstep, lerp } = MathUtils;
const SNOW = new Color("#fbf8f4");
const FROST = new Color("#9fb6d6");
const BLUSH = new Color("#f59a94");
const SOCKET = new Color("#8d8084");

export const EYES = [new Vector3(-0.47, 0.13, 1.23), new Vector3(0.47, 0.13, 1.23)];
export const MUZZLE = new Vector3(0, -0.13, 1.26);
/** Which way the quiff sweeps. */
const QUIFF = new Vector3(0.9, 0.3, 0.7);
const FACE = new Vector3(0, 0.02, 1.4);

const ellipsoid = (x: number, y: number, z: number) => new SphereGeometry(1, 64, 48).scale(x, y, z);

/** Small and round, more cub than cat. */
function earShape() {
  const g = new SphereGeometry(1, 40, 32);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const taper = 1 - 0.17 * (y + 1);
    const cup = pos.getZ(i) > 0 ? 0.55 : 1;
    pos.setXYZ(i, pos.getX(i) * 0.42 * taper, y * 0.4, pos.getZ(i) * 0.24 * taper * cup);
  }
  g.computeVertexNormals();
  return g;
}

/** Curved hairs that taper to a point, fanned along a lid's edge. */
function lashes(side: number, count: number, length: number, radius: number, thickness: number) {
  const hairs: BufferGeometry[] = [];
  for (let i = 0; i < count; i++) {
    const around = lerp(-1.12, 1.12, i / (count - 1));
    const outer = Math.sin(around) * side; // 1 at the outer corner
    // Neighbours lean together in pairs, like real lashes.
    const lean = (i % 2 ? -1 : 1) * 0.05;
    const reach = length * (0.72 + 0.5 * Math.max(outer, 0) + 0.18 * Math.cos(around)) * (i % 3 === 1 ? 0.82 : 1);
    const splay = around * 1.18 + lean;
    const root = new Vector3(Math.sin(around), 0, Math.cos(around)).multiplyScalar(radius);
    const out = new Vector3(Math.sin(splay), 0, Math.cos(splay));
    const up = Math.sign(length);
    const curve = new CatmullRomCurve3([
      root,
      root.clone().addScaledVector(out, Math.abs(reach) * 0.55).add(new Vector3(0, -0.012 * up, 0)),
      root.clone().addScaledVector(out, Math.abs(reach) * 0.95).add(new Vector3(0, Math.abs(reach) * 0.42 * up, 0)),
    ]);
    const segments = 8, sides = 5;
    const hair = new TubeGeometry(curve, segments, thickness, sides);
    const pos = hair.attributes.position;
    const p = new Vector3();
    for (let ring = 0; ring <= segments; ring++) {
      const centre = curve.getPointAt(ring / segments);
      for (let k = 0; k <= sides; k++) {
        const at = ring * (sides + 1) + k;
        p.fromBufferAttribute(pos, at).sub(centre).multiplyScalar(1 - (ring / segments) * 0.92).add(centre);
        pos.setXYZ(at, p.x, p.y, p.z);
      }
    }
    hairs.push(hair);
  }
  return mergeGeometries(hairs);
}

/** Left eye then right; longest at the outer corners. */
export const upperLashes = [-1, 1].map((s) => lashes(s, 25, 0.112, 0.214, 0.0052));
export const lowerLashes = [-1, 1].map((s) => lashes(s, 13, -0.038, 0.208, 0.0026));

/** Bridge, two soft cheeks and a chin. */
const muzzleShape = () =>
  mergeGeometries([
    ellipsoid(0.17, 0.15, 0.2).translate(0, 0.07, 0),
    ellipsoid(0.2, 0.15, 0.18).translate(-0.12, -0.05, 0),
    ellipsoid(0.2, 0.15, 0.18).translate(0.12, -0.05, 0),
    ellipsoid(0.14, 0.09, 0.12).translate(0, -0.18, 0),
  ]);

/** Rounded triangle, broad on top. */
export const noseShape = (() => {
  const g = new SphereGeometry(0.062, 32, 24);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const down = 0.5 - pos.getY(i) / 0.124;
    pos.setX(i, pos.getX(i) * (1.1 - 0.6 * down * down));
  }
  g.computeVertexNormals();
  return g;
})();

/** Edge of the lid is at y = 0: a touch of rose there, then plain fur. */
const lidColor: Coat["color"] = (p, out) => {
  const up = Math.abs(p.y) / 0.21;
  out.copy(SNOW).lerp(BLUSH, 0.3 * (1 - smoothstep(up, 0.02, 0.4)));
  out.multiplyScalar(1.1);
};
const lidFur = (seed: number): Omit<Coat, "count"> => ({
  seed,
  wild: 0.2,
  length: (p) => lerp(0.014, 0.085, smoothstep(Math.abs(p.y), 0.03, 0.2)),
  color: lidColor,
  comb: (p, out) => void out.set(p.x * 3, 0.5, 0),
});
const lidShape = (radius: number, from: number) =>
  new SphereGeometry(radius, 48, 24, 0, Math.PI * 2, from, Math.PI / 2);

const tailCurve = new CatmullRomCurve3([
  new Vector3(0, 0, 0), new Vector3(0.45, 0.02, 0), new Vector3(0.8, 0.32, 0.05),
  new Vector3(0.72, 0.72, 0.05), new Vector3(0.45, 0.72, 0.05),
]);

const eyeDistance = (p: Vector3) => Math.min(p.distanceTo(EYES[0]), p.distanceTo(EYES[1]));
/** 1 on the crown, where the quiff grows. */
const crown = (p: Vector3) => 1 - smoothstep(Math.hypot(p.x, p.z - 0.45), 0.1, 0.42);

const bodyColor: Coat["color"] = (p, out) => {
  out.copy(SNOW);
  if (p.y > 0) out.lerp(FROST, crown(p) * 0.55);
  if (p.z < 0.3) return;
  for (const s of [-1, 1]) {
    const d = Math.hypot((p.x - s * 0.8) / 1.35, p.y + 0.14);
    out.lerp(BLUSH, (1 - smoothstep(d, 0.02, 0.2)) * 0.6);
  }
  // Soft shade where eyes and muzzle sit in the fur.
  out.lerp(SOCKET, (1 - smoothstep(eyeDistance(p), 0.17, 0.36)) * 0.55);
  const under = Math.hypot(p.x / 1.5, p.y + 0.44);
  out.multiplyScalar(1 - 0.32 * (1 - smoothstep(under, 0.04, 0.32)));
};

const bodyComb: Coat["comb"] = (p, out) => {
  out.copy(p).sub(FACE);
  out.y -= 0.35 + Math.max(0, 0.4 - p.y) * 0.5;
  if (p.y > 0) out.lerp(QUIFF, crown(p) * 0.9);
};

const undercoat: Omit<Coat, "count"> = {
  seed: 1,
  length: (p) => {
    const muzzle = Math.hypot(p.x, p.y + 0.15, p.z - 1.3);
    const bare = Math.min(smoothstep(eyeDistance(p), 0.2, 0.75), smoothstep(muzzle, 0.25, 0.75));
    return lerp(0.035, 0.2, bare) + (p.y > 0 ? crown(p) * 0.2 : 0);
  },
  color: bodyColor,
  comb: bodyComb,
};

/** Sparse long hairs: a ruff below the face, the quiff, and stray flyaways. */
const guardHairs: Omit<Coat, "count"> = {
  seed: 9,
  segments: 6,
  wild: 0.42,
  tuft: 0.5,
  length: (p) => {
    if (crown(p) > 0.05 && p.y > 0) return 0.22 + crown(p) * 0.24;
    const near = Math.min(eyeDistance(p) - 0.34, Math.hypot(p.x, p.y + 0.15, p.z - 1.3) - 0.36);
    if (near < 0) return 0;
    const ruff = smoothstep(p.z, 0.1, 0.8) * (1 - smoothstep(Math.abs(p.y + 0.35), 0.45, 0.85));
    return smoothstep(near, 0, 0.3) * (0.2 + ruff * 0.16);
  },
  color: bodyColor,
  comb: bodyComb,
};

const plain = (length: number, seed: number): Omit<Coat, "count"> => ({
  seed,
  length: () => length,
  color: (_, out) => void out.copy(SNOW),
  comb: (p, out) => void out.set(p.x, -0.6, p.z * 0.3),
});

/** Every furry part: its tinted skin plus the hair growing from it. */
export function buildBarfi(density: number) {
  const part = (skin: BufferGeometry, ...coats: Coat[]) => ({
    skin: tint(skin, coats[0].color),
    coats: coats.map((coat) => growFur(skin, { ...coat, count: Math.round(coat.count * density) })),
  });
  return {
    body: part(ellipsoid(1.46, 1.37, 1.36), { ...undercoat, count: 130000 }, { ...guardHairs, count: 26000 }),
    ear: part(earShape(), {
      ...plain(0.12, 2),
      count: 17000,
      color: (p, out) => {
        const inner = smoothstep(p.z, 0.02, 0.1) * (1 - smoothstep(Math.hypot(p.x, p.y + 0.02), 0.12, 0.26));
        out.copy(SNOW).lerp(FROST, smoothstep(p.y, 0, 0.36) * 0.75).lerp(BLUSH, inner * 0.4);
      },
      comb: (p, out) => void out.set(p.x * 0.6, 1, 0),
    }),
    muzzle: part(muzzleShape(), {
      ...plain(0.036, 3),
      count: 22000,
      wild: 0.25,
      color: (p, out) => void out.copy(SNOW).lerp(SOCKET, 0.35 * (1 - smoothstep(Math.hypot(p.x * 1.4, p.y + 0.13), 0.01, 0.1))),
      comb: (p, out) => void out.set(p.x * 3, p.y - 0.1, 0),
    }),
    upperLid: part(lidShape(0.21, 0), { ...lidFur(7), count: 7000 }),
    lowerLid: part(lidShape(0.206, Math.PI / 2), { ...lidFur(8), count: 4000 }),
    brow: part(ellipsoid(0.085, 0.01, 0.02), {
      ...plain(0.04, 6),
      count: 900,
      color: (_, out) => void out.copy(SNOW).lerp(FROST, 0.45).multiplyScalar(0.6),
      comb: (p, out) => void out.set(p.x * 4, 0.3, 0),
    }),
    paw: part(ellipsoid(0.35, 0.24, 0.4), {
      ...plain(0.08, 4),
      count: 13000,
      color: (p, out) => void out.copy(SNOW).lerp(FROST, smoothstep(p.z, 0.15, 0.4) * 0.35),
    }),
    tail: part(new TubeGeometry(tailCurve, 48, 0.17, 20), {
      ...plain(0.26, 5),
      count: 34000,
      segments: 4,
      color: (p, out) => void out.copy(SNOW).lerp(FROST, smoothstep(p.y, 0.35, 0.8) * 0.9),
      comb: (p, out) => void out.set(0.4 - p.x, 0.8, 0),
    }),
  };
}
