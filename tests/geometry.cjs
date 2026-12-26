// Checks in browser coordinates at the compact breakpoint and both density extremes.
// Sample only stroked paths. A bounding box around an L-shaped line would include
// unrelated labels, exactly the failure mode of a focus ring on an entire SVG group.
const { chromium } = require("playwright");
const { pathToFileURL } = require("node:url");
const path = require("node:path");
const url = process.env.BOOK_URL || pathToFileURL(path.resolve("docs/index.html")).href;
function inspect() {
  const host = document.createElement("div");
  document.body.append(host);
  host.className = "arch-diagram-slot";
  const errors = [],
    seen = new Set();
  let variants = 0,
    steps = 0;
  for (const width of [294, 360, 671, 672, 900]) {
    host.style.width = width + "px";
    for (const id of OMNI_ARCH_DIAGRAMS.ids) {
      OMNI_ARCH_DIAGRAMS.mount(host, id);
      const layout = host.querySelector(".arch-layout");
      for (const tab of host.querySelectorAll(".arch-tab")) {
        tab.click();
        const modes = layout.hidden ? 1 : 2;
        for (let k = 0; k < modes; k++) {
          if (k) layout.click();
          variants++;
          const svg = host.querySelector("svg.arch-svg"),
            scale = svg.getScreenCTM().a;
          const report = (kind, txt) => {
            const key = [tab.dataset.archTab, k, width, kind, txt].join(" ");
            if (!seen.has(key)) errors.push(key);
            seen.add(key);
          };
          if (host.scrollWidth > host.clientWidth + 1) report("card overflow", host.scrollWidth);
          const items = Array.from(svg.querySelectorAll("text"), (e) => ({
            s: e.textContent,
            r: e.getBoundingClientRect(),
          }));
          const shapes = Array.from(
            svg.querySelectorAll("rect:not(.arch-hit),circle.arch-index,path:not([stroke])"),
            (e) => e.getBoundingClientRect(),
          );
          const points = [];
          for (const p of svg.querySelectorAll("path[stroke]")) {
            const m = p.getScreenCTM(),
              len = p.getTotalLength();
            for (let i = 0; i <= len; i += 1.5) points.push(p.getPointAtLength(i).matrixTransform(m));
          }
          for (const { s, r } of items) {
            const pad = scale * 2;
            for (const box of shapes) {
              const inside =
                r.left >= box.left + pad &&
                r.top >= box.top + pad &&
                r.right <= box.right - pad &&
                r.bottom <= box.bottom - pad;
              if (
                !inside &&
                r.left < box.right + pad &&
                r.right > box.left - pad &&
                r.top < box.bottom + pad &&
                r.bottom > box.top - pad
              )
                report("border", s);
            }
            if (
              points.some(
                ({ x, y }) => x > r.left - pad && x < r.right + pad && y > r.top - pad && y < r.bottom + pad,
              )
            )
              report("line", s);
          }
          for (const node of svg.querySelectorAll("g[data-arch-step]")) {
            steps++;
            node.focus({ preventScroll: true });
            if (document.activeElement !== node || getComputedStyle(node).outlineStyle !== "none")
              report("group outline", node.dataset.archStep);
          }
          if (k) layout.click();
        }
      }
    }
  }
  host._archRO.disconnect();
  host.remove();
  return { variants, steps, errors };
}
(async () => {
  const b = await chromium.launch({ channel: "chrome", headless: true });
  try {
    const page = await b.newPage({ viewport: { width: 1440, height: 1000 } });
    await page.goto(url);
    await page.waitForSelector(".arch-index");
    await page.evaluate(() => document.fonts.ready);
    const result = await page.evaluate(inspect);
    console.log(JSON.stringify(result, null, 2));
    if (result.errors.length || result.variants !== 175) process.exitCode = 1;
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
