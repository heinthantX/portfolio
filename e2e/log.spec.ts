import { type Page, expect as plain, test } from "@playwright/test";

// Software graphics (CI, a busy machine) draws a few frames a second, and a new page's WebGL start
// alone can block it for seconds.
const expect = plain.configure({ timeout: 20000 });

const dialog = (page: Page) => page.getByRole("dialog", { name: "Log" });
const rows = (page: Page) => dialog(page).locator('[data-part="rows"] button');
const detail = (page: Page) => dialog(page).getByRole("region", { name: "Details" });
const follow = (page: Page) => dialog(page).locator('[data-part="follow"]');

/** The system tab, with the engine running (software WebGL is slow to start). */
async function openSystem(page: Page) {
  test.slow();
  await page.goto("/");
  await expect(page.locator('[data-part="stage"][data-live]')).toBeVisible({ timeout: 20000 });
  await page.getByRole("link", { name: "Open the live system" }).click();
  await expect(page.locator('[data-part="stage"]')).toHaveAttribute("data-at", "system", {
    timeout: 10000,
  });
}
async function openLog(page: Page) {
  await openSystem(page);
  await page.getByRole("button", { name: "Open the log" }).click();
  await expect(dialog(page)).toBeVisible();
  await expect(rows(page).nth(3)).toBeAttached({ timeout: 60000 });
}

test("a line opens its request, which stays open when the list moves on", async ({ page }) => {
  await openLog(page);
  await dialog(page).getByRole("button", { name: "API", exact: true }).click();
  await expect(rows(page).first()).toBeAttached({ timeout: 60000 });
  await rows(page).last().click();
  await expect(detail(page)).toContainText("x-request-id");
  const id = await detail(page).locator("dd").allTextContents();
  await dialog(page).getByRole("button", { name: "Kubernetes" }).click();
  await expect(detail(page)).toContainText(id.at(-1) ?? "none");
});

test("scrolled up, the log waits, and goes on at the bottom", async ({ page }) => {
  await openLog(page);
  const list = dialog(page).locator('[data-part="rows"]');
  // a low list, so a few lines are enough to scroll
  await list.evaluate((el) => {
    Object.assign((el as HTMLElement).style, { flex: "none", height: "40px" });
  });
  await expect
    .poll(() => list.evaluate((el) => el.scrollTop), { timeout: 60000 })
    .toBeGreaterThan(40);
  await page.mouse.move(5, 5);
  await expect(follow(page)).toHaveText("Live");
  await list.evaluate((el) => el.scrollTo(0, 0));
  await expect(follow(page)).toHaveText(/^Paused/);
  const count = await rows(page).count();
  await expect(follow(page)).toHaveText(/\d+ new/, { timeout: 60000 });
  expect(await rows(page).count()).toBe(count);
  await list.evaluate((el) => el.scrollTo(0, el.scrollHeight));
  await expect(follow(page)).toHaveText("Live");
  await expect.poll(() => rows(page).count(), { timeout: 30000 }).toBeGreaterThan(count);
});

test("the keyboard walks the lines, and Escape gives the focus back", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "needs a keyboard");
  await openSystem(page);
  await page.getByRole("button", { name: "Open the log" }).focus();
  await page.keyboard.press("Enter");
  await expect(rows(page).nth(3)).toBeAttached({ timeout: 60000 });
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press("Tab");
    if (await rows(page).evaluateAll((all) => all.includes(document.activeElement as never))) break;
  }
  await expect(follow(page)).toHaveText(/^Paused/);
  await page.keyboard.press("Home");
  await expect(rows(page).first()).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(rows(page).nth(1)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(rows(page).nth(1)).toHaveAttribute("aria-current", "true");
  await expect(detail(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toBeHidden();
  await expect(page.getByRole("button", { name: "Open the log" })).toBeFocused();
});

test("on a phone it is a sheet that locks the page and closes with a drag", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "mobile project only");
  await openLog(page);
  const overflow = () => page.evaluate(() => document.documentElement.style.overflow);
  expect(await overflow()).toBe("hidden");
  await rows(page).last().click();
  await expect(detail(page)).toBeVisible();
  await page.getByRole("button", { name: "Back to the log" }).click();
  await expect(detail(page)).toBeHidden();
  const grip = await dialog(page).locator('[data-part="grip"]').boundingBox();
  const [x, y] = [100, (grip?.y ?? 0) + 14];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 160, { steps: 6 });
  await page.mouse.up();
  await expect(dialog(page)).toBeHidden();
  expect(await overflow()).toBe("");
});

test("a window made wider closes the sheet", async ({ page, isMobile }) => {
  test.skip(!isMobile, "mobile project only");
  await openLog(page);
  await page.setViewportSize({ width: 1100, height: 800 });
  await expect(dialog(page)).toBeHidden();
});
