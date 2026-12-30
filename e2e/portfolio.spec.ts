import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import type { loadPhysics } from "../src/scripts/physics";
import { Navigation } from "../src/scripts/navigation";

const CHAPTERS = ["start", "inertia", "refraction", "equilibrium", "work", "contact"];
const PROJECTS = ["atm", "plico", "bookshelf", "bimap", "cherubini", "earlier", "portfolio"];
const SCENES = [...CHAPTERS.slice(0, 5), ...PROJECTS, "contact"];
const idle = async (page: Page): Promise<void> => {
  await expect(page.locator("[data-story]")).toHaveAttribute("data-state", "idle");
};
const ready = async (page: Page, path = ""): Promise<void> => {
  // Two addresses that differ only in the fragment are one document; and the opening belongs to a new one.
  await page.goto("about:blank");
  await page.goto(path);
  await expect(page.locator("[data-story][data-ready]")).toBeAttached();
  await idle(page);
};
const chapter = async (page: Page, id: string): Promise<void> => {
  await expect(page.locator(`#${id}`)).toHaveAttribute("aria-hidden", "false");
  await idle(page);
  await expect(page.locator(`#${id} :is(h1, h2, h3) .c`).last()).toHaveCSS("opacity", "1");
};
const visit = async (page: Page, index: number): Promise<void> => {
  await page.locator(".chapters a").nth(index).click();
  await chapter(page, CHAPTERS[index] ?? "start");
};
const axe = (page: Page) => new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"]);

test("the visible, incoming and queued scenes stay distinct until the cut finishes", ({ isMobile }) => {
  test.skip(isMobile, "The navigation model is independent of the browser.");
  const nav = new Navigation(["start", "work", "bookshelf", "contact"], "#work");
  expect(nav.resolve("#constructor")).toBe(0);
  nav.begin(2);
  expect(nav.queue(3)).toBe(true);
  expect([nav.active, nav.destination, nav.current]).toEqual([1, 2, 3]);
  expect(nav.reveal()).toBe(2);
  expect(nav.queue(2)).toBe(false);
  expect(nav.finish()).toBeUndefined();
  expect(nav.busy).toBe(false);
  nav.begin(1);
  nav.queue(0);
  expect(nav.reveal()).toBe(1);
  expect(nav.finish()).toBe(0);
});

// Errors are observed throughout a complete read, not only during initial loading.
test("reads every chapter without console, request or CSP errors", async ({ page }) => {
  const problems: string[] = [];
  page.on("console", message => { if (["error", "warning"].includes(message.type())) problems.push(message.text()); });
  page.on("pageerror", error => problems.push(error.message));
  page.on("requestfailed", request => problems.push(request.url()));
  page.on("response", response => { if (response.status() >= 400) problems.push(response.url()); });
  await ready(page);
  for (let index = 0; index < CHAPTERS.length; index++) await visit(page, index);
  expect(problems).toEqual([]);
});

test("has accurate metadata and a single document title", async ({ page }) => {
  await ready(page);
  await expect(page).toHaveTitle("Khova Krishna Pilato — Full Stack Software Engineer");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /^.{50,160}$/);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", "https://krishnapilato.github.io/portfolio/");
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", /Pilato/);
  await expect(page.locator('meta[http-equiv="content-security-policy"]')).toHaveAttribute("content", /default-src 'none'/);
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", "https://krishnapilato.github.io/portfolio/og.jpg");
  expect((await page.request.get("og.jpg")).ok()).toBe(true);
  expect(JSON.parse(await page.locator('script[type="application/ld+json"]').textContent() ?? "")).toMatchObject({ mainEntity: { name: "Khova Krishna Pilato" } });
  await expect(page.locator("h1")).toHaveCount(1);
  await expect(page.locator("h2")).toHaveCount(5);
  await expect(page.locator("header, footer, canvas:not([aria-hidden=true]), svg:not([aria-hidden=true])")).toHaveCount(0);
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`all chapters and projects pass accessibility with a ${colorScheme} system preference`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.emulateMedia({ colorScheme });
    await ready(page);
    // The ground is the one of the act, whatever the system prefers.
    await expect(page.locator("html")).toHaveCSS("background-color", "rgb(18, 20, 42)");
    for (let index = 0; index < CHAPTERS.length; index++) {
      await visit(page, index);
      expect((await axe(page).analyze()).violations, CHAPTERS[index]).toEqual([]);
    }
    await visit(page, 4);
    for (const id of PROJECTS) {
      await page.keyboard.press("ArrowDown");
      await chapter(page, id);
      expect((await axe(page).analyze()).violations, id).toEqual([]);
    }
  });
}

