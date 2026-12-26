"use client";

import { useMemo, useRef, useSyncExternalStore, type RefObject } from "react";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import {
  CatmullRomCurve3, Color, MathUtils, Plane, Raycaster, Vector2, Vector3,
  type BufferGeometry, type Camera, type Group, type Mesh, type MeshBasicMaterial,
  type WebGLProgramParametersWithUniforms,
} from "three";
import { Accessory, Soft } from "./Accessory";
import { buildBarfi, EYES, lowerLashes, MUZZLE, noseShape, upperLashes } from "./barfi";
import { backdrop } from "./backdrop";
import { brain } from "./brain";
import { Bubble, bubble, Pillow } from "./Nap";
import { EYE_SCALE, furMaterial, furQuality, furUniforms, makeEyeMaterial, skinMaterial } from "./fur";
import { isPhone, sharpest } from "./device";
import { puppet, type Part } from "./puppet";
import { EYE_COLORS, FURS, LIGHTS, look } from "./settings";
import { sounds } from "./sounds";
import { toys } from "./toys";
import { voice } from "./voice";

gsap.registerPlugin(useGSAP, ScrollTrigger);

const { damp, clamp } = MathUtils;
const noRaycast = () => null;
const SIDES = [-1, 1];

const smile = SIDES.map(
  (s) =>
    new CatmullRomCurve3([
      new Vector3(0, 0, 0.2), new Vector3(s * 0.1, -0.1, 0.18), new Vector3(s * 0.22, -0.055, 0.165),
    ]),
);
const philtrum = new CatmullRomCurve3([new Vector3(0, 0.05, 0.235), new Vector3(0, 0, 0.2)]);

const raycaster = new Raycaster();
const ndc = new Vector2();
const eyeMaterials = SIDES.map((side) => makeEyeMaterial(side));
const gazePlane = new Plane(new Vector3(0, 0, 1), -3.4);
const lookAt = new Vector3();
const direction = new Vector3();

const grabPlane = new Plane();
const hand = new Vector3();
const centre = new Vector3();
const lightTarget = new Vector3();
const dusk = new Vector3();
const tone = new Color();

function castTo(plane: Plane, x: number, y: number, camera: Camera, out: Vector3) {
  raycaster.setFromCamera(ndc.set(x, -y), camera);
  return raycaster.ray.intersectPlane(plane, out);
}

type Piece = { skin: BufferGeometry; coats: BufferGeometry[] };

function Furry({ part, name }: { part: Piece; name?: Part }) {
  return (
    <>
      <mesh geometry={part.skin} material={skinMaterial} userData={{ part: name }} />
      {part.coats.map((fur, i) => (
        <mesh key={i} geometry={fur} material={furMaterial} frustumCulled={false} raycast={noRaycast} />
      ))}
    </>
  );
}

/** Turns a plane into a soft round shadow. */
function fadeToEdge(shader: WebGLProgramParametersWithUniforms) {
  shader.vertexShader = shader.vertexShader
    .replace("void main() {", "varying vec2 vBlob;\nvoid main() {\nvBlob = uv * 2.0 - 1.0;");
  shader.fragmentShader = shader.fragmentShader
    .replace("void main() {", "varying vec2 vBlob;\nvoid main() {")
    .replace(
      "#include <opaque_fragment>",
      "float fade = max(0.0, 1.0 - dot(vBlob, vBlob));\ndiffuseColor.a *= fade * fade;\n#include <opaque_fragment>",
    );
}

type GroupRef = RefObject<Group | null>;

type EyeProps = { index: number; socket: GroupRef; lid: GroupRef; lower: GroupRef; upperPart: Piece; lowerPart: Piece };

