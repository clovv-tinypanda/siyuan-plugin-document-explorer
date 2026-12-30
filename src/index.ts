import { grouping, Grouping } from "./groups";
import { Locate } from "./locate";
import { Scope, scopes } from "./search";
import { Layout, modes, fields, defaults, normalize } from "./layout";
import { desktop } from "./opener";
import { getFrontend, Plugin, Setting, openTab, showMessage } from "siyuan";
import { Explorer } from "./view";

import { Mobile } from "./mobile";
const type = "explorer";
const file = "explorer.json";
const icon = "iconDocExplorer";
export default class DocumentExplorer extends Plugin {
  private locations = new Locate(this, (id) => this.locate(id));
  prefs = {
    ...normalize({}),
    titleButton: true,
    rememberSearch: false,
    scope: "here" as Scope,
    body: false,
    autoOpen: true,
    recentTemplates: [] as string[],
    columns: defaults.slice(),
    widths: {} as Record<string, number>,
    previewWidth: 34,
    mode: "tab",
    preview: "off",
    nativeMenu: true,
    recordHistory: true,
    showRecent: true,
    foldRecent: false,
    allEditors: false,
    hoverInfo: true,
    checkMode: "off",
    doubleUp: false,
    showTotal: true,
    confirmBatch: true,
    opened: [] as { id: string; time: number }[],
    recent: [] as { id: string; book: boolean }[],
    folders: {} as Record<string, Layout>,
    pins: [] as {
      id: string;
      book: boolean;
      alias?: string;
      customIcon?: string;
    }[],
    foldQuick: false,
    foldBooks: false,
    auto: false,
    status: true,

    book: "",
    doc: "",
    scroll: 0,
    selected: "",
  };
  private views = new Map<Element, Explorer>();
  private ready!: Promise<void>;
  private timer?: number;
  private writes = Promise.resolve();
  private stopped = false;
  private pending = false;

  private mobile?: Mobile;
  onload() {
    const mobile = ["mobile", "browser-mobile"].includes(getFrontend());
    const owner = this;
    this.ready = this.loadData(file)
      .then((data) => {
        if (data && typeof data === "object") {
          for (const key of Object.keys(
            this.prefs,
          ) as (keyof typeof this.prefs)[]) {
            if (typeof data[key] === typeof this.prefs[key])
              Object.assign(this.prefs, { [key]: data[key] });
          }
          this.prefs.recentTemplates = Array.isArray(data.recentTemplates)
            ? data.recentTemplates
                .filter((p: unknown) => typeof p === "string")
                .slice(0, 5)
            : [];
          if (
            !this.prefs.rememberSearch ||
            !scopes.includes(this.prefs.scope)
          ) {
            this.prefs.scope = "here";
            this.prefs.body = false;
          }
          this.prefs.pins = Array.isArray(data.pins)
            ? data.pins.filter(
                (p: any) =>
                  p && typeof p.id === "string" && typeof p.book === "boolean",
              )
            : [];
          for (const pin of this.prefs.pins) {
            if (typeof pin.alias !== "string") delete pin.alias;
            if (typeof pin.customIcon !== "string") delete pin.customIcon;
          }
          if (!["off", "onHover", "always"].includes(this.prefs.checkMode))
            this.prefs.checkMode = "off";
          this.prefs.opened =
            this.prefs.recordHistory && Array.isArray(data.opened)
              ? data.opened
                  .filter(
                    (x: any) =>
                      x && typeof x.id === "string" && Number.isFinite(x.time),
                  )
                  .slice(0, 100)
              : [];
          this.prefs.recent =
            this.prefs.recordHistory && Array.isArray(data.recent)
              ? data.recent
                  .filter(
                    (x: any) =>
                      x &&
                      typeof x.id === "string" &&
                      typeof x.book === "boolean",
                  )
                  .slice(0, 20)
              : [];
          if (!["off", "auto", "always"].includes(this.prefs.preview))
            this.prefs.preview = "off";
          Object.assign(this.prefs, normalize(this.prefs));
          this.prefs.folders = Object.fromEntries(
            Object.entries<any>(data.folders ?? {})
              .filter(
                ([id, f]) =>
                  /^[a-z0-9-]+$/i.test(id) && f && typeof f === "object",
              )
              .map(([id, f]) => [id, normalize(f)]),
          );
          this.prefs.columns = Array.isArray(data.columns)
            ? fields.filter((k) => k === "name" || data.columns.includes(k))
            : defaults.slice();
          this.prefs.widths = Object.fromEntries(
            Object.entries<number>(data.widths ?? {}).filter(
              ([k, n]) =>
                fields.some((f) => f === k) &&
                Number.isFinite(n) &&
                n >= 80 &&
                n <= 1000,
            ),
          );
          this.prefs.previewWidth = Math.max(
            10,
            Math.min(65, this.prefs.previewWidth),
          );
          if (this.prefs.mode !== "window") this.prefs.mode = "tab";
        }
        if (!mobile) this.settings();
      })
      .catch(() => {
        if (!mobile) this.settings();
        showMessage(this.i18n.error);
      });
    this.addIcons(
      '<symbol id="iconDocExplorer" viewBox="0 0 32 32"><path d="M2 2h12v12H2zM18 2h12v12H18zM2 18h12v12H2zM18 18h12v12H18z"/></symbol>',
    );
    if (mobile) {
      this.mobile = new Mobile(this);
      const callback = async () => {
        await this.ready;
        if (!this.stopped) this.mobile?.show();
      };
      this.addTopBar({
        icon,
        title: this.i18n.explorer,
        position: "left",
        callback,
      });
      this.addCommand({ langKey: "explorer", hotkey: "", callback });
      this.openSetting = async () => {
        await callback();
        this.mobile?.settings();
      };
      return;
    }
    this.addTab({
      type,
      init() {
        const el = this.element;
        const view = new Explorer(el, owner);
        owner.views.set(el, view);
        void owner.ready.then(() => {
          if (owner.views.get(el) === view)
            void view.start().then(() => owner.flushLocation(view));
        });
      },
      destroy() {
        owner.views.get(this.element)?.dispose();
        owner.views.delete(this.element);
      },
    });
    this.addTopBar({
      icon,
      title: this.i18n.explorer,
      position: "left",
      callback: () => this.launch(),
    });
    this.addCommand({
      langKey: "explorer",
      hotkey: "",
      callback: () => this.launch(),
    });
    this.addCommand({
      langKey: "locate",
      hotkey: "",
      editorCallback: (p) => this.locate(p.block.rootID ?? ""),
    });
    this.locations.listen(true);
    this.eventBus.on("click-editortitleicon", this.titleMenu);
    this.eventBus.on("open-menu-doctree", this.treeMenu);
    this.eventBus.on("ws-main", this.onChange);
    this.eventBus.on("switch-protyle", this.editorSeen);
    this.eventBus.on("loaded-protyle-static", this.editorSeen);
  }