test("every act arrives with a fade, out of its own colour, also after a reload", async ({ page }) => {
  // The first frames of the page, before and after the script takes over.
  await page.addInitScript(() => {
    const frames: { opacity: number; ground: string }[] = [];
    Object.assign(window, { frames });
    const look = (): void => {
      if (document.querySelector("body")) frames.push({ opacity: Number(getComputedStyle(document.body).opacity), ground: getComputedStyle(document.documentElement).backgroundColor });
      if (frames.length < 90) requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  // On a slow line the styles come late, which is when a wrong colour would have time to show.
  await page.route("**/*.css", async route => { await new Promise(resolve => { setTimeout(resolve, 250); }); await route.continue(); });
  for (const [id, ground] of [["start", "rgb(18, 20, 42)"], ["equilibrium", "rgb(228, 208, 202)"], ["bookshelf", "rgb(211, 218, 229)"], ["contact", "rgb(239, 241, 245)"]] as const) {
    await ready(page, `#${id}`);
    await page.reload();
    await chapter(page, id);
    const frames = await page.evaluate(() => (window as unknown as { frames: { opacity: number; ground: string }[] }).frames);
    expect(frames[0]?.opacity).toBeLessThan(.2);
    expect(new Set(frames.map(frame => frame.ground))).toEqual(new Set([ground]));
    // It only ever grows, in small steps: nothing appears at once.
    const steps = frames.slice(1).map((frame, k) => frame.opacity - (frames[k]?.opacity ?? 0));
    expect(Math.min(...steps)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...steps)).toBeLessThan(.35);
    await expect(page.locator("body")).toHaveCSS("opacity", "1");
  }
});

test("the opening text remains centred in the ring after the camera settles", async ({ page, isMobile }) => {
  test.skip(isMobile, "Portrait layouts put the name in the ring instead.");
  await page.setViewportSize({ width: 1280, height: 720 });
  await ready(page);
  const reading = page.locator("#start .reading");
  const centred = async () => {
    const box = await reading.boundingBox();
    return Math.abs((box?.y ?? 0) + (box?.height ?? 0) / 2 - 720 * .48);
  };
  await expect.poll(centred).toBeLessThan(2);
  await page.keyboard.press("ArrowRight");
  await chapter(page, "inertia");
  await page.keyboard.press("Home");
  await chapter(page, "start");
  await expect.poll(centred).toBeLessThan(2);
});

test("keyboard navigation and the chapter index agree", async ({ page }) => {
  await ready(page);
  for (const [key, id] of [["ArrowDown", "inertia"], ["PageDown", "refraction"], [" ", "equilibrium"]] as const) {
    await page.keyboard.press(key);
    await chapter(page, id);
  }
  await chapter(page, "equilibrium");
  await expect(page.locator("[data-announce]")).toHaveText(`4 of ${SCENES.length}: Balance is never still.`);
  await expect(page.locator('.chapters [aria-current="step"]')).toHaveAttribute("href", "#equilibrium");
  await page.keyboard.press("Shift+Space");
  await chapter(page, "refraction");
  await page.keyboard.press("ArrowUp");
  await chapter(page, "inertia");
  await page.keyboard.press("Home");
  await chapter(page, "start");
  await page.keyboard.press("ArrowUp");
  await chapter(page, "start");
  await page.keyboard.press("End");
  await chapter(page, "contact");
  await page.keyboard.press("PageDown");
  await chapter(page, "contact");
  await visit(page, 2);
  await expect(page).toHaveURL(/#refraction$/);
});

test("wheel inertia cannot skip chapters during a transition", async ({ page }, { project }) => {
  test.skip(project.name !== "desktop", "Desktop wheel input.");
  await ready(page);
  await page.mouse.move(400, 300);
  await page.mouse.wheel(0, 120);
  await expect(page.locator("[data-story]")).toHaveAttribute("data-state", "transitioning");
  for (let index = 0; index < 8; index++) await page.mouse.wheel(0, 120);
  await chapter(page, "inertia");
  await page.mouse.wheel(0, -120);
  await chapter(page, "start");
  // Sideways works too: right is forward.
  await page.mouse.wheel(120, 0);
  await chapter(page, "inertia");
  await page.mouse.wheel(-120, 0);
  await chapter(page, "start");
});

test("touch swipe advances one chapter and can go back", async ({ page, context }, { project }) => {
  test.skip(project.name !== "mobile", "Mobile Chromium touch input.");
  await ready(page);
  const session = await context.newCDPSession(page);
  const viewport = page.viewportSize();
  if (!viewport) throw new Error("Mobile tests require a viewport.");
  const drag = async (from: [number, number], to: [number, number]): Promise<void> => {
    const at = (share: number) => [{ x: viewport.width * (from[0] + (to[0] - from[0]) * share), y: viewport.height * (from[1] + (to[1] - from[1]) * share) }];
    await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(0) });
    for (let step = 1; step <= 8; step++) {
      await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: at(step / 8) });
    }
    await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  };
  const swipe = (from: number, to: number): Promise<void> => drag([.5, from], [.5, to]);
  await swipe(.8, .2);
  await chapter(page, "inertia");
  await expect(page).toHaveURL(/#inertia$/);
  await swipe(.2, .8);
  await chapter(page, "start");
  // Sideways too, on the words, away from the ring.
  await drag([.8, .62], [.2, .62]);
  await chapter(page, "inertia");
  // A finger that starts on the thread plays it, and the page stays where it is.
  await drag([.2, .3], [.8, .3]);
  await chapter(page, "start");
  await visit(page, 3);
  await expect.poll(async () => {
    await drag([.8, .87], [.8, .87]);
    return page.locator("[data-near]").count();
  }).toBe(1);
  // Those taps leave the thread swinging about as far as a finger reaches: it comes to rest before the next one.
  await new Promise(resolve => setTimeout(resolve, 1500));
  await drag([.8, .87], [.2, .87]);
  await expect(page.locator("[data-story]")).toHaveAttribute("data-state", "idle");
  await expect(page).toHaveURL(/#equilibrium$/);
  await session.detach();
});

test("deep links work and unknown fragments fall back safely", async ({ page }) => {
  await ready(page, "#contact");
  await chapter(page, "contact");
  await expect(page.locator('.chapters [aria-current="step"]')).toHaveAttribute("href", "#contact");
  await ready(page, "#unknown");
  await chapter(page, "start");
});

test("the keyboard's focus is visible without a frame", async ({ page }) => {
  await ready(page);
  const next = page.locator("[data-next]"), sound = page.locator("[data-sound]");
  // From a link rather than from the title, which takes the focus as each act arrives and is not a control.
  await page.locator(".chapters a").first().focus();
  await page.keyboard.press("Tab");
  for (let i = 0; i < 20 && !await sound.evaluate(control => control === document.activeElement); i++) {
    const { frame, lines } = await page.evaluate(() => {
      const control = document.activeElement ?? document.body;
      return { frame: getComputedStyle(control).outlineColor, lines: [control, ...control.querySelectorAll("*")].map(part => { const style = getComputedStyle(part); return `${style.textDecorationLine} ${style.strokeWidth}`; }) };
    });
    expect(frame).toBe("rgba(0, 0, 0, 0)");
    // An underline, or the string of a link in the text, twice as thick as at rest.
    expect(lines.some(line => line.startsWith("underline") || line.endsWith(" 2px"))).toBe(true);
    await page.keyboard.press("Tab");
  }
  await expect(sound).toBeFocused();
  await expect(sound).toHaveCSS("text-decoration-line", "underline");
  await expect(next.locator("[data-next-label]")).toHaveCSS("text-decoration-line", "none");
});

test("the pointer is a loop of thread that closes on what can be touched, and never gets in the way", async ({ page, isMobile }) => {
  await page.goto("");
  await expect(page.locator("[data-story][data-ready]")).toBeAttached();
  const loop = page.locator(".loop"), stage = page.locator("[data-story]");
  await expect(loop).toBeHidden();
  if (isMobile) {
    // A finger has no pointer.
    await page.locator("[data-next]").tap();
    await idle(page);
    await expect(loop).toBeHidden();
    return;
  }
  await page.mouse.move(200, 200);
  await expect(loop).toBeVisible();
  await expect(loop.locator("circle")).toHaveCSS("stroke-dasharray", "80px, 20px");
  // The point itself is an image: if its address were wrong, the arrow of the system would come back.
  const images = [...(await stage.evaluate(element => getComputedStyle(element).cursor)).matchAll(/url\("([^"]+)"\)/g)].map(([, address = ""]) => address);
  expect(images).toHaveLength(2);
  for (const image of images) expect((await page.request.get(image)).headers()["content-type"]).toMatch(/^image\/(svg\+xml|png)$/);
  await idle(page);
  await page.locator("[data-next]").hover();
  await expect(loop.locator("circle")).toHaveCSS("stroke-dasharray", "100px, 0px");
  // It comes to rest around the point.
  const middle = async () => { const box = await loop.boundingBox(); return Math.hypot((box?.x ?? 0) + (box?.width ?? 0) / 2 - 300, (box?.y ?? 0) + (box?.height ?? 0) / 2 - 300); };
  await page.mouse.move(300, 300);
  await expect.poll(middle).toBeLessThan(1);
  // With motion off the reader has the pointer of their own system back.
  await page.locator("[data-motion]").click();
  await expect(loop).toBeHidden();
  await expect(stage).toHaveCSS("cursor", "auto");
  await expect(page.locator("[data-next]")).toHaveCSS("cursor", "pointer");
});

test("the thread passes under a hand that is still, and can be caught once it has arrived", async ({ page, isMobile }) => {
  test.skip(isMobile, "A finger is lifted, so it cannot be in the way.");
  await ready(page, "#inertia");
  await expect(page.locator("canvas.thread")).toBeAttached();
  const stage = page.locator("[data-story]");
  await stage.evaluate(element => {
    new MutationObserver(() => { if (element.hasAttribute("data-held")) element.dataset["caught"] = ""; }).observe(element, { attributeFilter: ["data-held"] });
  });
  // The ring of the first act closes right through this place.
  await page.mouse.move(710, 346);
  await page.keyboard.press("Home");
  await chapter(page, "start");
  await expect(stage).not.toHaveAttribute("data-caught");
  // From here on it can be played: crossing it catches it.
  await expect(async () => {
    await page.mouse.move(600, 346);
    await page.mouse.move(820, 346, { steps: 30 });
    await expect(stage).toHaveAttribute("data-caught", { timeout: 100 });
  }).toPass({ timeout: 8000 });
});

test("the reader finds the place they left, by going back or reloading", async ({ page }) => {
  await ready(page, "#work");
  await page.locator('.work-index a[href="#bookshelf"]').click();
  await chapter(page, "bookshelf");
  await page.goto("no/such/page");
  await page.goBack();
  await chapter(page, "bookshelf");
  await page.reload();
  await chapter(page, "bookshelf");
  // Nothing is kept on the machine: the address is the only memory.
  expect(await page.evaluate(() => localStorage.length + sessionStorage.length + document.cookie.length)).toBe(0);
});

test("nothing typed into the address reaches the page", async ({ page }) => {
  const problems: string[] = [];
  page.on("dialog", dialog => { problems.push(dialog.message()); void dialog.dismiss(); });
  page.on("pageerror", error => problems.push(error.message));
  page.on("console", message => { if (message.type() === "error") problems.push(message.text()); });
  const attack = '"><img src=x onerror=alert(1)><script>alert(2)</script>';
  for (const address of [`?q=${encodeURIComponent(attack)}`, `#${attack}`, `#${encodeURIComponent(attack)}`, "?__proto__[tone]=day#__proto__", "#constructor", "#javascript:alert(3)", "?next=//example.com#//example.com"]) {
    await ready(page, address);
    await expect(page.locator("#start")).toHaveAttribute("aria-hidden", "false");
    // The query is dropped, and the address is the page's own again.
    expect(new URL(page.url()).search).toBe("");
    expect(new URL(page.url()).hash).toBe("");
    await expect(page.locator("img, iframe, object, embed, base, form")).toHaveCount(0);
  }
  // A second slash must not be read as the name of another host.
  await page.evaluate(() => { history.replaceState(null, "", `${location.origin}//portfolio/`); });
  await page.keyboard.press("ArrowRight");
  await chapter(page, "inertia");
  await page.keyboard.press("Home");
  await chapter(page, "start");
  expect(problems).toEqual([]);
});

test("an address that does not exist leads to a page of the same story", async ({ page }) => {
  const problems: string[] = [];
  page.on("pageerror", error => problems.push(error.message));
  page.on("console", message => { if (message.type() === "error" && !message.text().includes("404")) problems.push(message.text()); });
  const response = await page.goto("no/such/%3Cscript%3Ealert(1)%3C/script%3E?q=lost-marker");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Still one thread.");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex");
  await expect(page.locator('link[rel="canonical"], meta[property^="og:"], script[type="application/ld+json"]')).toHaveCount(0);
  // It never repeats what was asked for.
  expect(await page.content()).not.toMatch(/lost-marker|such\//);
  await expect(page.locator("canvas.thread")).toBeAttached();
  expect((await axe(page).analyze()).violations).toEqual([]);
  await page.getByRole("link", { name: "See the work" }).click();
  await expect(page).toHaveURL(/\/portfolio\/#work$/);
  await chapter(page, "work");
  expect(problems).toEqual([]);
});

test("only the active chapter is interactive and focus follows departing content", async ({ page }) => {
  await ready(page, "#contact");
  await expect(page.locator("[data-scene][inert]")).toHaveCount(SCENES.length - 1);
  await page.getByRole("link", { name: "GitHub", exact: true }).focus();
  await page.keyboard.press("Home");
  await chapter(page, "start");
  await expect(page.locator("h1")).toBeFocused();
});

test("each project has its own scene, reached from the work index or in sequence", async ({ page }) => {
  await ready(page, "#work");
  await expect(page.locator(".work-index")).toContainText("Plico");
  await expect(page.locator(".work-index")).not.toContainText("PixelPaper");
  await expect(page.locator("body")).not.toContainText("PixelPaper");
  await expect(page.locator("body")).not.toContainText("Flutter");
  await expect(page.locator("#plico .stack")).toHaveText("Kotlin, Jetpack Compose, Android 16+");
  await expect(page.locator('#plico a[href="https://github.com/krishnapilato/plico"]')).toHaveCount(1);
  await expect(page.locator('#plico a[href="https://krishnapilato.github.io/plico/"]')).toHaveCount(1);
  await page.getByRole("link", { name: /^BiMap/ }).click();
  await chapter(page, "bimap");
  await expect(page).toHaveURL(/#bimap$/);
  await expect(page.locator("#bimap h3")).toHaveAccessibleName("A map that says what it does not know.");
  await expect(page.locator('.chapters [aria-current="step"]')).toHaveAttribute("href", "#work");
  await expect(page.getByRole("link", { name: "BiMap on GitHub" })).toHaveAttribute("href", "https://github.com/krishnapilato/bimap");
  await expect(page.locator("#bimap .stack")).toHaveText("Java, Spring Boot, Angular, SQLite");
  await page.keyboard.press("ArrowDown");
  await chapter(page, "cherubini");
  await page.keyboard.press("ArrowDown");
  await chapter(page, "earlier");
  await expect(page.locator("#earlier")).toContainText("Intesa Sanpaolo");
  await expect(page.getByRole("navigation", { name: "Continue" }).getByRole("link")).toHaveText(/This portfolio/);
  await page.keyboard.press("ArrowDown");
  await chapter(page, "portfolio");
  await expect(page.getByRole("navigation", { name: "Continue" }).getByRole("link")).toHaveText(/Resonance/);
  await page.keyboard.press("ArrowDown");
  await chapter(page, "contact");
});

test("every passage moves by the law of its act, in both directions, and leaves nothing behind", async ({ page }) => {
  await ready(page);
  const veil = page.locator("[data-veil]");
  // From one project to the next the light does not change, so there is no veil.
  for (const [key, id, way] of [
    ["ArrowRight", "inertia", "across"], ["ArrowDown", "refraction", "bent"], ["ArrowDown", "equilibrium", "rise"], ["ArrowDown", "work", "depth"],
    ["ArrowDown", "atm", undefined], ["End", "contact", "ring"], ["ArrowUp", "portfolio", "ring"], ["Home", "start", "across"],
  ] as const) {
    // On a small screen an act may be longer than the page, and is read to its end before the next one.
    if (key === "ArrowDown") await page.locator('[data-scene][aria-hidden="false"]').evaluate(scene => { scene.scrollTop = scene.scrollHeight; });
    await page.keyboard.press(key);
    await expect(page.locator("[data-story]")).toHaveAttribute("data-state", "transitioning");
    if (way) await expect(veil).toHaveAttribute("data-way", way);
    else await expect(veil).not.toHaveAttribute("data-way");
    await chapter(page, id);
    await expect(veil).not.toHaveAttribute("data-way");
    const box = await veil.evaluate(element => element.getBoundingClientRect().toJSON() as DOMRect);
    expect(box.top).toBeGreaterThanOrEqual(await page.evaluate(() => innerHeight));
  }
});

test("no page offers a context menu or text selection", async ({ page }) => {
  for (const [address, begun] of [["", "[data-story][data-ready]"], ["no/such/page", "canvas.thread"]] as const) {
    await page.goto(address);
    await expect(page.locator(begun)).toBeAttached();
    const blocked = await page.evaluate(() => !document.body.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true })));
    expect(blocked).toBe(true);
    const selected = () => page.evaluate(() => getSelection()?.toString().trim());
    // With the whole page at once, by dragging across the words, and by clicking three times on them.
    await page.keyboard.press("ControlOrMeta+a");
    expect(await selected()).toBe("");
    const words = page.locator(address ? "#lost-title" : "#start h1"), box = await words.boundingBox();
    await page.mouse.move((box?.x ?? 0) + 4, (box?.y ?? 0) + 8);
    await page.mouse.down();
    await page.mouse.move((box?.x ?? 0) + (box?.width ?? 0) - 4, (box?.y ?? 0) + (box?.height ?? 0) - 8, { steps: 6 });
    await page.mouse.up();
    expect(await selected()).toBe("");
    await words.click({ clickCount: 3 });
    expect(await selected()).toBe("");
  }
});

test("contact links are safe and include Instagram", async ({ page }) => {
  await ready(page, "#contact");
  for (const name of ["LinkedIn", "GitHub", "Instagram"]) {
    await expect(page.getByRole("link", { name, exact: true })).toHaveAttribute("rel", "noopener noreferrer");
  }
  await expect(page.getByRole("link", { name: "Instagram", exact: true })).toHaveAttribute("href", "https://www.instagram.com/khovakrishnapilato/");
  await expect(page.locator('a[href^="mailto:"]')).toHaveAttribute("href", "mailto:krishnak.pilato@gmail.com");
  await expect(page.locator("#contact")).toContainText("I’m happily working at ATM, Azienda Trasporti Milanesi, and not looking for a new job.");
  await expect(page.locator("#contact")).toContainText("Collaborations and side projects are welcome.");
  await expect(page.getByRole("button", { name: "Copy address" })).toHaveCount(0);
});

test("chapter transitions cross-fade without movement when reduced motion is requested", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await ready(page);
  await page.keyboard.press("End");
  await expect(page.locator("[data-story]")).toHaveAttribute("data-state", "transitioning");
  await chapter(page, "contact");
  await expect(page.locator("#contact h2")).toHaveCSS("filter", "none");
  await expect(page.locator("#contact h2")).toHaveCSS("transform", "none");
});

