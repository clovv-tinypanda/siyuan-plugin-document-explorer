import type DocumentExplorer from "./index";
import { Menu } from "siyuan";
import {
  Field,
  fields,
  defaults,
  widths,
  value,
  WordCounts,
  Layout,
  sorts,
} from "./layout";
import { Item } from "./data";

export function resize(
  handle: HTMLElement,
  move: (start: number, x: number) => void,
  save: () => void,
  reset: () => void,
) {
  let start: number | undefined;
  handle.onpointerdown = (e) => {
    if (e.button !== 0 || !e.isPrimary) return;
    e.stopPropagation();
    e.preventDefault();
    start = e.clientX;
    handle.setPointerCapture(e.pointerId);
    handle.classList.add("de-resizing");
  };
  handle.onpointermove = (e) => {
    if (
      start !== undefined &&
      handle.hasPointerCapture(e.pointerId) &&
      Math.abs(start - e.clientX) > 1
    )
      move(start, e.clientX);
  };
  handle.onlostpointercapture = () => {
    start = undefined;
    handle.classList.remove("de-resizing");
    save();
  };
  handle.onclick = (e) => e.stopPropagation();
  handle.ondblclick = (e) => {
    e.stopPropagation();
    reset();
    save();
  };
}
export class Table {
  private counts = new WordCounts();
  private sizes: Record<string, number> = {};
  constructor(
    private plugin: DocumentExplorer,
    private grid: HTMLElement,
    private repaint: () => void,
    private changeSort: (key: string) => void,
  ) {}
  label(key: string) {
    const t = this.plugin.i18n;
    return (
      {
        name: t.nameCol,
        mtime: t.updated,
        ctime: t.created,
        subFileCount: t.childCount,
        size: t.sizeCol,
        words: t.words,
        path: t.pathCol,
        id: t.idCol,
        original: t.original,
      } as Record<string, string>
    )[key];
  }
  private menu(e: MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    const p = this.plugin.prefs,
      menu = new Menu("de-fields");
    for (const k of fields)
      menu.addItem({
        label: this.label(k),
        checked: p.columns.includes(k),
        disabled: k === "name",
        click: () => {
          if (k === "name") return;
          p.columns = fields.filter((f) =>
            f === k ? !p.columns.includes(f) : p.columns.includes(f),
          );
          this.repaint();
        },
      });
    menu.addSeparator();
    menu.addItem({
      label: this.plugin.i18n.restoreFields,
      click: () => {
        p.columns = defaults.slice();
        p.widths = {};
        this.repaint();
      },
    });
    menu.open({ x: e.clientX, y: e.clientY });
  }
  private get columns() {
    const list = this.plugin.prefs.columns;
    return this.grid.classList.contains("de-results") && !list.includes("path")
      ? list.concat("path")
      : list;
  }
  private apply() {
    const p = this.plugin.prefs;
    this.grid.style.setProperty(
      "--de-cols",
      this.columns
        .map((k) =>
          k === "name" && !p.widths[k]
            ? "minmax(" + widths[k] + "px,1fr)"
            : (p.widths[k] ?? widths[k]) + "px",
        )
        .join(" "),
    );
  }
  private fit(key: Field) {
    const canvas = document.createElement("canvas").getContext("2d");
    if (!canvas) return;
    canvas.font = getComputedStyle(this.grid).font || "14px sans-serif";
    let width = canvas.measureText(this.label(key)).width + 50;
    this.grid
      .querySelectorAll<HTMLElement>('[data-col="' + key + '"]')
      .forEach((el) => {
        width = Math.max(
          width,
          canvas.measureText(el.textContent ?? "").width +
            (key === "name" ? 80 : 28),
        );
      });
    this.plugin.prefs.widths[key] = Math.min(
      1000,
      Math.ceil(Math.max(90, width)),
    );
    this.apply();
  }
  header(layout: Layout) {
    const p = this.plugin.prefs,
      head = document.createElement("div");
    head.className = "de-columns";
    head.oncontextmenu = (e) => this.menu(e);
    for (const k of this.columns) {
      const cell = document.createElement("div"),
        b = document.createElement("button"),
        handle = document.createElement("i");
      const sortable = sorts.some((s) => s === k);
      b.textContent =
        this.label(k) + (layout.sort === k ? (layout.desc ? " ↓" : " ↑") : "");
      b.onclick = () => {
        if (sortable) this.changeSort(k);
      };
      if (!sortable) b.style.cursor = "default";
      handle.className = "de-divider";
      handle.title = this.plugin.i18n.resizeColumn;
      handle.addEventListener(
        "pointerdown",
        () => (this.sizes[k] = cell.getBoundingClientRect().width),
        true,
      );
      resize(
        handle,
        (start, x) => {
          p.widths[k] = Math.max(90, Math.min(1000, this.sizes[k] + x - start));
          this.apply();
        },
        () => this.plugin.save(),
        () => this.fit(k),
      );
      cell.append(b, handle);
      head.append(cell);
    }
    this.apply();
    return head;
  }
  row(el: HTMLElement, item: Item, path: string, book: boolean) {
    const name = document.createElement("div");
    name.dataset.col = "name";
    name.append(...el.childNodes);
    el.append(name);
    for (const k of this.columns) {
      if (k === "name") continue;
      const cell = document.createElement("div");
      cell.dataset.col = k;
      if (k === "words" && !book) this.counts.watch(cell, item, this.grid);
      cell.textContent =
        (item.partialMetadata && k === "subFileCount") ||
        (book && ["words", "path", "size", "ctime", "mtime"].includes(k))
          ? "—"
          : value(item, k, path);
      if (k !== "words") cell.title = cell.textContent;
      el.append(cell);
    }
  }
  reset() {
    this.counts.reset();
  }
}