  async onLayoutReady() {
    await this.ready;
    if (this.stopped) return;
    if (this.mobile) return this.mobile.start();
    this.locations.sync();
    // SiYuan runs layout hooks in each standalone document window too.
    if (
      !this.stopped &&
      this.prefs.auto &&
      getFrontend() !== "desktop-window" &&
      !this.views.size &&
      !this.getOpenedTab()[type]?.length
    )
      this.launch();
  }

  private editorSeen = (event: CustomEvent) => {
    const editor = event.detail?.protyle;
    const id = editor?.block?.rootID;
    if (
      !id ||
      !this.prefs.allEditors ||
      this.stopped ||
      editor.element?.closest?.(".block__popover,.b3-dialog,.render-node")
    )
      return;
    this.record(id, false, true);
  };
  refreshRecent() {
    this.views.forEach((v) => v.refreshRecent());
  }
  record(id: string, book: boolean, opened = false) {
    if (!this.prefs.recordHistory) return;
    if (opened && !book) {
      this.prefs.opened = [
        { id, time: Date.now() },
        ...this.prefs.opened.filter((x) => x.id !== id),
      ].slice(0, 100);
      this.refreshRecent();
    }
    this.prefs.recent = [
      { id, book },
      ...this.prefs.recent.filter((x) => x.id !== id),
    ].slice(0, 20);
    this.save();
  }
  private requested = "";
  private flushLocation(view: Explorer) {
    if (!this.requested || this.stopped || !view.started) return;
    const id = this.requested;
    this.requested = "";
    void view.reveal(id);
  }
  private async locate(id: string) {
    if (!id) return;
    this.requested = id;
    await this.launch();
    this.views.forEach((v) => this.flushLocation(v));
  }
  private titleMenu = (event: CustomEvent) => {
    const { menu, protyle } = event.detail;
    const id = protyle?.block?.rootID;
    if (id)
      menu.addItem({
        label: this.i18n.locate,
        icon,
        click: () => this.locate(id),
      });
  };
  private treeMenu = (event: CustomEvent) => {
    const { menu, items, type } = event.detail;
    if (type !== "doc" || !items?.[0]?.id) return;
    const id = items[0].id;
    for (const view of this.views.values())
      if (view.extendMenu(id, menu)) return;
    menu.addItem({
      label: this.i18n.locate,
      icon,
      click: () => this.locate(id),
    });
  };
  private async launch() {
    if (this.pending) return;
    this.pending = true;
    try {
      await openTab({
        app: this.app,
        custom: {
          id: this.name + type,
          icon,
          title: "Document Explorer",
          data: {},
        },
        removeCurrentTab: false,
        openNewTab: false,
      });
    } finally {
      this.pending = false;
    }
  }