for (const viewport of [{ width: 320, height: 568 }, { width: 375, height: 640 }, { width: 667, height: 375 }, { width: 800, height: 420 }]) {
  test(`every scene can be read in full at ${viewport.width}×${viewport.height}`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize(viewport);
    await ready(page);
    // Content never leaves the screen sideways. A scene taller than the screen scrolls, and its end clears the Next link.
    const reachable = async (): Promise<void> => {
      const measure = (end: boolean) => page.evaluate(scrollToEnd => {
        const scene = document.querySelector<HTMLElement>('[data-scene][aria-hidden="false"]');
        if (!scene) throw new Error("No active scene.");
        scene.scrollTop = scrollToEnd ? scene.scrollHeight : 0;
        const boxes = [...scene.querySelectorAll(".statement, .reading")].map(element => element.getBoundingClientRect());
        const next = document.querySelector("[data-next]")?.getBoundingClientRect().top ?? innerHeight;
        return { boxes: boxes.map(({ top, left, right, bottom }) => ({ top, left, right, bottom })), next };
      }, end);
      for (const box of (await measure(false)).boxes) {
        expect(box.top).toBeGreaterThanOrEqual(0);
        expect(box.left).toBeGreaterThanOrEqual(0);
        expect(box.right).toBeLessThanOrEqual(viewport.width);
      }
      const end = await measure(true);
      for (const box of end.boxes) expect(box.bottom).toBeLessThanOrEqual(end.next);
      expect(await page.evaluate(() => ({ x: scrollX, y: scrollY }))).toEqual({ x: 0, y: 0 });
    };
    for (let index = 0; index < CHAPTERS.length; index++) { await visit(page, index); await reachable(); }
    for (const id of PROJECTS) { await ready(page, `#${id}`); await chapter(page, id); await reachable(); }
  });
}

