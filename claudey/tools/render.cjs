// Renders the animation page frame by frame with Playwright.
// usage: node render.cjs <url> <outDir> frames            -> every frame at 60 fps
//        node render.cjs <url> <outDir> stills t1 t2 ...  -> chosen times
const { chromium } = require("playwright");
const path = require("path");
(async () => {
  const [, , url, outDir, mode, ...times] = process.argv;
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1080, height: 1080 }, deviceScaleFactor: 1 });
  await page.addInitScript(() => { window.__RENDER__ = true; });
  page.on("console", m => console.log("console:", m.text()));
  page.on("pageerror", e => console.log("pageerror:", e.message));
  await page.goto(url, { waitUntil: "load" });
  await page.evaluate(async () => { await document.fonts.load('600 52px "Fredoka"'); await document.fonts.ready; });
  const ok = await page.evaluate(() => document.fonts.check('600 52px "Fredoka"'));
  console.log("font loaded:", ok);
  const frame = await page.$("#frame");
  if (mode === "frames") {
    const fps = 60, total = await page.evaluate(() => window.TOTAL), n = Math.round(total * fps) + 1;
    for (let i = 0; i < n; i++) {
      await page.evaluate(t => window.renderAt(t), i / fps);
      await frame.screenshot({ path: path.join(outDir, String(i).padStart(4, "0") + ".png") });
    }
    console.log("frames:", n);
  } else {
    for (const t of times) {
      await page.evaluate(x => window.renderAt(x), +t);
      await frame.screenshot({ path: path.join(outDir, `t${t}.png`) });
    }
  }
  await browser.close();
})();
