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
  const rest = (): void => { near.forEach(letter => letter.style.removeProperty("--near")); near.clear(); };
  addEventListener("pointermove", event => {
    if (event.pointerType !== "mouse" || still()) { rest(); return; }
    stage.querySelectorAll<HTMLElement>('[data-scene][aria-hidden="false"] .c').forEach(letter => {
      const { left, top, width, height } = letter.getBoundingClientRect();
      const force = 1 - Math.hypot(event.clientX - left - width / 2, event.clientY - top - height / 2) / FIELD;
      if (force > 0) {
        letter.style.setProperty("--near", force.toFixed(2));
        near.add(letter);
      } else if (near.delete(letter)) letter.style.removeProperty("--near");
    });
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
    if (next && tie.hidden) Object.assign(at, hand);
    tie.hidden = !next;
  };
  addEventListener("pointermove", event => {
    hand.x = event.clientX;
    hand.y = event.clientY;
    show(event.pointerType === "mouse" && !still());
  }, { passive: true });
  document.documentElement.addEventListener("pointerleave", () => { show(false); });
  gsap.ticker.add((_, milliseconds) => {
    if (tie.hidden) return;
    const x = hand.x - at.x, y = hand.y - at.y, left = Math.exp(-milliseconds / 55);
    at.x = hand.x - x * left;
    at.y = hand.y - y * left;
    // Pulled along, it stretches the way it goes; the angle is undone inside, so the open end does not spin.
    const pull = Math.min(Math.hypot(x, y) / 120, .45), angle = Math.atan2(y, x);
    tie.style.transform = `translate(${at.x}px, ${at.y}px) rotate(${angle}rad) scale(${1 + pull}, ${1 - pull * .6}) rotate(${-angle}rad)`;
  });
}

/** One rule for the whole page: whatever the reader touches, the thread feels it. */
export function setupTouch(stage: HTMLElement, still: () => boolean, feel: (x: number, speed: number) => void): void {
  stage.querySelectorAll<HTMLAnchorElement>(".reading a").forEach(link => { string(link, still); });
  letters(stage, still);
  loop(stage, still);
  // Neither page offers a context menu; text selection is switched off in CSS.
  addEventListener("contextmenu", event => { event.preventDefault(); });
  stage.querySelectorAll<HTMLElement>("a, button").forEach(control => {
    const reach = (speed: number): void => {
      const { left, width } = control.getBoundingClientRect();
      feel(left + width / 2, speed);
    };
    control.addEventListener("pointerenter", event => { if (event.pointerType === "mouse") reach(.7); });
    control.addEventListener("focus", () => { if (control.matches(":focus-visible")) reach(.7); });
    control.addEventListener("click", () => { reach(1.8); });
  });
}
