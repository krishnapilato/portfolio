# Khova Krishna Pilato — Six acts

A personal portfolio told as six acts across one day. Each act opens with a question and is lit by a time of day: daylight, dusk, night, deep night, dawn, and daylight again. A soft sun sets behind a horizon line and rises before the end. The professional facts come from the supplied profile, including ComunicatiNET’s reduction in notice processing time from 20 minutes to 2.

[Live portfolio](https://krishnapilato.github.io/portfolio/)

## The experience

1. **Threshold** — what software owes the people who use it.
2. **Two latitudes** — born in Bengaluru, raised in Italy.
3. **The architecture of restraint** — understand complexity before adding to it.
4. **Human in the loop** — automation, preparation and responsibility.
5. **Systems in service** — an index, then one scene per project: Plico, the Cherubini digital edition, ATM Milano, SEA Vision, Intesa Sanpaolo, Capgemini, BiMap and PixelPaper, and this portfolio.
6. **Final approach** — working principles and direct contact.

Wheel, vertical swipe, arrow keys, Page Up/Down and Space move one scene at a time; Shift+Space goes back, Home and End reach the first and last scenes. A scene taller than the screen scrolls within itself before the story moves on. The act index, the project index and a Next link jump directly. Input during a passage is remembered and the passage hurries; wheel inertia never skips a scene.

A passage: the act steps back and fades, a feathered veil of the next act's colour crosses the screen in the direction of travel, and the new act settles with a slow camera move while its title tracks in letter by letter from the centre. Only transforms and opacity animate. With reduced motion requested, scenes cross-fade in place. On a desktop pointer the stage leans gently towards the cursor.

Inactive scenes are inert and excluded from the accessibility tree; navigation announces the current scene and focus follows the incoming heading. Titles keep their full text as the accessible name. The page offers no context menu or text selection; the email address stays a working `mailto:` link.

Without JavaScript, the page is a scrollable document containing every act and every project, each in its own light. Print restores the full document in black on white.

## Development

Astro, TypeScript and GSAP. Static HTML, one local Inter Tight font, no UI framework, no remote fonts or scripts. The production base is `/portfolio`.

```sh
npm ci
npm run dev            # immediate local development at /portfolio/
npm run lint
npm run check
npm run build
npm run preview
npm run verify         # complete release gates
npm run check:updates  # optional dependency freshness report
```

Before running browser gates locally, install Chromium with `npx playwright install chromium` (Linux: `npx playwright install --with-deps chromium`). Standalone `npm run test:e2e` and `npm run lighthouse` require a current build. `verify` builds automatically. Dependency freshness does not block local development or deployment; Dependabot proposes updates daily.

## Source

- `src/content/profile.ts`: validated English copy and project details.
- `src/components/Scene.astro`: an act: question, title, note, reading, the project index and contact links.
- `src/components/Project.astro`: a project scene inside the fifth act.
- `src/components/Title.astro`: scene titles, split into letters by the script.
- `src/pages/index.astro`: the acts and project scenes in order, the act index, the Next link, the sky and the veil.
- `src/scripts/story.ts`: passages, normalized input, in-scene scrolling, focus and pointer depth.
- `src/styles/tokens.css`: local font and the five tones of light.
- `src/styles/base.css`: responsive composition, progressive enhancement and print.
- `src/layouts/Base.astro`: metadata and document shell.

## Release gates

The GitHub Actions workflow runs `npm run gates` on pull requests and pushes to `main`. Deployment depends on every gate passing:

- ESLint with SonarJS, zero warnings; Knip for unused code and dependencies.
- Astro and TypeScript checks, then the static production build.
- Size limits: HTML 5 kB, CSS 3 kB and JavaScript 30 kB (Brotli), fonts 50 kB uncompressed.
- Playwright on production output in desktop and mobile Chromium: input, inertia, in-scene scrolling, deep links, project scenes, the veil, focus, contacts, cross-fade with reduced motion requested, no-JavaScript reading, metadata and runtime errors. Every act and project scene is checked with Axe under both light and dark system preferences. Layout checks cover 320×568 and 375×640 portrait, plus 667×375 and 800×420 landscape.
- Lighthouse, three runs: median performance at least 90; accessibility, best practices and SEO 100.

Automated checks are not an accessibility certification. Real-device reading, screen-reader behaviour and Dark Reader still merit manual review. Chromium emulation does not cover Safari or Firefox. Required checks for merging depend on repository branch protection; this workflow blocks deployment on failure.

## Security and privacy

Content is validated at build time using Zod: plain text, unique slug ids, validated email, and HTTPS links to approved hosts without credentials. Astro escapes text; ESLint forbids unsafe HTML sinks and dynamic code. Hashes are matched against known scenes, never rendered as markup.

Production builds carry a restrictive CSP with Astro-generated script/style hashes, same-origin assets, no frames, workers or objects, and Trusted Types enforced. External links use `noopener noreferrer`; the document sends no referrer. Fonts and scripts are local. There are no analytics, cookies, storage writes or forms. GitHub Pages cannot set protections that require HTTP headers, such as `frame-ancestors`.

## Rights

All rights reserved © Khova Krishna Pilato unless otherwise stated.

## License

All rights reserved — see LICENSE
