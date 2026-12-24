import { type Page, expect as plain, test } from "@playwright/test";

// Software graphics (CI, a busy machine) draws a few frames a second, and a new page's WebGL start
// alone can block it for seconds.
const expect = plain.configure({ timeout: 20000 });

test.skip(({ isMobile }) => !isMobile, "the menu is for phones");
test.beforeEach(() => test.slow());

const opener = (page: Page) => page.getByRole("button", { name: "Open menu" });
const closer = (page: Page) => page.getByRole("button", { name: "Close menu" });
const menu = (page: Page) => page.getByRole("navigation", { name: "Main" });

test("covers the page, holds it still, and gives it back", async ({ page }) => {
  await page.goto("/work");
  await opener(page).click();
  await expect(menu(page).getByRole("link")).toHaveCount(6);
  const box = await page.locator("#mobile-menu").boundingBox();
  expect(box).toEqual({ x: 0, y: 0, ...page.viewportSize() });
  // the page behind can be neither scrolled nor reached
  await page.mouse.wheel(0, 900);
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await expect(page.locator("#main")).toHaveJSProperty("inert", true);

  await page.keyboard.press("Escape");
  await expect(opener(page)).toBeFocused();
  await expect(page.locator("#mobile-menu")).toBeHidden();
  await expect(page.locator("#main")).toHaveJSProperty("inert", false);
  await expect(page.locator("body")).not.toHaveAttribute("data-scroll-locked");
});

test("Tab goes from the menu to the pages, not to the page behind", async ({ page }) => {
  await page.goto("/work");
  await opener(page).click();
  await expect(menu(page)).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(menu(page).getByRole("link", { name: "Home" })).toBeFocused();
});

test("a page name opens the page and closes the menu", async ({ page }) => {
  await page.goto("/work");
  await opener(page).click();
  await menu(page).getByRole("link", { name: "Notes" }).click();
  await expect(page).toHaveURL(/\/notes$/);
  await expect(page.locator("#mobile-menu")).toBeHidden();
  await expect(page.locator("body")).not.toHaveAttribute("data-scroll-locked");
});

test("the menu waits for the new page, which starts at its top", async ({ page }) => {
  await page.goto("/work");
  await page.evaluate(() => window.scrollTo(0, 500));
  await opener(page).click();
  let answer = () => {};
  const held = new Promise<void>((done) => {
    answer = done;
  });
  // the click's own request; what was loaded ahead is not used for a page it does not know
  await page.route(/\/notes\?_rsc/, async (route) => {
    await held;
    await route.continue();
  });
  await menu(page).getByRole("link", { name: "Notes" }).click();
  answer();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Technical Notes");
  await expect(page.locator("#mobile-menu")).toBeHidden();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test("Search closes the menu and opens the command menu", async ({ page }) => {
  await page.goto("/work");
  await opener(page).click();
  await page.locator("#mobile-menu").getByRole("button", { name: "Search" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page.locator("#mobile-menu")).toBeHidden();
  await expect(page.locator("body")).not.toHaveAttribute("data-scroll-locked");
});

test("closes when the window grows past the phone layout", async ({ page }) => {
  await page.goto("/work");
  await opener(page).click();
  await expect(closer(page)).toBeVisible();
  await page.setViewportSize({ width: 900, height: 700 });
  await expect(page.locator("body")).not.toHaveAttribute("data-scroll-locked");
  await page.setViewportSize({ width: 390, height: 700 });
  await expect(opener(page)).toBeVisible();
});

for (const size of [
  { width: 320, height: 480 },
  { width: 412, height: 915 },
  { width: 667, height: 375 },
])
  test(`every row fits at ${size.width}×${size.height}`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.goto("/work");
    await opener(page).click();
    const foot = await page.locator(".dm-foot").boundingBox();
    const rows = menu(page).getByRole("link");
    for (let i = 0; i < 6; i++) {
      const row = await rows.nth(i).boundingBox();
      expect(row?.height).toBeGreaterThanOrEqual(40);
      expect((row?.y ?? 0) + (row?.height ?? 0)).toBeLessThanOrEqual((foot?.y ?? 0) + 1);
    }
  });
