import { expect, type Page, test } from "@playwright/test";

const LAYERS = ["Interface", "API", "Cluster", "Data"];

/** The hero once its engine runs (software WebGL is slow to start). */
async function openHero(page: Page) {
  await page.goto("/");
  await expect(page.locator('[data-part="stage"][data-live]')).toBeVisible({ timeout: 20000 });
}
/** Which stop the page rests on: 0 the name, 1 the system, 2 the page below. */
const stop = (page: Page) =>
  page.evaluate(() => {
    const stage = document.querySelector('[data-part="stage"]');
    return Math.round((window.scrollY / (stage?.clientHeight ?? 1)) * 100) / 100;
  });
const at = (page: Page, where: string) =>
  expect(page.locator('[data-part="stage"]')).toHaveAttribute("data-at", where, { timeout: 10000 });
/** Down to the system, and its panel is built: before that its parts still move. */
async function openSystem(page: Page) {
  await page.getByRole("link", { name: "Open the live system" }).click();
  await at(page, "system");
  await built(page);
}
const built = (page: Page) =>
  expect
    .poll(
      () =>
        page.locator('[data-part="panel"]').evaluate((panel) => {
          const tabs = [...panel.querySelectorAll('[role="tab"]')];
          const moving = panel
            .getAnimations({ subtree: true })
            .some((a) => a.playState === "running");
          return !moving && tabs.every((el) => el.checkVisibility({ opacityProperty: true }));
        }),
      { timeout: 20000 },
    )
    .toBe(true);
const status = (page: Page) => page.locator('[data-part="panel"] [aria-live]');

test.describe("desktop hero", () => {
  test.skip(({ isMobile }) => isMobile, "desktop project only");

  test("the first button opens the system and moves the focus to its tabs", async ({ page }) => {
    await openHero(page);
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    await page.getByRole("link", { name: "Open the live system" }).click();
    await at(page, "system");
    await expect.poll(() => stop(page)).toBe(1);
    const tabs = page.getByRole("tab");
    await expect(tabs).toHaveCount(5);
    await expect(tabs.first()).toBeFocused();
    await page.keyboard.press("End");
    await expect(page.getByRole("tab", { name: "Data" })).toBeFocused();
    await expect(page.getByRole("tabpanel")).toContainText("Drop the index");
  });

  test("a killed pod comes back, and the page says what happened", async ({ page }) => {
    test.slow(); // the simulation runs slower than real time on software WebGL
    await openHero(page);
    await openSystem(page);
    await page.getByRole("tab", { name: "Cluster" }).click();
    const pods = page.locator('[data-part="pods"]');
    await expect(pods).toHaveText("3/3");
    await page.getByRole("button", { name: "Kill a pod" }).click();
    await expect(status(page)).toContainText("is gone", { timeout: 30000 });
    await expect(pods).toHaveText("2/3");
    await expect(pods).toHaveText("3/3", { timeout: 60000 });
  });

  test("one notch of the wheel moves one stop, both ways", async ({ page }) => {
    await openHero(page);
    await page.mouse.move(640, 300);
    await page.mouse.wheel(0, 100);
    await expect.poll(() => stop(page)).toBe(1);
    await page.waitForTimeout(600);
    expect(await stop(page)).toBe(1);
    await page.mouse.wheel(0, -100);
    await expect.poll(() => stop(page)).toBe(0);
  });

  test("a layer left open is closed again when the visitor comes back", async ({ page }) => {
    await openHero(page);
    await openSystem(page);
    await page.getByRole("tab", { name: "Cluster" }).click();
    const system = page.getByRole("tab", { name: "System" });
    await expect(system).toHaveAttribute("aria-selected", "false");
    await page.evaluate(() => window.scrollTo({ top: 3 * innerHeight, behavior: "instant" }));
    await expect(system).toHaveAttribute("aria-selected", "true");
    await page.evaluate(() => window.scrollTo({ top: innerHeight, behavior: "instant" }));
    await at(page, "system");
    await expect(system).toHaveAttribute("aria-selected", "true");
  });

  test("a link takes the system apart, then opens the page once", async ({ page }) => {
    await openHero(page);
    await openSystem(page);
    // notes whether parts of the panel start to lift off while the home page is still open
    await page.evaluate(() => {
      const seen = window as unknown as { cameApart: boolean };
      seen.cameApart = false;
      const { animate } = Element.prototype;
      Element.prototype.animate = function (frames, options) {
        const last = Array.isArray(frames) ? frames.at(-1) : null;
        if (location.pathname === "/" && this.role === "tab" && last?.opacity === 0)
          seen.cameApart = true;
        return animate.call(this, frames, options);
      };
    });
    const before = await page.evaluate(() => history.length);
    await page
      .getByRole("navigation", { name: "Main" })
      .getByRole("link", { name: "Work" })
      .click();
    await page.waitForURL("**/work");
    expect(await page.evaluate(() => (window as unknown as { cameApart: boolean }).cameApart)).toBe(
      true,
    );
    expect(await page.evaluate(() => history.length)).toBe(before + 1);
    await expect(page.getByRole("heading", { level: 1 })).toBeInViewport();
    await page.goBack();
    await page.waitForURL((url) => url.pathname === "/");
    await built(page);
  });

  test("a reload keeps the place", async ({ page }) => {
    await openHero(page);
    await page.mouse.move(640, 300);
    await page.mouse.wheel(0, 100);
    await expect.poll(() => stop(page)).toBe(1);
    await page.reload();
    await at(page, "system");
    expect(await stop(page)).toBe(1);
  });
});

