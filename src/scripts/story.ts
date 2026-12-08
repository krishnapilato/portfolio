import gsap from "gsap";

const clamp = (value: number, last: number): number => Math.max(0, Math.min(last, value));
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
// Below this many pixels a scene counts as scrolled to its edge; sub-pixel layouts never reach the exact end.
const EDGE = 2;
const SWIPE = 45;

// Titles arrive as plain text and are set here letter by letter, so the page stays light and reads plainly without
// the script. The heading keeps its whole title as its accessible name; the letters are hidden from assistive tech.
function splitTitles(stage: HTMLElement): void {
  stage.querySelectorAll<HTMLElement>("[data-title]").forEach(title => {
    const text = title.textContent?.trim() ?? "";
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
}

// A scene taller than the screen scrolls within itself first; only at its edge does input move to the next scene.
const canScroll = (scene: HTMLElement | undefined, direction: number): boolean => {
  if (!scene || direction === 0) return false;
  return direction > 0 ? scene.scrollTop + scene.clientHeight < scene.scrollHeight - EDGE : scene.scrollTop > EDGE;
};

function setupWheel({ go, current, busy, scene }: Inputs): void {
  let wheelSum = 0, lastWheel = 0, wheelConsumed = false, scrolledInside = false;
  addEventListener("wheel", event => {
    if (event.ctrlKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
    const now = performance.now();
    if (now - lastWheel > 180) { wheelSum = 0; wheelConsumed = false; scrolledInside = false; }
    lastWheel = now;
    const active = scene();
    const pixels = event.deltaY * ([1, 32, innerHeight][event.deltaMode] ?? 1);
    if (!busy() && canScroll(active, Math.sign(pixels))) {
      scrolledInside = true;
      // Outside the scene (over the chapter rail, say) the browser would scroll nothing.
      if (active && !(event.target instanceof Node && active.contains(event.target))) {
        event.preventDefault();
        active.scrollBy({ top: pixels });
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

function setupTouch({ go, current, scene }: Inputs): void {
  let touch: { x: number; y: number; up: boolean; down: boolean } | undefined;
  addEventListener("touchstart", event => {
    const first = event.touches[0];
    const active = scene();
    touch = event.touches.length === 1 && first ? {
      x: first.clientX, y: first.clientY, up: !canScroll(active, -1), down: !canScroll(active, 1),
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
    if (touch && end) {
      const dy = touch.y - end.clientY, dx = touch.x - end.clientX;
      if (Math.abs(dy) > SWIPE && Math.abs(dy) > Math.abs(dx)) {
        const direction = Math.sign(dy);
        // The swipe must start at the scene's edge: reaching the end mid-swipe only finishes the reading.
        if ((direction > 0 ? touch.down : touch.up) && !canScroll(scene(), direction)) go(current() + direction);
      }
    }
    touch = undefined;
  }, { passive: true });
  addEventListener("touchcancel", () => { touch = undefined; }, { passive: true });
}

function setupKeys({ go, current, last, busy, scene }: Inputs): void {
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
      active.scrollBy({ top: offset * active.clientHeight * page, behavior: reducedMotion.matches ? "auto" : "smooth" });
      return;
    }
    // Holding a key scrolls a long scene, but never races through the story.
    if (event.repeat) return;
    go(current() + offset);
  });
}

// The motion language, kept quiet and exact. The act steps back and fades as a veil of the next act's light passes over
// the screen like a slow exposure. Under it the new act settles with a long camera move: its title tracks in from
// the centre, letter by letter, the question and the reading follow, and the numeral drifts into place.
// Only transforms and opacity move, so nothing repaints during a passage.
gsap.config({ nullTargetWarn: false });
const readVar = (element: HTMLElement, name: string): string => getComputedStyle(element).getPropertyValue(name).trim();
const FRAME = ".statement, .reading";

function exit(scene: HTMLElement, direction: number): gsap.core.Timeline {
  return gsap.timeline()
    .to(scene.querySelectorAll(FRAME), { scale: .97, y: -24 * direction, opacity: 0, duration: .8, ease: "power2.inOut", overwrite: "auto" }, 0)
    .to(scene.querySelectorAll(".c"), { yPercent: -30 * direction, opacity: 0, duration: .55, stagger: { each: .006, from: "center" }, ease: "power2.in" }, 0)
    .to(scene.querySelectorAll(".numeral"), { xPercent: -6, opacity: 0, duration: .8, ease: "power2.inOut", overwrite: "auto" }, 0);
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
function camera(scene: HTMLElement, direction: number): void {
  gsap.fromTo(scene.querySelectorAll(FRAME), { scale: 1.045, y: 18 * direction, opacity: 1 }, { scale: 1, y: 0, duration: 2.4, ease: "expo.out", overwrite: "auto" });
  gsap.fromTo(scene.querySelectorAll(".numeral"), { xPercent: 8, opacity: 0 }, { xPercent: 0, opacity: 1, duration: 2.6, ease: "power3.out", overwrite: "auto" });
}

// After a passage the words lose their inline styles; a scene that has left loses everything, camera included.
const settle = (scene: HTMLElement, all = false): void => {
  const targets = scene.querySelectorAll(all ? `${FRAME}, .numeral, .reveal, .c` : ".reveal, .c");
  if (all) gsap.killTweensOf(targets);
  gsap.set(targets, { clearProps: "opacity,transform" });
};

// The veil is a tall band of the next act's ground with feathered edges. It crosses the screen in the direction of
// travel and covers it completely at the midpoint, where the acts are exchanged.
function veil(layer: HTMLElement, incoming: HTMLElement, direction: number): gsap.core.Tween {
  layer.style.setProperty("--veil", readVar(incoming, "--bg"));
  const below = 41.7, above = -100;
  // y is reset to zero: the stylesheet parks the veil below the screen with a transform, which GSAP would otherwise add on.
  return gsap.fromTo(layer, { y: 0, yPercent: direction > 0 ? below : above }, { y: 0, yPercent: direction > 0 ? above : below, duration: 1.5, ease: "power2.inOut" });
}

// On a desktop pointer the whole stage leans towards the cursor and the light drifts the other way, giving the page depth.
function setupDepth(stage: HTMLElement): void {
  const main = stage.querySelector<HTMLElement>("main");
  const sky = stage.querySelector<HTMLElement>(".sky");
  if (!main || !sky || !matchMedia("(hover: hover) and (pointer: fine)").matches) return;
  gsap.set(main, { transformPerspective: 1600 });
  const ease = { duration: 1.4, ease: "power3" };
  const lean = { rx: gsap.quickTo(main, "rotationX", ease), ry: gsap.quickTo(main, "rotationY", ease), x: gsap.quickTo(main, "x", ease), sky: gsap.quickTo(sky, "x", ease) };
  addEventListener("pointermove", event => {
    if (reducedMotion.matches) return;
    const nx = event.clientX / innerWidth - .5, ny = event.clientY / innerHeight - .5;
    lean.rx(ny * -2.5);
    lean.ry(nx * 3.5);
    lean.x(nx * -12);
    lean.sky(nx * 40);
  }, { passive: true });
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
    next.querySelector<HTMLElement>("[data-next-kind]")?.toggleAttribute("hidden", end);
  };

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
    // The light of the act: the stage fades to its colour and the sun moves, both in CSS.
    stage.dataset["tone"] = scene?.dataset["tone"] ?? "day";
    if (next) pointNext(index);
    if (announce) announce.textContent = `${index + 1} of ${scenes.length}: ${scene?.querySelector("h1, h2, h3")?.getAttribute("aria-label") ?? ""}`;
    history.replaceState(null, "", index === 0 ? location.pathname + location.search : `#${scene?.id}`);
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
    if (target === active) return;
    const outgoing = scenes[active], incoming = scenes[target];
    if (!outgoing || !incoming) return;
    const restoreFocus = outgoing.contains(document.activeElement);
    const direction = target > active ? 1 : -1;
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
      camera(incoming, direction);
    };
    if (reducedMotion.matches) {
      // With reduced motion requested the scenes dissolve in place: no movement, no veil.
      const frame = `${FRAME}, .numeral`;
      cut.to(outgoing.querySelectorAll(frame), { opacity: 0, duration: .15, ease: "none" })
        .call(() => { show(target, direction); gsap.set(outgoing.querySelectorAll(frame), { clearProps: "opacity" }); })
        .fromTo(incoming.querySelectorAll(frame), { opacity: 0 }, { opacity: 1, duration: .25, ease: "none", clearProps: "opacity" });
      return;
    }
    cut.add(exit(outgoing, direction), 0);
    if (curtain) cut.add(veil(curtain, incoming, direction), .1);
    // The exchange happens under the veil, at the middle of its passage.
    cut.call(swap, [], .85).add(entrance(incoming), .9);
  };

  // The opening: the sun rises to its place and the first act builds itself.
  const open = (): void => {
    const scene = scenes[active];
    if (!scene || reducedMotion.matches) return;
    stage.dataset["rise"] = "";
    requestAnimationFrame(() => requestAnimationFrame(() => { delete stage.dataset["rise"]; }));
    begin(active, () => settle(scene)).call(() => camera(scene, 1), [], .2).add(entrance(scene), .2);
  };

  splitTitles(stage);
  show(active);
  stage.dataset["ready"] = "";
  stage.dataset["state"] = "idle";
  open();
  setupDepth(stage);
  const follow = (link: HTMLAnchorElement, index: () => number): void => link.addEventListener("click", event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    go(index());
  });
  links.forEach(link => follow(link, () => Number(link.dataset["go"])));
  if (next) follow(next, () => Number(next.dataset["target"]));
  const inputs: Inputs = { go, current, last, busy: () => busy, scene: () => scenes[active] };
  setupWheel(inputs);
  setupTouch(inputs);
  setupKeys(inputs);
  addEventListener("hashchange", () => go(fromHash()));
}
