import {
  CylinderGeometry, DirectionalLight, ExtrudeGeometry, HemisphereLight, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  PlaneGeometry, PointLight, Scene, Shape, SphereGeometry, TorusGeometry, Color,
  type BufferGeometry, type Material,
} from "three";
import { seeded } from "./fur";
import { FLOOR } from "./room";

const DAY = {
  wall: "#8fb0de", floor: "#a9c1e6", outer: "#dce7f8", middle: "#f3b9c3", inner: "#6f97d2", deep: "#5580c2",
  plinth: "#fbf3f0", step: "#f0aebb", cloud: "#ffffff", ball: "#f7c9cf", star: "#fff0c9",
};
const NIGHT: typeof DAY = {
  wall: "#2a3570", floor: "#303c7c", outer: "#5668b0", middle: "#8a5f9c", inner: "#1c2558", deep: "#131a44",
  plinth: "#8f9ad0", step: "#6d5296", cloud: "#6c7cc0", ball: "#a274a8", star: "#ffe2a0",
};

/** Upright arch, flat at the bottom. */
function arch(radius: number, legs: number) {
  const shape = new Shape();
  shape.moveTo(-radius, -legs);
  shape.lineTo(-radius, 0);
  shape.absarc(0, 0, radius, Math.PI, 0, true);
  shape.lineTo(radius, -legs);
  shape.closePath();
  return new ExtrudeGeometry(shape, { depth: 0.35, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 5, curveSegments: 72 });
}

function starShape(size: number) {
  const shape = new Shape();
  for (let i = 0; i < 10; i++) {
    const angle = (i / 10) * Math.PI * 2 + Math.PI / 2;
    const reach = i % 2 ? size * 0.5 : size;
    if (i) shape.lineTo(Math.cos(angle) * reach, Math.sin(angle) * reach);
    else shape.moveTo(Math.cos(angle) * reach, Math.sin(angle) * reach);
  }
  shape.closePath();
  return new ExtrudeGeometry(shape, { depth: 0.08, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 4 });
}

/** Barfi's own set: frost blue, blush pink and cream, taken from his fur. */
export function buildStudio(night: boolean) {
  const colors = night ? NIGHT : DAY;
  const scene = new Scene();
  scene.background = new Color(colors.wall);
  const random = seeded(14);
  const matte = (color: string, roughness = 0.75) => new MeshStandardMaterial({ color, roughness });
  const add = (geometry: BufferGeometry, material: Material, x: number, y: number, z: number) => {
    const mesh = new Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  };
  const ground = FLOOR - 0.62;

  add(new PlaneGeometry(60, 40), matte(colors.wall, 1), 0, 6, -8);
  add(new PlaneGeometry(60, 40), matte(colors.floor, 0.9), 0, ground, 0).rotation.x = -Math.PI / 2;

  // Nested arches frame him; the deep blue middle is what makes white fur pop.
  add(arch(4.3, 5), matte(colors.outer), 0, -0.55, -6.2);
  add(arch(3.7, 5), matte(colors.middle), 0, -0.55, -5.95);
  add(arch(3.15, 5), matte(colors.inner), 0, -0.55, -5.7);
  add(arch(2.6, 5), matte(colors.deep), 0, -0.55, -5.45);

  // Two-step plinth with soft rims.
  const plinth = (radius: number, top: number, height: number, color: string) => {
    add(new CylinderGeometry(radius, radius, height, 128), matte(color, 0.6), 0, top - height / 2, 0);
    add(new TorusGeometry(radius, 0.055, 16, 128), matte(color, 0.6), 0, top - 0.055, 0).rotation.x = Math.PI / 2;
  };
  plinth(2.85, FLOOR, 0.3, colors.plinth);
  plinth(3.5, FLOOR - 0.3, 0.32, colors.step);

  // Clouds
  const cloud = (x: number, y: number, z: number, size: number) => {
    const puffs = [[0, 0, 0.62], [0.62, -0.1, 0.46], [-0.62, -0.08, 0.48], [0.28, 0.34, 0.44], [-0.28, 0.28, 0.4], [1.05, -0.22, 0.3], [-1.05, -0.2, 0.32]];
    for (const [px, py, radius] of puffs)
      add(new SphereGeometry(radius * size, 40, 28), matte(colors.cloud, 1), x + px * size, y + py * size, z + random() * 0.15);
  };
  cloud(-5.6, 0.3, -4.6, 1.25);
  cloud(5.9, 1.5, -5.2, 1.15);
  cloud(-7.4, 3, -6.4, 0.9);
  cloud(4.9, ground + 0.5, -3.4, 1);
  cloud(-4.7, ground + 0.45, -2.6, 0.85);
  cloud(8.4, ground + 0.6, -5, 1.3);

  // Balls on the floor
  const balls: [number, number, number, string][] = [
    [-6.6, -3.2, 0.55, colors.ball], [6.9, -2.4, 0.42, colors.step], [-3.95, -1.1, 0.24, colors.plinth],
    [4.25, -0.9, 0.3, colors.ball], [-7.9, -1.8, 0.34, colors.outer], [7.9, -3.6, 0.7, colors.outer],
  ];
  for (const [x, z, radius, color] of balls) add(new SphereGeometry(radius, 48, 32), matte(color, 0.35), x, ground + radius, z);

  // Hanging stars
  const bright = night ? new MeshBasicMaterial({ color: new Color(colors.star).multiplyScalar(3) }) : matte(colors.star, 0.4);
  const string = matte(colors.outer);
  const stars: [number, number, number, number][] = [[-4.5, 2.5, -4.4, 0.32], [-6.2, 1.9, -5, 0.24], [4.4, 2.7, -4.6, 0.26], [6.6, 3, -5.4, 0.34], [-2.9, 3.1, -4.8, 0.18]];
  for (const [x, y, z, size] of stars) {
    add(starShape(size), bright, x, y, z).rotation.z = random() * 0.5 - 0.25;
    add(new CylinderGeometry(0.012, 0.012, 6, 6), string, x, y + 3 + size, z);
  }

  scene.add(new HemisphereLight(night ? "#7f8fe0" : "#eef4ff", night ? "#5b3f78" : "#f4c4cc", night ? 1.1 : 1.75));
  const key = new DirectionalLight(night ? "#aebcff" : "#fff1e2", night ? 1.1 : 2);
  key.position.set(5, 8, 7);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.radius = 7;
  Object.assign(key.shadow.camera, { left: -12, right: 12, top: 10, bottom: -8, far: 30 });
  scene.add(key);
  // Glow behind him, inside the arch.
  const glow = new PointLight(night ? "#ff9fb0" : "#ffc2cc", night ? 40 : 22, 12, 1.6);
  glow.position.set(-1.6, -0.6, -3.6);
  scene.add(glow);
  return scene;
}
