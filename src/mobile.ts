import { Dialog, openMobileFileById, showMessage } from "siyuan";
import type Plugin from "./index";
import { element as el, action } from "./tools";
import { children, notebooks, Item, iconFor, read } from "./data";
import { Crumb, pathOf, resolveTrail, segment } from "./address";
import { glyph } from "./icons";
import { ordered, normalize, modes, sorts, value } from "./layout";
import { groups, grouping } from "./groups";
import { Preview } from "./preview";
import { lookup, highlight, scopes, Search } from "./search";
import { create, move, Target } from "./manage";
import { templates, fromTemplate } from "./templates";

type Icon = Parameters<typeof glyph>[0];
type Run = () => unknown;
type Page = {
  trail: Crumb[];
  scroll: number;
  anchor?: string;
  offset?: number;
  search?: Search;
  pages?: number;
  expanded?: boolean;
  limit?: number;
};
const page = (trail: Crumb[] = []): Page => ({ trail, scroll: 0 });
function button(label: string, run: Run, icon?: Icon, caption = false) {
  const b = action(!icon || caption ? label : "", run);
  b.setAttribute("aria-label", label);
  if (icon) b.prepend(glyph(icon));
  return b;
}
function logo() {
  const n = el("span", "", "dem-logo");
  for (let i = 0; i < 4; i++) n.append(el("i"));
  return n;
}
function target(trail: Crumb[]): Target {
  return {
    book: trail[0]?.id || "",
    parent: trail.length > 1 ? trail.at(-1)?.id : undefined,
  };
}
function row(...nodes: HTMLElement[]) {
  const r = el("div", "", "dem-row");
  r.append(...nodes);
  return r;
}
function picker(
  keys: readonly string[],
  current: string,
  t: Record<string, string>,
  change: (key: string) => void,
) {
  const select = el("select");
  for (const key of keys) select.add(new Option(t[key] || key, key));
  select.value = current;
  select.onchange = () => change(select.value);
  return select;
}
const defaults = {
  ...normalize({}),
  startup: "off",
  returnKey: "up",
  floating: false,
  adaptive: true,
  bottomBar: true,
  addButton: false,
  management: false,
  haptics: false,
  tap: "open",
  autoRead: true,
  book: "",
  doc: "",
  scroll: 0,
};
export class Mobile {
  private root = el("div", "", "dem");
  private main = el("div", "", "dem-main");
  private list = el("div", "", "dem-list");
  private head = el("div");
  private nav = el("nav");
  private dialog?: Dialog;
  private layer?: HTMLElement;
  private preview: Preview;
  private floating?: HTMLElement;
  private force = false;
  private busy = false;
  private seq = 0;
  private querySeq = 0;
  private stack: Page[] = [];
  private future: Page[] = [];
  private current = page();
  private items: Item[] = [];
  private anchors: HTMLElement[] = [];
  private selected = new Set<string>();
  private multi = false;
  private focusId = "";
  private wide = false;
  private resize?: ResizeObserver;
  private prefs = { ...defaults };
  private key =
    "document-explorer:mobile:" +
    ((window.siyuan as any)?.config?.system?.workspaceDir || "default");
  private t: Plugin["i18n"];
  private initialized = false;
  private get trail() {
    return this.current.trail;
  }
  constructor(private plugin: Plugin) {
    this.t = plugin.i18n;
    this.preview = new Preview(
      plugin,
      () => this.dismiss(),
      (x) => this.open(x),
    );
    this.preview.overrideMode = "always";
    try {
      const saved = JSON.parse(localStorage.getItem(this.key) || "{}");
      for (const k of Object.keys(defaults) as (keyof typeof defaults)[])
        if (typeof saved[k] === typeof defaults[k])
          Object.assign(this.prefs, { [k]: saved[k] });
      Object.assign(this.prefs, normalize(this.prefs));
    } catch {}
    this.main.append(this.head, this.list, this.nav);
    this.root.append(this.main);
    this.touch();
  }
  private persist() {
    try {
      localStorage.setItem(this.key, JSON.stringify(this.prefs));
    } catch {
      showMessage(this.t.saveError);
    }
  }
  private sidebarWatch?: MutationObserver;
  private shortcutsByPanel = new Map<HTMLElement, HTMLButtonElement>();

