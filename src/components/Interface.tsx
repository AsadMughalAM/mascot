"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { brain, HABITS, MOODS } from "./brain";
import Icon from "./icons";
import { puppet, type Part } from "./puppet";
import { ACCESSORIES, EYE_COLORS, FURS, look, personality } from "./settings";
import { sounds } from "./sounds";
import TalkButton from "./TalkButton";
import { toys } from "./toys";

const PANELS = ["pet", "play", "customize", "personality"] as const;
type Panel = (typeof PANELS)[number];

const PET_SPOTS: { label: string; part: Part; at: [number, number, number] }[] = [
  { label: "Head", part: "head", at: [0, 1.25, 0.4] },
  { label: "Nose", part: "nose", at: [0, 0, 1.5] },
  { label: "Cheek", part: "cheek", at: [0.8, -0.15, 1.05] },
  { label: "Ear", part: "ear", at: [-0.88, 1.3, 0.1] },
  { label: "Belly", part: "belly", at: [0, -0.7, 1.15] },
  { label: "Paw", part: "paw", at: [0.55, -1.2, 0.8] },
  { label: "Tail", part: "tail", at: [1.8, -0.2, -0.13] },
];

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";
const PRESS = "transition-[background-color,color,scale] duration-300 active:scale-95";

function Action({ on, onClick, children }: { on?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`h-11 rounded-2xl text-sm font-bold ${PRESS} ${on ? "bead" : "bg-white/12 hover:bg-white/22"} ${FOCUS}`}
    >
      {children}
    </button>
  );
}

function Field({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex min-h-9 items-center justify-between gap-4">
      <span className="text-sm font-semibold text-white/85">{title}</span>
      {children}
    </div>
  );
}

/** One choice of a few, as a single sunken track. */
function Segments<T extends string>({ options, value, onPick }: { options: Record<T, string>; value: T; onPick: (name: T) => void }) {
  return (
    <div className="flex rounded-full bg-[#0c1230]/30 p-1 shadow-[inset_0_1px_3px_rgb(8_12_34/0.45)]">
      {(Object.keys(options) as T[]).map((name) => (
        <button
          key={name}
          type="button"
          aria-pressed={value === name}
          onClick={() => onPick(name)}
          className={`rounded-full px-3 py-1.5 text-[13px] font-bold ${PRESS} ${value === name ? "bead" : "text-white/85 hover:text-white"} ${FOCUS}`}
        >
          {options[name]}
        </button>
      ))}
    </div>
  );
}

function Swatches<T extends string>({ colors, value, onPick }: { colors: Record<T, string>; value: T; onPick: (name: T) => void }) {
  return (
    <div className="flex gap-2.5">
      {(Object.keys(colors) as T[]).map((name) => (
        <button
          key={name}
          type="button"
          aria-label={name}
          aria-pressed={value === name}
          onClick={() => onPick(name)}
          style={{ background: `radial-gradient(circle at 35% 28%, rgb(255 255 255 / 0.75), transparent 45%), ${colors[name]}` }}
          className={`size-7 rounded-full shadow-[0_2px_6px_rgb(10_14_40/0.35)] outline-offset-3 transition-[scale] duration-300 hover:scale-110 ${value === name ? "outline-2 outline-white" : ""} focus-visible:outline-2 focus-visible:outline-white`}
        />
      ))}
    </div>
  );
}

function Switch({ title, on, onChange }: { title: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <Field title={title}>
      <button
        type="button"
        role="switch"
        aria-label={title}
        aria-checked={on}
        onClick={() => onChange(!on)}
        className={`relative h-7 w-12 rounded-full shadow-[inset_0_1px_3px_rgb(8_12_34/0.45)] transition-colors duration-300 ${on ? "bg-[#f29bb0]" : "bg-[#0c1230]/35"} ${FOCUS}`}
      >
        <span className={`bead absolute left-1 top-1 size-5 rounded-full transition-[translate] duration-300 ${on ? "translate-x-5" : ""}`} />
      </button>
    </Field>
  );
}

