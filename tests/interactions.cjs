const { chromium } = require("playwright");
const fs = require("fs"),
  assert = require("assert");
const path = require("path");
const dir = path.resolve(process.env.OMNI_DOCS || (fs.existsSync("docs/labs.js") ? "docs" : "."));
(async () => {
  const b = await chromium.launch({ channel: "chrome", headless: true });
  const p = await b.newPage({ viewport: { width: 1400, height: 980 } });
  const errs = [];
  p.on("pageerror", (e) => errs.push(e));
  await p.goto(process.env.BOOK_URL || "file://" + dir + "/index.html", { waitUntil: "load" });
  p.setDefaultTimeout(6000);
  const lab = async (id) => {
    await p.evaluate((id) => {
      location.hash = "lab:" + id;
    }, id);
    await p.waitForTimeout(180);
  };
  const click = async (sel) =>
    await p
      .locator("#lab-view " + sel)
      .first()
      .click();
  const value = async (sel, n) =>
    await p.locator(sel).evaluate((el, n) => {
      el.value = n;
      el.dispatchEvent(new Event("input", { bubbles: true }));
    }, n);
  const txt = async (sel = "#lab-view") => await p.locator(sel).innerText();
  const widgets = await p.evaluate(() => OMNI_WIDGETS.ids);
  const chapter = async (id) => {
    await p.evaluate((id) => (location.hash = "ch:" + OMNI_BOOK_DATA.chapters[id].id), id);
    await p.waitForTimeout(650);
  };
  let count = 0;
  const ok = (val) => {
    assert(val);
    count++;
  };
  for (let w of [1440, 390]) {
    await p.setViewportSize({ width: w, height: 980 });
    for (let key of ["topology", "vram", "pipeline", "mixfusion", "tracer", "sandbox"]) {
      await lab(key);
      console.log("lab", w, key, (await txt()).slice(0, 35));
      if (key === "topology") {
        for (let model of ["qwen3_omni", "qwen3_tts", "hunyuan_img", "minicpm_o", "fish_s2"]) {
          await click("[data-val=" + model + "]");
          for (let fw of ["sglang", "vllm"]) {
            await click("[data-val=" + fw + "]");
            await click("[data-info=budget]");
            ok((await txt()).length > 300);
            ok((await p.locator("#lab-view .extra a").count()) > 0);
            await click("[data-info=detail]");
          }
        }
      }
      if (key === "vram") {
        await click("[data-val=a910b]");
        await click("[data-val=qwen3_tts]");
        await value("#lab-view [data-in=r1]", 3);
        ok(await p.locator("#lab-view [data-chk=mps]").isDisabled());
        ok(await p.locator("#lab-view [data-chk=share]").isDisabled());
        ok(!(await txt()).includes("1.60×"));
        await click("[data-val=h200]");
        await value("#lab-view [data-in=conc]", 96);
        ok((await txt()).includes("1.60×"));
        await click("[data-val=moss]");
        await click("[data-chk=share]");
        ok((await txt()).includes("7.6 GB"));
        await click("[data-val=cosyvoice3]");
        ok(!(await txt()).includes("7.6 GB"));
        await click("[data-chk=stream]");
        await value("#lab-view [data-in=conc]", 48);
        ok((await txt()).includes("2.05×"));
      }
      if (key === "pipeline") {
        ok((await txt()).includes("5.42×"));
        await click("[data-chk=chunk]");
        ok((await txt()).includes("模拟组合估算"));
      }
      if (key === "mixfusion") {
        await click("[data-mf-limits]");
        ok((await txt()).includes("512"));
        ok((await txt()).includes("REJECT"));
        await click("[data-tab=sp]");
        await click("[data-val=ascend910]");
        await value("#lab-view [data-sp-seq]", 8192);
        ok((await txt()).includes("1.50 MiB"));
        ok((await txt()).includes("跳过分块重叠"));
        await click("[data-val=split]");
        ok((await txt()).includes("满足示例分块条件"));
        for (let opt of ["ring", "usp", "agkv", "ulysses"]) await click("[data-val=" + opt + "]");
      }
      if (key === "tracer") {
        for (let path of ["native", "sp", "voice", "mixed", "dialogue"]) {
          await click("[data-path=" + path + "]");
          ok((await txt()).length > 100);
          ok((await p.locator("#lab-view [data-foot] a").count()) > 0);
          if (path === "native") ok((await txt()).includes("kv_transfer_config"));
          if (path === "mixed") ok(!(await txt()).includes("HunyuanImage"));
          if (path === "voice") ok(!(await txt()).includes("S10K"));
        }
      }
      if (key === "sandbox") {
        const rows = await p
          .locator("#lab-view [data-cfg-tbl] tbody tr")
          .evaluateAll((rows) => rows.map((r) => r.cells[4].querySelectorAll('a[href^="https://"]').length));
        ok(rows.length === (await p.evaluate(() => OMNI_BOOK_DATA.configItems.length)));
        ok(rows.every(Boolean));
        const cfgUrls = await p
          .locator("#lab-view [data-cfg-tbl] tbody tr")
          .evaluateAll((rs) => rs.flatMap((r) => Array.from(r.cells[4].querySelectorAll("a"), (a) => a.href)));
        if (process.env.LINK_REPORT) fs.writeFileSync(process.env.LINK_REPORT, JSON.stringify(cfgUrls));
        await click("[data-tab=whatif]");
        for (let choice of await p.locator("#lab-view [data-wid]").all()) {
          await choice.click();
          ok((await p.locator("#lab-view [data-w-detail] a").count()) > 0);
        }
      }
      ok(!/undefined|NaN/.test(await txt()));
      ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    for (let i = 0; i < 8; i++) {
      await chapter([2, 5, 6, 7, 8, 9, 11, 12][i]);
      const base = '[data-widget="' + widgets[i] + '"]';
      console.log(w, base);
      const wc = (sel) => p.locator(base + " " + sel).click();
      ok((await p.locator(base + " a").count()) > 0);
      if (i === 0) {
        ok((await txt(base)).includes("16 组"));
        await wc("[data-val=in]");
        ok((await txt(base)).includes("1280"));
      }
      if (i === 3) {
        await wc('[data-res="1328"]');
        ok((await txt(base)).includes("REJECT"));
      }
      if (i === 4) {
        await wc("[data-val=ascend910]");
        await wc('[data-group=chunks] [data-val="2"]');
        await value(base + " [data-in=seq]", 8192);
        ok((await txt(base)).includes("1.50 MiB"));
        ok((await txt(base)).includes("跳过分块重叠"));
        await wc("[data-val=split]");
        ok((await txt(base)).includes("满足示例分块条件"));
      }
      if (i === 5) {
        await wc("[data-val=moss]");
        await wc("[data-toggle=share]");
        ok((await txt(base)).includes("7.6 GB"));
      }
      if (i === 6) {
        await wc("[data-fault]");
        ok((await txt(base)).includes("mark_relay_failed=False"));
        await wc("[data-timeout]");
        ok((await txt(base)).includes("relay 标记失败"));
        ok((await p.locator(base + ' a[href*="1125"]').count()) === 1);
        await wc("[data-val=kv]");
        ok((await txt(base)).includes("注册页传输"));
        await wc("[data-match-tp]");
        ok((await txt(base)).includes("不支持"));
        await wc("[data-match-tp]");
        for (const place of ["cross_node", "same_node_nop2p"]) {
          await wc("[data-val=" + place + "]");
          ok((await txt(base)).includes("不支持"));
          ok((await p.locator(base + " [data-slot]").count()) === 0);
        }
      }
      if (i === 7) {
        await wc("[data-val=cascaded]");
        await wc("[data-val=t2]");
        ok((await txt(base)).includes("audio_end_ms"));
      }
      ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      ok(!/undefined|NaN/.test(await txt(base)));
    }
  }
  console.log("checks", count, "errors", errs);
  await b.close();
  assert.strictEqual(errs.length, 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
