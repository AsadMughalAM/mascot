"use client";

import { useRef, useSyncExternalStore } from "react";
import { useFrame } from "@react-three/fiber";
import type { Group } from "three";
import { BALL_RADIUS, toys } from "./toys";

/** The soft ball. */
export default function ToyBox() {
  const toy = useSyncExternalStore(toys.subscribe, toys.snapshot, () => null);
  const group = useRef<Group>(null);

  useFrame(() => {
    if (!group.current) return;
    group.current.position.copy(toys.position);
    group.current.rotation.set(0, 0, toys.spin);
  });

  if (toy === "ball")
    return (
      <group
        ref={group}
        onPointerDown={(e) => {
          e.stopPropagation();
          toys.hit(e.point.x);
        }}
      >
        <mesh>
          <sphereGeometry args={[BALL_RADIUS, 48, 32]} />
          <meshStandardMaterial color="#ee8fa2" roughness={0.45} />
        </mesh>
        {[0, Math.PI / 2].map((turn) => (
          <mesh key={turn} rotation-y={turn}>
            <torusGeometry args={[BALL_RADIUS, 0.026, 12, 64]} />
            <meshStandardMaterial color="#fff6f0" roughness={0.45} />
          </mesh>
        ))}
      </group>
    );
  return null;
}
