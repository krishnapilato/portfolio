import gsap from "gsap";
import Lenis from "lenis";
import type { Sound } from "./sound";
import type { Play, Thread } from "./thread";
import { setupTouch } from "./touch";

const clamp = (value: number, last: number): number => Math.max(0, Math.min(last, value));
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
// The system preference decides at first; the Motion button can overrule it.
let still = reducedMotion.matches;
// Below this many pixels a scene counts as scrolled to its edge; sub-pixel layouts never reach the exact end.
const EDGE = 2;
const SWIPE = 45;

// Titles arrive as plain text and are set here letter by letter, so the page stays light and reads plainly without
// the script. The heading keeps its whole title as its accessible name; the letters are hidden from assistive tech.
function splitTitles(stage: HTMLElement): void {
  stage.querySelectorAll<HTMLElement>("[data-title]").forEach(title => {
    const text = title.textContent.trim();
    const visual = document.createElement("span");
    visual.setAttribute("aria-hidden", "true");
    text.split(" ").forEach((word, i) => {
      if (i > 0) visual.append(" ");
      const mask = document.createElement("span");
      mask.className = "w";
      for (const letter of word) {
        const glyph = document.createElement("span");
        glyph.className = "c";
        glyph.textContent = letter;
        mask.append(glyph);
      }
      visual.append(mask);
    });
    title.setAttribute("aria-label", text);
    title.replaceChildren(visual);
  });
}

interface Inputs {
  go: (index: number) => void;
  current: () => number;
  last: number;
  busy: () => boolean;
  scene: () => HTMLElement | undefined;
  scroll: (pixels: number) => void;
  /** The pointer is on the thread. */
  near: () => boolean;
}

// A scene taller than the screen scrolls within itself first; only at its edge does input move to the next scene.
const canScroll = (scene: HTMLElement | undefined, direction: number): boolean => {
  if (!scene || direction === 0) return false;
  return direction > 0 ? scene.scrollTop + scene.clientHeight < scene.scrollHeight - EDGE : scene.scrollTop > EDGE;
};

const within = (scene: HTMLElement | undefined, target: EventTarget | null): boolean => target instanceof Node && Boolean(scene?.contains(target));

// Forward is down or to the right, whichever way the hand prefers; the act decides how the page itself moves.
function wheelMove(event: WheelEvent): { pixels: number; sideways: boolean } {
  const sideways = Math.abs(event.deltaX) > Math.abs(event.deltaY);
  return { sideways, pixels: (sideways ? event.deltaX : event.deltaY) * ([1, 32, innerHeight][event.deltaMode] ?? 1) };
}

function setupWheel({ go, current, busy, scene, scroll }: Inputs): void {
  let wheelSum = 0, lastWheel = 0, wheelConsumed = false, scrolledInside = false;
  addEventListener("wheel", event => {
    const { pixels, sideways } = wheelMove(event);
    // Back from the first act there is only the browser's own history, and that gesture stays with it.
    if (event.ctrlKey || (sideways && pixels < 0 && current() === 0)) return;
    const now = performance.now();
    if (now - lastWheel > 180) { wheelSum = 0; wheelConsumed = false; scrolledInside = false; }
    lastWheel = now;
    const active = scene();
    if (!sideways && !busy() && canScroll(active, Math.sign(pixels))) {
      scrolledInside = true;
      // Lenis hears the wheel only inside the scene; over the chapter rail, say, nothing would scroll.
      if (!within(active, event.target)) {
        event.preventDefault();
        scroll(pixels);
      }
      return;
    }
    event.preventDefault();
    // Inertia from a gesture that scrolled a scene, or that arrives mid-transition, never turns into a second move.
    if (busy()) { wheelConsumed = true; return; }
    if (wheelConsumed || scrolledInside) return;
    wheelSum += pixels;
    if (Math.abs(wheelSum) < 40) return;
    wheelConsumed = true;
    go(current() + Math.sign(wheelSum));
  }, { passive: false });
}