for (const [width, height] of [[1534, 710], [1536, 689], [1280, 720]] as const) {
  test(`the thread keeps its colour while the words leave it room, at ${width}×${height}`, async ({ page, isMobile }) => {
    test.skip(isMobile, "The drawing beside the words belongs to a wide window.");
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await ready(page, "#work");
    const thread = page.locator("canvas.thread");
    await expect(thread).toBeAttached();
    const horizon = await page.locator(".sky").evaluate(sky => sky.getBoundingClientRect().bottom);
    for (const id of ["work", ...PROJECTS]) {
      await page.evaluate(hash => { location.hash = hash; }, id);
      await chapter(page, id);
      await expect(thread, id).toHaveCSS("opacity", "1");
      const { hidden, end } = await page.locator(`#${id}`).evaluate(scene => ({
        hidden: scene.scrollHeight - scene.clientHeight,
        end: Math.max(...[...scene.querySelectorAll(".statement, .reading")].map(words => words.getBoundingClientRect().bottom)),
      }));
      expect(hidden, id).toBeLessThanOrEqual(2);
      expect(end, id).toBeLessThan(horizon);
    }
  });
}

test("the opening ring keeps its colour on a short phone, until the words move over it", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 664 });
  await ready(page);
  const thread = page.locator("canvas.thread");
  await expect(thread).toHaveCSS("opacity", "1");
  await page.locator("#start").evaluate(scene => { scene.scrollTop = scene.scrollHeight; });
  await expect(thread).toHaveCSS("opacity", "0.14");
  await page.keyboard.press("End");
  await chapter(page, "contact");
  await page.keyboard.press("Home");
  await chapter(page, "start");
  await expect(thread).toHaveCSS("opacity", "1");
});

test("on paper no act loses its last lines", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 664 });
  await ready(page, "#work");
  await expect(page.locator("[data-story]")).toHaveAttribute("data-long", "");
  await page.emulateMedia({ media: "print" });
  for (const id of SCENES) await expect(page.locator(`#${id}`)).toHaveCSS("mask-image", "none");
});

test("a long scene scrolls to its end before the next chapter", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 480 });
  await ready(page, "#inertia");
  const scene = page.locator("#inertia");
  expect(await scene.evaluate(element => element.scrollHeight > element.clientHeight)).toBe(true);
  await page.keyboard.press("ArrowDown");
  await expect.poll(() => scene.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
  await expect(scene).toHaveAttribute("aria-hidden", "false");
  await page.keyboard.press("End");
  await chapter(page, "contact");
  await page.keyboard.press("ArrowUp");
  await chapter(page, "portfolio");
});

test("input during a transition is remembered rather than lost", async ({ page }) => {
  await ready(page);
  await page.keyboard.press("ArrowDown");
  await expect(page.locator("[data-story]")).toHaveAttribute("data-state", "transitioning");
  await page.keyboard.press("ArrowDown");
  await chapter(page, "refraction");
});

test("the Next link follows the chapter", async ({ page }) => {
  await ready(page);
  const next = page.getByRole("navigation", { name: "Continue" }).getByRole("link");
  await expect(next).toHaveText(/Next\s+Inertia/);
  await next.click();
  await chapter(page, "inertia");
  await expect(next).toHaveAttribute("href", "#refraction");
  await page.keyboard.press("End");
  await chapter(page, "contact");
  await expect(next).toHaveText(/Back to the start/);
  await next.click();
  await chapter(page, "start");
});

test("the light rises once, from the deep night of zero to day", async ({ page }) => {
  await ready(page);
  const stage = page.locator("[data-story]");
  for (const [index, tone] of [[0, "deep"], [1, "night"], [2, "glass"], [3, "dawn"], [4, "morning"], [5, "day"]] as const) {
    await visit(page, index);
    await expect(stage).toHaveAttribute("data-tone", tone);
  }
  await expect(stage).toHaveCSS("background-color", "rgb(239, 241, 245)");
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#eff1f5");
});

// Axe cannot judge words over a gradient, so every colour of text is measured here against every ground it can meet.
test("words keep their contrast on the ground, in the air and where the light is brightest", async ({ page }) => {
  await page.goto("");
  const low = await page.evaluate(() => {
    const pen = new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true });
    const light = (...colors: string[]): number => {
      if (!pen) return NaN;
      colors.forEach(color => { pen.fillStyle = color; pen.fillRect(0, 0, 1, 1); });
      const [r = 0, g = 0, b = 0] = [...pen.getImageData(0, 0, 1, 1).data].map(value => value / 255).map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4);
      return .2126 * r + .7152 * g + .0722 * b;
    };
    return ["deep", "night", "glass", "dawn", "morning", "day"].flatMap(tone => {
      const style = getComputedStyle(document.querySelector(`.scene[data-tone="${tone}"]`) ?? document.body);
      const read = (name: string): string => style.getPropertyValue(name).trim();
      return ["--fg", "--muted", "--accent"].flatMap(text => ["--bg", "--low", "--haze"].map(ground => {
        const [dark = 0, bright = 0] = [light(read(text)), light(read(ground), read("--glass") || "transparent")].sort((a, b) => a - b);
        return { pair: `${tone} ${text} on ${ground}`, contrast: (bright + .05) / (dark + .05) };
      }));
    }).filter(({ contrast }) => Number.isNaN(contrast) || contrast < 4.5);
  });
  expect(low).toEqual([]);
});

