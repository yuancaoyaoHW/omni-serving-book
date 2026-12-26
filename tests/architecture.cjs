// Exercise the real document and the diagram renderer at the compact breakpoint.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const fs = require("node:fs");
const url = process.env.BOOK_URL || pathToFileURL(path.resolve("docs/index.html")).href;
const shots = process.env.ARCH_SCREENS;
const errors = [];

async function checkReader(page, width) {
  await page.goto(url);
  await page.waitForSelector(".arch-index");
  await page.evaluate(() => document.fonts.ready);
  const chapters = await page.evaluate(() => OMNI_BOOK_DATA.chapters.filter((c) => c.archCount).map((c) => c.id));
  let scenes = 0,
    steps = 0,
    variants = 0;
  for (const ch of chapters) {
    await page.evaluate((ch) => (location.hash = "ch:" + ch), ch);
    await page.waitForFunction((ch) => {
      const ids = OMNI_BOOK_DATA.chapters.find((c) => c.id === ch).archIds;
      return ids.every((id) => document.querySelector('[data-arch-rendered="' + id + '"] .arch-index'));
    }, ch);
    const tabs = page.locator("#markdown-body .arch-tab");
    for (let j = 0; j < (await tabs.count()); j++) {
      const tab = tabs.nth(j);
      await tab.click();
      scenes++;
      const key = await tab.getAttribute("data-arch-tab");
      const layout = page.locator(".arch-layout");
      const modes = (await layout.isVisible()) ? 2 : 1;
      for (let k = 0; k < modes; k++) {
        if (k) await layout.click();
        variants++;
        const failure = await page.locator(".arch-canvas").evaluate((canvas) => {
          const items = Array.from(canvas.querySelectorAll("text"));
          const frame = canvas.querySelector("svg").getBoundingClientRect();
          const fail = [];
          for (const [i, item] of items.entries()) {
            const a = item.getBoundingClientRect();
            if (
              a.left < frame.left - 1 ||
              a.right > frame.right + 1 ||
              a.top < frame.top - 1 ||
              a.bottom > frame.bottom + 1
            )
              fail.push("outside " + item.textContent);
            for (const other of items.slice(i + 1)) {
              const b = other.getBoundingClientRect();
              if (
                Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
                Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1
              )
                fail.push("overlap " + item.textContent + " / " + other.textContent);
            }
          }
          return fail;
        });
        if (failure.length) errors.push({ key, width, k, failure });
        const icons = page.locator(".arch-canvas .arch-index");
        for (let n = 0; n < (await icons.count()); n++) {
          await icons.nth(n).click();
          const ok = await page.locator(".omni-arch-card").evaluate((card, n) => {
            const id = card.dataset.archRendered,
              tab = card.querySelector(".arch-tab.active").dataset.archTab;
            const current = OMNI_BOOK_DATA.architecture[id].tabs.find((t) => t.id === tab).steps[n];
            const links = Array.from(card.querySelectorAll(".arch-citations a"), (a) => a.href);
            const body = card.querySelector(".arch-takeaway").textContent;
            return (
              card.querySelectorAll('[aria-pressed="true"]').length === 1 &&
              card.querySelector('[aria-pressed="true"]').dataset.archStep === String(n) &&
              body.includes(current.detail) &&
              body.includes(current.reason) &&
              current.refs.length === links.length &&
              current.refs.every((r, i) => OMNI_BOOK_DATA.references[r].url === links[i])
            );
          }, n);
          assert(ok, [width, ch, key, k, n].join(" "));
          if (!k) steps++;
        }
        await page.locator(".arch-controls button").first().click();
        assert.equal(
          await page.locator(".arch-canvas [aria-pressed=true]").getAttribute("data-arch-step"),
          String((await icons.count()) - 2),
        );
        await page.locator(".arch-controls button").last().click();
        await page.locator("[data-arch-step='0']").focus();
        await page.keyboard.press("Enter");
        assert.equal(await page.locator(".arch-canvas [aria-pressed=true]").getAttribute("data-arch-step"), "0");
        if (shots && (!process.env.DARK || key === "sglang")) {
          await page.mouse.move(0, 0);
          await page.evaluate(() => document.activeElement.blur());
          await page
            .locator(".omni-arch-card")
            .screenshot({ path: path.join(shots, width + "-" + key + "-" + k + ".png"), animations: "disabled" });
        }
        if (modes === 2 && k) await layout.click();
      }
      if (key === "sglang") {
        await page.locator(".arch-zoom-btn").click();
        const dl = page.waitForEvent("download");
        await page.locator("#lb-export").click();
        const data = fs.readFileSync(await (await dl).path(), "utf8");
        assert(data.includes("audio_encoder") && data.includes("--sglang:") && data.includes("talker_ar"));
        await page.keyboard.press("Escape");
        await tab.focus();
        await page.keyboard.press("ArrowLeft");
        assert.equal(await page.locator(".arch-tab.active").getAttribute("data-arch-tab"), "vllm");
      }
    }
  }
  return { width, scenes, steps, variants };
}

(async () => {
  const b = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const results = [];
    for (const width of [1440, 390]) {
      const page = await b.newPage({ viewport: { width, height: width < 500 ? 1100 : 1000 } });
      page.setDefaultTimeout(6500);
      page.on("pageerror", (e) => errors.push(e.message));
      if (process.env.DARK) {
        await page.goto(url);
        await page.locator("#btn-theme-toggle").click();
      }
      results.push(await checkReader(page, width));
      assert.equal(await page.locator("html").getAttribute("data-theme"), process.env.DARK ? "dark" : "light");
      await page.close();
    }
    assert.deepEqual(
      results.map((r) => r.scenes),
      [33, 33],
    );
    console.log(JSON.stringify({ results, errors }, null, 2));
    if (errors.length) process.exitCode = 1;
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