function setupSwipe({ go, current, scene, near }: Inputs): void {
  interface Start { x: number; y: number; up: boolean; down: boolean; near: boolean }
  let touch: Start | undefined;
  const finish = (start: Start, dx: number, dy: number): void => {
    if (Math.max(Math.abs(dx), Math.abs(dy)) <= SWIPE) return;
    if (Math.abs(dx) > Math.abs(dy)) {
      // A finger that starts on the thread is playing it.
      if (!start.near) go(current() + Math.sign(dx));
      return;
    }
    const direction = Math.sign(dy);
    // The swipe must start at the scene's edge: reaching the end mid-swipe only finishes the reading.
    if ((direction > 0 ? start.down : start.up) && !canScroll(scene(), direction)) go(current() + direction);
  };
  addEventListener("touchstart", event => {
    const first = event.touches[0];
    const active = scene();
    touch = event.touches.length === 1 && first ? {
      x: first.clientX, y: first.clientY, up: !canScroll(active, -1), down: !canScroll(active, 1), near: near(),
    } : undefined;
  }, { passive: true });
  // Native scrolling stays on while the scene can still move; otherwise the page would bounce or pull to refresh.
  addEventListener("touchmove", event => {
    const point = event.touches[0];
    if (!touch || event.touches.length !== 1 || !point) return;
    const dy = touch.y - point.clientY, dx = touch.x - point.clientX;
    if (Math.abs(dx) > Math.abs(dy) || !canScroll(scene(), Math.sign(dy))) event.preventDefault();
  }, { passive: false });
  addEventListener("touchend", event => {
    const end = event.changedTouches[0];
    if (touch && end) finish(touch, touch.x - end.clientX, touch.y - end.clientY);
    touch = undefined;
  }, { passive: true });
  addEventListener("touchcancel", () => { touch = undefined; }, { passive: true });
}

function setupKeys({ go, current, last, busy, scene, scroll }: Inputs): void {
  addEventListener("keydown", event => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === " " && event.target instanceof Element && event.target.closest("a, button")) return;
    const moves: Record<string, number> = { ArrowDown: 1, ArrowRight: 1, PageDown: 1, ArrowUp: -1, ArrowLeft: -1, PageUp: -1, " ": event.shiftKey ? -1 : 1, Home: -current(), End: last - current() };
    const offset = moves[event.key];
    if (offset === undefined) return;
    event.preventDefault();
    const active = scene();
    const vertical = !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key);
    if (vertical && !busy() && active && canScroll(active, offset)) {
      const page = event.key.startsWith("Arrow") ? .4 : .85;
      scroll(offset * active.clientHeight * page);
      return;
    }
    // Holding a key scrolls a long scene, but never races through the story.
    if (event.repeat) return;
    go(current() + offset);
  });
}

// The motion language, kept quiet and exact. The act steps back as a veil of the next act's light passes over the screen
// like a slow exposure. Under it the new act settles with a long camera move: its title tracks in from the centre, letter
// by letter, the question and the reading follow. The thread crosses above the veil and is never cut.
// Like a lens, the page can hold one distance at a time: what leaves goes out of focus, what arrives comes into it.
// Besides that blur, on two blocks of words and for a second, only transforms and opacity move.
gsap.config({ nullTargetWarn: false });
const readVar = (element: HTMLElement, name: string): string => getComputedStyle(element).getPropertyValue(name).trim();
const FRAME = ".statement, .reading";

// Every passage moves by the law of the act it leads to, and going back runs it the other way.
interface Passage {
  /** The shape of the light that crosses the screen; the same names are in the stylesheet. */
  way: "rise" | "across" | "bent" | "depth" | "ring";
  leave: (direction: number) => gsap.TweenVars;
  arrive: (direction: number) => gsap.TweenVars;
  ease?: string;
}
// Sideways the reading travels further than the title, as what is nearer does from a moving train.
const travel = (share: number) => (i: number): number => share * innerWidth * (1 + i * .35);
// Projects stand side by side, on one wall.
const GALLERY: Passage = { way: "across", leave: d => ({ x: travel(-.4 * d) }), arrive: d => ({ x: travel(.35 * d) }) };
const PASSAGES: Record<string, Passage> = {
  // It keeps moving after the push.
  inertia: { way: "across", leave: d => ({ x: travel(-.25 * d) }), arrive: d => ({ x: travel(.25 * d) }) },
  // It enters at an angle, and straightens.
  refraction: { way: "bent", leave: d => ({ x: travel(-.14 * d), skewX: 8 * d }), arrive: d => ({ x: travel(.14 * d), skewX: -10 * d }) },
  // It rises like the dawn it brings, and sways before it rests.
  equilibrium: { way: "rise", leave: d => ({ y: -24 * d, scale: .97 }), arrive: d => ({ y: 18 * d, rotation: -1.8 * d }), ease: "elastic.out(1, .4)" },
  // It is pushed through, into the depth of the screen.
  work: { way: "depth", leave: d => ({ scale: d > 0 ? 1.3 : .8 }), arrive: d => ({ scale: d > 0 ? .82 : 1.2 }) },
  // It opens in a circle, like the wave from something struck.
  contact: { way: "ring", leave: () => ({ scale: .96 }), arrive: () => ({ scale: .965 }), ease: "elastic.out(1, .4)" },
};
const OPENING: Passage = { way: "rise", leave: () => ({}), arrive: () => ({ scale: 1.045, y: 18 }) };
const passageTo = (scene: HTMLElement | undefined): Passage => PASSAGES[scene?.id ?? ""] ?? GALLERY;

