"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { MathUtils, ShaderMaterial, SphereGeometry, type Group } from "three";
import { puppet } from "./puppet";

const noRaycast = () => null;

/** The sleepy bubble at his nose: swells as he breathes out, pops when he wakes. */
export const bubble = {
  size: 0,
  burst: 0,
  material: new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uBurst: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec3 vN, vV;
      void main() {
        vec4 p = modelViewMatrix * vec4(position, 1.0);
        vN = normalMatrix * normal;
        vV = -p.xyz;
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uBurst;
      varying vec3 vN, vV;
      void main() {
        vec3 n = normalize(vN);
        float edge = pow(1.0 - max(dot(n, normalize(vV)), 0.0), 2.2);
        // Soap film: the colour shifts with thickness.
        vec3 film = 0.72 + 0.28 * cos(6.28 * (edge * 1.3 + n.y * 0.35 + vec3(0.55, 0.75, 0.0)));
        float shine = smoothstep(0.93, 0.97, dot(n, normalize(vec3(0.45, 0.6, 0.66))));
        float glint = smoothstep(0.97, 0.985, dot(n, normalize(vec3(-0.5, -0.5, 0.7))));
        float alpha = 0.16 + edge * 0.7 + shine * 0.85 + glint * 0.5;
        gl_FragColor = vec4(mix(film, vec3(1.0), max(shine, glint)), min(alpha, 1.0) * (1.0 - uBurst));
        #include <colorspace_fragment>
      }`,
  }),
  update(sleep: number, breath: number, dt: number) {
    if (sleep > 0.8) {
      this.burst = 0;
      this.size = MathUtils.damp(this.size, 0.1 + (0.5 - breath * 0.5) * 0.13, 5, dt);
    } else if (this.size > 0) {
      this.burst += dt * 7;
      this.size += dt * 0.5;
      if (this.burst >= 1) this.size = this.burst = 0;
    }
    this.material.uniforms.uBurst.value = this.burst;
  },
};

export function Bubble() {
  const group = useRef<Group>(null);
  useFrame(() => {
    if (!group.current) return;
    group.current.visible = bubble.size > 0.01;
    group.current.scale.setScalar(Math.max(bubble.size, 0.001));
  });
  return (
    // Hangs from one nostril, so it grows out and down from that point.
    <group ref={group} position={[0.045, 0.085, 0.25]}>
      <mesh position={[0.62, -0.2, 0.75]} material={bubble.material} raycast={noRaycast}>
        <sphereGeometry args={[1, 40, 32]} />
      </mesh>
    </group>
  );
}

/** Plump square cushion with pinched corners and a dent where he lies. */
function cushion() {
  const g = new SphereGeometry(1, 96, 48);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const around = Math.atan2(z, x);
    const flat = Math.hypot(x, z);
    const square = Math.min(1 / Math.max(Math.abs(Math.cos(around)), Math.abs(Math.sin(around))), 1.27);
    const out = Math.pow(flat, 0.8) * MathUtils.lerp(1, square, flat);
    const dent = y > 0 ? 1 - 0.3 * Math.exp(-flat * flat * 3) : 1;
    pos.setXYZ(i, Math.cos(around) * out, y * dent * (1 + 0.04 * Math.sin(around * 12) * flat), Math.sin(around) * out);
  }
  g.computeVertexNormals();
  return g;
}

export function Pillow() {
  const group = useRef<Group>(null);
  const shape = useMemo(() => cushion(), []);
  useFrame(() => {
    if (!group.current) return;
    const size = Math.max(puppet.pillow.value, 0);
    group.current.visible = size > 0.02;
    group.current.scale.set(size, Math.max(size, 0.02), size);
  });
  return (
    <group ref={group} position={[0, -1.56, 0.12]}>
      <mesh geometry={shape} position-y={0.27} scale={[1.42, 0.34, 1.05]} raycast={noRaycast}>
        <meshPhysicalMaterial color="#8f7fdc" roughness={0.75} sheen={1} sheenRoughness={0.4} sheenColor="#e9e2ff" />
      </mesh>
      {[-1, 1].flatMap((x) =>
        [-1, 1].map((z) => (
          <mesh key={`${x}${z}`} position={[x * 1.29, 0.27, z * 0.95]} raycast={noRaycast}>
            <sphereGeometry args={[0.075, 24, 18]} />
            <meshStandardMaterial color="#ffe3a8" roughness={0.6} />
          </mesh>
        )),
      )}
    </group>
  );
}
