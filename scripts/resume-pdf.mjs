// The résumé page as a PDF.
// usage: RESUME_URL=http://localhost:3000/resume node scripts/resume-pdf.mjs
// RESUME_OUT writes it somewhere else, and RESUME_EXTRA puts private details (city, phone number) in
// place of the location. Use both together: public/resume.pdf is on the open web.
import path from "node:path";
import { chromium } from "@playwright/test";

const resumeUrl = process.env.RESUME_URL ?? "http://localhost:3000/resume";
const site = process.env.NEXT_PUBLIC_SITE_URL ?? "https://heinthantx.vercel.app";
const extra = process.env.RESUME_EXTRA;
const outputPath = path.resolve(process.cwd(), process.env.RESUME_OUT ?? "public/resume.pdf");
if (extra && !process.env.RESUME_OUT) throw new Error("RESUME_EXTRA needs RESUME_OUT");

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  await page.goto(resumeUrl, { waitUntil: "networkidle" });
  await page.emulateMedia({ media: "print" });
  await page.evaluate(
    ({ site, extra }) => {
      // links in the file must open the live site, not the local server it was made from
      for (const a of document.querySelectorAll('a[href^="/"]'))
        a.setAttribute("href", site + a.getAttribute("href"));
      const place = document.querySelector('header:has(h1) a[href^="mailto:"]')?.parentElement;
      if (extra && place?.firstElementChild) place.firstElementChild.textContent = extra;
    },
    { site, extra },
  );
  await page.pdf({
    path: outputPath,
    format: "A4",
    printBackground: false,
    margin: {
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
    },
  });
  console.log(`Generated ${outputPath}`);
} finally {
  await browser.close();
}