function exit(scene: HTMLElement, direction: number, passage: Passage): gsap.core.Timeline {
  return gsap.timeline()
    .to(scene.querySelectorAll(FRAME), { ...passage.leave(direction), opacity: 0, duration: .8, ease: "power2.inOut", overwrite: "auto" }, 0)
    .to(scene.querySelectorAll(".c"), { yPercent: passage.way === "rise" ? -30 * direction : 0, opacity: 0, duration: .55, stagger: { each: .006, from: "center" }, ease: "power2.in" }, 0);
}

function entrance(scene: HTMLElement): gsap.core.Timeline {
  const rest = [...scene.querySelectorAll(".reveal")].filter(element => !element.classList.contains("question"));
  const letters = [...scene.querySelectorAll<HTMLElement>(".c")];
  const middle = (letters.length - 1) / 2;
  return gsap.timeline()
    .fromTo(scene.querySelectorAll(".question"), { y: 10, opacity: 0 }, { y: 0, opacity: 1, duration: 1.2, ease: "power2.out" }, .1)
    // The title tracks in: each letter starts a little further from the centre and settles into its place.
    .fromTo(letters, { x: i => (i - middle) * 7, yPercent: 35, opacity: 0 }, { x: 0, yPercent: 0, opacity: 1, duration: 1.3, stagger: { each: .012, from: "center" }, ease: "expo.out" }, .2)
    .fromTo(rest, { y: 22, opacity: 0 }, { y: 0, opacity: 1, duration: 1, stagger: .08, ease: "power3.out" }, .45);
}

// The long camera move runs on its own, outside the passage: the reader can move on as soon as the words are there.
function camera(scene: HTMLElement, direction: number, { arrive, ease = "expo.out" }: Passage): void {
  const rest = { x: 0, y: 0, rotation: 0, skewX: 0, scale: 1 };
  gsap.fromTo(scene.querySelectorAll(FRAME), { ...rest, opacity: 1, ...arrive(direction) }, { ...rest, duration: 2.4, ease, overwrite: "auto" });
}

// After a passage the words lose their inline styles; a scene that has left loses everything, camera included.
const settle = (scene: HTMLElement, all = false): void => {
  const targets = scene.querySelectorAll(all ? `${FRAME}, .reveal, .c` : ".reveal, .c");
  if (all) gsap.killTweensOf(targets);
  gsap.set(targets, { clearProps: "opacity,transform" });
};

