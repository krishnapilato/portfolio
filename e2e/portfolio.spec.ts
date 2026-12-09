import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const CHAPTERS = ["start", "latitudes", "restraint", "judgment", "work", "contact"];
const PROJECTS = ["plico", "cherubini", "atm", "sea", "intesa", "capgemini", "independent", "portfolio"];
const SCENES = [...CHAPTERS.slice(0, 5), ...PROJECTS, "contact"];
const idle = async (page: Page): Promise<void> => {
  await expect(page.locator("[data-story]")).toHaveAttribute("data-state", "idle");
};
const ready = async (page: Page, path = ""): Promise<void> => {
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
  await expect(page.locator("h1")).toHaveCount(1);
  await expect(page.locator("h2")).toHaveCount(5);
  await expect(page.locator("header, footer, canvas, svg")).toHaveCount(0);
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`all chapters and projects pass accessibility with a ${colorScheme} system preference`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.emulateMedia({ colorScheme });
    await ready(page);
    await expect(page.locator("body")).toHaveCSS("background-color", "rgb(250, 249, 246)");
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

test("keyboard navigation and the chapter index agree", async ({ page }) => {
  await ready(page);
  for (const [key, id] of [["ArrowDown", "latitudes"], ["PageDown", "restraint"], [" ", "judgment"]] as const) {
    await page.keyboard.press(key);
    await chapter(page, id);
  }
  await chapter(page, "judgment");
  await expect(page.locator("[data-announce]")).toHaveText(`4 of ${SCENES.length}: The judgment is still yours.`);
  await expect(page.locator('.chapters [aria-current="step"]')).toHaveAttribute("href", "#judgment");
  await page.keyboard.press("Shift+Space");
  await chapter(page, "restraint");
  await page.keyboard.press("ArrowUp");
  await chapter(page, "latitudes");
  await page.keyboard.press("Home");
  await chapter(page, "start");
  await page.keyboard.press("ArrowUp");
  await chapter(page, "start");
  await page.keyboard.press("End");
  await chapter(page, "contact");
  await page.keyboard.press("PageDown");
  await chapter(page, "contact");
  await visit(page, 2);
  await expect(page).toHaveURL(/#restraint$/);
});

test("wheel inertia cannot skip chapters during a transition", async ({ page }, { project }) => {
  test.skip(project.name !== "desktop", "Desktop wheel input.");
  await ready(page);
  await page.mouse.move(400, 300);
  await page.mouse.wheel(0, 120);
  await expect(page.locator("[data-story]")).toHaveAttribute("data-state", "transitioning");
  for (let index = 0; index < 8; index++) await page.mouse.wheel(0, 120);
  await chapter(page, "latitudes");
  await page.mouse.wheel(0, -120);
  await chapter(page, "start");
});

test("touch swipe advances one chapter and can go back", async ({ page, context }, { project }) => {
  test.skip(project.name !== "mobile", "Mobile Chromium touch input.");
  await ready(page);
  const session = await context.newCDPSession(page);
  const viewport = page.viewportSize();
  if (!viewport) throw new Error("Mobile tests require a viewport.");
  const swipe = async (from: number, to: number): Promise<void> => {
    const x = viewport.width / 2;
    await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y: viewport.height * from }] });
    for (let step = 1; step <= 8; step++) {
      await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: viewport.height * (from + (to - from) * step / 8) }] });
    }
    await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  };
  await swipe(.8, .2);
  await chapter(page, "latitudes");
  await expect(page).toHaveURL(/#latitudes$/);
  await swipe(.2, .8);
  await chapter(page, "start");
  await session.detach();
});

