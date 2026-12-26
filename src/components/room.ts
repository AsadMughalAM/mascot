import {
  BoxGeometry, CanvasTexture, CapsuleGeometry, CatmullRomCurve3, CircleGeometry, Color, CylinderGeometry,
  DirectionalLight, HemisphereLight, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, PointLight,
  RepeatWrapping, Scene, SphereGeometry, SRGBColorSpace, TubeGeometry, Vector3,
  type BufferGeometry, type Material, type Texture,
} from "three";
import { seeded } from "./fur";

export const FLOOR = -1.57;
const WALL = -7;

function paint(width: number, height: number, draw: (c: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext("2d")!);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function woodFloor() {
  const random = seeded(11);
  const texture = paint(1024, 1024, (c) => {
    for (let row = 0; row < 8; row++) {
      const offset = random() * 512;
      for (let plank = -1; plank < 3; plank++) {
        const x = plank * 512 + offset;
        const tone = 27 + random() * 9;
        c.fillStyle = `hsl(${24 + random() * 5} 42% ${tone}%)`;
        c.fillRect(x, row * 128, 512, 128);
        for (let i = 0; i < 26; i++) {
          c.strokeStyle = `hsl(22 45% ${tone - 9 + random() * 13}% / 0.35)`;
          c.lineWidth = 0.6 + random() * 1.8;
          const y = row * 128 + random() * 128;
          c.beginPath();
          c.moveTo(x, y);
          c.bezierCurveTo(x + 170, y + random() * 14 - 7, x + 340, y + random() * 14 - 7, x + 512, y);
          c.stroke();
        }
        c.fillStyle = "#1c0f08";
        c.fillRect(x, row * 128, 3, 128);
      }
      c.fillStyle = "#1c0f08";
      c.fillRect(0, row * 128, 1024, 3);
    }
  });
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.repeat.set(5, 5);
  return texture;
}

const rug = () => {
  const random = seeded(5);
  return paint(1024, 1024, (c) => {
    const bands: [number, string][] = [[512, "#d9cbb2"], [470, "#2f5f5c"], [430, "#d9cbb2"], [395, "#3b706b"], [150, "#d9cbb2"], [128, "#3b706b"]];
    for (const [radius, colour] of bands) {
      c.fillStyle = colour;
      c.beginPath();
      c.arc(512, 512, radius, 0, Math.PI * 2);
      c.fill();
    }
    // Woven pile.
    for (let i = 0; i < 60000; i++) {
      c.fillStyle = random() > 0.5 ? "rgb(255 255 255 / 0.09)" : "rgb(0 0 0 / 0.13)";
      c.fillRect(random() * 1024, random() * 1024, 2, 5);
    }
  });
};

const codeScreen = () => {
  const random = seeded(8);
  return paint(512, 320, (c) => {
    c.fillStyle = "#10182a";
    c.fillRect(0, 0, 512, 320);
    const colours = ["#7fd6c2", "#ffb765", "#8fb4ff", "#e98bb0", "#c9d3e6"];
    for (let line = 0; line < 15; line++) {
      let x = 24 + Math.floor(random() * 4) * 22;
      for (let word = 0; word < 2 + random() * 3; word++) {
        const width = 24 + random() * 80;
        c.fillStyle = colours[Math.floor(random() * colours.length)];
        c.fillRect(x, 18 + line * 20, width, 8);
        x += width + 12;
      }
    }
  });
};

const skyView = (night: boolean) =>
  paint(256, 256, (c) => {
    const sky = c.createLinearGradient(0, 0, 0, 256);
    const stops = night ? ["#0c1433", "#1d2a5c", "#3a4583"] : ["#5f7fae", "#e9b48c", "#f7cf96"];
    stops.forEach((colour, i) => sky.addColorStop(i / 2, colour));
    c.fillStyle = sky;
    c.fillRect(0, 0, 256, 256);
    if (!night) return;
    const random = seeded(21);
    c.fillStyle = "#ffffff";
    for (let i = 0; i < 40; i++) c.fillRect(random() * 256, random() * 200, 2, 2);
    c.fillStyle = "#fff3d0";
    c.beginPath();
    c.arc(180, 70, 22, 0, Math.PI * 2);
    c.fill();
  });

/** A cosy coder's room, built around the spot where Barfi sits. */
export function buildRoom(night: boolean) {
  const scene = new Scene();
  scene.background = new Color("#1a1410");
  const random = seeded(3);
  const matte = (color: string, roughness = 0.85, metalness = 0) => new MeshStandardMaterial({ color, roughness, metalness });
  const glow = (color: string, power: number, map?: Texture) =>
    new MeshBasicMaterial({ color: new Color(color).multiplyScalar(power), map: map ?? null });
  const add = (geometry: BufferGeometry, material: Material, x: number, y: number, z: number) => {
    const mesh = new Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = !(material instanceof MeshBasicMaterial);
    scene.add(mesh);
    return mesh;
  };
  const box = (w: number, h: number, d: number, material: Material, x: number, y: number, z: number) =>
    add(new BoxGeometry(w, h, d), material, x, y, z);

  // Shell
  add(new PlaneGeometry(40, 40), new MeshStandardMaterial({ map: woodFloor(), roughness: 0.5 }), 0, FLOOR, 0).rotation.x = -Math.PI / 2;
  add(new PlaneGeometry(40, 16), matte("#4d625c"), 0, 5, WALL);
  box(40, 0.4, 0.12, matte("#d8cdb9"), 0, FLOOR + 0.2, WALL + 0.06);
  add(new CircleGeometry(3.3, 96), new MeshStandardMaterial({ map: rug(), roughness: 1 }), 0, FLOOR + 0.006, 0.1).rotation.x = -Math.PI / 2;

  // Window
  const frame = matte("#e6dcc8", 0.6);
  add(new PlaneGeometry(3.6, 3.8), glow("#ffffff", night ? 1.8 : 2.1, skyView(night)), -5, 1.9, WALL + 0.04);
  for (const x of [-6.85, -5, -3.15]) box(x === -5 ? 0.1 : 0.18, 4, 0.16, frame, x, 1.9, WALL + 0.1);
  for (const y of [0, 2.2, 3.85]) box(3.9, y === 2.2 ? 0.1 : 0.18, 0.16, frame, -5, y, WALL + 0.1);
  box(4.2, 0.12, 0.5, frame, -5, -0.1, WALL + 0.25);
  const curtain = matte("#b98a5c", 1);
  for (const side of [-7.3, -2.7])
    for (let i = 0; i < 5; i++) add(new CapsuleGeometry(0.13, 4.9, 4, 10), curtain, side + (i - 2) * 0.19, 1.5, WALL + 0.4);

  // Desk, monitor, lamp and mug
  const oak = matte("#8b5a34", 0.6);
  const dark = matte("#23252b", 0.4, 0.3);
  box(4.6, 0.14, 1.5, oak, 5.6, 0.15, WALL + 1.2);
  for (const x of [3.5, 7.7]) box(0.14, 1.7, 1.2, oak, x, FLOOR + 0.83, WALL + 1.2);
  box(2.2, 1.4, 0.09, dark, 5.2, 1.3, WALL + 1);
  add(new PlaneGeometry(2.06, 1.26), glow("#ffffff", 1.5, codeScreen()), 5.2, 1.3, WALL + 1.06);
  box(0.16, 0.4, 0.1, dark, 5.2, 0.42, WALL + 0.95);
  add(new CylinderGeometry(0.32, 0.32, 0.05, 32), dark, 5.2, 0.25, WALL + 1);
  add(new CylinderGeometry(0.04, 0.04, 1.1, 12), dark, 7.1, 0.75, WALL + 1.1);
  add(new CylinderGeometry(0.28, 0.48, 0.55, 32), glow("#ffc27a", 3.2), 7.1, 1.45, WALL + 1.1);
  add(new CylinderGeometry(0.13, 0.11, 0.28, 24), matte("#c65f3e", 0.4), 3.85, 0.36, WALL + 1.5);

  // Shelf of books
  box(4, 0.1, 0.6, oak, 5.5, 2.75, WALL + 0.32);
  const spines = ["#b5523b", "#d9a441", "#3f7f7a", "#e2d6c0", "#54607f", "#7d4a5c"];
  for (let x = 3.75; x < 6.6; ) {
    const width = 0.13 + random() * 0.14;
    const height = 0.65 + random() * 0.4;
    box(width, height, 0.42, matte(spines[Math.floor(random() * spines.length)]), x + width / 2, 2.8 + height / 2, WALL + 0.34);
    x += width + 0.015;
  }

  // Plant
  add(new CylinderGeometry(0.55, 0.4, 0.9, 32), matte("#c9b79c"), -8.4, FLOOR + 0.45, WALL + 1.5);
  for (let i = 0; i < 26; i++) {
    const angle = random() * Math.PI * 2;
    const reach = 0.5 + random() * 0.9;
    const leaf = add(new SphereGeometry(1, 16, 12), matte(i % 3 ? "#3f6f48" : "#5b8a4d", 0.6),
      -8.4 + Math.cos(angle) * reach * 0.8, FLOOR + 1.5 + random() * 2.2, WALL + 1.5 + Math.sin(angle) * reach * 0.6);
    leaf.scale.set(0.42, 0.14, 0.22);
    leaf.rotation.set(random() - 0.5, -angle, 0.5 + random() * 0.6);
  }

  // String lights: the lens blur turns these into soft discs.
  const wire = new CatmullRomCurve3([-10, -7.5, -5, -2.5, 0, 2.5, 5, 7.5, 10].map((x, i) => new Vector3(x, i % 2 ? 3.75 : 4.45, WALL + 0.6)));
  add(new TubeGeometry(wire, 80, 0.015, 6), dark, 0, 0, 0);
  for (let i = 0; i <= 34; i++) {
    const at = wire.getPoint(i / 34);
    add(new SphereGeometry(0.07, 12, 10), glow("#ffb45e", 14), at.x, at.y - 0.12, at.z);
  }

  // Lighting: warm key from the front right, cool dusk from the window.
  scene.add(night ? new HemisphereLight("#7f90c8", "#5c3c2a", 1) : new HemisphereLight("#b9c8d8", "#6b4a33", 0.9));
  const key = new DirectionalLight(night ? "#ffb877" : "#ffe2bd", night ? 0.95 : 1.7);
  key.position.set(5, 8, 7);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.radius = 6;
  Object.assign(key.shadow.camera, { left: -12, right: 12, top: 10, bottom: -8, far: 30 });
  scene.add(key);
  const point = (color: string, power: number, x: number, y: number, z: number) => {
    const light = new PointLight(color, power, 14, 1.8);
    light.position.set(x, y, z);
    scene.add(light);
  };
  point("#ffb468", night ? 40 : 26, 7.1, 1.6, WALL + 1.8);
  point(night ? "#7f9cff" : "#ffc890", night ? 12 : 18, -5, 1.8, WALL + 1.6);
  point("#ffb45e", night ? 24 : 14, 0, 3.8, WALL + 1.2);
  return scene;
}

