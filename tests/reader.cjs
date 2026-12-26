// Run with the book repository as cwd, Chrome installed, and playwright resolvable by Node.
const { chromium } = require("playwright");
const fs = require("fs"),
  { pathToFileURL } = require("url"),
  path = require("path"),
  assert = require("node:assert/strict");
const url = process.argv[2] || pathToFileURL(path.resolve("docs/index.html")).href;
const root = process.env.SCREEN_DIR;
(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const errs = [],
    summary = [];
  for (let w of [1440, 390]) {
    const p = await browser.newPage({ viewport: { width: w, height: w === 390 ? 844 : 900 } });
    p.setDefaultTimeout(8000);
    p.on("pageerror", (e) => errs.push(String(e)));
    p.on("console", (m) => {
      if (m.type() === "error") errs.push(m.text().slice(0, 250));
    });
    p.on("requestfailed", (r) => errs.push(r.url() + ":" + r.failure().errorText));
    await p.goto(url);
    if (process.env.DARK) await p.locator("#btn-theme-toggle").click();
    await p.evaluate(() => document.fonts.ready);
    const routes = await p.evaluate(() => [
      ...OMNI_BOOK_DATA.chapters.map((c) => "ch:" + c.id),
      ...Array.from(document.querySelectorAll(".nav-lab-btn"), (n) => "lab:" + n.dataset.lab),
    ]);
    assert.equal(routes.length, 21);
    for (let i = 0; i < routes.length; i++) {
      let r = routes[i];
      await p.evaluate((r) => (location.hash = r), r);
      if (i < 15) {
        await p.waitForFunction(
          (i) =>
            document
              .querySelector("#chapter-meta .meta-gh-link")
              ?.getAttribute("href")
              .includes(encodeURIComponent(OMNI_BOOK_DATA.chapters[i].filename)),
          i,
        );
        await p.waitForFunction(() => !document.querySelector(".mermaid-container:not(.hidden):empty"));
        await p.waitForTimeout(150);
        const badge = p.locator("#markdown-body .ev-tag").first();
        if (!(await badge.count())) throw Error("missing badges " + r);
        await badge.evaluate((b) => b.click());
        await p.waitForSelector("#source-dialog[open]");
        assert((await p.locator("#source-body a").count()) >= 2);
        await p.keyboard.press("Escape");
        await p.waitForSelector("#source-dialog:not([open])", { state: "attached" });
        const tabs = p.locator("#markdown-body .arch-tab");
        for (let j = 0; j < (await tabs.count()); j++) {
          await tabs.nth(j).evaluate((el) => el.click());
          await p.waitForTimeout(75);
          const issue = await tabs.nth(j).evaluate((tab) => {
            const slot = tab.closest(".arch-diagram-slot"),
              svg = slot.querySelector("svg.arch-svg");
            if (!svg || !slot.querySelector(".arch-citations a")) return ["missing sources"];
            const { left, right, top, bottom } = svg.getBoundingClientRect();
            const items = Array.from(svg.querySelectorAll("text")).map((n) => [
              n.textContent,
              n.getBoundingClientRect(),
            ]);
            const out = [];
            for (let [idx, [t, a]] of items.entries()) {
              if (a.left < left - 1 || a.right > right + 1 || a.top < top - 1 || a.bottom > bottom + 1)
                out.push("clip " + t);
              for (let [s, b] of items.slice(idx + 1))
                if (
                  Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 &&
                  Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2
                )
                  out.push("overlap " + t + "/" + s);
            }
            return out;
          });
          if (issue.length) errs.push([w, i, j, issue]);
        }
        await p.evaluate(() =>
          document.querySelectorAll("#markdown-body details").forEach((el) => (el.open = true)),
        );
      } else {
        await p.waitForFunction(
          (i) =>
            !document.querySelector("#lab-view").classList.contains("hidden") &&
            document.querySelector("#lab-view").innerText.includes("Lab " + (i - 14)),
          i,
        );
      }
      await p.waitForTimeout(130);
      if (i < 15) {
        const contract = await p.evaluate((i) => {
          const el = document.querySelector("#markdown-body"),
            chapter = OMNI_BOOK_DATA.chapters[i];
          return [
            el.querySelectorAll(".mermaid-container svg").length === chapter.mermaidCount,
            el.querySelectorAll(".arch-diagram-slot svg.arch-svg").length === chapter.archCount,
            el.querySelectorAll(".widget-card:not(:empty)").length === chapter.widgetCount,
            el.querySelectorAll(".arch-tab").length === chapter.archCount * 3,
            i !== 14 || el.querySelectorAll("details[open]").length >= 12,
            !el.innerText.includes("texthttps"),
            el.querySelectorAll('a[href*="/blob/"]').length > 0,
          ];
        }, i);
        if (!contract.every(Boolean)) errs.push([w, i, contract]);
        await p.locator("#btn-sources").evaluate((el) => el.click());
        assert((await p.locator("#source-dialog[open] #source-body a").count()) > 1);
        await p.locator("#source-dialog button").click();
      }
      let x = await p.evaluate((i) => {
        const el = document.querySelector(i < 15 ? "#markdown-body" : "#lab-view");
        const count = (s) => el.querySelectorAll(s).length;
        return {
          text: el.innerText.length,
          errors: count(".mermaid-error,.katex-error"),
          mmd: count(".mermaid-container svg"),
          tabs: count(".arch-tab"),
          blueprints: count(".arch-diagram-slot svg.arch-svg"),
          widgets: count(".widget-card:not(:empty)"),
          ev: count(".ev-tag"),
          details: count("details"),
          links: count('a[href^="https://"]'),
          overflow: Math.max(
            0,
            document.documentElement.scrollWidth - innerWidth,
            document.querySelector("#main-pane").scrollWidth - document.querySelector("#main-pane").clientWidth,
          ),
          leaks: (el.innerText.match(/(?:\*\*|@@MATH_|undefined|NaN|Infinity)/g) || []).length,
        };
      }, i);
      if (x.errors || x.text < 100 || x.overflow > 1 || x.leaks || (i < 15 && !x.links)) errs.push([w, i, x]);
      if (root) await p.screenshot({ path: path.join(root, w + "-" + i + ".png") });
      summary.push({ w, r, ...x });
    }
    await p.locator("#btn-theme-toggle").click();
    await p.waitForTimeout(180);
    assert.equal(await p.locator("html").getAttribute("data-theme"), process.env.DARK ? "light" : "dark");
    await p.keyboard.press("/");
    await p.fill("#search-input", "MixFusion");
    await p.waitForSelector(".search-hit");
    await p.keyboard.press("Escape");
    await p.close();
  }
  await browser.close();
  console.log(JSON.stringify({ summary, errs }, null, 2));
  if (errs.length) process.exitCode = 1;
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
