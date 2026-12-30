# Six laws of motion

I’m Khova Krishna Pilato, a full stack software engineer in Pavia, Italy. A single thread runs through my portfolio. Pull it, let go and listen.

<p align="center">
  <a href="https://krishnapilato.github.io/portfolio/">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="docs/poster.webp">
      <img src="docs/film.webp" width="960" alt="A gold ring bends under the pointer, turns into a wave and splits into colour. The thread draws a transit timeline, a folded page, a row of books and a map pin, becomes two strings that answer each other, and returns to the ring.">
    </picture>
  </a>
</p>

<p align="center">
  <a href="https://krishnapilato.github.io/portfolio/"><b>Play the thread</b></a> ·
  <a href="https://krishnapilato.github.io/portfolio/#atm">ATM Milano</a> ·
  <a href="https://krishnapilato.github.io/portfolio/#plico">Plico</a> ·
  <a href="https://krishnapilato.github.io/portfolio/#bookshelf">Bookshelf</a> ·
  <a href="https://krishnapilato.github.io/portfolio/#bimap">BiMap</a>
</p>

The 30-second preview is silent. On the site, touch a project title to set the drawing in motion. Turn on **Sound** and pluck the thread to hear the difference between Plico’s paper and Bookshelf’s wooden spines.

## The idea

A portfolio usually answers “what can this person do?”. This one starts from a different question: what is it like to work with someone who thinks this way?

It is told in six acts. Each one opens with a question and answers it with a law of motion that everybody has felt, even without knowing its name. The same thread runs through all of them. Nothing is there to show off a technique: physics, light and sound appear only where the story needs them, and every detail had to give a reason to stay.

## What happens

| Act | What you see | What it says |
| --- | --- | --- |
| **Zero** | A line closes into a ring | Everything is measured from here |
| **Inertia** | A wave that nothing pushes | Take the next step, then the one after it |
| **Refraction** | A line bends at a pane of glass and opens into colours | Bent, not broken |
| **Equilibrium** | The line lies down and becomes the horizon, at dawn | Calm is made of small corrections |
| **Work** | A weight moves; then the thread draws every project | Effort counts when something moves |
| **Resonance** | Two strings. Play one and the other answers | An invitation to write |

The night of the first act has become day by the last one, a little at a time.

## The thread is an instrument

Slide along the thread to choose a note. Release it to hear a soft pluck inspired by the tanpura. Each note of the melody moves the same thread, in the place where your hand would find it. A low bansuri joins in two chapters. A quicker gesture brings the sound closer and sharpens the attack. Pull sideways and release to hear the note settle back into tune.

There are no recordings. The simulation determines the harmonics and position of each pluck. The sound fades while the thread settles. The material changes during each transition. In Refraction, a wave slows as it crosses the glass. In Resonance, one string sets the other moving. Each project has its own response too.

## Details worth looking for

- **The pointer** is a small loop of thread. It stays open until there is something to touch, and then it closes.
- **Every arrival** is a fade out of the colour of the act, also after a reload, and the page opens where you left it.
- **Every passage** between two acts moves by the law of the act it leads to, and going back runs it the other way.
- **Tab to a project link** to see the same gesture. Watch the impulse run along the shelf, lift the corner of a page or bounce the pin on the map.
- **Every underline** is a string. Cross it with the pointer and it rings.
- **No sound can stay on.** If a call comes in or the page freezes, the thread stops ringing by itself in about half a second. Every note ends by itself, and the melody plays once.
- **A wrong address** leads to a page where the same thread writes 404 in a single stroke.

## For everyone

- Sound is off until you ask for it. **Motion** stops every movement, and starts off if your system asks for less of it.
- Everything works with a mouse, a finger, or only the keyboard. Screen readers get plain titles and one act at a time.
- Without a graphics card, the thread is drawn in a simpler way. Without JavaScript, the page is a plain document with every word in it.
- No cookies, no analytics, no forms. Nothing about you is collected.

## How it is made

| For | With | Because |
| --- | --- | --- |
| The page | Astro | The words arrive first, as plain HTML |
| The passages | GSAP, Lenis | Timing is part of the writing |
| The thread and its sound | Rust, compiled to WebAssembly | One simulation for the eye and the ear, light enough for a phone |
| The light on the thread | Three.js, WebGPU | Loaded only where a graphics card can use it |
| The type | Mona Sans | One family, one file, served from here |

The reasons behind each choice, and what each one costs, are in **[Decisions](DECISIONS.md)**.

## Quality

Nothing is published unless every check passes, with no warnings allowed:

- **Reading and moving:** the whole story is walked through on a desktop and on a phone profile, by wheel, finger and keyboard.
- **Access:** every act goes through the automatic checks for WCAG 2.2 AA. Lighthouse must give 100 for accessibility, best practices and SEO, and at least 90 for performance.
- **Weight:** each part has a size limit. The page, its styles and its first script stay under 50 kB in all, compressed.
- **Safety:** hostile addresses are tried against the page, dependencies are checked for known problems and valid signatures, and the browser is told to refuse anything that did not come from here.
- **Code:** the strictest rules of TypeScript, ESLint, Knip and Clippy.

**Browsers:** Chrome and Edge from 138, Firefox from 147, Safari from 26, the same floor as Bootstrap 6. An older one may show the page as a plain document.

What these checks cannot see: Safari, Firefox, real phones and real screen readers. Those need a person.

## Run it

It needs [Node.js](https://nodejs.org) 26.15.1 or later.

```sh
npm ci
npm run dev      # http://localhost:4321/portfolio/
npm run verify   # every check above; needs "npx playwright install chromium" once
npx ncu          # is anything out of date?
```

TypeScript stays on the 6.0 line while Astro Check and typescript-eslint require it. Check their peer dependencies before upgrading to 7.

The simulation comes already compiled. After a change in `physics/`, run `npm run physics`, which needs [Rust](https://rustup.rs) and picks the right version by itself.

| To change | Look in |
| --- | --- |
| The words and the projects | `src/content/profile.ts` |
| The colours of each act | `src/styles/tokens.css` |
| Scene order and pending navigation | `src/scripts/navigation.ts` |
| Input, scrolling and scene changes | `src/scripts/story.ts` |
| The passages between acts | `src/scripts/passages.ts` |
| How the thread moves and sounds | `physics/src/lib.rs` |
| What the pointer and the links do | `src/scripts/touch.ts` |
| The film and still cover on this page | `docs/film.webp`, `docs/poster.webp` |

## Rights

All rights reserved © Khova Krishna Pilato, unless otherwise stated. See [LICENSE](LICENSE). Mona Sans is used under the SIL Open Font License.