test.describe("phone hero", () => {
  test.skip(({ isMobile }) => !isMobile, "mobile project only");

  test("the browser snaps the stops, and only on the home page", async ({ page }) => {
    await openHero(page);
    const snap = (selector: string) =>
      page.locator(selector).evaluateAll((all) =>
        all.map((el) => {
          const { scrollSnapType, scrollSnapAlign, scrollSnapStop } = getComputedStyle(el);
          return [scrollSnapType, scrollSnapAlign, scrollSnapStop].join(" / ");
        }),
      );
    expect(await snap("html")).toEqual(["y mandatory / none / normal"]);
    expect(await snap("[data-stop]")).toEqual(Array(3).fill("none / start / always"));
    expect(await snap("footer")).toEqual(["none / end / normal"]);
    await page.evaluate(() =>
      document.querySelector<HTMLAnchorElement>('header a[href="/work"]')?.click(),
    );
    await page.waitForURL("**/work");
    expect(await snap("html")).toEqual(["none / none / normal"]);
  });

  test("a swipe of any strength moves one stop, and the page after it scrolls freely", async ({
    page,
  }) => {
    test.skip(
      !!process.env.CI,
      "at a few frames a second the browser itself drops or doubles swipes",
    );
    await openHero(page);
    const cdp = await page.context().newCDPSession(page);
    const swipe = async (distance: number, speed: number) => {
      await cdp.send("Input.synthesizeScrollGesture", {
        x: 200,
        y: distance > 0 ? 500 : 250,
        yDistance: -distance,
        speed,
        gestureSourceType: "touch",
        preventFling: false,
      });
      await page.waitForTimeout(1500);
    };
    for (const [distance, speed] of [
      [60, 400],
      [350, 3000],
    ]) {
      await swipe(distance, speed);
      await expect.poll(() => stop(page)).toBe(1);
      await swipe(-distance, speed);
      await expect.poll(() => stop(page)).toBe(0);
    }
    await swipe(350, 3000);
    await swipe(350, 3000);
    await expect.poll(() => stop(page)).toBe(2);
    await swipe(200, 800);
    expect(await stop(page)).toBeGreaterThan(2.1);
  });

  test("the panel fits, and a tap on a tab answers", async ({ page }) => {
    await openHero(page);
    await page.getByRole("link", { name: "Open the live system" }).tap();
    await at(page, "system");
    for (const name of LAYERS) {
      const tab = page.getByRole("tab", { name });
      await tab.tap();
      await expect(tab).toHaveAttribute("aria-selected", "true");
      await expect(tab).toBeInViewport({ ratio: 1 });
    }
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
    ).toBeLessThanOrEqual(0);
  });
});

// Snapping, or a scroll still on its way, used to pull the next page down to its footer.
for (const [when, wait] of [
  ["at rest", 1500],
  ["while the hero still scrolls", 0],
] as const)
  test(`the next page opens at its top, left ${when}`, async ({ page, isMobile }) => {
    test.skip(isMobile && !wait, "a phone's smooth scroll cannot be stopped from the page");
    await openHero(page);
    await page.getByRole("link", { name: "Open the live system" }).click();
    await page.waitForTimeout(wait);
    await page.evaluate(() =>
      document.querySelector<HTMLAnchorElement>('header a[href="/work"]')?.click(),
    );
    await page.waitForURL("**/work");
    await expect(page.getByRole("heading", { level: 1 })).toBeInViewport();
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  });

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("the system still answers, without the tour or the stream", async ({ page }) => {
    await openHero(page);
    await expect(page.locator("[data-home-stream]")).toHaveCount(0);
    await page.getByRole("link", { name: "Open the live system" }).click();
    await at(page, "system");
    await expect(page.getByRole("button", { name: "Play the tour" })).toBeVisible();
    await page.getByRole("tab", { name: "Cluster" }).click();
    await page.getByRole("button", { name: "Kill a pod" }).click();
    await expect(status(page)).toContainText("is gone");
  });
});

test("without WebGL the hero is a picture and plain text", async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      ...args: unknown[]
    ) {
      return String(args[0]).includes("webgl")
        ? null
        : (original as (...a: unknown[]) => unknown).apply(this, args);
    } as typeof original;
  });
  await page.goto("/");
  const hero = page.locator('[data-live-hero="static"]');
  await expect(hero.locator("img:visible")).toHaveCount(1);
  for (const layer of LAYERS) await expect(hero.getByText(layer, { exact: true })).toBeVisible();
  await expect(hero.getByRole("heading", { level: 2 })).toHaveCount(LAYERS.length);
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("every tab's text is in the page", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.locator('[role="tabpanel"] h2')).toHaveCount(5);
    for (const title of await page.locator('[role="tabpanel"] h2').all())
      await expect(title).toBeVisible();
  });
});