function Customize() {
  const settings = useSyncExternalStore(look.subscribe, look.get, look.initial);
  return (
    <div className="space-y-1 sm:space-y-3">
      <Field title="Fur"><Swatches colors={FURS} value={settings.fur} onPick={(fur) => look.set({ fur })} /></Field>
      <Field title="Eyes"><Swatches colors={EYE_COLORS} value={settings.eyes} onPick={(eyes) => look.set({ eyes })} /></Field>
      <Field title="Wearing">
        <Segments<(typeof ACCESSORIES)[number]>
          options={{ none: "Nothing", bow: "Bow", glasses: "Glasses" }}
          value={settings.accessory}
          onPick={(accessory) => look.set({ accessory })}
        />
      </Field>
      <Field title="Place">
        <Segments options={{ studio: "Studio", room: "Room" }} value={settings.place} onPick={(place) => look.set({ place })} />
      </Field>
      <Switch title="Night" on={settings.night} onChange={(night) => look.set({ night })} />
      <Switch title="Wind" on={settings.wind} onChange={(wind) => look.set({ wind })} />
      <Switch title="Ambient sound" on={settings.ambience} onChange={(ambience) => look.set({ ambience })} />
    </div>
  );
}

const TRAITS = [
  ["energy", "Calm", "Bouncy"],
  ["affection", "Shy", "Cuddly"],
  ["stubbornness", "Easygoing", "Stubborn"],
  ["sleepiness", "Alert", "Drowsy"],
] as const;

function Personality() {
  const traits = useSyncExternalStore(personality.subscribe, personality.get, personality.initial);
  return (
    <div className="space-y-5">
      {TRAITS.map(([key, low, high]) => (
        <label key={key} className="block">
          <span className="flex justify-between text-sm font-semibold text-white/85">
            <span>{low}</span>
            <span>{high}</span>
          </span>
          <input
            type="range" min={0} max={1} step={0.05} value={traits[key]}
            aria-label={`${low} to ${high}`}
            onChange={(e) => personality.set({ [key]: Number(e.target.value) })}
            style={{ "--at": `${traits[key] * 100}%` } as React.CSSProperties}
            className={`trait mt-3 block w-full ${FOCUS}`}
          />
        </label>
      ))}
    </div>
  );
}

const THOUGHTS: Record<string, string> = { nap: "z", confused: "?", dizzy: "✦", happy: "♥" };