  // SiYuan rebuilds the tab strip when docks change. Keep our action outside
  // the strip so it never participates in native tab selection or ordering.
  private attachSidebars() {
    const sync = () => {
      this.sidebarWatch?.disconnect();
      for (const [panel, entry] of this.shortcutsByPanel) {
        if (!panel.isConnected || !panel.contains(entry)) {
          entry.remove();
          this.shortcutsByPanel.delete(panel);
        }
      }
      for (const id of ["sidebar", "sidebarRight"]) {
        const panel = document.getElementById(id);
        if (!panel) continue;
        this.sidebarWatch?.observe(panel, { childList: true });
        const bar = panel.querySelector(":scope > .toolbar");
        if (bar) this.sidebarWatch?.observe(bar, { childList: true });
        if (this.shortcutsByPanel.has(panel)) continue;
        const strip = panel.querySelector(
          ":scope > .toolbar > .toolbar__scroll",
        );
        if (!strip) continue;
        const entry = button(this.t.explorer, () => {
          const close = panel.querySelector(
            ":scope > .toolbar > svg.toolbar__icon:last-child",
          );
          const expected = id === "sidebar" ? "#iconRight" : "#iconLeft";
          const use = close?.querySelector("use");
          if (
            (use?.getAttribute("xlink:href") || use?.getAttribute("href")) ===
            expected
          )
            close?.dispatchEvent(
              new MouseEvent("click", { bubbles: true, cancelable: true }),
            );
          this.show();
        });
        entry.className = "toolbar__button dem-sidebar";
        entry.title = this.t.mobileTitle;
        entry.replaceChildren(logo());
        entry.addEventListener("click", (e) => e.stopPropagation());
        strip.after(entry);
        this.shortcutsByPanel.set(panel, entry);
      }
    };
    this.sidebarWatch = new MutationObserver(sync);
    sync();
  }
  start() {
    this.attachSidebars();
    if (!this.dialog && this.prefs.startup !== "off")
      this.show(this.prefs.startup === "home");
  }
  show(home = false) {
    if (this.dialog) return;
    this.floating?.remove();
    this.force = false;
    this.dialog = new Dialog({
      content: '<div class="dem-host"></div>',
      width: "100%",
      height: "100%",
      hideCloseIcon: true,
      disableAnimation: true,
      containerClassName: "dem-dialog",
      beforeClose: () => this.force || this.back(),
      destroyCallback: () => {
        this.remember();
        this.dismiss();
        this.seq++;
        this.querySeq++;
        this.resize?.disconnect();
        this.dialog = undefined;
        this.multi = false;
        this.selected.clear();
        window.visualViewport?.removeEventListener("resize", this.viewport);
        this.root.remove();
      },
    });
    this.dialog.element.querySelector(".dem-host")!.append(this.root);
    this.viewport();
    window.visualViewport?.addEventListener("resize", this.viewport);
    this.resize = new ResizeObserver(() => {
      const wide = this.root.clientWidth >= 760;
      if (this.wide !== wide) {
        const doc = this.previewItem;
        if (doc) this.dismiss();
        this.wide = wide;
        if (doc) this.inspect(doc);
      }
      this.restore();
    });
    this.wide = this.root.clientWidth >= 760;
    this.resize.observe(this.root);
    this.resize.observe(this.main);
    if (!this.initialized) {
      this.initialized = true;
      if (!home && this.prefs.book) {
        const token = ++this.seq;
        this.header();
        this.list.textContent = this.t.loading;
        void resolveTrail(this.prefs.book, this.prefs.doc)
          .then((trail) => {
            if (token === this.seq)
              this.visit({ trail, scroll: this.prefs.scroll }, false);
          })
          .catch(() => {
            if (token === this.seq) this.visit(page(), false);
          });
        return;
      }
    }
    this.load();
  }
  private viewport = () => {
    const v = window.visualViewport;
    const keyboard = v && v.scale === 1 && window.innerHeight - v.height > 100;
    this.root.style.height = keyboard ? v.height + "px" : "100%";
    this.root.classList.toggle("dem-keyboard", !!keyboard);
  };
  dispose() {
    this.sidebarWatch?.disconnect();
    this.shortcutsByPanel.forEach((entry) => entry.remove());
    this.shortcutsByPanel.clear();
    this.force = true;
    this.dialog?.destroy();
    this.floating?.remove();
    this.resize?.disconnect();
    this.seq++;
    this.querySeq++;
  }
  private back() {
    if (this.busy) return false;
    if (
      this.root.contains(document.activeElement) &&
      document.activeElement instanceof HTMLInputElement &&
      document.activeElement.type !== "checkbox"
    ) {
      document.activeElement.blur();
      return false;
    }
    if (this.layer || this.previewItem) {
      this.dismiss();
      return false;
    }
    if (this.multi) {
      this.selectMode(false);
      return false;
    }
    if (this.current.search) {
      this.endSearch();
      return false;
    }
    if (this.trail.length && this.prefs.returnKey === "up") {
      this.visit(page(this.trail.slice(0, -1)));
      return false;
    }
    return true;
  }
  private open(x: Item) {
    this.capture();
    this.focusId = x.id;
    this.force = true;
    this.dialog?.destroy();
    try {
      openMobileFileById(this.plugin.app, x.id);
      this.plugin.record(x.id, false, true);
      if (this.prefs.floating) {
        const b = button(this.t.explorer, () => this.show());
        b.className = "dem-return";
        b.replaceChildren(logo());
        document.body.append(b);
        this.floating = b;
      }
    } catch {
      showMessage(this.t.failed);
      this.show();
    }
  }
  private remember() {
    if (this.current.search) return;
    Object.assign(this.prefs, {
      book: target(this.trail).book,
      doc: target(this.trail).parent || "",
      scroll: this.current.scroll,
    });
    this.persist();
  }
  private capture() {
    if (!this.anchors.length) return;
    this.current.scroll = this.list.scrollTop;
    const top = this.list.getBoundingClientRect().top;
    // Tiles are ordered by row, so only measure log(n) nodes per scroll.
    let lo = 0,
      hi = this.anchors.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (this.anchors[mid].getBoundingClientRect().bottom <= top) lo = mid + 1;
      else hi = mid;
    }
    const a = this.anchors[lo];
    this.current.anchor = a?.dataset.doc;
    this.current.offset = a ? a.getBoundingClientRect().top - top : 0;
  }
  private restore() {
    const a = this.find(this.current.anchor);
    if (a)
      this.list.scrollTop +=
        a.getBoundingClientRect().top -
        this.list.getBoundingClientRect().top -
        (this.current.offset || 0);
    else this.list.scrollTop = this.current.scroll;
  }
  private find(id?: string) {
    return id
      ? this.list.querySelector<HTMLElement>(
          '[data-doc="' + CSS.escape(id) + '"]',
        )
      : null;
  }
  private visit(next: Page, history = true) {
    if (history) {
      this.stack.push(this.current);
      if (this.stack.length > 40) this.stack.shift();
      this.future = [];
    }
    this.current = next;
    this.load();
  }
  private history(prev: boolean) {
    const next = (prev ? this.stack : this.future).pop();
    if (!next) return;
    (prev ? this.future : this.stack).push(this.current);
    this.visit(next, false);
  }
  private async load() {
    const token = ++this.seq;
    this.querySeq++;
    this.dismiss();
    this.selected.clear();
    this.multi = false;
    this.items = [];
    this.anchors = [];
    this.header();
    this.list.textContent = this.t.loading;
    try {
      const trail = this.trail;
      const data = trail.length
        ? await children(trail[0].id, trail.at(-1)!.path)
        : await notebooks();
      if (token !== this.seq) return;
      this.items = data;
      this.remember();
      if (this.current.search) this.search();
      else if (trail.length) this.render();
      else await this.home(token);
    } catch {
      if (token === this.seq)
        this.list.replaceChildren(
          button(this.t.error, () => this.load(), "refresh", true),
        );
    }
  }
  private finish() {
    this.anchors = Array.from(
      this.list.querySelectorAll<HTMLElement>("[data-doc]"),
    );
    this.restore();
    const focus = this.find(this.focusId);
    this.focusId = "";
    if (focus) {
      focus.scrollIntoView({ block: "nearest" });
      focus.classList.add("dem-focus");
      setTimeout(() => focus.classList.remove("dem-focus"), 1500);
    }
  }
  private header() {
    const t = this.t,
      p = this.prefs;
    const title = el("strong", t.mobileTitle);
    const bar = row(
      logo(),
      title,
      button(t.search, () => this.beginSearch(), "search"),
      button(t.layout, () => this.layout(), p.layout),
      p.bottomBar
        ? button(t.settings, () => this.settings(), "settings")
        : button(t.more, () => this.more(), "more"),
      button(
        t.off,
        () => {
          this.force = true;
          this.dialog?.destroy();
        },
        "clear",
      ),
    );
    this.head.replaceChildren(bar);
    if (this.multi) {
      bar.replaceChildren(
        button(t.cancel, () => this.selectMode(false), "clear"),
        el("strong", t.selected + " " + this.selected.size),
        button(
          this.items.length > this.anchors.length ? t.selectLoaded : t.all,
          () => {
            this.selected = new Set(this.anchors.map((n) => n.dataset.doc!));
            this.render();
            this.header();
          },
        ),
        button(
          t.more,
          () => {
            const xs = this.items.filter((x) => this.selected.has(x.id));
            if (xs.length) this.menu(xs);
          },
          undefined,
        ),
      );
    } else if (this.current.search) {
      this.searchBar();
    } else if (this.trail.length) {
      const path = el("div", "", "dem-path");
      const entries = [{ name: t.home }, ...this.trail];
      const go = (i: number) => this.visit(page(this.trail.slice(0, i)));
      entries.forEach((c, i) => {
        if (entries.length > 4 && i > 0 && i < entries.length - 2) {
          if (i === 1)
            path.append(
              glyph("next"),
              button("…", () => {
                const s = this.sheet(t.addressLabel);
                entries.forEach((e, j) =>
                  s.append(button(e.name, () => go(j))),
                );
              }),
            );
          return;
        }
        if (i) {
          const arrow = button(
            t.browseLevel,
            () => this.browse(this.trail.slice(0, i - 1)),
            "next",
          );
          arrow.className = "dem-level";
          path.append(arrow);
        }
        path.append(button(c.name, () => go(i)));
      });
      this.head.append(path);
    }
    this.nav.replaceChildren();
    this.nav.hidden = !p.bottomBar || this.multi;
    const back = button(t.back, () => this.history(true), "back", true),
      forward = button(t.forward, () => this.history(false), "forward", true);
    back.disabled = !this.stack.length;
    forward.disabled = !this.future.length;
    const more = button(t.more, () => this.more(), "more", true);

    this.nav.append(
      back,
      forward,
      button(t.home, () => this.visit(page()), "home", true),
      button(t.quick, () => this.quick(), "star", true),
      more,
    );
    this.main.querySelectorAll(".dem-fab").forEach((n) => n.remove());
    const fab = (label: string, icon: Icon, run: Run) => {
      const b = button(label, run, icon);
      b.className = "dem-fab";
      this.main.append(b);
      return b;
    };
    if (!this.multi && !this.current.search && p.addButton)
      fab(t.newDoc, "plus", () => this.newMenu());
    const top = fab(t.top, "up", () =>
      this.list.scrollTo({ top: 0, behavior: "smooth" }),
    );
    top.classList.add("dem-top");
    top.hidden = true;
    this.list.onscroll = () => {
      top.hidden = this.list.scrollTop < this.list.clientHeight;
      if (!this.anchors.length) return;
      this.capture();
    };
  }
  private async browse(trail: Crumb[]) {
    const s = this.sheet(trail.at(-1)?.name || this.t.books);
    try {
      const data = trail.length
        ? await children(trail[0].id, trail.at(-1)!.path)
        : await notebooks();
      const list = el("div");
      const filter = (q: string) => {
        list.replaceChildren();
        for (const x of ordered(data, { ...normalize({}), first: true })) {
          if (!x.name.toLowerCase().includes(q.toLowerCase())) continue;
          const folder = !trail.length || x.subFileCount;
          const b = button(
            x.name,
            () => {
              if (x.encrypted && !x.unlocked) return showMessage(this.t.locked);
              if (folder)
                this.visit(
                  page([...trail, { ...x, path: trail.length ? x.path : "/" }]),
                );
              else {
                this.dismiss();
                this.readDoc({ ...x, folder: pathOf(trail) });
              }
            },
            folder ? "next" : "open",
            true,
          );
          list.append(b);
        }
        if (!list.childElementCount) list.textContent = this.t.empty;
      };
      if (data.length > 15) {
        const input = el("input");
        input.placeholder = this.t.search;
        input.oninput = () => filter(input.value);
        s.append(input);
      }
      filter("");
      s.append(list);
    } catch {
      s.append(this.t.error);
    }
  }
  private more() {
    const s = this.sheet(this.t.more),
      t = this.t;
    s.append(
      button(t.home, () => this.visit(page()), "home", true),
      button(t.refresh, () => this.load(), "refresh", true),
      button(t.layout, () => this.layout(), "large", true),
      button(t.quick, () => this.quick(), "star", true),
    );
    if (this.trail.length && !this.current.search) {
      s.append(
        button(t.multi, () => this.selectMode(true)),
        button(t.up, () => this.visit(page(this.trail.slice(0, -1)))),
      );
      if (this.trail.length > 1)
        s.append(button(t.open, () => this.open(this.trail.at(-1)! as Item)));
    }
    if (this.prefs.management || this.prefs.addButton)
      s.append(button(t.newOptions, () => this.newMenu(), "plus", true));
    s.append(button(t.settings, () => this.settings(), "settings", true));
  }
  private render() {
    this.list.replaceChildren();
    const p = this.prefs,
      t = this.t;
    const sorted = ordered(this.items, p);
    const sections =
      p.groupBy === "ungrouped"
        ? [{ label: "", list: sorted }]
        : groups(sorted, p.groupBy, t);
    const focusIndex = this.focusId
      ? sections.flatMap((s) => s.list).findIndex((x) => x.id === this.focusId)
      : -1;
    const limit = Math.max(120, this.current.limit || 0, focusIndex + 1);
    this.current.limit = limit;
    let rendered = 0;
    for (const section of sections) {
      if (rendered >= limit) break;
      if (section.label) this.list.append(el("h3", section.label));
      const grid = this.grid(p.layout);
      for (const x of section.list) {
        if (rendered >= limit) break;
        grid.append(this.tile(x, "doc"));
        rendered++;
      }
      this.list.append(grid);
    }
    if (rendered < sorted.length) {
      const next = button(
        t.moreHits + " · " + rendered + "/" + sorted.length,
        () => {
          this.current.limit = limit + 120;
          this.render();
          if (this.multi) this.header();
        },
      );
      this.list.append(next);
    }
    if (!sorted.length) this.list.textContent = t.empty;
    this.finish();
  }
  private grid(mode: string) {
    const grid = el("div", "", "dem-grid dem-" + mode);
    if (!this.prefs.adaptive && mode === "large")
      grid.style.setProperty("--de-size", this.prefs.size + "px");
    return grid;
  }
  private tile(
    x: Item,
    kind: "book" | "doc" | "pin" | "recent" | "hit",
    stamp?: number,
  ) {
    const t = this.t,
      p = this.plugin.prefs,
      pin = kind === "pin" ? p.pins.find((a) => a.id === x.id) : undefined;
    const book = kind === "book" || !!pin?.book;
    const box = el("div", "", "dem-tile");
    box.dataset.doc = x.id;
    const name = el("span", pin?.alias || x.name, "de-label");
    const b = button(name.textContent!, () => {
      if (this.multi) {
        if (this.selected.has(x.id)) this.selected.delete(x.id);
        else this.selected.add(x.id);
        box.classList.toggle("dem-selected", this.selected.has(x.id));
        this.header();
        return;
      }
      if (x.encrypted && !x.unlocked) return showMessage(t.locked);
      if (kind === "pin") return this.visitPin(x, book);
      if (book || (kind === "doc" && x.subFileCount))
        return this.visit(
          page([
            ...this.trail,
            { id: x.id, name: x.name, path: book ? "/" : x.path },
          ]),
        );
      this.readDoc(x);
    });
    b.className = "dem-item";
    b.replaceChildren(
      iconFor({ ...x, icon: pin?.customIcon || x.icon }, book),
      name,
    );
    if (
      kind === "doc" &&
      (this.prefs.layout === "table" || this.prefs.layout === "list")
    ) {
      b.append(
        el(
          "small",
          [
            x.subFileCount ? x.subFileCount + " " + t.children : "",
            value(x, "mtime", ""),
            this.prefs.layout === "table" ? value(x, "size", "") : "",
          ]
            .filter(Boolean)
            .join(" · "),
        ),
      );
    }
    if (stamp) b.append(el("small", new Date(stamp).toLocaleString()));
    if (x.keyword) {
      highlight(name, x.keyword);
      if (x.hits?.length) {
        const hit = el("span", x.hits[0], "dem-snippet");
        highlight(hit, x.keyword);
        b.append(hit);
      }
    }
    box.append(b);
    if (x.folder && kind !== "pin") {
      const path = button(x.folder, () => this.locate(x));
      path.className = "dem-location";
      box.append(path);
    }
    if (this.multi)
      box.classList.toggle("dem-selected", this.selected.has(x.id));
    else if (!book && x.subFileCount && kind === "doc") {
      const arrow = button(t.open, () => this.open(x), "open");
      arrow.className = "dem-arrow";
      box.append(arrow);
    }
    let start: PointerEvent | undefined,
      timer: number | undefined,
      held = false;
    const cancel = () => {
      clearTimeout(timer);
      start = undefined;
    };
    const menu = () => {
      if (held || this.multi || !box.isConnected) return;
      held = true;
      cancel();
      if (this.prefs.haptics) navigator.vibrate?.(12);
      this.menu([x], book, kind);
    };
    b.onpointerdown = (e) => {
      held = false;
      if (e.button !== 0) return;
      start = e;
      timer = window.setTimeout(menu, 490);
    };
    b.onpointermove = (e) => {
      if (
        start &&
        Math.hypot(e.clientX - start.clientX, e.clientY - start.clientY) > 10
      )
        cancel();
    };
    b.onpointerup = b.onpointercancel = cancel;
    b.oncontextmenu = (e) => {
      e.preventDefault();
      menu();
    };
    b.addEventListener(
      "click",
      (e) => {
        if (held) {
          e.stopImmediatePropagation();
          held = false;
        }
      },
      true,
    );
    return box;
  }
  private readDoc(x: Item) {
    if (this.wide || this.prefs.tap === "preview") this.inspect(x);
    else this.open(x);
  }
  private async locate(x: Item) {
    const token = this.seq;
    try {
      const trail = await resolveTrail("", x.id);
      if (token !== this.seq) return;
      this.focusId = x.id;
      this.visit(page(trail.slice(0, -1)));
    } catch {
      showMessage(this.t.missing);
    }
  }
  private async visitPin(x: Item, book: boolean) {
    const layer = this.layer;
    const token = this.seq;
    try {
      const trail = await resolveTrail(book ? x.id : "", book ? "" : x.id);
      const folder =
        book || (await children(trail[0].id, trail.at(-1)!.path)).length;
      if (token !== this.seq || layer !== this.layer) return;
      this.dismiss();
      if (folder) this.visit(page(trail));
      else this.readDoc({ ...x, folder: pathOf(trail.slice(0, -1)) });
    } catch {
      showMessage(this.t.missing);
    }
  }
  private async shortcuts(grid: HTMLElement, books: Item[], recent = false) {
    const p = this.plugin.prefs;
    const ids = recent
      ? p.opened
          .slice(0, this.current.expanded ? 100 : 5)
          .map((a) => ({ ...a, book: false }))
      : p.pins;
    for (let i = 0; i < ids.length && grid.isConnected; i += 6) {
      const tiles = await Promise.all(
        ids.slice(i, i + 6).map(async (a) => {
          try {
            if (a.book) {
              const book = books.find((b) => b.id === a.id);
              if (!book || (book.encrypted && !book.unlocked)) throw Error();
              return this.tile(book, "pin");
            }
            const info = await read("block/getBlockInfo", { id: a.id });
            const book = books.find(
              (b) => b.id === info.box && (!b.encrypted || b.unlocked),
            );
            if (!book) throw Error();
            let folder = "/" + book.name;
            if (recent) {
              const paths = await read("filetree/getDocPaths", {
                notebook: book.id,
                ids: [a.id],
              });
              const parts = paths.documents?.[0]?.segments?.slice(0, -1) || [];
              folder = pathOf([
                book,
                ...parts.map((s: { text: string }) => ({ name: s.text })),
              ]);
            }
            return this.tile(
              {
                id: a.id,
                name: info.rootTitle,
                icon: info.rootIcon,
                path: info.path,
                subFileCount: 0,
                folder: recent ? folder : undefined,
              },
              recent ? "recent" : "pin",
              p.opened.find((y) => y.id === a.id)?.time,
            );
          } catch {
            if (!recent)
              return button(this.t.unavailable + " · " + this.t.unpin, () =>
                this.unpin(a.id),
              );
          }
        }),
      );
      if (!grid.isConnected) return;
      for (const tile of tiles) if (tile) grid.append(tile);
    }
    if (!grid.childElementCount)
      grid.textContent = recent ? this.t.empty : this.t.mobileQuick;
  }
  private async home(token: number) {
    const t = this.t,
      p = this.plugin.prefs;
    const pins = this.grid("pins"),
      books = this.grid("pins"),
      recent = this.grid("recent");
    this.list.replaceChildren(
      el("h3", t.quick),
      pins,
      el("h3", t.books),
      books,
    );
    for (const b of this.items) books.append(this.tile(b, "book"));
    if (p.showRecent && p.recordHistory) {
      this.list.append(
        row(
          el("h3", t.recentDocs),
          button(this.current.expanded ? t.less : t.seeAll, () => {
            this.current.expanded = !this.current.expanded;
            this.load();
          }),
        ),
        recent,
      );
    }
    await Promise.all([
      this.shortcuts(pins, this.items),
      this.shortcuts(recent, this.items, true),
    ]);
    if (token === this.seq) this.finish();
  }
  private async quick() {
    const s = this.sheet(this.t.quick),
      grid = this.grid("pins");
    if (this.trail.length) {
      const x = this.trail.at(-1)!;
      const pinned = this.plugin.prefs.pins.some((a) => a.id === x.id);
      s.append(
        button(pinned ? this.t.unpin : this.t.pinHere, () =>
          pinned ? this.unpin(x.id) : this.pin([x], this.trail.length === 1),
        ),
      );
    }
    s.append(grid);
    try {
      await this.shortcuts(grid, await notebooks());
    } catch {
      grid.textContent = this.t.error;
    }
  }
  private beginSearch() {
    if (this.current.search) return;
    this.stack.push(this.current);
    this.future = [];
    if (this.stack.length > 40) this.stack.shift();
    this.current = {
      ...page(this.trail),
      search: { q: "", scope: "everywhere", body: true },
    };
    this.dismiss();
    this.header();
    this.search();
    this.head.querySelector("input")?.focus();
  }
  private endSearch() {
    if (this.stack.length) this.history(true);
    else this.visit(page(this.trail), false);
  }
  private searchBar() {
    const t = this.t,
      q = this.current.search!;
    const input = el("input");
    input.placeholder = t.search;
    input.value = q.q;
    input.type = "search";
    const change = () => {
      this.current.scroll = 0;
      this.current.anchor = undefined;
      this.current.pages = 1;
      this.search();
    };
    input.oninput = () => {
      q.q = input.value;
      change();
    };
    input.onkeydown = (e) => {
      if (e.key === "Enter") input.blur();
    };
    const scope = picker(
      this.trail.length ? scopes : ["everywhere"],
      q.scope,
      { ...t, here: t.currentScope },
      (k) => {
        q.scope = k as Search["scope"];
        change();
      },
    );
    this.head.replaceChildren(
      row(
        button(t.back, () => this.endSearch(), "back"),
        input,
        button(
          t.clear,
          () => {
            input.value = q.q = "";
            change();
            input.focus();
          },
          "clear",
        ),
      ),
      row(
        scope,
        picker(["titles", "full"], q.body ? "full" : "titles", t, (k) => {
          q.body = k === "full";
          change();
        }),
      ),
    );
  }
  private search() {
    const token = ++this.querySeq,
      alive = () => token === this.querySeq;
    const q = this.current.search!,
      t = this.t;
    this.anchors = [];
    this.dismiss();
    this.list.textContent = q.q.trim() ? t.loading : "";
    if (!q.q.trim()) return;
    const it = lookup(
      { ...q, q: q.q.trim() },
      this.trail,
      this.items,
      alive,
      this.current.pages || 1,
      30,
      1,
    );
    const next = async () => {
      if (!alive()) return;
      try {
        const res = await it.next();
        if (!alive() || res.done) return;
        const { items, more, page } = res.value;
        this.current.pages = page;

        const grid = this.grid("hits");
        this.list.replaceChildren(
          el("small", t.found + " " + items.length + " " + t.items),
          grid,
        );
        for (const x of items) grid.append(this.tile(x, "hit"));
        if (more) {
          const b = button(t.moreHits, () => {
            b.disabled = true;
            b.textContent = t.loading;
            void next();
          });
          this.list.append(b);
        }
        this.finish();
      } catch {
        if (alive())
          this.list.replaceChildren(button(t.error, () => this.search()));
      }
    };
    setTimeout(next, 220);
  }
  private previewItem?: Item;
  private dismiss() {
    this.layer?.remove();
    this.layer = undefined;
    this.main.inert = false;
    this.preview.reset();
    this.preview.panel.remove();
    if (this.previewItem)
      this.find(this.previewItem.id)?.classList.remove("dem-active");
    this.previewItem = undefined;
  }
  private sheet(title: string) {
    this.dismiss();
    const shade = el("div", "", "dem-shade"),
      s = el("div", "", "dem-sheet");
    this.layer = shade;
    this.main.inert = true;
    shade.onclick = (e) => {
      if (e.target === shade && !this.busy) this.dismiss();
    };
    if (title)
      s.append(
        row(
          el("strong", title),
          button(this.t.cancel, () => this.dismiss(), "clear"),
        ),
      );
    shade.append(s);
    this.root.append(shade);
    return s;
  }
  private inspect(x: Item, details = false) {
    this.dismiss();
    const panel = this.preview.panel;
    if (this.wide) this.root.append(panel);
    else {
      const s = this.sheet("");
      s.classList.add("dem-preview");
      let moved = false;
      const handle = button(this.t.expandPreview, () => {
        if (!moved) s.classList.toggle("dem-full");
      });
      handle.textContent = "";
      handle.className = "dem-handle";
      let start = 0;
      handle.onpointerdown = (e) => {
        moved = false;
        start = e.clientY;
        handle.setPointerCapture(e.pointerId);
      };
      handle.onpointerup = (e) => {
        const dy = e.clientY - start;
        if (dy > 50) this.dismiss();
        else if (dy < -35) {
          s.classList.add("dem-full");
          moved = true;
        }
      };
      s.append(handle, panel);
    }
    this.find(x.id)?.classList.add("dem-active");
    this.previewItem = x;
    this.preview.show(
      x,
      (x.folder || pathOf(this.trail)) + "/" + segment(x.name),
      false,
      details,
      0,
    );
  }
  private selectMode(on: boolean, x?: Item) {
    this.dismiss();
    this.multi = on;
    this.selected.clear();
    if (x) this.selected.add(x.id);
    this.header();
    this.render();
  }
  private pin(xs: { id: string }[], book = false) {
    const p = this.plugin.prefs;
    for (const { id } of xs)
      if (!p.pins.some((a) => a.id === id)) p.pins.push({ id, book });
    this.update();
  }
  private unpin(id: string) {
    const p = this.plugin.prefs;
    p.pins = p.pins.filter((x) => x.id !== id);
    this.update();
  }
  private update() {
    this.plugin.save(true);
    this.load();
  }
  private menu(xs: Item[], book = false, kind = "doc") {
    const x = xs[0],
      many = xs.length > 1,
      t = this.t,
      p = this.plugin.prefs;
    const s = this.sheet(many ? t.selected + " " + xs.length : x.name);
    const quick = el("div", "", "dem-tools");
    s.append(quick);
    const icons: Record<string, Icon> = {
      [t.open]: "open",
      [t.preview]: "panel",
      [t.multi]: "select",
      [t.pin]: "star",
      [t.unpin]: "star",
      [t.copyLink]: "link",
      [t.details]: "list",
      [t.locate]: "search",
      [t.child]: "plus",
      [t.icon]: "small",
      [t.rename]: "edit",
      [t.move]: "forward",
      [t.delete]: "trash",
      [t.copyDoc]: "copy",
      [t.copyPath]: "copy",
    };
    const add = (label: string, run: Run) => {
      const caption =
        label === t.pin
          ? t.pinShort
          : label === t.copyLink
            ? t.linkShort
            : label;
      const b = button(caption, run, icons[label], true);
      b.setAttribute("aria-label", label);
      if ([t.preview, t.multi, t.pin, t.unpin, t.copyLink].includes(label))
        quick.append(b);
      else s.append(b);
      return b;
    };
    const pinned = p.pins.find((a) => a.id === x.id);
    if (!book && !many) {
      add(t.open, () => this.open(x));
      add(t.preview, () => this.inspect(x));
      add(t.details, () => this.inspect(x, true));
      if (kind !== "doc") add(t.locate, () => this.locate(x));
    }
    if (kind === "doc" && !this.multi)
      add(t.multi, () => this.selectMode(true, x));
    if (!many && pinned) add(t.unpin, () => this.unpin(x.id));
    else add(t.pin, () => this.pin(xs, book));
    if (pinned && kind === "pin") {
      const i = p.pins.indexOf(pinned);
      const shift = (j: number) => {
        p.pins.splice(i, 1);
        p.pins.splice(j, 0, pinned);
        this.update();
      };
      if (i) add(t.moveUp, () => shift(i - 1));
      if (i < p.pins.length - 1) add(t.moveDown, () => shift(i + 1));
      add(t.alias, () =>
        this.input(
          t.alias,
          pinned.alias || x.name,
          (v) => {
            pinned.alias = v;
            this.update();
          },
          true,
        ),
      );
      add(t.aliasIcon, () =>
        this.input(
          t.emoji,
          pinned.customIcon || "",
          (v) => {
            pinned.customIcon = v;
            this.update();
          },
          true,
        ),
      );
    }
    if (kind === "recent")
      add(t.removeRecent, () => {
        p.opened = p.opened.filter((a) => a.id !== x.id);
        this.update();
      });
    if (!book) {
      add(t.copyLink, () =>
        this.copy(xs.map((a) => "siyuan://blocks/" + a.id)),
      );
      add(t.copyPath, () =>
        this.run(async () => {
          const paths = await Promise.all(
            xs.map(async (a) =>
              kind === "pin"
                ? pathOf(await resolveTrail("", a.id))
                : (a.folder || pathOf(this.trail)) + "/" + segment(a.name),
            ),
          );
          await this.clip(paths);
        }, false),
      );
    }
    if (
      !this.prefs.management ||
      !["doc", "book"].includes(kind) ||
      (x.encrypted && !x.unlocked)
    )
      return;
    if (!many) {
      add(t.rename, () =>
        this.input(t.rename, x.name, (v) =>
          this.run(() =>
            book
              ? read("notebook/renameNotebook", { notebook: x.id, name: v })
              : read("filetree/renameDocByID", { id: x.id, title: v }),
          ),
        ),
      );
      add(t.icon, () =>
        this.input(
          t.emoji,
          "",
          (v) => {
            const icon = Array.from(v)
              .map((c) => c.codePointAt(0)!.toString(16))
              .join("-");
            this.run(() =>
              book
                ? read("notebook/setNotebookIcon", { notebook: x.id, icon })
                : read("attr/setBlockAttrs", { id: x.id, attrs: { icon } }),
            );
          },
          true,
        ),
      );
      add(t.child, () =>
        this.newMenu([...this.trail, { ...x, path: book ? "/" : x.path }]),
      );
    }
    if (book) {
      add(t.closeBook, () =>
        this.confirm(t.closeBook, t.closeHint, () =>
          read("notebook/closeNotebook", { notebook: x.id }),
        ),
      );
      return;
    }
    const ids = xs.map((a) => a.id);
    add(t.move, () =>
      this.destination(
        [],
        (dest) => this.run(() => move(ids, target(dest))),
        ids,
      ),
    );
    add(t.copyDoc, () =>
      this.destination([], (dest) =>
        this.run(async () => {
          const copies: string[] = [];
          try {
            for (const id of ids) {
              this.progress(copies.length, ids.length);
              copies.push((await read("filetree/duplicateDoc", { id })).id);
            }
            await move(copies, target(dest));
          } catch {
            if (copies.length) showMessage(t.copyLeft);
            throw Error();
          }
        }),
      ),
    );
    add(t.delete, () =>
      this.confirm(
        t.delete,
        t.descendants +
          "\n" +
          xs.map((a) => a.name + " (" + (a.subFileCount || 0) + ")").join("\n"),
        async () => {
          const now = await children(this.trail[0].id, this.trail.at(-1)!.path);
          if (
            !xs.every((a) =>
              now.some(
                (n) =>
                  n.id === a.id &&
                  n.name === a.name &&
                  n.subFileCount === a.subFileCount,
              ),
            )
          ) {
            showMessage(t.changed);
            return;
          }
          for (const [i, id] of ids.entries()) {
            this.progress(i, ids.length);
            await read("filetree/removeDocByID", { id });
          }
        },
      ),
    ).className = "dem-danger";
  }
  private copy(lines: string[]) {
    this.run(() => this.clip(lines), false);
  }
  private async clip(lines: string[]) {
    const text = lines.join("\n");
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const area = el("textarea");
      area.value = text;
      this.root.append(area);
      try {
        area.select();
        if (!document.execCommand("copy")) throw Error("Clipboard unavailable");
      } finally {
        area.remove();
      }
    }
    showMessage(this.t.copied);
  }
  private progress(index: number, count: number) {
    const panel = this.layer?.querySelector(".dem-sheet");
    if (panel)
      panel.textContent = this.t.loading + " " + (index + 1) + " / " + count;
  }
  private async run(work: () => Promise<unknown>, reload = true) {
    if (this.busy) return;
    const s = this.sheet("");
    s.textContent = this.t.loading;
    this.busy = true;
    try {
      await work();
    } catch {
      showMessage(this.t.failed);
    } finally {
      this.busy = false;
      this.dismiss();
      if (reload && this.dialog) this.load();
    }
  }
  private confirm(title: string, text: string, work: () => Promise<unknown>) {
    const s = this.sheet(title);
    s.append(
      el("p", text),
      button(this.t.cancel, () => this.dismiss()),
    );
    const b = button(title, () => this.run(work));
    b.className = "dem-danger";
    s.append(b);
  }
  private input(
    title: string,
    v: string,
    submit: (v: string) => void,
    empty = false,
  ) {
    const s = this.sheet(title),
      input = el("input");
    input.value = v;
    input.placeholder = title;
    const save = () => {
      const name = input.value.trim();
      if (!empty && !name) return showMessage(this.t.invalid);
      if (
        title === this.t.emoji &&
        name &&
        !/\p{Extended_Pictographic}/u.test(name)
      )
        return showMessage(this.t.emoji);
      this.dismiss();
      submit(name);
    };
    s.append(input, button(this.t.saveAlias, save));
    input.onkeydown = (e) => {
      if (e.key === "Enter" && !e.isComposing) save();
    };
    input.focus();
    input.select();
  }
  private async destination(
    trail: Crumb[],
    choose: (d: Crumb[]) => void,
    skip: string[] = [],
  ) {
    const s = this.sheet(pathOf(trail));
    if (trail.length)
      s.append(
        button(
          this.t.up,
          () => this.destination(trail.slice(0, -1), choose, skip),
          "up",
          true,
        ),
        button(this.t.choose, () => choose(trail)),
      );
    try {
      const items = trail.length
        ? await children(trail[0].id, trail.at(-1)!.path)
        : await notebooks();
      for (const x of items)
        if (!skip.includes(x.id) && (!x.encrypted || x.unlocked))
          s.append(
            button(
              x.name,
              () =>
                this.destination(
                  [...trail, { ...x, path: trail.length ? x.path : "/" }],
                  choose,
                  skip,
                ),
              "next",
              true,
            ),
          );
    } catch {
      s.append(this.t.error);
    }
  }
  private newMenu(trail = this.trail) {
    const t = this.t,
      s = this.sheet(t.newOptions);
    const add = (template?: string) => {
      if (!trail.length) return this.destination([], (d) => this.newMenu(d));
      this.input(t.docName, "", (name) => {
        let id: string | undefined;
        void this.run(async () => {
          id = template
            ? await fromTemplate(this.plugin, target(trail), name, template)
            : await create(target(trail), name);
        }).then(() => {
          if (id && this.dialog && this.prefs.autoRead)
            this.open({ id, name } as Item);
        });
      });
    };
    s.append(
      button(t.destination + " · " + pathOf(trail), () =>
        this.destination([], (d) => this.newMenu(d)),
      ),
      button(t.newDoc, () => add()),
      button(t.template, async () => {
        if (!trail.length) return this.destination([], (d) => this.newMenu(d));
        const sheet = this.sheet(t.template);
        try {
          const files = await templates(this.plugin);
          if (!files.length) sheet.append(t.empty);
          for (const f of files) sheet.append(button(f, () => add(f)));
        } catch {
          sheet.append(t.error);
        }
      }),
      button(t.newBook, () =>
        this.input(t.newBook, "", (name) =>
          this.run(() => create({ book: "" }, name)),
        ),
      ),
    );
  }
  private layout() {
    const t = this.t,
      p = this.prefs,
      s = this.sheet(t.viewsTab);
    const refresh = () => {
      this.persist();
      this.header();
      if (!this.current.search && this.trail.length) this.render();
    };
    const options = (
      label: string,
      keys: readonly string[],
      key: "layout" | "sort" | "groupBy",
      labels = t,
    ) =>
      s.append(
        row(
          el("span", label),
          picker(keys, p[key], labels, (k) => {
            Object.assign(p, { [key]: k });
            refresh();
          }),
        ),
      );
    options(t.layout, modes, "layout");
    options(t.sort, sorts, "sort", {
      ...t,
      name: t.nameCol,
      mtime: t.updated,
      ctime: t.created,
      subFileCount: t.childCount,
      size: t.sizeCol,
    });
    options(t.groupBy, grouping, "groupBy");
    this.toggle(s, t.desc, "desc", refresh);
    this.toggle(s, t.first, "first", refresh);
  }
  private toggle(
    s: HTMLElement,
    label: string,
    k: keyof typeof defaults,
    change: Run = () => this.persist(),
  ) {
    const input = el("input");
    input.type = "checkbox";
    input.checked = !!this.prefs[k];
    input.setAttribute("aria-label", label);
    input.onchange = () => {
      Object.assign(this.prefs, { [k]: input.checked });
      change();
    };
    s.append(row(el("span", label), input));
  }
  settings() {
    const p = this.prefs,
      t = this.t,
      s = this.sheet(t.settings);
    s.classList.add("dem-settings");
    const options = (
      label: string,
      keys: string[],
      key: "startup" | "returnKey" | "tap",
    ) =>
      s.append(
        row(
          el("span", label),
          picker(keys, p[key], t, (k) => {
            p[key] = k;
            this.persist();
          }),
        ),
      );
    s.append(el("h3", t.homeTab));
    options(t.startup, ["off", "home", "lastFolder"], "startup");
    options(t.returnKey, ["up", "editor"], "returnKey");
    this.toggle(s, t.floating, "floating");
    s.append(el("h3", t.reading));
    options(t.tap, ["open", "preview"], "tap");
    s.append(
      row(
        el("span", t.size),
        picker(
          ["adaptive", "40", "56", "72", "88"],
          p.adaptive ? "adaptive" : String(p.size),
          t,
          (k) => {
            p.adaptive = k === "adaptive";
            if (!p.adaptive) p.size = Number(k);
            this.persist();
            if (this.trail.length && !this.current.search) this.render();
          },
        ),
      ),
    );
    for (const k of [
      "bottomBar",
      "addButton",
      "management",
      "autoRead",
      "haptics",
    ] as const)
      this.toggle(s, t[k], k, () => {
        this.persist();
        this.header();
      });
    s.append(row(el("span", t.about), el("small", "v2.0.0")));
  }
  private touch() {
    let start = 0,
      active = false;
    const hint = el("div", this.t.pull, "dem-pull");
    hint.hidden = true;
    this.main.append(hint);
    this.list.ontouchstart = (e) => {
      active = e.touches.length === 1 && this.list.scrollTop <= 0;
      start = e.touches[0].clientY;
    };
    this.list.ontouchmove = (e) => {
      hint.hidden =
        !active || e.touches.length !== 1 || e.touches[0].clientY - start < 85;
    };
    this.list.ontouchcancel = () => {
      hint.hidden = true;
    };
    this.list.ontouchend = () => {
      if (!hint.hidden) {
        hint.hidden = true;
        this.load();
      }
    };
  }
}