// The simulation is tested on its own, without a browser drawing it.
// Each comparison needs independent Rust memory, with the same interface as the browser.
type Physics = Awaited<ReturnType<typeof loadPhysics>>;
async function simulation(): Promise<() => Physics> {
  const module = await WebAssembly.compile(await readFile("src/scripts/physics.wasm"));
  return () => new WebAssembly.Instance(module).exports as unknown as Physics;
}

test("a cached project follows both dimensions of the viewport", async ({ isMobile }) => {
  test.skip(isMobile, "The simulation does not depend on the device.");
  const create = await simulation();
  const live = create(), reference = create();
  const segments = (p: Physics) => new Float32Array(p.memory.buffer, p.segments(), (p.points() - 1) * 4);
  live.shape(8, 1.6, -.74, 0, true);
  for (const [aspect, horizon] of [[.6, -.74], [.6, -.6]] as const) {
    reference.shape(8, aspect, horizon, 0, true);
    for (let i = 0; i < 420; i++) live.step(1 / 60, aspect, horizon, 0, 0, false, true);
    const target = segments(reference);
    const error = segments(live).reduce((max, value, i) => Math.max(max, Math.abs(value - (target[i] ?? NaN))), 0);
    expect(error).toBeLessThan(.001);
  }
});

test("one thread takes the shape of every act and is never cut", async ({ isMobile }) => {
  test.skip(isMobile, "The simulation does not depend on the device.");
  const physics = (await simulation())();
  const aspect = 1.6, horizon = -.74, count = physics.points();
  const segments = new Float32Array(physics.memory.buffer, physics.segments(), (count - 1) * 4);
  const thread = () => Array.from({ length: count - 1 }, (_, i) => ({ x: segments[i * 4] ?? NaN, y: segments[i * 4 + 1] ?? NaN }));
  const run = (seconds: number, x = 0, y = 0, down = false) => {
    const plucks: number[] = [];
    for (let i = 0; i < seconds * 60; i++) plucks.push(physics.step(1 / 60, aspect, horizon, x, y, down, false));
    return plucks.filter(point => point > 0);
  };
  const off = () => Math.max(...thread().map(({ y }) => Math.abs(y - horizon)));

  // Zero is closed: the two ends of the thread meet, within one segment.
  physics.shape(0, aspect, horizon, 0, true);
  const closed = thread(), first = closed[0], end = closed.at(-1);
  expect(Math.hypot((first?.x ?? 9) - (end?.x ?? 0), (first?.y ?? 9) - (end?.y ?? 0))).toBeLessThan(.02);

  // It stays closed while it is pulled, and the finger pinches it and lifts it from the page.
  const swell = new Float32Array(physics.memory.buffer, physics.swell(), (count - 1) * 2);
  run(4);
  const side = thread().reduce((most, point) => point.x > most.x ? point : most, { x: -Infinity, y: 0 });
  run(.1, side.x - .1, side.y, true);
  run(.5, side.x + .1, side.y, true);
  const pulled = thread(), [top, bottom] = [pulled[0], pulled.at(-1)];
  expect(Math.max(...pulled.map(({ x }) => x))).toBeGreaterThan(side.x + .07);
  expect(Math.hypot((top?.x ?? 9) - (bottom?.x ?? 0), (top?.y ?? 9) - (bottom?.y ?? 0))).toBeLessThan(.02);
  expect(Math.min(...swell.filter((_, i) => i % 2 === 0))).toBeLessThan(.85);

  // Through every shape, neighbours stay neighbours, on the way as well as on arrival.
  for (let shape = 0; shape <= 13; shape++) {
    physics.shape(shape, aspect, horizon, 0, false);
    for (let i = 0; i < 40; i++) {
      run(.1);
      const now = thread();
      const gap = Math.max(...now.slice(1).map(({ x, y }, j) => Math.hypot(x - (now[j]?.x ?? NaN), y - (now[j]?.y ?? NaN))));
      expect(gap, `shape ${shape}`).toBeLessThan(.2);
    }
  }

  // Equilibrium: a pull is felt, the thread lets go, and the line returns.
  physics.shape(3, aspect, horizon, 0, true);
  expect(off()).toBeLessThan(.001);
  run(.1, 0, horizon, true);
  run(.2, 0, horizon + .1, true);
  expect(off()).toBeGreaterThan(.04);
  expect(run(.1, 0, horizon + .3, true)).toHaveLength(1);
  run(12);
  expect(off()).toBeLessThan(.005);

  // The bow: gliding along the thread holds it without a pluck, and tells how fast the hand goes and where it is.
  physics.shape(3, aspect, horizon, 0, true);
  const hand = new Float32Array(physics.memory.buffer, physics.hand(), 4);
  run(.1, -.5, horizon + .1, true);
  run(.05, -.5, horizon, true);
  let plucks = 0;
  for (let i = 0; i < 60; i++) plucks += physics.step(1 / 60, aspect, horizon, -.5 + i / 60, horizon, true, false) > 0 ? 1 : 0;
  expect(plucks).toBe(0);
  expect(hand[0]).toBe(1);
  expect(hand[1]).toBeCloseTo(.5 + .48 / aspect / 2.2, 1);
  expect(hand[3]).toBeGreaterThan(.8);

  // What is seen is what is heard. Pulled, the thread is silent and its note goes up; let go, it sounds as much as it moves,
  // and each act has its own matter: glass is still at once, inertia goes on longest.
  const voice = new Float32Array(physics.memory.buffer, physics.voice(), 5 + physics.waves());
  const loud = () => Math.hypot(...voice.subarray(5));
  const ring = (shape: number) => {
    physics.shape(shape, aspect, horizon, 0, true);
    run(4);
    const at = thread()[200] ?? { x: 0, y: 0 };
    run(.05, at.x, at.y - .08, true);
    run(.1, at.x, at.y, true);
    let bend = 1, step = 0;
    while (run(1 / 60, at.x, at.y + step * .004, true).length === 0 && step++ < 100) bend = voice[0] ?? 1;
    expect(step).toBeLessThan(100);
    expect(bend).toBeGreaterThan(1.05);
    const levels = Array.from({ length: 480 }, () => { run(1 / 60, 99, 99); return loud(); });
    const top = Math.max(...levels);
    expect(top).toBeGreaterThan(.05);
    return levels.findLastIndex(level => level > top / 4) / 60;
  };
  const [zero = 0, inertia = 0, glass = 0, balance = 0] = [0, 1, 2, 3].map(ring), string = ring(5);
  expect(glass).toBeLessThan(balance);
  expect(balance).toBeLessThan(string);
  expect(zero).toBeLessThan(inertia);
  expect(inertia).toBeGreaterThan(3 * glass);

  // However heavy, it arrives where it belongs and does not sink under the controls at the foot of the page.
  physics.shape(0, aspect, horizon, 0, true);
  physics.shape(1, aspect, horizon, 0, false);
  run(1.5);
  for (let i = 0; i < 40; i++) { run(.1); expect(Math.min(...thread().map(({ y }) => y))).toBeGreaterThan(horizon - .16); }

  // Nobody touches it, nobody hears it: no act hums by itself, not even the wave that never stops.
  for (let shape = 0; shape <= 5; shape++) {
    physics.shape(shape, aspect, horizon, 0, false);
    run(20, 99, 99);
    expect(Math.max(...voice.subarray(5)), `shape ${shape} at rest`).toBeLessThan(.004);
  }

  // Mersenne's law: half the string sounds an octave higher, two thirds a fifth. In the first acts the thread is heavy, and
  // everything is an octave lower.
  expect(physics.pitch(0)).toBeCloseTo(220, 2);
  expect(physics.pitch(.35)).toBeCloseTo(330, 2);
  expect(physics.pitch(.5)).toBeCloseTo(440, 2);
  expect(physics.pitch(1)).toBeCloseTo(733.33, 1);
  physics.shape(0, aspect, horizon, 0, true);
  expect(physics.pitch(.5)).toBeCloseTo(220, 2);

  // Around the listener: in the middle both front speakers, on the right the right ones, behind the back ones, and always
  // the same power, less only with distance.
  const around = (x: number, z: number): number[] => [...new Float32Array(physics.memory.buffer, physics.surround(x, 0, z), 4)];
  const [left = 0, right = 1, ...back] = around(0, -1);
  expect(left).toBeCloseTo(right, 5);
  expect(back).toEqual([0, 0]);
  const aside = around(1, 0);
  expect([aside[0], aside[2]]).toEqual([0, 0]);
  expect(around(0, 1).slice(0, 2)).toEqual([0, 0]);
  for (let angle = 0; angle < 360; angle += 7) expect(Math.hypot(...around(Math.sin(angle * Math.PI / 180), Math.cos(angle * Math.PI / 180)))).toBeCloseTo(1, 4);
  expect(Math.hypot(...around(0, -2))).toBeCloseTo(.5, 4);

  // Both instruments play the note they are asked for, within three cents, and never clip.
  const peak = (part: Float32Array) => part.reduce((max, value) => Math.max(max, Math.abs(value)), 0);
  const strength = (sound: Float32Array, frequency: number) => {
    let x = 0, y = 0;
    sound.forEach((value, i) => { x += value * Math.cos(i * frequency * Math.PI / 24_000); y += value * Math.sin(i * frequency * Math.PI / 24_000); });
    return Math.hypot(x, y);
  };
  const cents = Array.from({ length: 41 }, (_, i) => i - 20);
  const record = (pointer: number) => new Float32Array(physics.memory.buffer, pointer, physics.tone_length()).slice();
  for (const sound of [record(physics.tanpura(440, .25)), record(physics.bansuri(330, 440))]) {
    expect(peak(sound)).toBeLessThanOrEqual(1);
    // Measure the steady part after the slide.
    const steady = sound.subarray(72_000, 132_000);
    const levels = cents.map(cent => strength(steady, 440 * 2 ** (cent / 1200)));
    expect(Math.abs(cents[levels.indexOf(Math.max(...levels))] ?? 99)).toBeLessThanOrEqual(3);
  }
  // The fundamental of the low bansuri should dominate the nasal upper partials.
  const muted = record(physics.bansuri(165, 165)).subarray(24_000, 60_000);
  expect(strength(muted, 495)).toBeLessThan(.2 * strength(muted, 165));
  // The room is a studio, not a hall: after one second nothing is left of a clap.
  const clap = record(physics.room(0));
  expect(peak(clap.subarray(48_000))).toBeLessThan(.002 * peak(clap));
  // The tanpura is plucked and fades; the air column takes its time.
  const struck = record(physics.tanpura(440, .25)), blown = record(physics.bansuri(440, 440));
  expect(peak(struck.subarray(0, 2400))).toBeGreaterThan(5 * peak(struck.subarray(-24_000)));
  expect(peak(blown.subarray(0, 2400))).toBeLessThan(.1 * peak(blown));
});

