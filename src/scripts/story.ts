import gsap from "gsap";
import { camera, entrance, exit, FRAME, OPENING, passageTo, readVar, settle, splitTitles, veil } from "./passages";
import { Navigation } from "./navigation";
import Lenis from "lenis";
import type { Sound } from "./sound";
import type { Play, Thread } from "./thread";
import { setupTouch } from "./touch";

const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
// The system preference decides at first; the Motion button can overrule it.
let still = reducedMotion.matches;
// Below this many pixels a scene counts as scrolled to its edge; sub-pixel layouts never reach the exact end.
const EDGE = 2;
const SWIPE = 45;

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

// Each beat strikes a landmark along the drawing, independent of screen width.
const BEATS: Record<string, [number, number, number][]> = {
  atm: [[0, .13, 3], [.09, .38, 3], [.18, .66, 3], [.32, .86, 4]],
  plico: [[0, .55, -3], [.18, .64, 2]],
  bookshelf: Array.from({ length: 7 }, (_, i) => [i * .075, .15 + i * .114, 3.8]),
  bimap: [[0, .5, 4], [.25, .5, -1.6]],
  cherubini: [[0, .27, 3.5], [.16, .73, 3.5]],
  earlier: [[0, .24, 4], [.12, .5, -3], [.24, .76, 4]],
  portfolio: [[0, .3, -2.5], [.1, .5, 3], [.2, .7, -2.5]],
};

function projectTouch(stage: HTMLElement, current: () => Thread | undefined): () => void {
  let response: gsap.core.Timeline | undefined;
  stage.querySelectorAll<HTMLElement>(".project-scene").forEach(scene => {
    const title = scene.querySelector<HTMLElement>("h3");
    const play = (): void => {
      const thread = current();
      if (!thread || still || stage.dataset["state"] !== "idle" || scene.inert || response?.isActive()) return;
      const sequence = gsap.timeline();
      response = sequence;
      for (const [time, along, speed] of BEATS[scene.id] ?? []) {
        sequence.call(() => { thread.strike(along, speed); }, [], time);
      }
    };
    title?.addEventListener("pointerenter", play);
    scene.addEventListener("focusin", play);
  });
  return () => { response?.kill(); };
}

// The thread is an extra: it loads once the page is quiet. Without it the story is complete, so a failure is not an error.
function setupThread(stage: HTMLElement, play: Play, ready: (thread: Thread) => void): void {
  // The sound comes along, still silent: a tab left open must not look for a file that a later release has replaced.
  const load = (): void => { import("./sound").catch(() => undefined); import("./thread").then(({ startThread }) => startThread(stage, play)).then(ready).catch(() => undefined); };
  if ("requestIdleCallback" in window) requestIdleCallback(load, { timeout: 2000 });
  else setTimeout(load, 500);
}

// Sound is off until the reader asks for it, by its own button or by playing the string in the last act.
function setupSound(stage: HTMLElement, scene: () => string | undefined, strike: Thread["strike"]): { scene: Sound["scene"]; pluck: () => number; hand: Play; ask: () => Promise<void> } {
  const button = stage.querySelector<HTMLButtonElement>("[data-sound]");
  let sound: Sound | undefined, on = false;
  let loading: Promise<Sound> | undefined;
  let request = 0;
  const turn = async (next: boolean): Promise<void> => {
    const ticket = ++request;
    on = next;
    button?.setAttribute("aria-pressed", String(on));
    try {
      loading ??= import("./sound").then(module => module.startSound(strike));
      sound = await loading;
      if (ticket !== request) return;
      sound.on(on);
      if (on) sound.scene(scene() ?? "start");
    } catch {
      if (ticket !== request) return;
      // No audio on this machine: the button says so, and the story goes on in silence.
      on = false;
      button?.setAttribute("aria-pressed", "false");
      if (button) { button.disabled = true; button.textContent = "No sound here"; }
    }
  };
  button?.addEventListener("click", () => { void turn(!on); });
  // Without audio the string still moves, where the first note would be.
  return { scene: (id, arriving) => sound?.scene(id, arriving), pluck: () => sound ? sound.pluck() : .08, hand: (gesture, ring) => sound?.hand(gesture, ring), ask: async () => { if (!on) await turn(true); } };
}

