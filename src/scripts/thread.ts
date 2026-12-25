import { animateThread } from "./touch";
import { loadPhysics } from "./physics";

/** Written by the simulation at every step: the ends of each segment (x, y, x, y); its thickness and how far it stands out. */
export interface Shape {
  segments: Float32Array;
  swell: Float32Array;
  /** Braid, gloss, opacity, grain, position of the hand and pressure. */
  surface: Float32Array;
}

export interface Painter {
  canvas: HTMLCanvasElement;
  resize: (width: number, height: number) => void;
  /** Moves to the colour of an act over some seconds; the prism belongs to refraction. */
  look: (color: string, prism: boolean, seconds: number) => void;
  draw: () => void;
}

/** What the hand does to the thread, ready to be heard: a note, and where it comes from. Places run from -1 to 1. */
export interface Gesture {
  along: number;
  pull: number;
  /** The third dimension, from 0 to 1: the speed of the hand, which presses the thread and brings it closer. */
  force: number;
  x: number;
  y: number;
}

/** What the thread does by itself, at this very frame, ready to be heard. */
export interface Ring {
  /** How much its stretch raises the note: 1 at rest. */
  stretch: number;
  /** How far its rigidity spreads the harmonics. */
  spread: number;
  /** Where it moves most; x runs from -1 to 1. */
  x: number;
  y: number;
  near: number;
  /** How much it moves in each of the waves that make its shape. Written in place by the simulation. */
  waves: Float32Array;
}

/** The release, if any, and the moving thread at this frame. */
export type Play = (gesture?: Gesture, ring?: Ring) => void;

export interface Thread {
  /** Travels to the shape of a scene, or is simply there when the reader asked for stillness. */
  shape: (scene: HTMLElement) => void;
  /** Shows the drawing of a project beside the list that names it. */
  preview: (id: string) => void;
  /** Moves the thread where it passes nearest to this place across the screen; returns that place between 0 and 1. */
  touch: (x: number, speed: number) => number;
  strike: (along: number, speed: number) => void;
  still: (still: boolean) => void;
}

// In the order of the shapes in the Rust module; a scene without its own drawing gets the one of the work act.
export const SHAPES = ["start", "inertia", "refraction", "equilibrium", "work", "contact", "atm", "plico", "bookshelf", "bimap", "cherubini", "earlier", "portfolio", "lost"];
const MORPH = 1.4;
// From this close the pointer is about to catch the thread; a little more than REACH in the Rust module.
const NEAR = .05;

/** Canvas approximates relief with line dashes and local reflections with a radial gradient. */
function drawn({ segments, swell, surface }: Shape): Painter {
  const canvas = document.createElement("canvas");
  const pen = canvas.getContext("2d");
  let half = 1, middle = 1, ratio = 1, ink = "";
  return {
    canvas,
    resize: (width, height) => {
      ratio = Math.min(devicePixelRatio, 2);
      canvas.width = width * ratio;
      canvas.height = height * ratio;
      half = canvas.height / 2;
      middle = canvas.width / 2;
    },
    look: color => { ink = color; },
    draw: () => {
      if (!pen) return;
      pen.clearRect(0, 0, canvas.width, canvas.height);
      const [braid = 0, gloss = 0, opacity = 1, grain = 0, along = 0, pressure = 0] = surface;
      const line = new Path2D();
      let gauge = 0;
      for (let i = 0; i < swell.length; i += 2) gauge += swell[i] ?? 1;
      gauge /= swell.length / 2;
      for (let i = 0; i < segments.length; i += 4) line.lineTo(middle + (segments[i] ?? 0) * half, half - (segments[i + 1] ?? 0) * half);
      line.lineTo(middle + (segments.at(-2) ?? 0) * half, half - (segments.at(-1) ?? 0) * half);
      pen.lineCap = "round";
      pen.lineJoin = "round";
      const stroke = (color: string | CanvasGradient, width: number, alpha: number, x = 0, y = 0): void => {
        pen.setTransform(1, 0, 0, 1, x * ratio, y * ratio);
        pen.strokeStyle = color;
        pen.globalAlpha = alpha;
        pen.lineWidth = width * ratio * gauge;
        pen.stroke(line);
      };
      const wood = Math.max(0, (grain - .78) / .22);
      stroke("#01020a", 6, .11 * opacity, 2, 4);
      stroke(ink, 4.6, opacity);
      if (wood) stroke("#885332", 4.6, .88 * wood);
      stroke("#fff", 1, .12 + gloss * .65, -.4, -1.3);
      if (opacity < .65) stroke("#c6edff", .9, .65 - opacity, .4, 1.3);
      if (braid + grain > .1) {
        pen.setLineDash([ratio * (1 + wood * 23), ratio * (2 + braid * 4 + wood * 5)]);
        stroke("#160e28", .8 + braid, .36 * braid + .24 * grain);
        pen.setLineDash([]);
      }
      if (pressure > .01) {
        const i = Math.round(along * (segments.length / 4 - 1)) * 4;
        const x = middle + (segments[i] ?? 0) * half, y = half - (segments[i + 1] ?? 0) * half;
        const light = pen.createRadialGradient(x, y, 0, x, y, ratio * (24 + 54 * pressure));
        light.addColorStop(0, "#fff5db");
        light.addColorStop(1, "#fff0");
        stroke(light, 5, pressure * (.45 + gloss * .55));
      }
      pen.globalAlpha = 1;
      pen.resetTransform();
    },
  };
}