function Eye({ index, socket, lid, lower, upperPart, lowerPart }: EyeProps) {
  return (
    <group ref={socket} position={EYES[index]} scale={EYE_SCALE}>
      <mesh material={eyeMaterials[index]} userData={{ part: "eye" }}>
        <sphereGeometry args={[0.2, 64, 48]} />
      </mesh>
      {/* Dark rim where the eye meets the fur. */}
      <mesh name="rim" position-z={0.03} raycast={noRaycast}>
        <torusGeometry args={[0.2, 0.013, 12, 64]} />
        <Soft color="#1d1618" roughness={0.5} />
      </mesh>
      <group ref={lid} rotation-order="ZXY">
        <Furry part={upperPart} name="eye" />
        <mesh rotation-x={Math.PI / 2} raycast={noRaycast}>
          <torusGeometry args={[0.2155, 0.0085, 10, 48, Math.PI]} />
          <Soft color="#1a1114" roughness={0.6} />
        </mesh>
        <mesh name="lashes" geometry={upperLashes[index]} raycast={noRaycast}>
          <Soft color="#140d10" roughness={0.55} />
        </mesh>
      </group>
      <group ref={lower}>
        <Furry part={lowerPart} name="eye" />
        {/* Moist pink waterline. */}
        <mesh rotation-x={Math.PI / 2} raycast={noRaycast}>
          <torusGeometry args={[0.206, 0.0065, 10, 48, Math.PI]} />
          <Soft color="#d98a8c" roughness={0.18} />
        </mesh>
        <mesh geometry={lowerLashes[index]} raycast={noRaycast}>
          <Soft color="#3a2a2e" roughness={0.7} />
        </mesh>
      </group>
    </group>
  );
}

function Blob({ ref, opacity }: { ref: RefObject<MeshBasicMaterial | null>; opacity: number }) {
  return (
    <meshBasicMaterial
      ref={ref} color="#0b0a0e" transparent depthWrite={false} opacity={opacity} onBeforeCompile={fadeToEdge}
    />
  );
}

/** Which bit of him a point in body space belongs to. */
function partAt(p: Vector3): Part {
  if (p.z > 0.1 && Math.abs(p.x) > 0.22 && p.y > -0.72 && p.y < 0.42) return "cheek";
  if (p.y > 0.42) return "head";
  if (p.z > 0.2 && Math.abs(p.x) < 0.8) return "belly";
  return "body";
}

/**
 * What the pointer is really on. Fur sticks out past the solid surface, so an
 * unseen shell catches the edge; small features under it take priority.
 */
function pick(e: ThreeEvent<PointerEvent>, body: Group) {
  const [first] = e.intersections;
  const feature = e.intersections.find((hit) => hit.object.userData.part && hit.distance < first.distance + 0.5);
  const point = (feature ?? e).point;
  const local = body.worldToLocal(point.clone());
  return { part: (feature?.object.userData.part as Part | undefined) ?? partAt(local), point, local };
}

/**
 * Barfi. `brain` decides what he feels, `puppet` is his physics; this draws
 * both and passes on what the hand does.
 */
