# Six laws of motion

The portfolio of Khova Krishna Pilato, full stack software engineer in Pavia, Italy. One thread, never cut, and it can be played.

<p align="center">
  <a href="https://krishnapilato.github.io/portfolio/">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" srcset="public/og.jpg">
      <img src="docs/film.webp" width="960" alt="A short film of the site. A gold thread closes into a ring around the first words and is pulled by the pointer. It becomes a wave, bends at a pane of glass into its colours, lies down as a horizon at dawn, draws one figure for each project, and ends as two strings that move together in full daylight.">
    </picture>
  </a>
</p>

<p align="center"><a href="https://krishnapilato.github.io/portfolio/"><b>Enter the story</b></a><br>The film is silent. On the site, turn on <b>Sound</b> at the bottom right, with headphones if you can.</p>

## The idea

A portfolio usually answers “what can this person do?”. This one starts from a different question: what is it like to work with someone who thinks this way?

It is told in six acts. Each one opens with a question and answers it with a law of motion that everybody has felt, even without knowing its name. The same thread runs through all of them. Nothing is there to show off a technique: physics, light and sound appear only where the story needs them, and every detail had to give a reason to stay.

## What happens

| Act | What you see | What it says |
| --- | --- | --- |
| **Zero** | A line closes into a ring | Everything is measured from here |
| **Inertia** | A wave that nothing pushes | Take the next step, then the one after it |
| **Refraction** | A line bends at a pane of glass and opens into colours | A change of direction is not a break |
| **Equilibrium** | The line lies down and becomes the horizon, at dawn | Calm is made of small corrections |
| **Work** | A weight moves; then the thread draws every project | Effort counts when something moves |
| **Resonance** | Two strings, in full daylight. Play one and the other answers | An invitation to write |

The night of the first act has become day by the last one, a little at a time.

## The thread is an instrument

Glide along it and it sings like a violin. Pull it and let go, and it rings like a piano until it is still. Where you touch it decides the note, how far you pull bends it, how fast you move brings it closer.

There are no recordings. The sound is the movement of the thread itself, so what you hear and what you see begin and end together. The thread also changes matter as the story goes on: slack at zero, a rod of glass in refraction, a rope under load at work, and at the end a string in tune.

## Details worth looking for

- **The pointer** is a small loop of thread. It stays open until there is something to touch, and then it closes.
- **Every arrival** is a fade out of the colour of the act, also after a reload, and the page opens where you left it.
- **Every passage** between two acts moves by the law of the act it leads to, and going back runs it the other way.
- **Every underline** is a string. Cross it with the pointer and it rings.
- **No sound can stay on.** If a finger slips, a call comes in or the page freezes, the thread falls silent by itself in about half a second, and the melody never goes on for ever.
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

The simulation comes already compiled. After a change in `physics/`, run `npm run physics`, which needs [Rust](https://rustup.rs) and picks the right version by itself.

| To change | Look in |
| --- | --- |
| The words and the projects | `src/content/profile.ts` |
| The colours of each act | `src/styles/tokens.css` |
| The passages between acts | `src/scripts/story.ts` |
| How the thread moves and sounds | `physics/src/lib.rs` |
| What the pointer and the links do | `src/scripts/touch.ts` |
| The film on this page | `docs/film.webp` |

## Rights

All rights reserved © Khova Krishna Pilato, unless otherwise stated. See [LICENSE](LICENSE). Mona Sans is used under the SIL Open Font License.