/** WebGPU, then WebGL 2, then a plain canvas. Three.js is downloaded only where a graphics card can run it. */
async function choosePainter(data: Shape, lost: () => void): Promise<Painter> {
  const probe = document.createElement("canvas").getContext("webgl2", { failIfMajorPerformanceCaveat: true });
  const names = probe?.getExtension("WEBGL_debug_renderer_info");
  const card = String(probe?.getParameter(names?.UNMASKED_RENDERER_WEBGL ?? probe.RENDERER) ?? "");
  // Some browsers offer WebGL without a card and compute every pixel on the processor: one stroke is far lighter there.
  if (!probe || /swiftshader|llvmpipe|software|basic render/i.test(card)) return drawn(data);
  probe.getExtension("WEBGL_lose_context")?.loseContext();
  try {
    const { shaded } = await import("./shader");
    return await shaded(data, Boolean(await (navigator as Partial<Navigator>).gpu?.requestAdapter()), lost);
  } catch {
    return drawn(data);
  }
}

// On a phone the thread is felt as well: a tick when it is caught, a lighter one at every note, a knock when it goes.
function feelIt(milliseconds: number): void {
  if (navigator.userActivation.hasBeenActive) (navigator as Partial<Navigator>).vibrate?.(milliseconds);
}

export async function startThread(stage: HTMLElement, play: Play): Promise<Thread> {
  const physics = await loadPhysics();
  const sound = stage.querySelector("[data-sound]");
  const hint = stage.querySelector<HTMLElement>("[data-hint]");
  let introduced = false;
  const dismiss = (): void => { if (hint) hint.hidden = true; };
  const introduce = (muted: boolean, touched: boolean): void => {
    if (muted && !touched) return;
    introduced = true;
    if (muted && hint && !sound?.matches(":disabled")) {
      hint.hidden = false;
      setTimeout(dismiss, 3200);
    }
  };
  sound?.addEventListener("click", dismiss);
  const points = physics.points();
  // The module never grows its memory, so the painters read the thread in place.
  const data: Shape = {
    segments: new Float32Array(physics.memory.buffer, physics.segments(), (points - 1) * 4),
    surface: new Float32Array(physics.memory.buffer, physics.surface(), 6),
    swell: new Float32Array(physics.memory.buffer, physics.swell(), (points - 1) * 2),
  };
  const hand = new Float32Array(physics.memory.buffer, physics.hand(), 4);
  const voice = new Float32Array(physics.memory.buffer, physics.voice(), 5), waves = new Float32Array(physics.memory.buffer, physics.voice() + voice.byteLength, physics.waves());
  let aspect = 1, horizon = 0, frozen = false, felt = -1, scene: HTMLElement | undefined, guest: string | undefined;
  const pointer = { x: 0, y: 0, down: false };
  // Until then the thread is on its way to its shape and cannot be caught: it passes under a hand that has not moved.
  let arrival = 0;

  const place = (still: boolean, seconds: number): void => {
    if (!scene) return;
    const known = SHAPES.indexOf(guest ?? scene.id);
    physics.shape(known < 0 ? SHAPES.indexOf("work") : known, aspect, horizon, guest ? -.3 * aspect : 0, still);
    painter.look(getComputedStyle(scene).getPropertyValue("--accent").trim(), scene.id === "refraction", seconds);
  };
  const resize = (): void => {
    aspect = innerWidth / innerHeight;
    // The horizon of the page, in the coordinates of the simulation.
    horizon = 1 - (stage.querySelector(".sky")?.getBoundingClientRect().bottom ?? innerHeight * .87) / innerHeight * 2;
    painter.resize(innerWidth, innerHeight);
    wake(frozen);
    if (frozen) { place(true, 0); painter.draw(); }
  };
  const show = (): void => {
    painter.canvas.className = "thread";
    painter.canvas.setAttribute("aria-hidden", "true");
    stage.querySelector("main")?.before(painter.canvas);
    resize();
  };
  // A graphics card can disappear (sleep, driver update): the thread goes on as a plain stroke.
  const lost = (): void => {
    painter.canvas.remove();
    painter = drawn(data);
    show();
    place(frozen, 0);
  };
  let painter = await choosePainter(data, lost);

  const wake = animateThread(dt => {
    const muted = sound?.getAttribute("aria-pressed") !== "true";
    const point = physics.step(dt, aspect, horizon, pointer.x, pointer.y, pointer.down, muted);
    const [holding = 0, along = 0, pull = 0, pace = 0] = hand;
    const free = point > 0;
    const stop = holding ? Math.floor(along * 10) : -1;
    if (free) feelIt(12 + Math.min(pace / 4, 1) * 18);
    else if (stop !== felt && holding) feelIt(felt < 0 ? 9 : 4);
    if (stop !== felt) stage.toggleAttribute("data-held", stop >= 0);
    felt = stop;
    if (!introduced) introduce(muted, Boolean(holding) || free);
    painter.draw();
    if (muted) return;
    const [stretch = 1, spread = 0, x = 0, y = 0, near = 0] = voice;
    // Locate the stop on the string, even when the pointer has already flown past it.
    const index = (point - 1) * 4;
    const gesture: Gesture | undefined = free ? {
      along, pull, force: Math.min(pace / 4, 1),
      x: (data.segments[index] ?? pointer.x) / aspect, y: data.segments[index + 1] ?? pointer.y,
    } : undefined;
    play(gesture, { stretch, spread, x, y, near, waves });
  }, () => guest ?? scene?.id);
  const move = (event: PointerEvent): void => {
    if (frozen) return;
    wake(false);
    pointer.x = (event.clientX / innerWidth * 2 - 1) * aspect;
    pointer.y = 1 - event.clientY / innerHeight * 2;
    pointer.down = event.timeStamp > arrival;
    let near = false;
    for (let i = 0; pointer.down && i < data.segments.length && !near; i += 4) near = ((data.segments[i] ?? 9) - pointer.x) ** 2 + ((data.segments[i + 1] ?? 9) - pointer.y) ** 2 < NEAR ** 2;
    stage.toggleAttribute("data-near", near);
  };
  const release = (): void => { pointer.down = false; wake(frozen); };
  addEventListener("resize", resize);
  addEventListener("pointermove", move, { passive: true });
  addEventListener("pointerdown", move, { passive: true });
  addEventListener("pointerup", release, { passive: true });
  addEventListener("pointercancel", release, { passive: true });
  document.documentElement.addEventListener("pointerleave", release);
  // A finger that leaves with the app never says so.
  addEventListener("blur", release);
  document.addEventListener("visibilitychange", release);
  show();
  // The page draws a plain horizon until the thread takes its place.
  stage.dataset["thread"] = "";

  return {
    shape: next => {
      dismiss();
      const first = !scene;
      scene = next;
      guest = undefined;
      // The story begins as a plain line, the horizon the page had already drawn, and takes its first shape from there.
      if (first) physics.shape(SHAPES.indexOf("equilibrium"), aspect, horizon, 0, true);
      place(frozen, frozen || first ? 0 : MORPH);
      arrival = performance.now() + MORPH * 1000;
      release();
      stage.removeAttribute("data-near");
      if (frozen) painter.draw();
    },
    preview: id => {
      wake(frozen);
      guest = id;
      place(frozen, 0);
      if (frozen) painter.draw();
    },
    touch: (x, speed) => {
      const across = (x / innerWidth * 2 - 1) * aspect;
      let nearest = 0, gap = Infinity;
      for (let i = 0; i < points - 1; i++) {
        const distance = Math.abs((data.segments[i * 4] ?? 0) - across);
        if (distance < gap) { gap = distance; nearest = i; }
      }
      if (!frozen) { wake(false); physics.strike(nearest, speed); }
      return nearest / (points - 1);
    },
    strike: (along, speed) => { if (!frozen) { wake(false); physics.strike(Math.round(along * (points - 1)), speed); } },
    still: still => {
      frozen = still;
      wake(still);
      if (still) { dismiss(); release(); stage.removeAttribute("data-near"); felt = -1; stage.removeAttribute("data-held"); place(true, 0); painter.draw(); play(); }
    },
  };
}