export default function Mascot() {
  const root = useRef<Group>(null);
  const pose = useRef<Group>(null);
  const body = useRef<Group>(null);
  const tail = useRef<Group>(null);
  const earL = useRef<Group>(null);
  const earR = useRef<Group>(null);
  const eyeL = useRef<Group>(null);
  const eyeR = useRef<Group>(null);
  const lidL = useRef<Group>(null);
  const lidR = useRef<Group>(null);
  const lowerL = useRef<Group>(null);
  const lowerR = useRef<Group>(null);
  const browL = useRef<Group>(null);
  const browR = useRef<Group>(null);
  const mouthLine = useRef<Group>(null);
  const mouthHole = useRef<Group>(null);
  const nose = useRef<Mesh>(null);
  const shadow = useRef<MeshBasicMaterial>(null);
  const contact = useRef<MeshBasicMaterial>(null);
  const pointer = useRef({ x: 0, y: 0 });
  const petting = useRef(false);
  const pawL = useRef<Group>(null);
  const pawR = useRef<Group>(null);
  const shadows = useRef<Group>(null);
  const tailPhase = useRef(0);
  const beat = useRef(0);
  const last = useRef({ x: 0, y: 0, turn: 0 });
  /** Tiny involuntary movements that make him look alive. */
  const fidget = useRef({ eyeX: 0, eyeY: 0, nextEye: 1, nextEar: 3, nextSniff: 4, sniff: 0 });
  const { accessory } = useSyncExternalStore(look.subscribe, look.get, look.initial);
  const get = useThree((state) => state.get);

  const setDpr = useThree((state) => state.setDpr);

  const parts = useMemo(() => {
    furQuality.begin(isPhone() ? 1.9 : 1);
    return buildBarfi(isPhone() ? 0.27 : 1);
  }, []);

  useGSAP(() => {
    brain.autoHabits = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const disconnectSounds = sounds.connect();
    const applyLook = () => {
      const { wind, night, ambience } = look.get();
      sounds.setWind(wind ? 1 : 0);
      sounds.setAmbience(ambience, night);
    };
    // He notices when his surroundings change.
    let before = look.get();
    const unsubscribeLook = look.subscribe(() => {
      const now = look.get();
      applyLook();
      if (now.wind && !before.wind) brain.feel("surprised", 1.4);
      else if (now.night !== before.night) {
        if (now.night) brain.start("yawn");
        else brain.feel("happy", 2);
      } else if (now.place !== before.place) brain.start("around");
      else if (now.accessory !== before.accessory || now.fur !== before.fur) brain.start("wiggle");
      before = now;
    });

    const onMove = (e: PointerEvent) => {
      const x = (e.clientX / window.innerWidth) * 2 - 1;
      const y = (e.clientY / window.innerHeight) * 2 - 1;
      pointer.current = { x, y };
      if (!puppet.hold) return brain.see(x);
      if (castTo(grabPlane, x, y, get().camera, hand)) puppet.drag(hand);
    };
    const onRelease = () => {
      if (!puppet.hold) return;
      puppet.release();
      document.body.style.cursor = "";
    };
    // Stops the page scrolling while a finger is holding him.
    const onTouchMove = (e: TouchEvent) => {
      if (puppet.hold && e.cancelable) e.preventDefault();
    };
    const onLeave = () => brain.leave();
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onRelease);
    window.addEventListener("pointercancel", onRelease);
    window.addEventListener("touchmove", onTouchMove, { passive: false });
    document.documentElement.addEventListener("mouseleave", onLeave);

    gsap.to(root.current!.rotation, {
      y: Math.PI * 2,
      ease: "none",
      scrollTrigger: { start: 0, end: "max", scrub: true },
    });
    let blinkTimer: gsap.core.Tween | undefined;
    const blink = () => {
      const twice = Math.random() < 0.25;
      gsap.to(brain.blink, { value: 1, duration: 0.075, yoyo: true, repeat: twice ? 3 : 1, ease: "sine.inOut" });
      blinkTimer = gsap.delayedCall(1.8 + Math.random() * 3.6, blink);
    };
    blinkTimer = gsap.delayedCall(2, blink);

    return () => {
      onRelease();
      blinkTimer?.kill();
      disconnectSounds();
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onRelease);
      window.removeEventListener("pointercancel", onRelease);
      window.removeEventListener("touchmove", onTouchMove);
      document.documentElement.removeEventListener("mouseleave", onLeave);
      unsubscribeLook();
    };
  });

  const grab = (e: ThreeEvent<PointerEvent>) => {
    // Without this, whatever is behind the first hit would be grabbed too.
    e.stopPropagation();
    if (!body.current || e.button > 0) return;
    const { part, point, local } = pick(e, body.current);
    body.current.getWorldPosition(centre);
    grabPlane.setFromNormalAndCoplanarPoint(e.camera.getWorldDirection(new Vector3()).negate(), point);
    petting.current = false;
    puppet.grab(part, local, point, centre);
    if (puppet.hold) document.body.style.cursor = "grabbing";
  };

  const pet = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    if (puppet.hold || !body.current) return;
    const { part, point, local } = pick(e, body.current);
    petting.current = part !== "nose" && part !== "eye";
    document.body.style.cursor = petting.current ? "grab" : "pointer";
    if (part === "ear") puppet.hoverEar(local.x < 0 ? 0 : 1);
    furUniforms.uTouch.value.copy(point);
    brain.pet();
    if (Math.random() < 0.06) sounds.rustle(0.6);
  };

  const leave = () => {
    petting.current = false;
    if (!puppet.hold) document.body.style.cursor = "";
  };

  useFrame(({ camera, size, viewport }, delta) => {
    if (!root.current || !pose.current || !body.current || !tail.current) return;
    const dt = Math.min(delta, 0.05);
    furQuality.update(delta);
    const sharp = Math.max(1, sharpest() * furQuality.sharpness);
    if (Math.abs(sharp - viewport.dpr) > 0.01) setDpr(sharp);
    const time = furUniforms.uTime.value + dt;
    furUniforms.uTime.value = time;
    furUniforms.uPixel.value = (2 * Math.tan(MathUtils.degToRad(18))) / (size.height * viewport.dpr);
    voice.tick();
    brain.update(dt);
    puppet.range = clamp(viewport.width / 2 - 1.5, 0.15, 1.9);
    puppet.update(dt);
    sounds.tick(time);
    const { face } = brain;
    const recoil = brain.recoil.value;
    const settings = look.get();

    toys.update(dt);
    const lure = toys.toy ? toys.position : null;

    // Fur, eyes and light drift to their new colours rather than snapping.
    const ease = furUniforms.uKeyLight.value.x === 0 ? 1 : 1 - Math.exp(-4 * dt);
    const light = LIGHTS[settings.place][settings.night ? "night" : "day"];
    furUniforms.uFur.value.lerp(tone.set(FURS[settings.fur]), ease);
    // Napping by day borrows some of the night's light.
    const calm = LIGHTS[settings.place].night;
    const lit = (from: "key" | "sky" | "ground" | "kicker") =>
      lightTarget.fromArray(light[from]).lerp(dusk.fromArray(calm[from]), face.sleep * 0.45);
    furUniforms.uKeyLight.value.lerp(lit("key"), ease);
    furUniforms.uSkyLight.value.lerp(lit("sky"), ease);
    furUniforms.uGroundLight.value.lerp(lit("ground"), ease);
    furUniforms.uKickerLight.value.lerp(lit("kicker"), ease);
    const { uDusk } = backdrop.material.uniforms;
    uDusk.value = damp(uDusk.value, settings.night ? face.sleep * 0.4 : face.sleep, 2, dt);
    furUniforms.uWind.value = damp(furUniforms.uWind.value, settings.wind ? 0.42 : 0.1, 2, dt);

    let [x, y] = brain.gaze(pointer.current.x, pointer.current.y);
    if (lure && brain.watching) {
      lookAt.copy(lure).project(camera);
      [x, y] = [lookAt.x, -lookAt.y];
    }

    if (brain.habit === "dance") {
      const step = Math.floor(brain.now * 4);
      if (step !== beat.current) {
        beat.current = step;
        sounds.note(step);
        if (step % 4 === 0) puppet.jump(2.4);
      }
    }

    const twitch = fidget.current;
    if (time > twitch.nextEye) {
      twitch.nextEye = time + 0.4 + Math.random() * 1.8;
      twitch.eyeX = (Math.random() - 0.5) * 0.09;
      twitch.eyeY = (Math.random() - 0.5) * 0.06;
    }
    if (time > twitch.nextEar) {
      twitch.nextEar = time + 2.5 + Math.random() * 5;
      puppet.flickEar(Math.random() < 0.5 ? 0 : 1, 7);
    }
    if (time > twitch.nextSniff) {
      twitch.nextSniff = time + 4 + Math.random() * 6;
      twitch.sniff = 1;
    }
    twitch.sniff = Math.max(0, twitch.sniff - dt * 1.1);

    // Body
    const { sin, sqrt, abs, max } = Math;
    const shake = face.stomp * sin(time * 45) * 0.01;
    const breath = sin(time * (face.sleep > 0.5 ? 1.4 : 2)) * (0.014 + face.sleep * 0.024);
    const bounce = puppet.hold ? 0 : face.bounce * abs(sin(time * 7)) * 0.13;
    const squash = clamp(1 + puppet.squash.value + breath + bounce * 0.25, 0.5, 1.45);
    const wide = 1 / sqrt(squash);
    const { rotation, scale, position } = body.current;
    const heading = clamp(x, -1.5, 1.5) * (puppet.hold ? 0.2 : 0.42) + puppet.walking * 0.6 + sin(time * 0.5) * 0.025 + face.float * sin(time * 0.8) * 0.3;
    rotation.y = puppet.yaw.update(heading, dt);
    rotation.x = puppet.nod.update(clamp(y, -1.5, 1.5) * 0.2 + face.lean, dt) - recoil * 0.1;
    rotation.z =
      puppet.tilt.value + sin(time * 0.7) * 0.012 + face.sway * sin(time * (face.sway > 1.5 ? 5 : 1.3)) * 0.045 +
      face.wiggle * sin(time * 16) * 0.06 + shake;
    rotation.y += face.wiggle * sin(time * 16) * 0.12;
    scale.set(wide, squash, wide);
    // Squash towards the ground, not the middle.
    position.y = -1.37 * (1 - squash) + bounce + (puppet.walking ? (puppet.paws[0] + puppet.paws[1]) * 0.3 : 0);
    position.x = -puppet.tilt.value * 0.35;
    root.current.position.set(puppet.x, puppet.y, 0);
    pose.current.position.y = puppet.pillow.value * 0.36 + face.float * (0.34 + sin(time * 2.2) * 0.12);
    pose.current.position.z = -recoil * 0.7;
    pose.current.rotation.z = face.float * sin(time * 1.3) * 0.08;
    tailPhase.current += dt * (petting.current ? max(6, face.tail) : face.tail);
    tail.current.rotation.z = sin(tailPhase.current) * 0.15 + clamp(puppet.tailSwing.value, -0.8, 0.8) - puppet.vy * 0.03;
    // Turning that way would hide the tail behind him, so it swings round.
    // Asleep, he curls it round in front.
    const swing = clamp(rotation.y, 0, 0.7) + face.sleep * 0.62;
    tail.current.position.set(1.13 * Math.cos(swing - 0.16), -0.72, 1.13 * sin(swing - 0.16));
    tail.current.rotation.y = clamp(puppet.tailSwing.value, -0.8, 0.8) * 0.5 - swing;

    // Paws: stomping, stepping, and dangling when lifted.
    const aloft = puppet.y > 0.05 || face.float > 0.3;
    [pawL.current, pawR.current].forEach((paw, i) => {
      if (!paw) return;
      const stomp = puppet.hold ? 0 : face.stomp * max(0, sin(time * 13 + i * Math.PI)) * 0.16;
      paw.position.y = damp(paw.position.y, -1.3 + puppet.paws[i] + stomp + (aloft ? -0.1 : 0) + bounce * 0.3, 22, dt);
      // Tucked in under his chin for a nap.
      paw.position.x = SIDES[i] * (0.55 - face.sleep * 0.17);
      paw.position.z = 0.55 + face.sleep * 0.5;
      paw.rotation.x = damp(paw.rotation.x, aloft ? 0.55 + sin(time * 5 + i * 2) * 0.12 : 0, 10, dt);
    });
    root.current.updateMatrixWorld(true);

    // Eyes: each one aims at the cursor's real position in front of the screen.
    const sockets = [eyeL.current, eyeR.current];
    const lids = [lidL.current, lidR.current];
    const lowers = [lowerL.current, lowerR.current];
    const brows = [browL.current, browR.current];
    const ears = [earL.current, earR.current];
    const hit = lure && brain.watching ? lookAt.copy(lure) : castTo(gazePlane, x, y, camera, lookAt);
    if (hit) body.current.worldToLocal(lookAt);
    const crossed = brain.crossed.value;
    const spin = brain.mood === "dizzy" ? 0.42 : 0;
    SIDES.forEach((s, i) => {
      const shut = clamp(max(face.lid, brain.blink.value, brain.wink[i].value), 0, 1);
      const socket = sockets[i];
      if (socket) {
        // A closed eye settles into the face instead of bulging out of it.
        socket.position.z = EYES[i].z + shut * 0.055;
        socket.scale.z = EYE_SCALE[2] * (1 - shut * 0.6);
        socket.getObjectByName("rim")?.scale.setScalar(1 - shut * 0.16);
        // Lashes curl up when open and droop when shut.
        socket.getObjectByName("lashes")?.scale.set(1, 1 - shut * 1.25, 1 + shut * 0.2);
      }
      if (hit) {
        direction.copy(lookAt).sub(EYES[i]);
        const restless = brain.watching ? 1 : 2;
        const depth = Math.max(direction.z, 0.4);
        let aim = clamp(Math.atan2(direction.x, depth) + twitch.eyeX * restless, -0.6, 0.6);
        let pitch = clamp(Math.atan2(direction.y, depth) + twitch.eyeY * restless, -0.46, 0.46);
        aim = MathUtils.lerp(aim, -s * 0.62, crossed) * (1 - spin) + Math.cos(time * 9 + i * Math.PI) * spin;
        pitch = MathUtils.lerp(pitch, -0.3, crossed) * (1 - spin) + sin(time * 9 + i * Math.PI) * spin;
        direction.set(Math.sin(aim), Math.sin(pitch), Math.cos(aim) * Math.cos(pitch)).normalize();
        const { uGaze, uPupil, uSparkle, uLidEdge, uIris } = eyeMaterials[i].uniforms;
        uGaze.value.lerp(direction, 1 - Math.exp(-22 * dt)).normalize();
        // Pupils open in the dark.
        uPupil.value = clamp(face.pupil * (settings.night ? 1.14 : 1) + sin(time * 1.7) * 0.015, 0.4, 1.4);
        uSparkle.value = face.sparkle;
        uLidEdge.value = sin(1.25 - shut * 2);
        uIris.value.lerp(tone.set(EYE_COLORS[settings.eyes]), ease);
      }
      lids[i]?.rotation.set(-1.25 + shut * 2, 0, s * face.lidTilt * (1 - shut * 0.5));
      if (lowers[i]) lowers[i]!.rotation.x = 1.3 - Math.max(face.lowerLid, shut ** 3 * 0.36) * 1.9;
      if (brows[i]) {
        brows[i]!.position.y = 0.5 + face.browY + s * face.browSkew;
        brows[i]!.rotation.z = s * face.browTilt - face.browSkew * 1.5;
      }
      const ear = puppet.ears[i].value;
      ears[i]?.rotation.set(Math.min(face.ear, 0) * 0.6 - abs(ear) * 0.4, ear * 0.5, -s * (0.42 - face.ear * 0.7 + ear * 0.35));
    });

    if (mouthLine.current) {
      // A frown rides up over the muzzle, so bring it forward.
      mouthLine.current.scale.set(face.mouthWide, face.smile > 0 ? face.smile : face.smile * 0.6, 1);
      mouthLine.current.position.z = Math.max(0, -face.smile) * 0.045;
    }
    if (mouthHole.current) {
      const open = Math.max(face.mouthOpen, 0.001);
      mouthHole.current.scale.set(0.6 + face.mouthWide * 0.4, open, Math.min(1, open * 3));
      mouthHole.current.position.y = -0.13 - open * 0.05;
      mouthHole.current.visible = open > 0.04;
    }

    if (nose.current) {
      nose.current.scale.z = 0.75 * (1 - clamp(recoil, 0, 1) * 0.55);
      nose.current.position.y = 0.11 + Math.sin(twitch.sniff * Math.PI * 8) * 0.008 * Math.min(1, twitch.sniff * 3);
    }

    // Fur lags behind the body as it moves, and stretches with the cheek.
    const height = puppet.y + pose.current.position.y + bounce;
    const turn = root.current.rotation.y + rotation.y;
    const vy = (height - last.current.y) / Math.max(dt, 0.001);
    const vTurn = (turn - last.current.turn) / Math.max(dt, 0.001);
    const vx = (puppet.x - last.current.x) / Math.max(dt, 0.001);
    last.current = { x: puppet.x, y: height, turn };
    if (Math.abs(vTurn) > 9) brain.spun();
    const sway = furUniforms.uSway.value;
    sway.x = damp(sway.x, clamp(-vTurn * 0.25 - vx * 0.25, -0.9, 0.9), 7, dt);
    sway.y = damp(sway.y, clamp(-vy * 0.3, -0.9, 0.9), 7, dt);
    sounds.petting(petting.current && !puppet.hold);
    furUniforms.uTouchAmount.value = damp(furUniforms.uTouchAmount.value, petting.current ? 1 : 0, 6, dt);
    furUniforms.uPullAt.value.copy(puppet.anchor);
    body.current.localToWorld(furUniforms.uPullAt.value);
    EYES.forEach((eye, i) => body.current!.localToWorld(furUniforms.uEyeAt.value[i].copy(eye)));
    bubble.update(face.sleep, sin(time * 1.4), dt);
    const mirror = furUniforms.uCounterAt.value.copy(puppet.anchor);
    mirror.x *= -1;
    body.current.localToWorld(mirror);
    if (shadows.current) shadows.current.position.x = puppet.x;
    if (shadow.current) shadow.current.opacity = Math.max(0.08, 0.34 - height * 0.22);
    if (contact.current) contact.current.opacity = Math.max(0, 0.7 - height * 1.2);
  });

  return (
    <>
      <group ref={root}>
        <Pillow />
        <group ref={pose}>
          <group
            ref={body}
            onPointerDown={grab}
            onPointerMove={pet}
            onPointerOut={leave}
            onDoubleClick={(e) => {
              e.stopPropagation();
              const { part } = pick(e as unknown as ThreeEvent<PointerEvent>, e.eventObject as Group);
              if (part !== "nose" && part !== "eye") puppet.celebrate();
            }}
          >
            <Furry part={parts.body} />
            {/* As big as the fur looks, so grabbing its edge works. */}
            <mesh scale={[1.6, 1.5, 1.42]}>
              <sphereGeometry args={[1, 24, 18]} />
              <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
            </mesh>
            <Accessory name={accessory} />
            <group ref={earL} position={[-0.88, 1.12, 0.1]}>
              <Furry part={parts.ear} name="ear" />
            </group>
            <group ref={earR} position={[0.88, 1.12, 0.1]}>
              <Furry part={parts.ear} name="ear" />
            </group>

            <Eye index={0} socket={eyeL} lid={lidL} lower={lowerL} upperPart={parts.upperLid} lowerPart={parts.lowerLid} />
            <Eye index={1} socket={eyeR} lid={lidR} lower={lowerR} upperPart={parts.upperLid} lowerPart={parts.lowerLid} />
            <group ref={browL} position={[-0.45, 0.5, 1.27]}>
              <Furry part={parts.brow} />
            </group>
            <group ref={browR} position={[0.45, 0.5, 1.27]}>
              <Furry part={parts.brow} />
            </group>

            <group position={MUZZLE}>
              <Furry part={parts.muzzle} />
              <mesh ref={nose} position={[0, 0.11, 0.21]} scale={[1.25, 0.9, 0.75]} geometry={noseShape}>
                <Soft color="#1c1518" roughness={0.16} />
              </mesh>
              {/* Larger unseen target so the nose is easy to tap. */}
              <mesh position={[0, 0.12, 0.2]} userData={{ part: "nose" }}>
                <sphereGeometry args={[0.15, 16, 12]} />
                <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
              </mesh>
              <Bubble />
              <group ref={mouthLine} position-y={-0.05}>
                {[...smile, philtrum].map((curve, i) => (
                  <mesh key={i}>
                    <tubeGeometry args={[curve, 20, 0.0065, 8]} />
                    <Soft color="#3a2a2e" roughness={0.6} />
                  </mesh>
                ))}
              </group>
              <group ref={mouthHole} position={[0, -0.17, 0.13]}>
                <mesh scale={[0.1, 0.09, 0.09]}>
                  <sphereGeometry args={[1, 32, 24]} />
                  <Soft color="#4a1420" roughness={0.7} />
                </mesh>
                <mesh position={[0, -0.04, 0.03]} scale={[0.062, 0.042, 0.068]}>
                  <sphereGeometry args={[1, 24, 20]} />
                  <Soft color="#ee7f8d" roughness={0.5} />
                </mesh>
              </group>
            </group>

            <group ref={tail} position={[1.12, -0.72, -0.18]}>
              <Furry part={parts.tail} name="tail" />
            </group>
          </group>
          <group onPointerDown={grab} onPointerMove={pet} onPointerOut={leave}>
            <group ref={pawL} position={[-0.55, -1.3, 0.55]}>
              <Furry part={parts.paw} name="paw" />
            </group>
            <group ref={pawR} position={[0.55, -1.3, 0.55]}>
              <Furry part={parts.paw} name="paw" />
            </group>
          </group>
        </group>
      </group>

      {/* Long soft shadow falling away from the key light, then the contact. */}
      <group ref={shadows} rotation-x={-Math.PI / 2}>
        <mesh position={[-0.6, 0.25, -1.56]} scale={[2.2, 1.5, 1]} rotation-z={-0.22} raycast={noRaycast}>
          <planeGeometry args={[2, 2]} />
          <Blob ref={shadow} opacity={0.42} />
        </mesh>
        <mesh position={[0, -0.25, -1.555]} scale={[1.45, 1.05, 1]} raycast={noRaycast}>
          <planeGeometry args={[2, 2]} />
          <Blob ref={contact} opacity={0.75} />
        </mesh>
      </group>
    </>
  );
}