// The veil has the colour of the next act and covers the whole screen at the midpoint, where the acts are exchanged.
// Up or across it is a long band with feathered edges, moving in the direction of travel; into the depth it is a light that
// comes and goes; for resonance it is a circle that opens, and closes again on the way back.
function veil(layer: HTMLElement, incoming: HTMLElement, direction: number, way: Passage["way"]): gsap.core.Timeline {
  layer.style.setProperty("--veil", readVar(incoming, "--bg"));
  layer.dataset["way"] = way;
  const half = .75, start = 41.7, end = -100;
  const [from, to] = direction > 0 ? [start, end] : [end, start];
  // The stylesheet parks the veil below the screen with a transform, which GSAP would otherwise add on.
  const rest = { x: 0, y: 0, xPercent: 0, yPercent: 0, skewX: 0, scale: 1, opacity: 1 };
  const passage = gsap.timeline({ onComplete: () => {
    delete layer.dataset["way"];
    gsap.set(layer, { clearProps: "opacity,transform" });
  } });
  if (way === "rise") return passage.fromTo(layer, { ...rest, yPercent: from }, { yPercent: to, duration: half * 2, ease: "power2.inOut" });
  if (way === "across" || way === "bent") {
    // The slant stays within the solid part of the band, also on a narrow screen.
    const skewX = way === "bent" ? -Math.min(12, Math.atan(.16 * innerWidth / innerHeight) * 180 / Math.PI) : 0;
    return passage.fromTo(layer, { ...rest, skewX, xPercent: from }, { xPercent: to, duration: half * 2, ease: "power2.inOut" });
  }
  const opens = way === "ring" ? { scale: 0 } : { opacity: 0 };
  return direction > 0
    ? passage.fromTo(layer, { ...rest, ...opens }, { scale: 1, opacity: 1, duration: half, ease: "power2.inOut" }).to(layer, { opacity: 0, duration: half, ease: "power1.inOut" })
    : passage.fromTo(layer, { ...rest, opacity: 0 }, { opacity: 1, duration: half, ease: "power1.inOut" }).to(layer, { ...opens, duration: half, ease: "power2.inOut" });
}

// The thread is an extra: it loads once the page is quiet. Without it the story is complete, so a failure is not an error.
function setupThread(stage: HTMLElement, play: Play, ready: (thread: Thread) => void): void {
  // The sound comes along, still silent: a tab left open must not look for a file that a later release has replaced.
  const load = (): void => { import("./sound").catch(() => undefined); import("./thread").then(({ startThread }) => startThread(stage, play)).then(ready).catch(() => undefined); };
  if ("requestIdleCallback" in window) requestIdleCallback(load, { timeout: 2000 });
  else setTimeout(load, 500);
}

// Sound is off until the reader asks for it, by its own button or by playing the string in the last act.
function setupSound(stage: HTMLElement, scene: () => string | undefined): { scene: (id: string) => void; pluck: (place: number, soft?: boolean) => void; hand: Play; ask: () => Promise<void> } {
  const button = stage.querySelector<HTMLButtonElement>("[data-sound]");
  let sound: Sound | undefined, on = false;
  const turn = async (next: boolean): Promise<void> => {
    on = next;
    button?.setAttribute("aria-pressed", String(on));
    try {
      sound ??= await (await import("./sound")).startSound();
      sound.on(on);
      if (on) sound.scene(scene() ?? "start");
    } catch {
      // No audio on this machine: the button says so, and the story goes on in silence.
      on = false;
      button?.setAttribute("aria-pressed", "false");
      if (button) { button.disabled = true; button.textContent = "No sound here"; }
    }
  };
  button?.addEventListener("click", () => { void turn(!on); });
  return { scene: id => sound?.scene(id), pluck: (place, soft) => sound?.pluck(place, soft), hand: (gesture, ring) => sound?.hand(gesture, ring), ask: async () => { if (!on) await turn(true); } };
}