test("a hand can hold the thread for as long as it likes, in every act", async ({ isMobile }) => {
  test.skip(isMobile, "The simulation does not depend on the device.");
  const create = await simulation();
  const aspect = 1.6, horizon = -.74;
  for (let shape = 0; shape <= 13; shape++) for (const place of [.2, .4, .7]) {
    const physics = create(), count = physics.points() - 1;
    const segments = new Float32Array(physics.memory.buffer, physics.segments(), count * 4), hand = new Float32Array(physics.memory.buffer, physics.hand(), 4);
    physics.shape(shape, aspect, horizon, 0, true);
    const rest = segments.slice(), at = Math.round(place * count) * 4, x = rest[at] ?? NaN, y = rest[at + 1] ?? NaN;
    const hold = (seconds: number, down: boolean) => { for (let i = 0; i < seconds * 60; i++) physics.step(1 / 60, aspect, horizon, x, y, down, true); };
    const off = () => segments.reduce((most, value, i) => Math.max(most, Math.abs(value - (rest[i] ?? NaN))), 0);
    hold(.1, true);
    expect(hand[0], `shape ${shape} is caught at ${place}`).toBe(1);
    hold(4, true);
    expect(off(), `shape ${shape} held at ${place}`).toBeLessThan(.5);
    hold(4, false);
    expect(off(), `shape ${shape} let go at ${place}`).toBeLessThan(.5);
  }
});

test("the same impulse travels differently through each material", async ({ isMobile }) => {
  test.skip(isMobile, "The simulation does not depend on the device.");
  const create = await simulation();
  const thread = (shape: number) => {
    const physics = create();
    physics.shape(shape, 1.6, -.74, 0, true);
    const y = new Float32Array(physics.memory.buffer, physics.segments(), (physics.points() - 1) * 4);
    return { y, strike: physics.strike, step: () => physics.step(1 / 60, 1.6, -.74, 0, 0, false, true) };
  };
  const measure = (shape: number) => {
    // Subtract the unplayed copy so breathing and travelling waves do not count as a response.
    const played = thread(shape), rest = thread(shape);
    played.strike(130, 2);
    let peak = 0, tail = 0, echo = 0;
    for (let frame = 0; frame < 120; frame++) {
      played.step();
      rest.step();
      for (let i = 1; i < played.y.length; i += 4) {
        const delta = Math.abs((played.y[i] ?? NaN) - (rest.y[i] ?? NaN));
        peak = Math.max(peak, delta);
        if (frame >= 60) tail = Math.max(tail, delta);
        if (frame < 42 && i === 381 * 4 + 1) echo = Math.max(echo, delta);
      }
    }
    return { peak, tail, echo };
  };
  expect(measure(1).tail).toBeGreaterThan(5 * measure(2).tail);
  expect(measure(3).peak).toBeGreaterThan(2 * measure(4).peak);
  expect(measure(5).echo).toBeGreaterThan(.01);
  expect(measure(7).peak).toBeGreaterThan(2 * measure(8).peak);
});

test("the surface blends with the material and responds with sound muted", async ({ isMobile }) => {
  test.skip(isMobile, "The same surface buffer drives both painters.");
  const physics = (await simulation())();
  const finish = new Float32Array(physics.memory.buffer, physics.surface(), 6);
  const shape = (id: number, still = true) => { physics.shape(id, 1.6, -.74, 0, still); };
  const frames = (count: number, held = false, y = -.74) => {
    for (let i = 0; i < count; i++) physics.step(1 / 60, 1.6, -.74, 0, y, held, true);
  };
  const profiles = new Set<string>();
  for (let id = 0; id < 13; id++) {
    shape(id);
    profiles.add(finish.slice(0, 4).join());
    expect(finish[5]).toBe(0);
  }
  expect(profiles.size).toBe(13);
  shape(2);
  const glass = finish.slice();
  shape(7, false);
  frames(42);
  const halfway = finish.slice();
  shape(7);
  expect(halfway[1]).toBeCloseTo(((glass[1] ?? 0) + (finish[1] ?? 0)) / 2);
  expect(halfway[2]).toBeCloseTo(((glass[2] ?? 0) + (finish[2] ?? 0)) / 2);
  shape(3);
  frames(12, true);
  const light = finish[5] ?? 0;
  expect(light).toBeGreaterThan(0);
  frames(6, true, -.61);
  expect(finish[4]).toBeCloseTo(.5, 2);
  expect(finish[5]).toBeGreaterThan(light);
  frames(60);
  expect(finish[5]).toBeLessThan(.001);
});