export function startStory(stage: HTMLElement | null): void {
  if (!stage) return;
  const scenes = [...stage.querySelectorAll<HTMLElement>("[data-scene]")];
  // Every link that jumps to a scene: the act index and the list of projects in the fifth act.
  const links = [...stage.querySelectorAll<HTMLAnchorElement>("[data-go], [data-next]")];
  const rail = links.filter(link => link.dataset["act"] !== undefined);
  const next = stage.querySelector<HTMLAnchorElement>("[data-next]");
  const announce = stage.querySelector<HTMLElement>("[data-announce]");
  const curtain = stage.querySelector<HTMLElement>("[data-veil]");
  const nav = new Navigation(scenes.map(scene => scene.id), location.hash);
  const { last } = nav;
  let timeline: gsap.core.Timeline | undefined;
  let lenis: Lenis | undefined;
  let thread: Thread | undefined;
  const stopResponse = projectTouch(stage, () => thread);
  const sound = setupSound(stage, () => scenes[nav.destination]?.id, (along, speed) => { thread?.strike(along, speed); });
  const feel = (x: number, speed: number): void => { thread?.touch(x, speed); };

  // The Next link names the following chapter; from the last one it leads back to the start.
  const pointNext = (index: number): void => {
    if (!next) return;
    const end = index === last;
    const target = end ? 0 : index + 1;
    next.href = `#${scenes[target]?.id ?? ""}`;
    const label = next.querySelector<HTMLElement>("[data-next-label]");
    const arrow = next.querySelector<HTMLElement>("[data-next-arrow]");
    if (label) label.textContent = end ? "Back to the start" : scenes[target]?.dataset["label"] ?? "";
    if (arrow) arrow.textContent = end ? "↑" : "↓";
    // The arrow points where the page will go.
    next.toggleAttribute("data-across", !end && ["across", "bent"].includes(passageTo(scenes[target]).way));
    next.querySelector<HTMLElement>("[data-next-kind]")?.toggleAttribute("hidden", end);
  };

  const measure = (): void => {
    const scene = scenes[nav.active], scrolled = canScroll(scene, -1), long = scrolled || canScroll(scene, 1);
    stage.toggleAttribute("data-long", long);
    // The words of the first act stand inside the ring, and meet it only once they are scrolled.
    stage.toggleAttribute("data-over", scrolled || (long && nav.active > 0));
  };

  const show = (direction = 1): void => {
    const index = nav.reveal();
    scenes.forEach((scene, i) => { scene.inert = i !== index; scene.setAttribute("aria-hidden", String(i !== index)); scene.style.visibility = i === index ? "visible" : "hidden"; });
    const scene = scenes[index];
    // A project scene belongs to the fifth act, so the index keeps that act marked.
    rail.forEach(link => {
      if (link.dataset["act"] === scene?.dataset["act"]) link.setAttribute("aria-current", "step");
      else link.removeAttribute("aria-current");
    });
    // Going back lands at the end of the previous scene, where the reader left it; the first act always opens on its ring.
    if (scene) scene.scrollTop = direction > 0 || index === 0 ? 0 : scene.scrollHeight;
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
    nav.begin(target);
    stage.dataset["state"] = "transitioning";
    timeline = gsap.timeline({ onComplete: () => {
      finish();
      const then = nav.finish();
      stage.dataset["state"] = "idle";
      if (then !== undefined) go(then);
    } });
    return timeline;
  };

  const go = (index: number): void => {
    const target = gsap.utils.clamp(0, last, index);
    if (nav.busy) {
      // Input during a cut is remembered, and the cut hurries so the reader is not kept waiting.
      if (nav.queue(target)) timeline?.timeScale(2.5);
      return;
    }
    // Nothing before the first act or after the last: the thread says so.
    if (target === nav.active) { feel(innerWidth / 2, index === target ? .7 : 2.2); return; }
    const outgoing = scenes[nav.active], incoming = scenes[target];
    if (!outgoing || !incoming) return;
    const restoreFocus = outgoing.contains(document.activeElement);
    const direction = target > nav.active ? 1 : -1;
    const passage = passageTo(scenes[Math.max(nav.active, target)]);
    stopResponse();
    thread?.shape(incoming);
    sound.scene(incoming.id, true);
    const cut = begin(target, () => {
      settle(incoming);
      if (restoreFocus) incoming.querySelector<HTMLElement>("h1, h2, h3")?.focus({ preventScroll: true });
    });
    // The stage takes the new colour at once: the veil already covers the screen.
    const swap = (): void => {
      stage.style.transition = "none";
      show(direction);
      stage.getBoundingClientRect();
      stage.style.transition = "";
      settle(outgoing, true);
      camera(incoming, direction, passage);
    };
    if (still) {
      // With reduced motion requested the scenes dissolve in place: no movement, no veil.
      cut.to(outgoing.querySelectorAll(FRAME), { opacity: 0, duration: .15, ease: "none" })
        .call(() => { show(direction); gsap.set(outgoing.querySelectorAll(FRAME), { clearProps: "opacity" }); })
        .fromTo(incoming.querySelectorAll(FRAME), { opacity: 0 }, { opacity: 1, duration: .25, ease: "none", clearProps: "opacity" });
      return;
    }
    if (outgoing.dataset["act"] === incoming.dataset["act"]) cut.timeScale(1.7);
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
      const scene = scenes[nav.destination];
      if (scene) thread.shape(scene);
      thread.still(still);
    });
  };
  // The opening is the same wherever the reader comes in, also after a reload: the page fades in (see the stylesheet), the act
  // builds itself over a plain line, and the line takes its shape.
  const open = (): void => {
    const scene = scenes[nav.active];
    if (!scene || still) { wake(); return; }
    begin(nav.active, () => { settle(scene); }).call(() => { camera(scene, 1, OPENING); }, [], .2).add(entrance(scene), .2).call(wake, [], 1.1);
  };

  splitTitles(stage);
  // The first light is simply there; only the following ones arrive.
  stage.style.transition = "none";
  stage.dataset["ready"] = "";
  show();
  stage.getBoundingClientRect();
  stage.style.transition = "";
  addEventListener("resize", measure);
  stage.addEventListener("scroll", measure, { passive: true, capture: true });
  void document.fonts.ready.then(measure);
  stage.dataset["state"] = "idle";
  // Lenis needs a clock only while it is interpolating a scroll.
  let scrollFrame = 0;
  function advance(time: number): void {
    lenis?.raf(time);
    scrollFrame = lenis?.isScrolling === "smooth" ? requestAnimationFrame(advance) : 0;
  }
  const scrollClock = (): void => {
    if (scrollFrame || !lenis) return;
    lenis.raf(performance.now());
    scrollFrame = requestAnimationFrame(advance);
  };
  addEventListener("wheel", scrollClock, { passive: true, capture: true });
  open();
  const motion = stage.querySelector<HTMLButtonElement>("[data-motion]");
  const move = (next: boolean): void => {
    still = !next;
    stage.toggleAttribute("data-still", still);
    motion?.setAttribute("aria-pressed", String(next));
    if (still) {
      // Whatever is on its way arrives now: the passage first, then the slow moves that outlast it.
      stopResponse();
      timeline?.progress(1);
      gsap.globalTimeline.getChildren().forEach(tween => { tween.progress(1); });
    }
    thread?.still(still);
  };
  move(!still);
  motion?.addEventListener("click", () => { move(still); });
  reducedMotion.addEventListener("change", () => { move(!reducedMotion.matches); });
  stage.querySelector("[data-play]")?.addEventListener("click", () => {
    void sound.ask().then(() => {
      const place = sound.pluck();
      if (place) thread?.strike(place, 2.6);
    });
  });
  setupTouch(stage, () => still, feel);
  // In the list of projects the thread draws the one under the pointer, and goes back to its weight afterwards.
  stage.querySelectorAll<HTMLAnchorElement>(".work-index a").forEach(link => {
    const leave = (): void => { const scene = scenes[nav.active]; if (!nav.busy && scene) thread?.shape(scene); };
    const enter = (): void => { if (!nav.busy) thread?.preview(link.hash.slice(1)); };
    link.addEventListener("pointerenter", event => { if (event.pointerType === "mouse") enter(); });
    link.addEventListener("pointerleave", leave);
    link.addEventListener("focus", () => { if (link.matches(":focus-visible")) enter(); });
    link.addEventListener("blur", leave);
  });
  for (const link of links) link.addEventListener("click", event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    go(nav.resolve(link.hash));
  });
  const inputs: Inputs = { go, current: () => nav.current, last, busy: () => nav.busy, scene: () => scenes[nav.active], scroll: pixels => { scrollClock(); lenis?.scrollTo(lenis.targetScroll + pixels); }, near: () => stage.hasAttribute("data-near") };
  setupWheel(inputs);
  setupSwipe(inputs);
  setupKeys(inputs);
  addEventListener("hashchange", () => { go(nav.resolve(location.hash)); });
}
