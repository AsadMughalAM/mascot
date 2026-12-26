"use client";

import { DoubleSide } from "three";
import { soften } from "./fur";
import type { ACCESSORIES } from "./settings";

type SoftProps = { color: string; roughness?: number; metalness?: number };

/** Standard material that stretches along with the fur around it. */
export function Soft({ color, roughness = 1, metalness = 0 }: SoftProps) {
  return <meshStandardMaterial color={color} roughness={roughness} metalness={metalness} side={DoubleSide} onBeforeCompile={soften} />;
}

const PINK = "#ee8fa2";

// Keys matter: without them React would reuse one item's group, position and
// all, for the next.
export function Accessory({ name }: { name: (typeof ACCESSORIES)[number] }) {
  if (name === "bow")
    return (
      <group key="bow" position={[-0.6, 1.27, 0.78]} rotation={[-0.45, -0.3, 0.38]} scale={1.25}>
        {[-1, 1].map((s) => (
          <group key={s}>
            <mesh position={[s * 0.24, 0.02, 0]} rotation-z={s * 0.18} scale={[0.25, 0.19, 0.11]}>
              <sphereGeometry args={[1, 32, 24]} />
              <Soft color={PINK} roughness={0.55} />
            </mesh>
            <mesh position={[s * 0.13, -0.19, -0.02]} rotation-z={s * 0.45} scale={[0.07, 0.17, 0.04]}>
              <sphereGeometry args={[1, 24, 16]} />
              <Soft color="#e27c92" roughness={0.55} />
            </mesh>
          </group>
        ))}
        <mesh position-z={0.07} scale={[0.09, 0.1, 0.08]}>
          <sphereGeometry args={[1, 24, 20]} />
          <Soft color="#e27c92" roughness={0.5} />
        </mesh>
      </group>
    );
  if (name === "glasses")
    return (
      <group key="glasses" position={[0, 0.14, 1.45]}>
        {[-0.46, 0.46].map((x) => (
          <mesh key={x} position-x={x} rotation-y={x * 0.4}>
            <torusGeometry args={[0.355, 0.02, 16, 80]} />
            <Soft color="#d9a066" roughness={0.25} metalness={0.8} />
          </mesh>
        ))}
        <mesh rotation-z={Math.PI / 2} position={[0, 0.06, 0.03]}>
          <capsuleGeometry args={[0.017, 0.2, 8, 16]} />
          <Soft color="#d9a066" roughness={0.25} metalness={0.8} />
        </mesh>
      </group>
    );
  return null;
}