export default function Interface() {
  const current = useSyncExternalStore(brain.subscribe, brain.snapshot, () => "idle" as const);
  const muted = useSyncExternalStore(sounds.subscribe, sounds.muted, () => false);
  const toy = useSyncExternalStore(toys.subscribe, toys.snapshot, () => null);
  const [panel, setPanel] = useState<Panel | null>(null);

  const sheet = useRef<HTMLElement>(null);

  useEffect(() => {
    // He makes room for the panel: to the side, or up above it on a phone.
    const makeRoom = () => {
      const wide = window.innerWidth >= 640;
      const row = sheet.current?.parentElement;
      puppet.home = panel && wide ? -0.75 : 0;
      puppet.lift = panel && !wide && row ? (window.innerHeight - row.offsetTop) / 2 - 18 : 0;
    };
    makeRoom();
    window.addEventListener("resize", makeRoom);
    return () => window.removeEventListener("resize", makeRoom);
  }, [panel]);

  useEffect(() => {
    if (!panel) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setPanel(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [panel]);

  const mood = (name: string, onClick: () => void) => {
    const on = current === name;
    return (
      <button
        key={name}
        type="button"
        aria-pressed={on}
        onClick={onClick}
        className={`group flex h-11 shrink-0 items-center rounded-full px-3 text-sm font-bold capitalize ${PRESS} ${on ? "bead" : "hover:bg-white/18"} ${FOCUS}`}
      >
        <Icon name={name} />
        {/* The name slides open for the current mood, and on hover or focus. */}
        <span className={`grid transition-[grid-template-columns,opacity,margin] duration-300 ease-out group-hover:ml-2 group-hover:grid-cols-[1fr] group-hover:opacity-100 group-focus-visible:ml-2 group-focus-visible:grid-cols-[1fr] group-focus-visible:opacity-100 ${on ? "ml-2 grid-cols-[1fr]" : "grid-cols-[0fr] opacity-0"}`}>
          <span className="overflow-hidden">{name}</span>
        </span>
      </button>
    );
  };

  return (
    <div className="pointer-events-none absolute inset-0 select-none *:pointer-events-auto">
      {THOUGHTS[current] && (
        <div key={current} aria-hidden className="pointer-events-none! absolute left-[calc(50%+min(17vh,22vw))] top-[20%] font-extrabold text-white">
          {[0, 1, 2].map((i) => (
            <span key={i} className="thought absolute" style={{ animationDelay: `${i * 0.8}s`, fontSize: 26 + i * 10 }}>
              {THOUGHTS[current]}
            </span>
          ))}
        </div>
      )}

      <div className="absolute right-5 top-5 z-10 flex gap-2.5">
        <TalkButton className={`${PRESS} ${FOCUS}`} />
        <button
          type="button"
          aria-label={muted ? "Sound off" : "Sound on"}
          onClick={() => sounds.toggle()}
          className={`glass grid size-12 place-items-center rounded-full ${PRESS} ${FOCUS}`}
        >
          <Icon name={muted ? "muted" : "sound"} />
        </button>
      </div>

      {/* Rail and panel share one row, so they can never overlap. */}
      <div className="pointer-events-none! absolute inset-x-3 bottom-22 flex flex-col items-center gap-3 *:pointer-events-auto sm:inset-x-auto sm:bottom-24 sm:right-5 sm:top-20 sm:flex-row sm:justify-end sm:gap-4">
        {panel && (
          <section
            key={panel}
            ref={sheet}
            aria-label={panel}
            data-lenis-prevent
            className="glass panel static! max-h-full w-full max-w-[21.5rem] overflow-y-auto rounded-[28px] p-4 sm:p-5 sm:w-[21.5rem]"
          >
            <h2 className="mb-3 sm:mb-4 text-lg font-extrabold capitalize leading-none">{panel}</h2>
            {panel === "pet" && (
              <div className="grid grid-cols-3 gap-2">
                {PET_SPOTS.map(({ label, part, at }) => (
                  <Action key={label} onClick={() => puppet.press(part, at)}>{label}</Action>
                ))}
              </div>
            )}
            {panel === "play" && (
              <div className="grid grid-cols-2 gap-2">
                <Action on={toy === "ball"} onClick={() => toys.throwBall()}>Ball</Action>
                <Action on={current === "dance"} onClick={() => brain.start("dance")}>Dance</Action>
                <Action onClick={() => puppet.celebrate()}>Jump</Action>
                <Action onClick={() => puppet.sneeze()}>Tickle nose</Action>
              </div>
            )}
            {panel === "customize" && <Customize />}
            {panel === "personality" && <Personality />}
          </section>
        )}
        <nav aria-label="Look after Barfi" className="glass flex shrink-0 gap-1 rounded-full p-1.5 sm:flex-col">
          {PANELS.map((name) => (
            <button
              key={name}
              type="button"
              aria-label={name}
              aria-expanded={panel === name}
              onClick={() => setPanel(panel === name ? null : name)}
              className={`group relative grid size-12 place-items-center rounded-full ${PRESS} ${panel === name ? "bead" : "hover:bg-white/18"} ${FOCUS}`}
            >
              <Icon name={name} />
              {!panel && (
                <span className="glass pointer-events-none absolute! right-full mr-4 hidden rounded-full px-3 py-1.5 text-[13px] font-bold capitalize opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100 sm:block">
                  {name}
                </span>
              )}
            </button>
          ))}
        </nav>
      </div>

      <div className="pointer-events-none! absolute inset-x-3 bottom-5 flex justify-center">
        <div className="glass pointer-events-auto max-w-full rounded-full p-1.5">
          <div className="dock flex items-center gap-0.5 overflow-x-auto rounded-full">
            {MOODS.map((name) => mood(name, () => brain.feel(name)))}
            <span aria-hidden className="mx-1.5 h-6 w-px shrink-0 bg-white/25" />
            {HABITS.map((name) => mood(name, () => brain.start(name)))}
          </div>
        </div>
      </div>
    </div>
  );
}
