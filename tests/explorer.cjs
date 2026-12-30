const { test } = require("node:test");
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const fs = require("node:fs");

async function setup(page, frontend = "desktop") {
  await page.setContent('<main style="height:500px"></main>');
  await page.addStyleTag({ path: "dist/index.css" });
  await page.evaluate(
    ({ lang, script, frontend }) => {
      window.siyuan = { storage: { "local-images": { file: "1f4c4" } } };
      window.saved = { auto: true, pins: [] };
      document.addEventListener("click", () => {
        window.menuItems = [];
      });
      window.calls = [];
      window.messages = [];
      window.writes = [];
      window.Lute = { NewNodeID: () => "5" };
      if (frontend === "browser-mobile") {
        document.body.innerHTML = ["sidebar", "sidebarRight"]
          .map(
            (id, i) =>
              `<div id="${id}"><div class="toolbar"><div class="toolbar__scroll"></div><svg class="toolbar__icon"><use href="#icon${i ? "Left" : "Right"}"></use></svg></div></div>`,
          )
          .join("");
        document
          .querySelectorAll(".toolbar__icon")
          .forEach(
            (n) => (n.onclick = () => n.setAttribute("data-closed", "true")),
          );
      }
      window.mock = {
        Dialog: class {
          element = document.createElement("div");
          constructor(opts) {
            this.opts = opts;
            this.element.style.height = "100dvh";
            this.element.innerHTML = opts.content;
            window.mobileDialog = this;
            document.body.append(this.element);
          }
          destroy() {
            if (!this.opts.beforeClose()) return;
            this.element.remove();
            this.opts.destroyCallback();
          }
        },
        openMobileFileById(_, id) {
          window.calls.push(id);
        },
        Menu: class {
          items = [];
          addSeparator() {}
          addItem(item) {
            this.items.push(item);
          }
          open() {
            window.menuItems = this.items;
          }
        },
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
          addItem(option) {
            window.settingsPanel = option.createActionElement();
            window.settingsPanel.querySelectorAll("nav button")[3].click();
            window.previewSetting =
              window.settingsPanel.querySelector("select");
          }
        },
        getFrontend: () => frontend,
        openWindow(opts) {
          window.standalone = opts.doc.id;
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
          if (route.endsWith("/fullTextSearchBlock")) {
            if (body.query === "slow")
              await new Promise((r) => setTimeout(r, 500));
            return {
              code: 0,
              data: {
                pageCount: 1,
                blocks: ["2", "2", "3"].map((rootID) => ({
                  box: "1",
                  rootID,
                  type: "NodeParagraph",
                  content: "<mark>test</mark> <img src=x>",
                })),
              },
            };
          }
          if (route.endsWith("/getDocPaths"))
            return {
              code: 0,
              data: {
                documents: body.ids.map((id) => ({
                  id,
                  segments: [{ text: "Duplicate" }],
                })),
              },
            };
          if (route.endsWith("/template/manage"))
            return {
              code: 0,
              data: [
                { path: "Work", isDir: true },
                { path: "Work/Weekly.md", isDir: false },
              ],
            };
          if (route.endsWith("/getDoc"))
            return {
              code: 0,
              data: {
                blockCount: 1,
                content:
                  '<div data-type="NodeHeading">Excerpt ' +
                  body.id +
                  '<script>bad()</script><img src="https://example.com/img.png"></div>',
              },
            };
          if (route.endsWith("/getDocInfo"))
            return {
              code: 0,
              data: { ial: { updated: "20261222123456" }, subFileCount: 1 },
            };
          if (route.endsWith("/getTreeStat"))
            return { code: 0, data: { stat: { wordCount: 42 } } };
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
              ? body.id === "3"
                ? { rootTitle: "Pinned leaf", box: "1", path: "/3.sy" }
                : { rootTitle: "Parent", box: "1", path: "/2.sy" }
              : {
                  files:
                    body.path === "/"
                      ? [
                          {
                            name: window.renamed ? "Updated.sy" : "Parent.sy",
                            id: "2",
                            mtime: 100,
                            path: "/2.sy",
                            icon: "1f40d",
                            subFileCount: 1,
                          },
                          {
                            name: "<b>plain</b>.sy",
                            id: "3",
                            mtime: 200,
                            icon: "https://example.com/test.png",
                          },
                        ]
                      : body.path === "/3.sy"
                        ? []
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
      frontend,
      lang: require("../dist/i18n/en.json"),
      script: fs.readFileSync("dist/index.js", "utf8"),
    },
  );
}

test("navigation, multi-selection, marquee, drag cancellation, delete review, icons and restore", async (t) => {
  const browser = await chromium.launch({ channel: "chrome" });
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(2500);
  await setup(page);
  const tiles = page.locator(".de-grid .de-tile");
  const pin = page.locator(".de-pins .de-tile");
  const star = page.getByTitle("Quick access", { exact: true });
  await star.click();
  await page.waitForFunction(() => window.menuItems?.[0]?.disabled);
  await tiles.first().dblclick();
  await page.getByText("Parent", { exact: true }).waitFor();
  await star.click();
  await page.waitForFunction(
    () => window.menuItems?.[0]?.label === "Pin current folder",
  );
  await page.evaluate(() => window.menuItems[0].click());
  await page.getByTitle("Home", { exact: true }).click();
  await pin.waitFor();
  assert.equal(await pin.locator(".de-label").innerText(), "Book");
  await page.locator(".de-heading").first().click();
  assert.ok(await pin.isHidden());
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
  const preview = page.locator(".de-preview");
  assert.ok(await preview.isHidden());
  await tiles.first().click();
  await key("Alt+p");
  await preview.getByText("Excerpt 2").waitFor();
  assert.equal(await preview.locator("script,img").count(), 0);
  await preview.getByText("Details").click();
  await preview.getByText("2026-12-22 12:34:56").waitFor();
  await preview.getByText("Preview", { exact: true }).click();
  await tiles.last().click();
  await preview.getByText("Excerpt 3").waitFor();
  await tiles.first().click({ modifiers: ["Control"] });
  await preview.getByText("Select just one document to preview it.").waitFor();
  await key("Alt+p");
  assert.ok(await preview.isHidden());
  await key("Escape");
  await page.evaluate(() => {
    window.previewSetting.value = "auto";
    window.previewSetting.dispatchEvent(new Event("change"));
  });
  assert.ok(await preview.isHidden());
  const grid = page.locator(".de-grid");
  const bounds = await grid.boundingBox();
  await tiles.last().click({ button: "right" });
  assert.equal(await selected.getAttribute("aria-label"), "<b>plain</b>");
  assert.deepEqual(await grid.boundingBox(), bounds);
  await page.evaluate(() => {
    window.mock.openDocTreeMenu = async ({ items }) => {
      window.nativeId = items[0].id;
      return true;
    };
  });
  await tiles.first().click();
  assert.ok(await preview.isHidden());
  await tiles.first().click({ button: "right" });
  await page.waitForTimeout(350);
  assert.equal(await page.evaluate(() => window.nativeId), "2");
  assert.ok(await preview.isHidden());
  assert.deepEqual(await grid.boundingBox(), bounds);
  await key("F5");
  await page.waitForTimeout(300);
  assert.ok(await preview.isHidden());
  await tiles.first().click();
  await preview.getByText("Excerpt 2").waitFor();
  const togglePreview = page.locator(".de-preview-toggle");
  await togglePreview.click();
  assert.ok(await preview.isHidden());
  assert.equal(await togglePreview.getAttribute("aria-pressed"), "false");
  assert.equal(
    await page.evaluate(() => {
      window.settingsPanel.querySelectorAll("nav button")[3].click();
      window.previewSetting = window.settingsPanel.querySelector("select");
      return window.previewSetting.value;
    }),
    "auto",
  );
  await tiles.first().click();
  await preview.getByText("Excerpt 2").waitFor();
  await preview.locator("header button").last().click();
  assert.ok(await preview.isHidden());
  await tiles.first().click();
  await preview.getByText("Excerpt 2").waitFor();
  await key("Alt+p");
  assert.ok(await preview.isHidden());
  assert.equal(await page.evaluate(() => window.plugin.prefs.preview), "auto");
  await tiles.first().click();
  await preview.getByText("Excerpt 2").waitFor();
  assert.equal(await page.evaluate(() => window.saved.preview), "auto");
  const split = await grid.boundingBox();
  await tiles.last().click({ button: "right" });
  await preview.getByText("Excerpt 3").waitFor();
  assert.deepEqual(await grid.boundingBox(), split);
  await key("Escape");
  const dragOrigin = await tiles.first().boundingBox();
  await page.mouse.move(dragOrigin.x + 25, dragOrigin.y + 25);
  await page.mouse.down();
  await page.mouse.move(dragOrigin.x + 50, dragOrigin.y + 25, { steps: 4 });
  await page.waitForTimeout(350);
  assert.ok(await preview.isHidden());
  await key("Escape");
  await page.mouse.up();
  await tiles.first().dblclick();
  await tiles.getByText("Leaf").waitFor();
  await page.waitForTimeout(350);
  assert.ok(await preview.isHidden());
  await page.getByTitle("Up").click();
  await tiles.getByText("Parent").waitFor();
  await key("Escape");
  assert.ok(await preview.isHidden());
  await page.evaluate(() => {
    window.previewSetting.value = "off";
    window.previewSetting.dispatchEvent(new Event("change"));
  });
  await page.getByTitle("Recent visits").click();
  await page.waitForFunction(() => window.menuItems?.[0]?.label === "Book");
  await page.evaluate(() => window.menuItems.at(-1).click());
  assert.equal(await page.evaluate(() => window.plugin.prefs.recent.length), 0);
  await page
    .locator(".de-grid")
    .click({ button: "right", position: { x: 8, y: 8 } });
  await page.evaluate(() =>
    window.menuItems.find((i) => i.label.startsWith("Remember icon")).click(),
  );
  await page.getByTitle("+", { exact: true }).click();
  assert.deepEqual(
    await page.evaluate(() => [
      window.plugin.prefs.size,
      window.plugin.prefs.folders["1"].size,
    ]),
    [72, 80],
  );
  const mode = async (name) =>
    page
      .locator(".de-modes")
      .getByTitle(name, { exact: true })
      .click({ timeout: 15000 });
  const drag = async (el, dx) => {
    const at = await el.boundingBox();
    await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
    await page.mouse.down();
    await page.mouse.move(at.x + at.width / 2 + dx, at.y + at.height / 2, {
      steps: 5,
    });
    await page.mouse.up();
  };
  await tiles.first().click();
  await mode("Small icons");
  assert.equal(await selected.count(), 1);
  await mode("List");
  assert.ok(
    (await tiles.last().boundingBox()).y >
      (await tiles.first().boundingBox()).y,
  );
  await mode("Details view");
  const head = page.locator(".de-columns");
  assert.equal(await head.locator("button").count(), 4);
  await head.locator("button").nth(1).click();
  assert.equal(await tiles.first().getAttribute("aria-label"), "<b>plain</b>");
  assert.equal(await selected.getAttribute("aria-label"), "Parent");
  await head.click({ button: "right" });
  await page.evaluate(() =>
    window.menuItems.find((i) => i.label === "Word count").click(),
  );
  await tiles.first().getByText("42").waitFor();
  const column = head.locator("button").nth(1);
  const old = (await column.boundingBox()).width;
  await drag(head.locator(".de-divider").nth(1), 42);
  assert.ok((await column.boundingBox()).width > old + 35);
  await page.locator(".de-preview-toggle").click();
  assert.equal(await page.evaluate(() => window.plugin.prefs.preview), "off");
  const width = (await preview.boundingBox()).width;
  await drag(page.locator(".de-splitter"), -90);
  assert.ok((await preview.boundingBox()).width > width + 80);
  await page.locator(".de-splitter").dblclick();
  assert.equal((await preview.boundingBox()).width, width);
  await page.locator(".de-preview-toggle").click();
  await page.setViewportSize({ width: 530, height: 630 });
  assert.equal(
    await page
      .locator(".de-nav")
      .evaluate((n) => n.scrollWidth <= n.clientWidth),
    true,
  );
  assert.ok(
    await grid.evaluate((el) => {
      el.scrollLeft = 145;
      return el.scrollLeft > 0;
    }),
  );
  const row1 = await tiles.first().boundingBox(),
    row2 = await tiles.last().boundingBox(),
    box = await grid.boundingBox();
  const x = box.x + 110;
  await key("Escape");
  await page.mouse.move(x, row2.y + row2.height + 25);
  await page.mouse.down();
  await page.mouse.move(x + 35, row1.y + 12, { steps: 6 });
  await page.mouse.up();
  await count(2);
  await key("Escape");
  await page.mouse.move(x, row1.y + 14);
  await page.mouse.down();
  await page.mouse.move(x, row2.y + 2, { steps: 5 });
  assert.equal(await tiles.last().getAttribute("data-drop"), "before");
  await page.mouse.move(x, row2.y + row2.height - 3);
  assert.equal(await tiles.last().getAttribute("data-drop"), "after");
  await page.mouse.move(x, row2.y + row2.height / 2);
  assert.equal(await tiles.last().getAttribute("data-drop"), "inside");
  await key("Escape");
  await page.mouse.up();
  await grid.evaluate((el) => (el.scrollLeft = 0));
  await page.setViewportSize({ width: 1280, height: 720 });
  await head.click({ button: "right" });
  await page.evaluate(() => window.menuItems.at(-1).click());
  await page.locator(".de-layout").click();
  await page.waitForFunction(() =>
    window.menuItems.some((i) => i.label === "Sort by"),
  );
  await page.evaluate(() => window.menuItems.at(-1).submenu[0].click());
  await mode("Large icons");
  await key("Escape");
  await page.locator(".de-search").fill("pAre");
  assert.equal(await tiles.count(), 1);
  await tiles.first().click();
  await key("Control+a");
  await count(1);
  await key("Shift+Enter");
  assert.equal(await page.evaluate(() => window.standalone), "2");
  await key("Control+f");
  await key("Escape");
  await count(1);
  assert.equal(await tiles.count(), 2);
  await key("Control+l");
  await page.locator(".de-location").fill("/Book/Parent/Leaf");
  await key("Enter");
  await page.locator(".de-selected").filter({ hasText: "Leaf" }).waitFor();
  await page.locator(".de-path").getByText("Book", { exact: true }).click();
  await page.locator(".de-label").filter({ hasText: "Parent" }).waitFor();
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
  await page.getByTitle("+", { exact: true }).click();
  await page.evaluate(() => {
    window.tab.destroy.call({ element: document.querySelector("main") });
  });
  assert.equal(await page.evaluate(() => window.saved.size), 80);
  await page.evaluate(() => {
    window.plugin.prefs.foldQuick = false;
    window.plugin.prefs.pins = [
      { id: "3", book: false },
      { id: "2", book: false },
    ];
    window.launch();
  });
  await page.getByText("Leaf", { exact: true }).waitFor();
  await page.getByTitle("Home", { exact: true }).click();
  await page.locator(".de-grid").getByText("Book", { exact: true }).waitFor();
  const shortcut = pin.filter({ hasText: "Pinned leaf" });
  await shortcut.click();
  await page.waitForFunction(() => window.calls.at(-1)?.doc.id === "3");
  assert.equal(
    await page.evaluate(() => window.calls.at(-1).removeCurrentTab),
    false,
  );
  await page.locator(".de-grid").getByText("Book", { exact: true }).waitFor();
  await page.evaluate(() => (window.plugin.prefs.mode = "window"));
  await shortcut.press("Enter");
  await page.waitForFunction(() => window.standalone === "3");
  await page.evaluate(() => (window.plugin.prefs.mode = "tab"));
  await pin.filter({ hasText: "Parent" }).click();
  await tiles.getByText("Leaf").waitFor();
  await page.getByTitle("Up").click();
  await tiles.getByText("Parent").waitFor();
  await page.locator(".de-create button:last-child").click();
  await page.waitForFunction(() =>
    window.menuItems.some((x) => x.label === "New from template"),
  );
  await page.evaluate(() =>
    window.menuItems
      .find((x) => x.label === "New from template")
      .submenu.at(-1)
      .click(),
  );
  await page
    .locator(".de-template nav")
    .getByText("Work", { exact: true })
    .click();
  await page.locator(".de-template section button").dblclick();
  assert.equal(
    await page.locator(".de-template label input").inputValue(),
    "Weekly",
  );
  await key("Enter");
  await page.waitForFunction(
    () => window.writes.at(-1)[1].docCreateTemplatePath === "Work/Weekly.md",
  );
  await page.waitForFunction(() => window.calls.at(-1).doc.id === "5");
  await page.locator(".de-find button:last-child").click();
  await page.locator(".de-options").getByText("All notebooks").click();
  await page.locator(".de-options").getByText("Titles and content").click();
  await key("Escape");
  const search = page.locator(".de-search");
  await search.fill("test");
  await search.press("Enter");
  await page.locator(".de-parent").first().waitFor();
  assert.equal(await tiles.count(), 2);
  await tiles.first().click();
  await key("Delete");
  assert.equal(await page.locator(".de-create button:disabled").count(), 2);
  await search.fill("slow");
  await search.press("Enter");
  await page.waitForTimeout(80);
  await search.press("Escape");
  await page.waitForTimeout(550);
  assert.equal(await page.locator(".de-parent").count(), 0);
  await page.getByTitle("Home", { exact: true }).click();
  await page.locator(".de-grid").getByText("Book", { exact: true }).waitFor();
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
  await mode("Details view");
  assert.equal(await page.locator(".de-grid [data-col=name]").count(), 5000);
  await count(5000);
  assert.equal(await page.locator(".de-grid [data-col=words]").count(), 0);
  await key("Escape");
  await count(0);
});

test("opening successive standalone documents does not auto-launch Explorer in their windows", async (t) => {
  const browser = await chromium.launch({ channel: "chrome" });
  t.after(() => browser.close());
  const main = await browser.newPage();
  main.setDefaultTimeout(3000);
  await setup(main);
  const tiles = main.locator(".de-grid .de-tile");
  await tiles.first().dblclick();
  await main.evaluate(() => (window.plugin.prefs.mode = "window"));
  for (const id of ["3", "2"]) {
    if (id === "3") await tiles.last().dblclick();
    else {
      await tiles.first().hover();
      await tiles.first().locator("button").click();
    }
    assert.equal(await main.evaluate(() => window.standalone), id);
    const child = await browser.newPage();
    await setup(child, "desktop-window");
    assert.equal(await child.locator(".de-root").count(), 0);
    assert.equal(await main.locator(".de-root").count(), 1);
    assert.equal(await tiles.count(), 2);
    assert.equal(await main.evaluate(() => window.plugin.prefs.auto), true);
    await child.evaluate(() => window.launch());
    await child.locator(".de-grid .de-tile").first().waitFor({ timeout: 3000 });
    await child.close();
  }
});

test("1.5 navigation, grouping, hover, selection, history and shortcut overrides", async (t) => {
  const browser = await chromium.launch({ channel: "chrome" });
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(3200);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await setup(page);
  await page.evaluate(() => {
    const settings = window.settingsPanel;
    if (settings.querySelectorAll("nav button").length !== 6)
      throw Error("Missing settings page");
    settings.querySelectorAll("nav button")[2].click();
    const select = settings.querySelector('[aria-label="Item checkboxes"]');
    select.value = "always";
    select.dispatchEvent(new Event("change"));
    window.plugin.prefs.doubleUp = true;
  });
  const tile = page.locator(".de-grid .de-tile");
  await tile.first().dblclick();
  await page.mouse.move(0, 0);
  await tile.first().hover();
  await page.locator(".de-card").getByText("42", { exact: true }).waitFor();
  await page.locator(".de-crumb").last().click();
  assert.equal(await page.locator(".de-browse button").count(), 2);
  await page.locator(".de-browse button").last().click();
  assert.equal(await page.evaluate(() => window.calls.at(-1).doc.id), "3");
  await page.locator(".de-layout").click();
  await page.waitForFunction(() =>
    window.menuItems.some((x) => x.label === "Group by"),
  );
  await page.evaluate(() =>
    window.menuItems.find((x) => x.label === "Group by").submenu[3].click(),
  );
  const groups = page.locator(".de-group");
  assert.equal(await groups.count(), 2);
  await groups.first().click();
  await page.locator(".de-grid").focus();
  await page.keyboard.press("Control+a");
  assert.equal(await page.locator(".de-selected").count(), 1);
  await groups.first().click();
  await page.locator(".de-modes").getByTitle("Details view").click();
  await page.locator(".de-check-all").check();
  assert.equal(await page.locator(".de-selected").count(), 2);
  await page.locator(".de-check").first().uncheck();
  assert.equal(await page.locator(".de-selected").count(), 1);
  await page.locator(".de-check").first().check();
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async (value) => (window.copiedPaths = value) },
    });
    window.mock.openEmoji = () => {
      window.iconPicker = true;
    };
  });
  await page.keyboard.press("Control+Shift+c");
  assert.equal(
    await page.evaluate(() => window.copiedPaths),
    "/Book/Parent\n/Book/<b>plain<%2Fb>",
  );
  await page.keyboard.press("Alt+i");
  assert.ok(await page.evaluate(() => window.iconPicker));
  await page.keyboard.press("F2");
  const form = page.locator(".de-form[open]"),
    mode = form.locator("select");
  const apply = form.locator("footer button").last();
  for (const [key, pattern, replacement, expected] of [
    ["prefix", "New ", null, "New Parent"],
    ["suffix", "!", null, "Parent!"],
    ["replaceText", "Par", "T", "Tent"],
    ["removeText", "ent", null, "Par"],
    ["numbering", "4", "2", "04 - Parent"],
    ["regex", "^(.+)", "$1 notes", "Parent notes"],
  ]) {
    await mode.selectOption(key);
    await form.locator("input").first().fill(pattern);
    if (replacement) await form.locator("input").nth(1).fill(replacement);
    await form
      .locator("section")
      .getByText(expected, { exact: true })
      .waitFor();
  }
  await form.locator("input").nth(1).fill("same");
  await form.getByText("Duplicate or empty name").waitFor();
  assert.ok(await apply.isDisabled());
  await mode.selectOption("prefix");
  await form.locator("input").first().fill("New ");
  await apply.click();
  assert.equal(await page.evaluate(() => window.writes.length), 0);
  await apply.click();
  await form.getByText(/Succeeded 2/).waitFor();
  await page.keyboard.press("Escape");
  assert.equal(await page.evaluate(() => window.writes.length), 2);
  await page.locator(".de-grid").focus();
  await page.keyboard.press("Control+z");
  await form.waitFor();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Alt+ArrowUp");
  await tile.getByText("Book").waitFor();
  await page.keyboard.press("Alt+ArrowLeft");
  await tile.getByText("Parent").waitFor();
  await page.keyboard.press("Alt+ArrowRight");
  await tile.getByText("Book").waitFor();
  await page.locator(".de-recent-list").getByText("Pinned leaf").waitFor();
  await page.locator(".de-recent-list button").last().click();
  assert.equal(await page.evaluate(() => window.plugin.prefs.opened.length), 0);
  await page.getByTitle("Quick access", { exact: true }).click();
  await page.keyboard.press("Escape");
  await tile.first().dblclick();
  await page.getByTitle("Quick access", { exact: true }).click();
  await page.waitForFunction(
    () => window.menuItems[0]?.label === "Pin current folder",
  );
  await page.evaluate(() => window.menuItems[0].click());
  await page.getByTitle("Home", { exact: true }).click();
  const pin = page.locator(".de-pin");
  await pin.getByText("Book").click({ button: "right" });
  await page.evaluate(() =>
    window.menuItems.find((x) => x.label === "Rename shortcut").click(),
  );
  await form.locator("input").fill("Custom");
  await form.locator("input").press("Enter");
  await pin.getByText("Custom").waitFor();
  assert.equal(await tile.first().getAttribute("aria-label"), "Book");
  assert.deepEqual(errors, []);
});

