const { test } = require("node:test");
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const fs = require("node:fs");

test("navigation, multi-selection, marquee, drag cancellation, delete review, icons and restore", async (t) => {
  const browser = await chromium.launch({ channel: "chrome" });
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(2500);
  await page.setContent('<main style="height:500px"></main>');
  await page.addStyleTag({ path: "dist/index.css" });
  await page.evaluate(
    ({ lang, script }) => {
      window.siyuan = { storage: { "local-images": { file: "1f4c4" } } };
      window.saved = { auto: true };
      window.calls = [];
      window.messages = [];
      window.writes = [];
      window.Lute = { NewNodeID: () => "5" };
      window.mock = {
        confirm(title, html, approve) {
          window.approve = approve;
          window.review = html;
        },
        Plugin: class {
          i18n = lang;
          eventBus = { on() {}, off() {} };
          addIcons() {}
          addTopBar({ callback }) {
            window.launch = callback;
          }
          addCommand() {}
          addTab(tab) {
            window.tab = tab;
          }
          loadData() {
            return Promise.resolve(window.saved);
          }
          saveData(_, prefs) {
            window.saved = prefs;
          }
          getOpenedTab() {
            return {};
          }
        },
        Setting: class {
          addItem() {}
        },
        openTab(opts) {
          if (opts.custom)
            window.tab.init.call({ element: document.querySelector("main") });
          else window.calls.push(opts);
        },
        showMessage(msg) {
          window.messages.push(msg);
        },
        async fetchSyncPost(route, body) {
          if (/renameDoc|createDoc|moveDocs|removeDoc/.test(route)) {
            window.writes.push([route, body]);
            return { code: 0, data: { id: "5" } };
          }
          if (window.large && route.includes("listDocsByPath")) {
            return {
              code: 0,
              data: {
                files: Array.from({ length: 5000 }, (_, i) => ({
                  name: "Note " + i + ".sy",
                  id: String(i + 100),
                  path: "/" + (i + 100) + ".sy",
                  subFileCount: 0,
                })),
              },
            };
          }
          const data = route.includes("Notebooks")
            ? {
                notebooks: [
                  { name: "Book", id: "1" },
                  { name: "Closed", closed: true },
                ],
              }
            : route.includes("getBlockInfo")
              ? { rootTitle: "Parent", box: "1", path: "/2.sy" }
              : {
                  files:
                    body.path === "/"
                      ? [
                          {
                            name: window.renamed ? "Updated.sy" : "Parent.sy",
                            id: "2",
                            path: "/2.sy",
                            icon: "1f40d",
                            subFileCount: 1,
                          },
                          {
                            name: "<b>plain</b>.sy",
                            id: "3",
                            icon: "https://example.com/test.png",
                          },
                        ]
                      : [{ name: "Leaf.sy", id: "4" }],
                };
          return { code: 0, data };
        },
      };
      const module = {};
      new Function("require", "module", script)(() => window.mock, module);
      window.plugin = new module.exports();
      window.plugin.onload();
      return window.plugin.onLayoutReady();
    },
    {
      lang: require("../dist/i18n/en.json"),
      script: fs.readFileSync("dist/index.js", "utf8"),
    },
  );
  const tiles = page.locator(".de-tile");
  await tiles.first().waitFor();
  assert.equal(await tiles.count(), 1);
  await tiles.first().dblclick();
  await page.getByText("Parent", { exact: true }).waitFor();
  assert.deepEqual(await page.locator(".de-icon").allTextContents(), [
    "🐍",
    "📄",
  ]);
  assert.equal(await page.locator(".de-label b").count(), 0);
  const selected = page.locator(".de-selected");
  const key = (k) => page.keyboard.press(k);
  const count = async (n) => assert.equal(await selected.count(), n);
  await tiles.first().click();
  await tiles.last().click({ modifiers: ["Control"] });
  await count(2);
  await tiles.first().click({ modifiers: ["Control"] });
  await count(1);
  await tiles.first().click();
  await tiles.last().click({ modifiers: ["Shift"] });
  await count(2);
  await key("Escape");
  await count(0);
  const a = await tiles.first().boundingBox(),
    b = await tiles.last().boundingBox();
  await page.mouse.move(a.x - 6, a.y - 6);
  await page.mouse.down();
  await page.mouse.move(b.x + 25, b.y + 25, { steps: 6 });
  await page.mouse.up();
  await count(2);
  await key("Control+x");
  assert.equal(await page.locator(".de-cut").count(), 2);
  await key("Escape");
  await key("Control+a");
  await count(2);
  await key("Delete");
  assert.match(await page.evaluate(() => window.review), /Parent/);
  assert.match(await page.evaluate(() => window.review), /&lt;b&gt;/);
  assert.equal(await page.evaluate(() => window.writes.length), 0);
  await page.evaluate(() => {
    window.renamed = true;
    window.approve();
  });
  await page.waitForFunction(() =>
    window.messages.some((message) =>
      message.startsWith("The selection changed"),
    ),
  );
  await page.getByText("Updated", { exact: true }).waitFor();
  assert.equal(await page.evaluate(() => window.writes.length), 0);
  await page.evaluate(() => (window.renamed = false));
  await page.getByTitle("Refresh").click();
  await page.getByText("Parent", { exact: true }).waitFor();
  await page.locator(".de-grid").focus();
  await key("Escape");
  await page.mouse.move(a.x + 15, a.y + 25);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + 30, { steps: 5 });
  await key("Escape");
  await page.mouse.up();
  await count(0);
  assert.equal(await page.evaluate(() => window.writes.length), 0);
  await page.getByTitle("New document").click();
  await page.locator(".de-input").press("Escape");
  assert.equal(await tiles.count(), 2);
  await tiles.first().click();
  await page.keyboard.press("F2");
  await page.locator(".de-input").fill("Renamed");
  await page.locator(".de-input").press("Enter");
  await page.locator(".de-selected").waitFor();
  await page.locator(".de-grid").focus();
  await page.keyboard.press("Control+Shift+n");
  await page.locator(".de-input").fill("Draft");
  await page.locator(".de-input").press("Enter");
  await page.waitForFunction(() => window.writes.length === 2);
  assert.deepEqual(
    await page.evaluate(() =>
      window.writes.map(([route, b]) => [route, b.title?.text ?? b.title]),
    ),
    [
      ["/api/filetree/renameDocByID", "Renamed"],
      ["/api/filetree/createDocByParent", "Draft"],
    ],
  );
  await page.locator(".de-root:not([aria-busy])").waitFor();
  await tiles.first().click();
  await page.keyboard.press("Control+x");
  await tiles.first().dblclick();
  await page.getByText("Leaf", { exact: true }).waitFor();
  await page.keyboard.press("Control+v");
  await page.waitForFunction(() =>
    window.messages.includes("Cannot move inside itself or its descendants"),
  );
  assert.equal(await page.evaluate(() => window.writes.length), 2);
  await page.locator(".de-root:not([aria-busy])").waitFor();
  await page.getByTitle("Up").click();
  await page.getByText("Parent", { exact: true }).waitFor();
  await tiles.first().hover();
  await tiles.first().locator("button").click();
  await tiles.first().dblclick();
  await page.getByText("Leaf", { exact: true }).dblclick();
  assert.deepEqual(
    await page.evaluate(() =>
      window.calls.map((c) => [c.doc.id, c.removeCurrentTab]),
    ),
    [
      ["2", false],
      ["4", false],
    ],
  );
  await page.getByTitle("Back").click();
  await page.locator(".de-selected").waitFor();
  await page.getByTitle("Forward").click();
  await page.getByText("Leaf", { exact: true }).waitFor();
  await page.getByTitle("+").click();
  await page.evaluate(() => {
    window.tab.destroy.call({ element: document.querySelector("main") });
  });
  assert.equal(await page.evaluate(() => window.saved.size), 80);
  await page.evaluate(() => window.launch());
  await page.getByText("Leaf", { exact: true }).waitFor();
  await page.getByTitle("Home").click();
  await page.getByText("Book", { exact: true }).waitFor();
  await page.evaluate(() => {
    window.large = true;
    document.documentElement.style.setProperty(
      "--b3-theme-background",
      "#1b1d20",
    );
    document.documentElement.style.setProperty(
      "--b3-theme-on-background",
      "#eee",
    );
  });
  await tiles.first().dblclick();
  await page
    .getByText("Note 4999", { exact: true })
    .waitFor({ state: "attached", timeout: 15000 });
  assert.equal(await tiles.count(), 5000);
  assert.equal(
    await page
      .locator(".de-root")
      .evaluate((x) => getComputedStyle(x).backgroundColor),
    "rgb(27, 29, 32)",
  );
  await key("Control+a");
  await count(5000);
  await key("Escape");
  await count(0);
});
