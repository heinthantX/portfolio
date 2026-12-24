// Screenshot the hero's live system at rest, in both themes, as the picture shown without WebGL.
// The dark one with its panel is also the cover of the "This Portfolio" case study.
// Needs a running server (pnpm build && pnpm start).
// usage: node scripts/hero-poster.mjs   (BASE_URL defaults to http://localhost:3000)
import { chromium } from "@playwright/test";
import sharp from "sharp";

const base = process.env.BASE_URL ?? "http://localhost:3000";
// The Mac's GPU when there is one; software WebGL elsewhere.
const gl = process.platform === "darwin" ? "metal" : "swiftshader";
const browser = await chromium.launch({
  args: [`--use-angle=${gl}`, "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
});

/** The home page on its System tab, tour stopped, after the numbers have settled. */
async function openSystem(theme, height) {
  const context = await browser.newContext({ viewport: { width: 1600, height } });
  await context.addInitScript((t) => localStorage.setItem("theme", t), theme);
  const page = await context.newPage();
  await page.goto(base, { waitUntil: "networkidle" });
  await page.locator('[data-part="stage"][data-live]').waitFor({ timeout: 30000 });
  await page.getByRole("link", { name: "Open the live system" }).click();
  await page.getByRole("button", { name: "Stop the tour" }).click();
  await page.getByRole("tab", { name: "System" }).click();
  await page.waitForTimeout(5000);
  return { context, page };
}

for (const theme of ["dark", "light"]) {
  const { context, page } = await openSystem(theme, 1000);
  // Only the drawing: hide the page over it, then cut a square around the room beside the panel.
  const room = await page.evaluate(() => {
    const panel = document.querySelector('[data-part="panel"]').getBoundingClientRect();
    return { left: panel.right + 24, right: window.innerWidth - 16 };
  });
  await page.addStyleTag({
    content:
      "body * { visibility: hidden !important; } [data-live-hero] canvas { visibility: visible !important; }",
  });
  await page.waitForTimeout(300);
  const side = 920;
  const png = await page.screenshot({
    clip: { x: (room.left + room.right - side) / 2, y: 64, width: side, height: side },
  });
  const out = `public/media/hero-poster-${theme}.avif`;
  await sharp(png).avif({ quality: 55 }).toFile(out);
  console.log(out);
  await context.close();
}

// The cover: the list shows it as 16:10, the case study cuts it to a wide strip. So the picture is
// 720 high with empty space above and below.
const { context, page } = await openSystem("dark", 720);
await page.addStyleTag({ content: "header, .custom-cursor { visibility: hidden !important; }" });
await page.mouse.move(20, 700); // off the tab, so it is not shown hovered
await page.waitForTimeout(1200);
const cover = "public/media/work-this-portfolio.avif";
await sharp(await page.screenshot())
  .extend({ top: 140, bottom: 140, extendWith: "copy" })
  .avif({ quality: 55 })
  .toFile(cover);
console.log(cover);
await context.close();
await browser.close();
