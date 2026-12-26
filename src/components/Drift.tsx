"use client";

import { useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import { AdditiveBlending, BufferAttribute, BufferGeometry, ShaderMaterial } from "three";
import { furUniforms, seeded } from "./fur";
import { look } from "./settings";

const COUNT = 90;

/** Snow in the studio, dust motes in the room; one draw call, moved on the GPU. */
const material = new ShaderMaterial({
  transparent: true,
  depthWrite: false,
  blending: AdditiveBlending,
  uniforms: { uTime: { value: 0 }, uGust: { value: 0 }, uSnow: { value: 1 }, uScale: { value: 800 } },
  vertexShader: /* glsl */ `
    attribute float aSeed;
    uniform float uTime, uGust, uSnow, uScale;
    varying float vShow;
    void main() {
      float fall = uTime * mix(0.05, 0.22 + aSeed * 0.2, uSnow);
      vec3 p = position;
      p.y = mod(p.y - fall + 4.0, 8.0) - 3.2;
      p.x = mod(p.x + sin(uTime * 0.5 + aSeed * 20.0) * 0.35 + uGust + 8.0, 16.0) - 8.0;
      vec4 view = viewMatrix * vec4(p, 1.0);
      // Near ones are big, soft and faint, as if out of focus.
      float near = smoothstep(-5.0, -2.0, view.z);
      vShow = mix(0.55, 0.13, near) * (0.5 + 0.5 * sin(uTime * 0.8 + aSeed * 40.0) * 0.6) * mix(0.55, 1.0, uSnow);
      gl_PointSize = uScale * mix(0.035, 0.1, near) * (0.5 + aSeed) / -view.z;
      gl_Position = projectionMatrix * view;
    }`,
  fragmentShader: /* glsl */ `
    varying float vShow;
    void main() {
      float d = length(gl_PointCoord - 0.5) * 2.0;
      gl_FragColor = vec4(vec3(1.0, 0.98, 0.95), smoothstep(1.0, 0.2, d) * vShow);
    }`,
});

export default function Drift() {
  const geometry = useMemo(() => {
    const random = seeded(77);
    const position = new Float32Array(COUNT * 3);
    const seed = new Float32Array(COUNT);
    for (let i = 0; i < COUNT; i++) {
      position.set([random() * 16 - 8, random() * 8 - 4, random() * 9 - 4], i * 3);
      seed[i] = random();
    }
    return new BufferGeometry()
      .setAttribute("position", new BufferAttribute(position, 3))
      .setAttribute("aSeed", new BufferAttribute(seed, 1));
  }, []);

  useFrame(({ size, viewport }, delta) => {
    const { uTime, uGust, uSnow, uScale } = material.uniforms;
    uTime.value = furUniforms.uTime.value;
    uGust.value += Math.max(furUniforms.uWind.value - 0.1, 0) * 9 * Math.min(delta, 0.05);
    uSnow.value = look.get().place === "studio" ? 1 : 0;
    uScale.value = size.height * viewport.dpr;
  });

  return <points geometry={geometry} material={material} frustumCulled={false} raycast={() => null} />;
}