test("material and touch shape the sound at the same pitch", async ({ isMobile }) => {
  test.skip(isMobile, "The synthesizer does not depend on the device.");
  const synth = (await simulation())();
  const measure = (shape: number, along = .2, speed = .5, pull = .1) => {
    synth.shape(shape, 1.6, -.74, 0, true);
    const samples = new Float32Array(synth.memory.buffer, synth.pluck(220, along, speed, pull), synth.tone_length());
    const energy = (start: number, end: number) => samples.subarray(start, end).reduce((sum, value) => sum + value * value, 0);
    const partial = (hz: number) => {
      let x = 0, y = 0;
      samples.subarray(480, 5280).forEach((value, i) => {
        x += value * Math.cos(i * hz * Math.PI / 24_000);
        y += value * Math.sin(i * hz * Math.PI / 24_000);
      });
      return Math.hypot(x, y);
    };
    return { attack: energy(0, 480), brightness: partial(440) / partial(220), tail: energy(48_000, 52_800) };
  };
  expect(measure(1).tail).toBeGreaterThan(10 * measure(2).tail);
  expect(measure(8).attack).toBeGreaterThan(measure(7).attack);
  expect(measure(2).tail).toBeGreaterThan(measure(2, .8).tail);
  expect(measure(3, .2, 1).brightness).toBeGreaterThan(measure(3, .2, 0).brightness);
  expect(measure(3, .2, .1, .2).attack).toBeGreaterThan(measure(3, .2, .1, .01).attack);
  expect(measure(3, .5).brightness).toBeLessThan(.1 * measure(3).brightness);
});

test("muting skips analysis without changing the thread or its next audible frame", async ({ isMobile }) => {
  test.skip(isMobile, "The simulation does not depend on the device.");
  const create = await simulation();
  const simulate = (muted: boolean) => {
    const physics = create();
    physics.shape(3, 1.6, -.74, 0, true);
    const voice = new Float32Array(physics.memory.buffer, physics.voice(), physics.waves() + 5);
    const before = voice.slice();
    for (let i = 0; i < 30; i++) physics.step(1 / 60, 1.6, -.74, 0, -.74 + i * .005, i < 20, muted);
    if (muted) expect(voice).toEqual(before);
    physics.step(1 / 60, 1.6, -.74, 0, 0, false, false);
    expect(voice).not.toEqual(before);
    return { voice, segments: new Float32Array(physics.memory.buffer, physics.segments(), (physics.points() - 1) * 4) };
  };
  expect(simulate(true)).toEqual(simulate(false));
});

test("the opening shortcuts lead straight to work and contact", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await ready(page);
  await page.getByRole("link", { name: "View projects" }).click();
  await chapter(page, "work");
  await page.keyboard.press("Home");
  await chapter(page, "start");
  await page.getByRole("link", { name: "Contact me" }).click();
  await chapter(page, "contact");
});

test("rapid sound toggles share a single audio context", async ({ page }) => {
  await page.addInitScript(() => {
    window.AudioContext = new Proxy(AudioContext, {
      construct(target, args) {
        document.documentElement.dataset["contexts"] = String(Number(document.documentElement.dataset["contexts"] ?? 0) + 1);
        return Reflect.construct(target, args) as AudioContext;
      },
    });
  });
  await ready(page);
  const control = page.locator("[data-sound]");
  await control.evaluate((button: HTMLButtonElement) => { button.click(); button.click(); button.click(); });
  await expect(page.locator("html")).toHaveAttribute("data-contexts", "1");
  await expect(control).toHaveAttribute("aria-pressed", "true");
  await control.click();
  await expect(control).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator("html")).toHaveAttribute("data-contexts", "1");
});

test("sound is silent until asked for, and the last act can be played", async ({ page }) => {
  // A meter on the way to the speakers: a pressed button is not enough, something must be heard.
  await page.addInitScript(() => {
    let meter: AnalyserNode | undefined;
    AudioNode.prototype.connect = new Proxy(AudioNode.prototype.connect, {
      apply(connect, node: AudioNode, targets: [AudioNode]) {
        if (targets[0] instanceof AudioDestinationNode) {
          meter = new AnalyserNode(node.context);
          Reflect.apply(connect, node, [meter]);
        }
        return Reflect.apply(connect, node, targets) as AudioNode;
      },
    });
    Object.assign(window, { level: () => {
      const samples = new Float32Array(2048);
      meter?.getFloatTimeDomainData(samples);
      return Math.max(...samples.map(Math.abs));
    } });
  });
  await ready(page, "#contact");
  const level = () => page.evaluate(() => (window as unknown as { level: () => number }).level());
  const sound = page.locator("[data-sound]");
  await expect(sound).toHaveAttribute("aria-pressed", "false");
  expect(await level()).toBe(0);
  await page.getByRole("button", { name: "Play the string" }).click();
  await expect(sound).toHaveAttribute("aria-pressed", "true");
  await expect.poll(level).toBeGreaterThan(.03);
  await sound.click();
  await expect(sound).toHaveAttribute("aria-pressed", "false");
});

test("no sound can stay on: it ends with the frames that carry it, and the melody ends by itself", async ({ page }) => {
  await page.addInitScript(() => {
    // The voice of the thread, before the room: the only sound without a length of its own.
    let voice: AnalyserNode | undefined, started = 0, soonest = Infinity, haste = 1;
    AudioNode.prototype.connect = new Proxy(AudioNode.prototype.connect, {
      apply(connect, node: AudioNode, targets: [AudioNode]) {
        if (node instanceof GainNode && targets[0] instanceof BiquadFilterNode) {
          voice ??= new AnalyserNode(node.context);
          Reflect.apply(connect, node, [voice]);
        }
        return Reflect.apply(connect, node, targets) as AudioNode;
      },
    });
    AudioBufferSourceNode.prototype.start = new Proxy(AudioBufferSourceNode.prototype.start, {
      apply(start, node: AudioBufferSourceNode, when: [number?]) {
        const wait = (when[0] ?? 0) - node.context.currentTime;
        started++;
        if (wait > .01) soonest = Math.min(soonest, wait);
        Reflect.apply(start, node, when);
      },
    });
    const clock = Object.getOwnPropertyDescriptor(BaseAudioContext.prototype, "currentTime")?.get;
    Object.defineProperty(BaseAudioContext.prototype, "currentTime", { get(this: BaseAudioContext) { return (clock?.call(this) as number) * haste; } });
    const frames = requestAnimationFrame.bind(window);
    let frozen = false;
    window.requestAnimationFrame = callback => frozen ? 0 : frames(callback);
    Object.assign(window, { probe: {
      level: () => { const samples = new Float32Array(2048); voice?.getFloatTimeDomainData(samples); return Math.max(...samples.map(Math.abs)); },
      freeze: () => { frozen = true; },
      hurry: () => { haste = 30; },
      started: () => started,
      soonest: () => soonest,
      seconds: () => voice?.context.currentTime ?? 0,
    } });
  });
  const probe = (name: "level" | "freeze" | "hurry" | "started" | "soonest" | "seconds") => page.evaluate(what => (window as unknown as { probe: Record<string, () => number> }).probe[what]?.() ?? 0, name);
  await ready(page, "#contact");
  await page.getByRole("button", { name: "Play the string" }).click();
  await expect.poll(() => probe("level")).toBeGreaterThan(.01);
  // The page hangs in the middle of a note that would ring for seconds.
  await probe("freeze");
  await expect.poll(() => probe("level"), { timeout: 1500 }).toBeLessThan(.001);
  // The phrase is scheduled once. Even after 90 seconds of audio time,
  // reading without touching the thread must never trigger another note.
  // Seven for the phrase that gives way, one for the string, and one for the string that answers at the first press.
  const played = await probe("started");
  expect(played).toBe(9);
  // One press is one attack: what gives way was not to start before it had faded.
  expect(await probe("soonest")).toBeGreaterThan(.3);
  await probe("hurry");
  const start = await probe("seconds");
  await expect.poll(() => probe("seconds"), { timeout: 6500 }).toBeGreaterThan(start + 90);
  expect(await probe("started")).toBe(played);
});