  private onChange = (event: CustomEvent) => {
    if (
      /doc|notebook|rename|sort|move|icon|attr|syncfin/i.test(
        event.detail?.cmd ?? "",
      )
    )
      this.views.forEach((view) => view.schedule());
  };

  save(immediate = false) {
    clearTimeout(this.timer);
    const flush = () => {
      this.timer = undefined;
      const value = { ...this.prefs };
      this.writes = this.writes
        .then(async () => {
          await this.saveData(file, value);
        })
        .catch(() => {
          showMessage(this.i18n.saveError);
        });
    };
    if (immediate) flush();
    else this.timer = window.setTimeout(flush, 300);
  }

  private settings() {
    this.setting = new Setting({ width: "740px", height: "510px" });
    this.setting.addItem({
      title: "",
      direction: "column",
      createActionElement: () => {
        const t = this.i18n,
          p = this.prefs;
        const el = (tag: string, text = "") => {
          const e = document.createElement(tag);
          e.textContent = text;
          return e;
        };
        const root = el("div"),
          nav = el("nav"),
          panel = el("section");
        root.className = "de-settings";
        root.append(nav, panel);
        const row = (text: string, control: HTMLElement, desc = "") => {
          const r = el("div"),
            title = el("span", text);
          if (desc) title.append(el("small", desc));
          control.setAttribute("aria-label", text);
          r.append(title, control);
          panel.append(r);
        };
        const save = () => {
          this.views.forEach((v) => v.style());
          this.save(true);
        };
        function select(
          label: string,
          options: readonly string[],
          value: string,
          change: (v: string) => void,
          desc = "",
        ) {
          const input = document.createElement("select");
          input.className = "b3-select";
          for (const k of options)
            input.append(
              new Option(
                t[
                  (
                    {
                      tab: "newTab",
                      window: "newWindow",
                      auto: "autoPreview",
                    } as Record<string, string>
                  )[k] || k
                ],
                k,
              ),
            );
          input.value = value;
          input.onchange = () => {
            change(input.value);
            save();
          };
          row(label, input, desc);
        }
        const toggle = (
          k:
            | "titleButton"
            | "nativeMenu"
            | "recordHistory"
            | "auto"
            | "status"
            | "rememberSearch"
            | "autoOpen"
            | "showRecent"
            | "allEditors"
            | "hoverInfo"
            | "doubleUp"
            | "showTotal"
            | "confirmBatch",
        ) => {
          const input = document.createElement("input");
          input.type = "checkbox";
          input.className = "b3-switch";
          input.checked = p[k];
          input.onchange = () => {
            p[k] = input.checked;
            if (k === "titleButton") this.locations.sync();
            if (k === "recordHistory" && !input.checked) {
              p.recent = [];
              p.opened = [];
            }
            if (k === "recordHistory" || k === "showRecent")
              this.refreshRecent();
            if (k === "showTotal" || k === "hoverInfo")
              this.views.forEach((v) => v.redraw());
            if (k === "rememberSearch")
              this.views.forEach((v) => v.storeSearch());
            save();
          };
          row(t[k], input);
        };
        const range = (key: "size" | "previewWidth") => {
          const width = key === "previewWidth",
            input = document.createElement("input");
          Object.assign(input, {
            type: "range",
            min: width ? 10 : 32,
            max: width ? 65 : 128,
            step: width ? 1 : 8,
            value: p[key],
          });
          const box = el("div"),
            out = el("span");
          const sync = () =>
            (out.textContent = input.value + (width ? "%" : " px"));
          sync();
          input.oninput = () => {
            p[key] = Number(input.value);
            sync();
            save();
          };
          box.append(input, out);
          if (width) {
            const reset = el("button", t.resetWidth);
            reset.onclick = () => {
              input.value = "34";
              input.dispatchEvent(new Event("input"));
            };
            box.append(reset);
          }
          row(width ? t.width : t.size, box);
        };
        const pages = [
          () => {
            select(
              t.openMode,
              desktop() ? ["tab", "window"] : ["tab"],
              desktop() ? p.mode : "tab",
              (v) => (p.mode = v),
              desktop() ? "" : t.desktopOnly,
            );
            toggle("auto");
            toggle("nativeMenu");
            toggle("titleButton");
          },
          () => {
            toggle("recordHistory");
            toggle("showRecent");
            toggle("allEditors");
            const clear = el("button", t.clearDocs);
            clear.onclick = () => {
              p.opened = [];
              save();
              this.refreshRecent();
            };
            row(t.recentDocs, clear);
          },
          () => {
            select(t.defaultLayout, modes, p.layout, (v) => {
              p.layout = v as typeof p.layout;
              this.views.forEach((view) => view.redraw());
            });
            range("size");
            toggle("status");
            select(t.groupBy, grouping, p.groupBy, (v) => {
              p.groupBy = v as Grouping;
              this.views.forEach((view) => view.redraw());
            });
            select(
              t.checkMode,
              ["off", "onHover", "always"],
              p.checkMode,
              (v) => {
                p.checkMode = v;
                this.views.forEach((view) => view.redraw());
              },
            );
            toggle("showTotal");
          },
          () => {
            select(t.previewMode, ["off", "always", "auto"], p.preview, (v) => {
              p.preview = v;
              this.views.forEach((view) => view.applyPreviewSetting());
            });
            range("previewWidth");
            toggle("hoverInfo");
          },
          () => {
            toggle("rememberSearch");
            toggle("autoOpen");
            const clear = document.createElement("button");
            clear.textContent = t.clearTemplates;
            clear.disabled = !p.recentTemplates.length;
            clear.onclick = () => {
              p.recentTemplates = [];
              clear.disabled = true;
              save();
            };
            row(t.recentTemplates, clear, t.five);
          },
          () => {
            toggle("doubleUp");
            toggle("confirmBatch");
            panel.append(el("h3", t.shortcuts), el("small", t.shortcutHint));
            for (const [name, keys] of [
              [t.rename + " / " + t.batchRename, "F2"],
              [t.batchIcon, "Alt+I"],
              [t.copyPath, "Ctrl+Shift+C"],
              [t.undoRename, "Ctrl+Z"],
              [t.back + " / " + t.forward + " / " + t.up, "Alt+← / → / ↑"],
              [t.address, "Ctrl+L"],
              [t.search, "Ctrl+F"],
              [t.preview, "Alt+P"],
              [t.refresh, "F5"],
              [t.newDoc + " / " + t.newBook, "Ctrl+Shift+N"],
              [t.newTab, "Ctrl+Enter"],
              [t.newWindow, "Shift+Enter"],
              [t.all, "Ctrl+A"],
              [t.cut, "Ctrl+X"],
              [t.copyDoc, "Ctrl+C"],
              [t.paste, "Ctrl+V"],
              [t.delete, "Delete"],
            ])
              row(name, el("kbd", keys));
          },
        ];
        [
          t.general,
          t.homeTab,
          t.viewsTab,
          t.preview,
          t.searchTab,
          t.manageTab,
        ].forEach((label, i) => {
          const b = document.createElement("button");
          b.textContent = label;
          b.type = "button";
          b.onclick = () => {
            nav
              .querySelector("[aria-pressed=true]")
              ?.setAttribute("aria-pressed", "false");
            b.setAttribute("aria-pressed", "true");
            panel.replaceChildren(el("h3", label));
            pages[i]();
          };
          nav.append(b);
        });
        nav.querySelector("button")!.click();
        return root;
      },
    });
  }
  onunload() {
    this.stopped = true;
    if (this.mobile) {
      this.mobile.dispose();
      if (this.timer) this.save(true);
      return;
    }
    this.locations.listen(false);
    this.eventBus.off("click-editortitleicon", this.titleMenu);
    this.eventBus.off("open-menu-doctree", this.treeMenu);
    this.eventBus.off("ws-main", this.onChange);
    this.eventBus.off("switch-protyle", this.editorSeen);
    this.eventBus.off("loaded-protyle-static", this.editorSeen);
    this.views.forEach((view) => view.dispose());
    this.views.clear();
    if (this.timer) this.save(true);
  }
}
