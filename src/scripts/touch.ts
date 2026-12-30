import gsap from "gsap";

const SVG = "http://www.w3.org/2000/svg";
// How far from the pointer a letter still feels it, in pixels.
const FIELD = 170;

/** Turns the underline of a link into a string: it bends where the pointer crosses it and rings until it is straight again. */
function string(link: HTMLAnchorElement, still: () => boolean): void {
  const svg = document.createElementNS(SVG, "svg"), path = document.createElementNS(SVG, "path");
  svg.setAttribute("viewBox", "0 0 100 20");
  svg.setAttribute("preserveAspectRatio", "none");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("class", "string");
  svg.append(path);
  link.append(svg);
  link.classList.add("strung");
  const bend = { x: 50, y: 0 };
  const draw = (): void => { path.setAttribute("d", `M0 10Q${bend.x} ${10 + bend.y} 100 10`); };
  draw();
  const ring = (x: number, y: number): void => {
    if (still()) return;
    bend.x = x;
    gsap.fromTo(bend, { y }, { y: 0, duration: 1.3, ease: "elastic.out(1.1, .16)", overwrite: true, onUpdate: draw });
  };
  link.addEventListener("pointerenter", event => {
    const { left, top, width, height } = link.getBoundingClientRect();
    // Pushed the way the pointer was going: down when it came from above.
    ring((event.clientX - left) / width * 100, event.clientY < top + height / 2 ? 9 : -9);
  });
  link.addEventListener("focus", () => { if (link.matches(":focus-visible")) ring(50, 9); });
}

/** The letters of a title swell under the pointer, as the thread does where it moves. */
function letters(stage: HTMLElement, still: () => boolean): void {
  const near = new Set<HTMLElement>();
  const forces = new Map<HTMLElement, number>();
  let frame = 0;
  const rest = (): void => { cancelAnimationFrame(frame); near.forEach(letter => letter.style.removeProperty("--near")); near.clear(); };
  const update = (event: PointerEvent): void => {
    if (still()) { rest(); return; }
    // Read every box before changing styles so each glyph shares the same layout pass.
    forces.clear();
    stage.querySelectorAll<HTMLElement>('[data-scene][aria-hidden="false"] .c').forEach(letter => {
      const { left, top, width, height } = letter.getBoundingClientRect();
      const force = 1 - Math.hypot(event.clientX - left - width / 2, event.clientY - top - height / 2) / FIELD;
      forces.set(letter, force);
    });
    forces.forEach((force, letter) => {
      if (force > 0) {
        letter.style.setProperty("--near", force.toFixed(2));
        near.add(letter);
      } else if (near.delete(letter)) letter.style.removeProperty("--near");
    });
  };
  addEventListener("pointermove", event => {
    if (event.pointerType !== "mouse" || still()) { rest(); return; }
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => { update(event); });
  }, { passive: true });
  document.documentElement.addEventListener("pointerleave", rest);
}

/** The pointer: a point, drawn by the system so that it is never late, and around it a loop of thread that follows with its own
 *  inertia. What the loop does over a link or near the thread is in the stylesheet. */
function loop(stage: HTMLElement, still: () => boolean): void {
  const tie = document.createElement("div"), svg = document.createElementNS(SVG, "svg"), ring = document.createElementNS(SVG, "circle");
  tie.className = "loop";
  svg.setAttribute("aria-hidden", "true");
  tie.hidden = true;
  svg.setAttribute("viewBox", "0 0 48 48");
  for (const [name, value] of [["cx", "24"], ["cy", "24"], ["r", "14"], ["pathLength", "100"]] as const) ring.setAttribute(name, value);
  svg.append(ring);
  tie.append(svg);
  stage.append(tie);
  const hand = { x: 0, y: 0 }, at = { x: 0, y: 0 };
  const show = (next: boolean): void => {
    if (next && tie.hidden) {
      Object.assign(at, hand);
      tie.style.transform = `translate(${at.x}px, ${at.y}px)`;
    }
    tie.hidden = !next;
  };
  addEventListener("pointermove", event => {
    hand.x = event.clientX;
    hand.y = event.clientY;
    show(event.pointerType === "mouse" && !still());
    if (!tie.hidden && !frame) { svg.style.animationPlayState = "running"; frame = requestAnimationFrame(follow); }
  }, { passive: true });
  document.documentElement.addEventListener("pointerleave", () => { show(false); });
  let frame = 0, last = 0;
  function follow(now: number): void {
    frame = 0;
    const milliseconds = Math.min(now - last, 32);
    last = now;
    if (tie.hidden || still() || (hand.x === at.x && hand.y === at.y)) { svg.style.animationPlayState = ""; return; }
    const x = hand.x - at.x, y = hand.y - at.y, left = Math.exp(-milliseconds / 55);
    at.x = Math.abs(x) < .01 ? hand.x : hand.x - x * left;
    at.y = Math.abs(y) < .01 ? hand.y : hand.y - y * left;
    // Pulled along, it stretches the way it goes; the angle is undone inside, so the open end does not spin.
    const pull = Math.min(Math.hypot(x, y) / 120, .45), angle = Math.atan2(y, x);
    tie.style.transform = `translate(${at.x}px, ${at.y}px) rotate(${angle}rad) scale(${1 + pull}, ${1 - pull * .6}) rotate(${-angle}rad)`;
    frame = requestAnimationFrame(follow);
  }
}

/** Count simulated seconds so a slow device still gets the entire settling movement. */
export function animateThread(step: (dt: number) => void, scene: () => string | undefined): (paused: boolean) => void {
  let frame = 0, last = 0, age = 0;
  function run(now: number): void {
    frame = 0;
    const id = scene();
    const ambient = id === "start" || id === "inertia";
    if (!ambient && age >= (id === "work" ? 12 : 7)) return;
    frame = requestAnimationFrame(run);
    // The ring breathes by a tenth of a pixel, so fewer pictures show the same; the wave would visibly jump.
    const quiet = id === "start" && age >= 6;
    if (quiet && now - last < 64) return;
    const dt = Math.min(Math.max(0, now - last) / 1000, quiet ? .075 : 1 / 30);
    last = now;
    age += dt;
    step(dt);
  }
  return paused => {
    age = 0;
    if (paused || document.hidden) {
      cancelAnimationFrame(frame);
      frame = 0;
    } else if (!frame) {
      last = performance.now() - 16;
      frame = requestAnimationFrame(run);
    }
  };
}

/** One rule for the whole page: whatever the reader touches, the thread feels it. */
export function setupTouch(stage: HTMLElement, still: () => boolean, feel: (x: number, speed: number) => void): void {
  stage.querySelectorAll<HTMLAnchorElement>(".reading a").forEach(link => { string(link, still); });
  letters(stage, still);
  loop(stage, still);
  // Neither page offers a context menu; text selection is switched off in CSS.
  addEventListener("contextmenu", event => { event.preventDefault(); });
  // The string in the last act is plucked once, with its note: see story.ts.
  stage.querySelectorAll<HTMLElement>("a, button:not([data-play])").forEach(control => {
    const reach = (speed: number): void => {
      const { left, width } = control.getBoundingClientRect();
      feel(left + width / 2, speed);
    };
    control.addEventListener("pointerenter", event => { if (event.pointerType === "mouse") reach(.7); });
    control.addEventListener("focus", () => { if (control.matches(":focus-visible")) reach(.7); });
    control.addEventListener("click", () => { reach(1.8); });
  });
}