test("deep links work and unknown fragments fall back safely", async ({ page }) => {
  await ready(page, "#contact");
  await chapter(page, "contact");
  await expect(page.locator('.chapters [aria-current="step"]')).toHaveAttribute("href", "#contact");
  await ready(page, "#unknown");
  await chapter(page, "start");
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
  await page.getByRole("link", { name: /^Intesa Sanpaolo/ }).click();
  await chapter(page, "intesa");
  await expect(page).toHaveURL(/#intesa$/);
  await expect(page.locator("#intesa h3")).toHaveAccessibleName("Change a system people rely on.");
  await expect(page.locator('.chapters [aria-current="step"]')).toHaveAttribute("href", "#work");
  await page.keyboard.press("ArrowDown");
  await chapter(page, "capgemini");
  await page.keyboard.press("ArrowDown");
  await chapter(page, "independent");
  await expect(page.getByRole("link", { name: "BiMap", exact: true })).toHaveAttribute("href", "https://github.com/krishnapilato/bimap");
  await expect(page.locator("#independent")).toContainText("BiMap gives Italian cadastral and heritage assets a place on a map.");
  await expect(page.locator("#independent .stack")).toHaveText("Angular, Spring Boot");
  await expect(page.getByRole("navigation", { name: "Continue" }).getByRole("link")).toHaveText(/This portfolio/);
  await page.keyboard.press("ArrowDown");
  await chapter(page, "portfolio");
  await expect(page.getByRole("navigation", { name: "Continue" }).getByRole("link")).toHaveText(/Final approach/);
  await page.keyboard.press("ArrowDown");
  await chapter(page, "contact");
});

test("the veil leaves the screen after every passage, in both directions", async ({ page }) => {
  await ready(page);
  const veil = page.locator("[data-veil]");
  const offscreen = async (): Promise<void> => {
    const box = await veil.evaluate(element => element.getBoundingClientRect().toJSON() as DOMRect);
    expect(box.bottom <= 0 || box.top >= await page.evaluate(() => innerHeight)).toBe(true);
  };
  for (const key of ["ArrowDown", "ArrowDown", "ArrowUp"]) {
    await page.keyboard.press(key);
    await expect(page.locator("[data-story]")).toHaveAttribute("data-state", "transitioning");
    await idle(page);
    await offscreen();
  }
});

test("the page offers no context menu or text selection", async ({ page }) => {
  await ready(page);
  const blocked = await page.evaluate(() => !document.body.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true })));
  expect(blocked).toBe(true);
  await expect(page.locator("body")).toHaveCSS("user-select", "none");
});

test("contact links are safe and include Instagram", async ({ page }) => {
  await ready(page, "#contact");
  for (const name of ["LinkedIn", "GitHub", "Instagram"]) {
    await expect(page.getByRole("link", { name, exact: true })).toHaveAttribute("rel", "noopener noreferrer");
  }
  await expect(page.getByRole("link", { name: "Instagram", exact: true })).toHaveAttribute("href", "https://www.instagram.com/khovakrishnapilato/");
  await expect(page.locator('a[href^="mailto:"]')).toHaveAttribute("href", "mailto:krishnak.pilato@gmail.com");
  await expect(page.locator("#contact")).toContainText("I’m happily working at ATM, Azienda Trasporti Milanesi, and not looking for a new job.");
  await expect(page.locator("#contact")).toContainText("Collaborations and side projects are welcome: if you have one, get in touch.");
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

test("a long scene scrolls to its end before the next chapter", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 480 });
  await ready(page, "#latitudes");
  const scene = page.locator("#latitudes");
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
  await chapter(page, "restraint");
});

test("the Next link follows the chapter", async ({ page }) => {
  await ready(page);
  const next = page.getByRole("navigation", { name: "Continue" }).getByRole("link");
  await expect(next).toHaveText(/Next\s+Two latitudes/);
  await next.click();
  await chapter(page, "latitudes");
  await expect(next).toHaveAttribute("href", "#restraint");
  await page.keyboard.press("End");
  await chapter(page, "contact");
  await expect(next).toHaveText(/Back to the start/);
  await next.click();
  await chapter(page, "start");
});

test("the light follows the story from day into night and back", async ({ page }) => {
  await ready(page);
  const stage = page.locator("[data-story]");
  for (const [index, tone] of [[1, "dusk"], [3, "deep"], [4, "dawn"], [5, "day"]] as const) {
    await visit(page, index);
    await expect(stage).toHaveAttribute("data-tone", tone);
  }
  await visit(page, 2);
  await expect(stage).toHaveCSS("background-color", "rgb(27, 26, 24)");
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