test("mobile reading, search restoration, tablet, selection and back handling", async (t) => {
  const browser = await chromium.launch({ channel: "chrome" });
  t.after(() => browser.close());
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
  });
  page.setDefaultTimeout(3500);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await setup(page, "mobile");
  const tap = (label) =>
    page
      .locator('[aria-label="' + label + '"]')
      .first()
      .tap();
  const back = () => page.evaluate(() => window.mobileDialog.destroy());
  const tile = (id) =>
    page.locator('.dem-list [data-doc="' + id + '"] .dem-item').first();
  assert.equal(await page.locator(".dem").count(), 0);
  assert.equal(await page.evaluate(() => !!window.tab), false);
  await page.evaluate(() => window.launch());
  await tap("Quick access");
  await page.locator(".dem-sheet").waitFor();
  await back();
  await tap("Explorer settings");
  await tap("Floating return button");
  await tap("Show management actions");
  await tap("Cancel");
  await tap("Book");
  await tile("2").tap();
  await tile("4").waitFor();
  await back();
  await tile("2").waitFor();
  await page.locator(".dem-arrow").tap();
  assert.deepEqual(await page.evaluate(() => window.calls), ["2"]);
  await page.locator(".dem-return").tap();
  await tap("Search");
  await page.locator(".dem input").fill("test");
  await page.locator(".dem-hits mark").first().waitFor();
  assert.equal(await page.locator(".dem-hits .dem-item").count(), 2);
  await tile("3").tap();
  await page.locator(".dem-return").tap();
  await page.locator(".dem-focus").waitFor();
  assert.equal(await page.locator(".dem input").inputValue(), "test");
  await tap("Back");
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.waitForTimeout(120);
  await tile("3").tap();
  await page.locator(".dem > .de-preview article h3").waitFor();
  assert.equal(await page.locator(".de-preview article img").count(), 0);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator(".dem-preview .de-preview").waitFor();
  await back();
  await tile("2").dispatchEvent("contextmenu");
  await tap("Select");
  await tile("3").tap();
  await tap("More");
  await tap("Delete document");
  assert.match(await page.locator(".dem-sheet p").innerText(), /descendants/);
  assert.equal(await page.evaluate(() => window.writes.length), 0);
  await back();
  await back();
  await tile("3").dispatchEvent("contextmenu");
  await tap("Pin to quick access");
  await page.locator(".dem nav [aria-label=Home]").tap();
  await page.locator('.dem-pins [data-doc="3"] .dem-item').tap();
  await page.locator(".dem-return").waitFor();
  assert.deepEqual(await page.evaluate(() => window.calls), ["2", "3", "3"]);
  await page.evaluate(() => window.plugin.onunload());
  assert.equal(await page.locator(".dem-return").count(), 0);
  assert.deepEqual(errors, []);
});

test("both mobile sidebars launch Explorer and clean up after toolbar changes", async (t) => {
  const browser = await chromium.launch({ channel: "chrome" });
  t.after(() => browser.close());
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
  });
  page.setDefaultTimeout(2500);
  await setup(page, "browser-mobile");
  for (const side of ["#sidebar", "#sidebarRight"]) {
    const sidebar = page.locator(side);
    await sidebar.locator(".dem-sidebar").tap();
    assert.equal(
      await sidebar.locator("svg").getAttribute("data-closed"),
      "true",
    );
    assert.equal(await page.locator(".dem").count(), 1);
    await page.evaluate(() => window.mobileDialog.destroy());
    await sidebar
      .locator(".toolbar")
      .evaluate(
        (n) => (n.outerHTML = n.outerHTML.replace(/<button.*?<\/button>/, "")),
      );
    await sidebar.locator(".dem-sidebar").waitFor();
    await sidebar.locator(".dem-sidebar").evaluate((n) => n.remove());
    await sidebar.locator(".dem-sidebar").waitFor();
  }
  assert.equal(await page.locator(".dem-sidebar").count(), 2);
  await page.evaluate(() => window.plugin.onunload());
  assert.equal(await page.locator(".dem-sidebar").count(), 0);
});
