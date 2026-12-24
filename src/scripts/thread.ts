import { loadPhysics } from "./physics";

/** Written by the simulation at every step: the ends of each segment (x, y, x, y); its thickness and how far it stands out. */
export interface Shape {
  segments: Float32Array;
  swell: Float32Array;
}

export interface Painter {
  canvas: HTMLCanvasElement;
  resize: (width: number, height: number) => void;
  /** Moves to the colour of an act over some seconds; the prism belongs to refraction. */
  look: (color: string, prism: boolean, seconds: number) => void;
  draw: () => void;
}

/** What the hand does to the thread, ready to be heard: a note, and where it comes from. Places run from -1 to 1. */
interface Gesture {
  /** Held and stroked, or let go just now. */
  kind: "bow" | "pluck";
  pitch: number;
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

/** Called at every frame: the hand, if it is on the thread, and the thread, if it can move. */
export type Play = (gesture?: Gesture, ring?: Ring) => void;

export interface Thread {
  /** Travels to the shape of a scene, or is simply there when the reader asked for stillness. */
  shape: (scene: HTMLElement) => void;
  /** Shows the drawing of a project beside the list that names it. */
  preview: (id: string) => void;
  /** Moves the thread where it passes nearest to this place across the screen; returns that place between 0 and 1. */
  touch: (x: number, speed: number) => number;
  still: (still: boolean) => void;
}

// In the order of the shapes in the Rust module; a scene without its own drawing gets the one of the work act.
export const SHAPES = ["start", "inertia", "refraction", "equilibrium", "work", "contact", "atm", "plico", "bookshelf", "bimap", "cherubini", "earlier", "portfolio", "lost"];
const MORPH = 1.4;
// From this close the pointer is about to catch the thread; a little more than REACH in the Rust module.
const NEAR = .05;

/** The plain painter: a shadow, a thread and its light, as three strokes, for machines without a graphics card. */
function drawn({ segments }: Shape): Painter {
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
      const line = new Path2D();
      for (let i = 0; i < segments.length; i += 4) line.lineTo(middle + (segments[i] ?? 0) * half, half - (segments[i + 1] ?? 0) * half);
      for (const [color, width, x, y] of [["#01020a2b", 6, 4, 6], [ink, 4, 0, 0], ["#fff8", 1, -.5, -.9]] as const) {
        pen.setTransform(1, 0, 0, 1, x * ratio, y * ratio);
        pen.strokeStyle = color;
        pen.lineWidth = width * ratio;
        pen.stroke(line);
      }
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
  const points = physics.points();
  // The module never grows its memory, so the painters read the thread in place.
  const data: Shape = {
    segments: new Float32Array(physics.memory.buffer, physics.segments(), (points - 1) * 4),
    swell: new Float32Array(physics.memory.buffer, physics.swell(), (points - 1) * 2),
  };
  const hand = new Float32Array(physics.memory.buffer, physics.hand(), 4);
  const voice = new Float32Array(physics.memory.buffer, physics.voice(), 5), waves = new Float32Array(physics.memory.buffer, physics.voice() + voice.byteLength, physics.waves());
  let aspect = 1, horizon = 0, frozen = false, last = 0, frame = 0, felt = -1, scene: HTMLElement | undefined, guest: string | undefined;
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

  const run = (now: number): void => {
    frame = requestAnimationFrame(run);
    // After a pause (a hidden tab) the thread continues instead of catching up.
    const dt = Math.min((now - last) / 1000, 1 / 30);
    last = now;
    const point = physics.step(dt, aspect, horizon, pointer.x, pointer.y, pointer.down);
    const [holding = 0, along = 0, , pace = 0] = hand, [stretch = 1, spread = 0, x = 0, y = 0, near = 0] = voice;
    const free = point > 0;
    const stop = holding ? Math.floor(along * 10) : -1;
    if (free) feelIt(12 + Math.min(pace / 4, 1) * 18);
    else if (stop !== felt && holding) feelIt(felt < 0 ? 9 : 4);
    if (stop !== felt) stage.toggleAttribute("data-held", stop >= 0);
    felt = stop;
    // The bow plays the note of the thread as stretched as it is. Let go, the thread rings by itself, and its own stretch goes with it.
    const gesture: Gesture | undefined = holding || free ? { kind: free ? "pluck" : "bow", pitch: physics.pitch(along) * (free ? 1 : stretch), force: Math.min(pace / 4, 1), x: pointer.x / aspect, y: pointer.y } : undefined;
    play(gesture, { stretch, spread, x, y, near, waves });
    painter.draw();
  };
  const move = (event: PointerEvent): void => {
    pointer.x = (event.clientX / innerWidth * 2 - 1) * aspect;
    pointer.y = 1 - event.clientY / innerHeight * 2;
    pointer.down = event.timeStamp > arrival;
    let near = false;
    for (let i = 0; pointer.down && i < data.segments.length && !near; i += 4) near = Math.hypot((data.segments[i] ?? 9) - pointer.x, (data.segments[i + 1] ?? 9) - pointer.y) < NEAR;
    stage.toggleAttribute("data-near", near && !frozen);
  };
  const release = (): void => { pointer.down = false; };
  addEventListener("resize", resize);
  addEventListener("pointermove", move, { passive: true });
  addEventListener("pointerdown", move, { passive: true });
  addEventListener("pointerup", event => { if (event.pointerType !== "mouse") release(); }, { passive: true });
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
      const first = !scene;
      scene = next;
      guest = undefined;
      // The story begins as a plain line, the horizon the page had already drawn, and takes its first shape from there.
      if (first) physics.shape(SHAPES.indexOf("equilibrium"), aspect, horizon, 0, true);
      place(frozen, frozen || first ? 0 : MORPH);
      arrival = performance.now() + MORPH * 1000;
      release();
      if (frozen) painter.draw();
    },
    preview: id => {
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
      if (!frozen) physics.strike(nearest, speed);
      return nearest / (points - 1);
    },
    still: still => {
      frozen = still;
      cancelAnimationFrame(frame);
      if (still) { place(true, 0); painter.draw(); play(); }
      else frame = requestAnimationFrame(run);
    },
  };
}