export function startStory(stage: HTMLElement | null): void {
  if (!stage) return;
  const scenes = [...stage.querySelectorAll<HTMLElement>("[data-scene]")];
  // Every link that jumps to a scene: the act index and the list of projects in the fifth act.
  const links = [...stage.querySelectorAll<HTMLAnchorElement>("[data-go]")];
  const rail = links.filter(link => link.dataset["act"] !== undefined);
  const next = stage.querySelector<HTMLAnchorElement>("[data-next]");
  const announce = stage.querySelector<HTMLElement>("[data-announce]");
  const curtain = stage.querySelector<HTMLElement>("[data-veil]");
  const last = scenes.length - 1;
  const fromHash = (): number => Math.max(0, scenes.findIndex(scene => scene.id === location.hash.slice(1)));
  let active = fromHash(), heading = active, busy = false;
  let queued: number | undefined;
  let timeline: gsap.core.Timeline | undefined;
  let lenis: Lenis | undefined;
  let thread: Thread | undefined;
  const sound = setupSound(stage, () => scenes[active]?.id);
  const feel = (x: number, speed: number): void => { if (thread) sound.pluck(thread.touch(x, speed), true); };
  const current = (): number => queued ?? (busy ? heading : active);

  // The Next link names the following chapter; from the last one it leads back to the start.
  const pointNext = (index: number): void => {
    if (!next) return;
    const end = index === last;
    const target = end ? 0 : index + 1;
    next.href = `#${scenes[target]?.id ?? ""}`;
    next.dataset["target"] = String(target);
    const label = next.querySelector<HTMLElement>("[data-next-label]");
    const arrow = next.querySelector<HTMLElement>("[data-next-arrow]");
    if (label) label.textContent = end ? "Back to the start" : scenes[target]?.dataset["label"] ?? "";
    if (arrow) arrow.textContent = end ? "↑" : "↓";
    // The arrow points where the page will go.
    next.toggleAttribute("data-across", !end && ["across", "bent"].includes(passageTo(scenes[target]).way));
    next.querySelector<HTMLElement>("[data-next-kind]")?.toggleAttribute("hidden", end);
  };

  const measure = (): void => { stage.toggleAttribute("data-long", canScroll(scenes[active], 1) || canScroll(scenes[active], -1)); };

  const show = (index: number, direction = 1): void => {
    active = index;
    scenes.forEach((scene, i) => { scene.inert = i !== index; scene.setAttribute("aria-hidden", String(i !== index)); scene.style.visibility = i === index ? "visible" : "hidden"; });
    const scene = scenes[index];
    // A project scene belongs to the fifth act, so the index keeps that act marked.
    rail.forEach(link => {
      if (link.dataset["act"] === scene?.dataset["act"]) link.setAttribute("aria-current", "step");
      else link.removeAttribute("aria-current");
    });
    // Going back lands at the end of the previous scene, where the reader left it.
    if (scene) scene.scrollTop = direction > 0 ? 0 : scene.scrollHeight;
    measure();
    // One scene is on screen, so one Lenis: it takes over from where the scene now stands.
    lenis?.destroy();
    lenis = scene && new Lenis({ wrapper: scene, content: scene });
    // The light of the act, on the page and on the browser's own bar.
    for (const element of [document.documentElement, stage]) element.dataset["tone"] = scene?.dataset["tone"] ?? "day";
    document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.setAttribute("content", readVar(stage, "--bg"));
    if (next) pointNext(index);
    if (announce) announce.textContent = `${index + 1} of ${scenes.length}: ${scene?.querySelector("h1, h2, h3")?.getAttribute("aria-label") ?? ""}`;
    // The new address is built from the parsed one: whatever else was typed there, like a query or a second slash that would
    // name another host, is not carried along.
    const address = new URL(location.href);
    address.search = "";
    address.hash = index === 0 ? "" : scene?.id ?? "";
    history.replaceState(null, "", address);
  };

  const begin = (target: number, finish: () => void): gsap.core.Timeline => {
    busy = true;
    heading = target;
    stage.dataset["state"] = "transitioning";
    timeline = gsap.timeline({ onComplete: () => {
      finish();
      busy = false;
      stage.dataset["state"] = "idle";
      const then = queued;
      queued = undefined;
      if (then !== undefined) go(then);
    } });
    return timeline;
  };

  const go = (index: number): void => {
    const target = clamp(index, last);
    if (busy) {
      // Input during a cut is remembered, and the cut hurries so the reader is not kept waiting.
      queued = target === heading ? undefined : target;
      if (queued !== undefined) timeline?.timeScale(2.5);
      return;
    }
    // Nothing before the first act or after the last: the thread says so.
    if (target === active) { feel(innerWidth / 2, index === target ? .7 : 2.2); return; }
    const outgoing = scenes[active], incoming = scenes[target];
    if (!outgoing || !incoming) return;
    const restoreFocus = outgoing.contains(document.activeElement);
    const direction = target > active ? 1 : -1;
    const passage = passageTo(scenes[Math.max(active, target)]);
    thread?.shape(incoming);
    sound.scene(incoming.id);
    const cut = begin(target, () => {
      settle(incoming);
      if (restoreFocus) incoming.querySelector<HTMLElement>("h1, h2, h3")?.focus({ preventScroll: true });
    });
    // The stage takes the new colour at once: the veil already covers the screen.
    const swap = (): void => {
      stage.style.transition = "none";
      show(target, direction);
      stage.getBoundingClientRect();
      stage.style.transition = "";
      settle(outgoing, true);
      camera(incoming, direction, passage);
    };
    if (still) {
      // With reduced motion requested the scenes dissolve in place: no movement, no veil.
      cut.to(outgoing.querySelectorAll(FRAME), { opacity: 0, duration: .15, ease: "none" })
        .call(() => { show(target, direction); gsap.set(outgoing.querySelectorAll(FRAME), { clearProps: "opacity" }); })
        .fromTo(incoming.querySelectorAll(FRAME), { opacity: 0 }, { opacity: 1, duration: .25, ease: "none", clearProps: "opacity" });
      return;
    }
    cut.add(exit(outgoing, direction, passage), 0);
    // Between two scenes in the same light there is nothing to veil: the words alone travel.
    if (curtain && outgoing.dataset["tone"] !== incoming.dataset["tone"]) cut.add(veil(curtain, incoming, direction, passage.way), .1);
    // The exchange happens under the veil, at the middle of its passage.
    cut.call(swap, [], .85).add(entrance(incoming), .9);
  };

  // The thread comes once the words have arrived: waking a graphics card takes a moment, and it would show in their movement.
  const wake = (): void => {
    setupThread(stage, sound.hand, loaded => {
      thread = loaded;
      const scene = scenes[busy ? heading : active];
      if (scene) thread.shape(scene);
      thread.still(still);
    });
  };
  // The opening is the same wherever the reader comes in, also after a reload: the page fades in (see the stylesheet), the act
  // builds itself over a plain line, and the line takes its shape.
  const open = (): void => {
    const scene = scenes[active];
    if (!scene || still) { wake(); return; }
    begin(active, () => { settle(scene); }).call(() => { camera(scene, 1, OPENING); }, [], .2).add(entrance(scene), .2).call(wake, [], 1.1);
  };

  splitTitles(stage);
  // The first light is simply there; only the following ones arrive.
  stage.style.transition = "none";
  stage.dataset["ready"] = "";
  show(active);
  stage.getBoundingClientRect();
  stage.style.transition = "";
  addEventListener("resize", measure);
  void document.fonts.ready.then(measure);
  stage.dataset["state"] = "idle";
  gsap.ticker.add(time => lenis?.raf(time * 1000));
  open();
  const motion = stage.querySelector<HTMLButtonElement>("[data-motion]");
  const move = (next: boolean): void => {
    still = !next;
    stage.toggleAttribute("data-still", still);
    motion?.setAttribute("aria-pressed", String(next));
    if (still) {
      // Whatever is on its way arrives now: the passage first, then the slow moves that outlast it.
      timeline?.progress(1);
      gsap.globalTimeline.getChildren().forEach(tween => { tween.progress(1); });
    }
    thread?.still(still);
  };
  move(!still);
  motion?.addEventListener("click", () => { move(still); });
  reducedMotion.addEventListener("change", () => { move(!reducedMotion.matches); });
  stage.querySelector("[data-play]")?.addEventListener("click", () => {
    thread?.touch(innerWidth * .28, 2.6);
    void sound.ask().then(() => { sound.pluck(.24); });
  });
  setupTouch(stage, () => still, feel);
  // In the list of projects the thread draws the one under the pointer, and goes back to its weight afterwards.
  stage.querySelectorAll<HTMLAnchorElement>(".work-index a").forEach(link => {
    const leave = (): void => { const scene = scenes[active]; if (!busy && scene) thread?.shape(scene); };
    const enter = (): void => { if (!busy) thread?.preview(link.hash.slice(1)); };
    link.addEventListener("pointerenter", event => { if (event.pointerType === "mouse") enter(); });
    link.addEventListener("pointerleave", leave);
    link.addEventListener("focus", () => { if (link.matches(":focus-visible")) enter(); });
    link.addEventListener("blur", leave);
  });
  const follow = (link: HTMLAnchorElement, index: () => number): void => { link.addEventListener("click", event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    go(index());
  }); };
  links.forEach(link => { follow(link, () => Number(link.dataset["go"])); });
  if (next) follow(next, () => Number(next.dataset["target"]));
  const inputs: Inputs = { go, current, last, busy: () => busy, scene: () => scenes[active], scroll: pixels => lenis?.scrollTo(lenis.targetScroll + pixels), near: () => stage.hasAttribute("data-near") };
  setupWheel(inputs);
  setupSwipe(inputs);
  setupKeys(inputs);
  addEventListener("hashchange", () => { go(fromHash()); });
}
