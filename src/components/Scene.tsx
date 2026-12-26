"use client";

import { useEffect, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { MathUtils, NeutralToneMapping, type PerspectiveCamera } from "three";
import { backdrop } from "./backdrop";
import { sharpest } from "./device";
import Drift from "./Drift";
import Mascot from "./Mascot";
import { puppet } from "./puppet";
import ToyBox from "./ToyBox";

/** Steps back on narrow screens so Barfi always fits, and lifts him above an open panel. */
function FitCamera() {
  const lift = useRef(0);
  useFrame(({ camera, size }, delta) => {
    camera.position.set(0, 0.5, Math.max(7.6, (7.5 * size.height) / size.width));
    camera.lookAt(0, -0.1, 0);
    camera.updateMatrixWorld();
    lift.current = MathUtils.damp(lift.current, puppet.lift, 7, delta);
    const { width, height } = size;
    (camera as PerspectiveCamera).setViewOffset(width, height, 0, lift.current, width, height);
  });
  return null;
}

function Backdrop() {
  useFrame(({ gl, camera, scene }, delta) => backdrop.update(gl, camera as PerspectiveCamera, scene, delta));
  useEffect(() => () => backdrop.dispose(), []);
  return (
    <mesh material={backdrop.material} renderOrder={-1} frustumCulled={false} raycast={() => null}>
      <planeGeometry args={[2, 2]} />
    </mesh>
  );
}

export default function Scene() {
  return (
    <Canvas camera={{ position: [0, 0.5, 7.6], fov: 36, near: 0.5, far: 60 }} dpr={sharpest()} gl={{ alpha: false, toneMapping: NeutralToneMapping }}>
      <FitCamera />
      <Backdrop />
      <Drift />
      <ambientLight intensity={0.5} />
      <directionalLight position={[3, 4, 5]} intensity={2.2} color="#ffe6c8" />
      <Mascot />
      <ToyBox />
    </Canvas>
  );
}
