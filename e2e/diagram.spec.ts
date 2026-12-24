import { expect, test } from "@playwright/test";

for (const reducedMotion of ["reduce", "no-preference"] as const)
  test(`the architecture diagram is readable (motion: ${reducedMotion})`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion });
    await page.goto("/work/justym");
    await page.locator("#architecture").scrollIntoViewIfNeeded();
    const svg = page.getByRole("region", { name: "Diagram" }).locator("svg");
    await expect(svg).toBeVisible({ timeout: 20000 });
    const { width, scale } = await svg.evaluate((el: SVGSVGElement) => ({
      width: el.viewBox.baseVal.width,
      scale: el.getBoundingClientRect().width / el.viewBox.baseVal.width,
    }));
    // boxes measured at the wrong size spread the drawing over thousands of pixels
    expect(width).toBeLessThan(1000);
    expect(scale).toBeGreaterThan(0.75);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  });