test("every note of a phrase moves the thread as it sounds, where a hand would find it", async ({ page }) => {
  await page.addInitScript(() => {
    const load = WebAssembly.instantiateStreaming.bind(WebAssembly);
    const notes: number[] = [], heard: number[] = [], seen: { note: number; at: number }[] = [];
    let context: BaseAudioContext | undefined;
    AudioBufferSourceNode.prototype.start = new Proxy(AudioBufferSourceNode.prototype.start, {
      apply(start, node: AudioBufferSourceNode, when: [number]) { context = node.context; heard.push(when[0]); Reflect.apply(start, node, when); },
    });
    WebAssembly.instantiateStreaming = async source => {
      const { instance, module } = await load(source);
      const { strike, tanpura, pitch } = instance.exports as Record<"strike" | "tanpura" | "pitch", (a: number, b?: number) => number>;
      return { module, instance: { exports: { ...instance.exports,
        tanpura: (frequency: number, force: number) => {
          notes.push(frequency);
          // As long as a slow phone takes.
          const until = performance.now() + 50;
          while (performance.now() < until) performance.now();
          return tanpura(frequency, force);
        },
        strike: (point: number, speed: number) => {
          // The strikes of the controls have other speeds.
          if (speed > 1 && speed < 1.5) seen.push({ note: 165 * pitch(point / 511) / pitch(0), at: context?.currentTime ?? 0 });
          strike(point, speed);
        },
      } } };
    };
    Object.assign(window, { phrase: () => ({ notes, heard, seen, now: context?.currentTime ?? 0 }) });
  });
  await ready(page, "#portfolio");
  await expect(page.locator("canvas.thread")).toBeAttached();
  // Asked for on the way, the sound already belongs to the act that is coming.
  await page.keyboard.press("ArrowRight");
  await page.locator("[data-sound]").dispatchEvent("click");
  const phrase = () => page.evaluate(() => (window as unknown as { phrase: () => { notes: number[]; heard: number[]; seen: { note: number; at: number }[]; now: number } }).phrase());
  // Six notes take under six seconds. On a machine that stalls, a note may pass without its movement, never the reverse.
  await expect.poll(async () => { const { notes, heard, now } = await phrase(); return notes.length === 6 && now > (heard[5] ?? Infinity) + .5; }, { timeout: 20_000 }).toBe(true);
  const { notes, heard, seen } = await phrase();
  // However long the notes take to compute, the time between them is that of the phrase.
  expect((heard[5] ?? NaN) - (heard[1] ?? NaN)).toBeCloseTo(4.04, 3);
  expect(seen.length).toBeGreaterThan(2);
  for (const { note, at } of seen) {
    const sounding = notes.findIndex((_, i) => at >= (heard[i] ?? NaN) && at - (heard[i] ?? NaN) < .25);
    expect(note).toBeCloseTo(notes[sounding] ?? NaN, 2);
  }
});

test("the reader can stop the motion, and the story still works", async ({ page }) => {
  await ready(page);
  const motion = page.getByRole("button", { name: "Motion" });
  await expect(motion).toHaveAttribute("aria-pressed", "true");
  await motion.click();
  await expect(motion).toHaveAttribute("aria-pressed", "false");
  const picture = page.locator("canvas.thread");
  await expect(picture).toBeAttached();
  const still = await picture.screenshot();
  await page.evaluate(() => new Promise(resolve => { let frames = 30; const next = (): void => { if (frames-- > 0) requestAnimationFrame(next); else resolve(null); }; next(); }));
  expect(still.equals(await picture.screenshot())).toBe(true);
  await page.keyboard.press("ArrowDown");
  await chapter(page, "inertia");
});

test("reading a project stops rendering until the title is touched", async ({ page, isMobile }) => {
  test.skip(isMobile, "Measure the desktop animation clock once.");
  await ready(page, "#bookshelf");
  await expect(page.locator("canvas.thread")).toBeAttached();
  // Count requests from the page itself. Playwright polling stays outside the page clock.
  await page.evaluate(() => {
    const request = window.requestAnimationFrame.bind(window);
    let count = 0;
    window.requestAnimationFrame = callback => {
      document.documentElement.dataset["frames"] = String(++count);
      return request(callback);
    };
  });
  const frames = (): Promise<string | null> => page.locator("html").getAttribute("data-frames");
  await expect.poll(frames).not.toBeNull();
  await expect.poll(async () => {
    const before = await frames();
    await new Promise(resolve => setTimeout(resolve, 400));
    return before === await frames();
  }, { timeout: 21000 }).toBe(true);
  const stopped = await frames();
  await page.locator("#bookshelf h3").dispatchEvent("pointerenter", { pointerType: "touch" });
  await expect.poll(frames).not.toBe(stopped);
  await expect(page.locator("[data-sound]")).toHaveAttribute("aria-pressed", "false");
});

test("the contact card can be kept, and says who it is", async ({ page }) => {
  await ready(page, "#contact");
  await expect(page.locator("#contact .aside")).toHaveText("Khova Krishna Pilato, full stack software engineer in Pavia, Italy");
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Contact card" }).click();
  const card = await readFile(await (await download).path(), "utf8");
  expect(card).toMatch(/^BEGIN:VCARD\r\n/);
  expect(card).toContain("FN:Khova Krishna Pilato\r\n");
  expect(card).toContain("URL:https://krishnapilato.github.io/portfolio");
});

test("what the pointer touches answers, unless motion is off", async ({ page }, { project }) => {
  test.skip(project.name !== "desktop", "Hover needs a mouse.");
  await ready(page, "#contact");
  const email = page.locator(".email"), line = email.locator("path");
  const straight = /^M0 10Q[\d.]+ 10 100 10$/;
  // The pointer may rest on the link from the last click.
  await page.mouse.move(5, 5);
  // Every underline is a string: watch it bend, since it is straight again a second later.
  await line.evaluate(path => { new MutationObserver(() => { path.setAttribute("data-bent", ""); }).observe(path, { attributeFilter: ["d"] }); });
  await expect(line).toHaveAttribute("d", straight);
  await email.hover();
  await expect(line).toHaveAttribute("data-bent", "");
  await expect(line).toHaveAttribute("d", straight);
  const letter = page.locator("#contact h2 .c").first();
  await letter.hover();
  await expect(letter).toHaveAttribute("style", /--near/);
  await page.getByRole("button", { name: "Motion" }).click();
  await line.evaluate(path => { path.removeAttribute("data-bent"); });
  await letter.hover();
  await expect(letter).not.toHaveAttribute("style", /--near/);
  await email.hover();
  await expect(line).not.toHaveAttribute("data-bent", "");
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  test("all chapters, projects and contact details remain readable", async ({ page }) => {
    await page.goto("");
    for (const scene of await page.locator("[data-scene]").all()) {
      await scene.scrollIntoViewIfNeeded();
      await expect(scene).toBeInViewport();
      await expect(scene.getByRole("heading").first()).toBeVisible();
      await expect(scene).not.toHaveAttribute("inert", "");
    }
    await expect(page.locator("[data-scene]")).toHaveCount(SCENES.length);
    await expect(page.getByRole("heading", { level: 3 })).toHaveCount(PROJECTS.length);
    await expect(page.locator('a[href^="mailto:"]')).toBeVisible();
  });
});
