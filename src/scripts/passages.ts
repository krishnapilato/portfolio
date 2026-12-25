import gsap from "gsap";

// Titles arrive as plain text and are set here letter by letter, so the page stays light and reads plainly without
// the script. The heading keeps its whole title as its accessible name; the letters are hidden from assistive tech.
export function splitTitles(stage: HTMLElement): void {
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

// The motion language, kept quiet and exact. The act steps back as a veil of the next act's light passes over the screen
// like a slow exposure. Under it the new act settles with a long camera move: its title tracks in from the centre, letter
// by letter, the question and the reading follow. The thread crosses above the veil and is never cut.
// Like a lens, the page can hold one distance at a time: what leaves goes out of focus, what arrives comes into it.
// Besides that blur, on two blocks of words and for a second, only transforms and opacity move.
gsap.config({ nullTargetWarn: false });
export const readVar = (element: HTMLElement, name: string): string => getComputedStyle(element).getPropertyValue(name).trim();
export const FRAME = ".statement, .reading";

// Every passage moves by the law of the act it leads to, and going back runs it the other way.
interface Passage {
  /** The shape of the light that crosses the screen; the same names are in the stylesheet. */
  way: "rise" | "across" | "bent" | "depth" | "ring";
  leave: (direction: number) => gsap.TweenVars;
  arrive: (direction: number) => gsap.TweenVars;
  ease?: string;
  pace?: number;
}
// Sideways the reading travels further than the title, as what is nearer does from a moving train.
const travel = (share: number) => (i: number): number => share * innerWidth * (1 + i * .35);
// Projects stand side by side, on one wall.
const GALLERY: Passage = { way: "across", leave: d => ({ x: travel(-.4 * d) }), arrive: d => ({ x: travel(.35 * d) }) };
const PASSAGES: Record<string, Passage> = {
  atm: { ...GALLERY, pace: 1.94, ease: "power4.out" },
  plico: { way: "bent", pace: 1.58, leave: d => ({ x: travel(-.2 * d), skewX: 6 * d }), arrive: d => ({ x: travel(.18 * d), skewX: -9 * d, rotation: 2 * d }) },
  bookshelf: { ...GALLERY, pace: 1.8, arrive: d => ({ x: travel(.12 * d), rotation: -3 * d }), ease: "back.out(.45)" },
  bimap: { way: "rise", pace: 1.65, leave: d => ({ y: -46 * d }), arrive: d => ({ y: 58 * d }), ease: "elastic.out(1,.55)" },
  cherubini: { ...GALLERY, pace: 1.5, arrive: d => ({ x: travel(.16 * d), skewX: 5 * d }), ease: "power3.out" },
  earlier: { ...GALLERY, pace: 1.92, arrive: d => ({ x: travel(.1 * d) }), ease: "power4.out" },
  portfolio: { ...GALLERY, pace: 1.62, arrive: d => ({ scale: 1 - .06 * d, rotation: -2 * d }), ease: "elastic.out(1,.52)" },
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
export const OPENING: Passage = { way: "rise", leave: () => ({}), arrive: () => ({ scale: 1.045, y: 18 }) };
export const passageTo = (scene: HTMLElement | undefined): Passage => PASSAGES[scene?.id ?? ""] ?? GALLERY;

export function exit(scene: HTMLElement, direction: number, passage: Passage): gsap.core.Timeline {
  return gsap.timeline()
    .to(scene.querySelectorAll(FRAME), { ...passage.leave(direction), opacity: 0, duration: .8, ease: "power2.inOut", overwrite: "auto" }, 0)
    .to(scene.querySelectorAll(".c"), { yPercent: passage.way === "rise" ? -30 * direction : 0, opacity: 0, duration: .55, stagger: { each: .006, from: "center" }, ease: "power2.in" }, 0);
}

export function entrance(scene: HTMLElement): gsap.core.Timeline {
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
export function camera(scene: HTMLElement, direction: number, { arrive, ease = "expo.out", pace = 1 }: Passage): void {
  const rest = { x: 0, y: 0, rotation: 0, skewX: 0, scale: 1 };
  gsap.fromTo(scene.querySelectorAll(FRAME), { ...rest, opacity: 1, ...arrive(direction) }, { ...rest, duration: 2.4 / pace, ease, overwrite: "auto" });
}

// After a passage the words lose their inline styles; a scene that has left loses everything, camera included.
export const settle = (scene: HTMLElement, all = false): void => {
  const targets = scene.querySelectorAll(all ? `${FRAME}, .reveal, .c` : ".reveal, .c");
  if (all) gsap.killTweensOf(targets);
  gsap.set(targets, { clearProps: "opacity,transform" });
};

// The veil has the colour of the next act and covers the whole screen at the midpoint, where the acts are exchanged.
// Up or across it is a long band with feathered edges, moving in the direction of travel; into the depth it is a light that
// comes and goes; for resonance it is a circle that opens, and closes again on the way back.
export function veil(layer: HTMLElement, incoming: HTMLElement, direction: number, way: Passage["way"]): gsap.core.Timeline {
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
