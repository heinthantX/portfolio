// Record a short scripted walkthrough (the name, the live system, work page, theme switch) to public/media/demo.mp4 + poster.
// Needs a running production server and ffmpeg. usage: BASE_URL=http://localhost:3000 node scripts/demo-video.mjs
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "@playwright/test";
import sharp from "sharp";

const base = process.env.BASE_URL ?? "http://localhost:3000";
const size = { width: 1280, height: 720 };
const dir = mkdtempSync(join(tmpdir(), "demo-"));
// The Mac's GPU when there is one; software WebGL elsewhere.
const gl = process.platform === "darwin" ? "metal" : "swiftshader";
const browser = await chromium.launch({
  args: [`--use-angle=${gl}`, "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
});
const context = await browser.newContext({ viewport: size, recordVideo: { dir, size } });
await context.addInitScript(() => localStorage.setItem("theme", "dark"));
const page = await context.newPage();

// Smooth, wheel-driven scroll so Lenis and the hero easing behave like a real visitor.
async function glide(px, steps = 60) {
  for (let i = 0; i < steps; i++) {
    await page.mouse.wheel(0, px / steps);
    await page.waitForTimeout(40);
  }
}

await page.goto(base, { waitUntil: "networkidle" });
await page.mouse.move(640, 360);
await page.waitForTimeout(2500);
// blow the name apart, then go down to the system and break it
await page.mouse.click(640, 250);
await page.waitForTimeout(2500);
await page.mouse.wheel(0, 100);
// it is built, and the first order switches the traffic on
await page.waitForTimeout(6500);
for (const [tab, action] of [
  ["Interface", "Place an order"],
  ["API", "Send 14 at once"],
  ["Cluster", "Kill a pod"],
  ["Data", "Drop the index"],
]) {
  await page.getByRole("tab", { name: tab }).click();
  await page.waitForTimeout(1800);
  await page.getByRole("button", { name: action }).click();
  await page.waitForTimeout(3000);
}
// the index is gone: look the slow query up in the log
await page.getByRole("button", { name: "Open the log" }).click();
const log = page.getByRole("dialog", { name: "Log" });
await log.getByRole("button", { name: "Postgres", exact: true }).click();
await page.waitForTimeout(2500);
await log.locator('[data-part="rows"] button').last().click({ timeout: 15000 });
await page.waitForTimeout(3000);
await page.keyboard.press("Escape");
await page.mouse.move(900, 400);
await glide(1400);
await page.waitForTimeout(800);
await page.goto(`${base}/work`, { waitUntil: "networkidle" });
// the building site: watch it work, then knock the app down
await page.waitForTimeout(6000);
await page.mouse.click(1000, 250);
await page.waitForTimeout(3500);
await glide(900, 40);
await page.waitForTimeout(800);
await page
  .getByRole("button", { name: /theme|light|dark/i })
  .first()
  .click();
await page.waitForTimeout(2000);

await context.close();
await browser.close();

const webm = join(
  dir,
  readdirSync(dir).find((f) => f.endsWith(".webm")),
);
const out = "public/media/demo.mp4";
execFileSync("ffmpeg", [
  "-y",
  "-loglevel",
  "error",
  "-i",
  webm,
  "-vf",
  "setpts=PTS/1.5",
  "-c:v",
  "libx264",
  "-crf",
  "30",
  "-preset",
  "slow",
  "-pix_fmt",
  "yuv420p",
  "-movflags",
  "+faststart",
  "-an",
  out,
]);
const still = join(dir, "poster.png");
execFileSync("ffmpeg", [
  "-y",
  "-loglevel",
  "error",
  "-ss",
  "5",
  "-i",
  out,
  "-frames:v",
  "1",
  still,
]);
await sharp(still).avif({ quality: 55 }).toFile("public/media/demo-poster.avif");
rmSync(dir, { recursive: true, force: true });
console.log(out);
