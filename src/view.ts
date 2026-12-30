import { Batch } from "./batch";
import { browse, Hover } from "./tools";
import { groups, grouping } from "./groups";
import { Recent } from "./recent";
import { lookup, highlight, Search, Scope, scopes } from "./search";
import { templates, picker, fromTemplate } from "./templates";
import { segment } from "./address";
import { normalize, modes, sorts, ordered, Mode } from "./layout";
import { Table, resize } from "./table";
import { Preview } from "./preview";
import { openDocTreeMenu } from "siyuan";
import { address, pathOf, byId, Place } from "./address";
import { desktop, openDocument } from "./opener";
import { glyph } from "./icons";
import { Quick } from "./quick";
import { gesture, Drop } from "./gesture";
import { create, move, chooseTarget, Target } from "./manage";
import { Menu, openEmoji, confirm, showMessage } from "siyuan";
import type DocumentExplorer from "./index";
import { children, iconFor, Item, notebooks, read } from "./data";

type Crumb = { id: string; name: string; path: string };
type Location = {
  search?: Search & { pages?: number; ids: string[]; scroll: number };
  trail: Crumb[];
  scroll: number;
  selected: string;
};
const place = (trail: Crumb[] = []): Location => ({
  trail,
  scroll: 0,
  selected: "",
});
function node<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls = "",
  text = "",
) {
  const el = document.createElement(tag);
  el.className = cls;
  el.textContent = text;
  return el;
}
function button(text: string, title: string, action: () => void) {
  const el = node("button", "", text);
  el.title = title;
  el.setAttribute("aria-label", title);
  el.onclick = action;
  return el;
}
function tool(
  name: Parameters<typeof glyph>[0],
  label: string,
  action: () => void,
) {
  const b = button("", label, action);
  b.append(glyph(name));
  return b;
}
export class Explorer {
  private root = node("div", "de-root");
  private grid = node("div", "de-grid");
  private nav = node("div", "de-nav");
  private count = node("span");
  private foot = node("div", "de-foot");
  private range = node("input");
  private current = place();
  private past: Location[] = [];
  private future: Location[] = [];
  private sequence = 0;
  private timer?: number;
  private active = false;
  private t: DocumentExplorer["i18n"];
  constructor(
    private host: Element,
    private plugin: DocumentExplorer,
  ) {
    this.batch = new Batch(plugin, (run) => this.change(run));
    this.t = plugin.i18n;
    this.scope = plugin.prefs.scope;
    this.body = plugin.prefs.body;
    this.table = new Table(
      plugin,
      this.grid,
      () => this.redraw(),
      (k) => this.changeSort(k, true),
    );
    this.preview = new Preview(plugin, () => this.togglePreview("off"));
    this.history = new Quick(
      plugin,
      (p) => this.visit(p),
      () => {},
    );
    this.quick = new Quick(
      plugin,
      (pin, fromHome) => this.visit(pin, fromHome),
      () => this.refreshPins(),
      (id) => this.reveal(id),
      (id) => openDocument(this.plugin, id),
    );
  }

  private batch: Batch;
  private hover = new Hover();
  private recentList = new Recent();
  private recentRoot = node("div", "de-recent");
  private folds = new Map<string, Set<string>>();
  private labels: string[] = [];
  private get folded() {
    const id =
      (this.current.trail.at(-1)?.id || "") + ":" + this.viewPrefs.groupBy;
    if (!this.folds.has(id)) this.folds.set(id, new Set());
    return this.folds.get(id)!;
  }
  refreshRecent() {
    if (this.active && !this.target.book && !this.results && !this.busy)
      this.sections();
  }
  private groupOptions() {
    const t = this.t;
    return {
      label: t.groupBy,
      disabled: !this.target.book || !!this.results,
      submenu: [
        ...grouping.map((key) => ({
          label: t[key],
          checked: this.viewPrefs.groupBy === key,
          click: () => {
            this.viewPrefs.groupBy = key;
            this.redraw();
          },
        })),
        ...[true, false].map((collapse) => ({
          label: collapse ? t.foldAll : t.expandAll,
          disabled: !this.labels.length,
          click: () => {
            this.folded.clear();
            if (collapse)
              for (const label of this.labels) this.folded.add(label);
            this.redraw();
          },
        })),
      ],
    };
  }
  private async dropdown(anchor: HTMLElement, trail: Crumb[], current: string) {
    const seq = this.sequence;
    try {
      const items = trail.length
        ? await this.directory(trail)
        : await notebooks();
      if (!this.active || seq !== this.sequence || !anchor.isConnected) return;
      browse(
        anchor,
        items
          .slice()
          .sort((a, b) => Number(!!b.subFileCount) - Number(!!a.subFileCount)),
        !trail.length,
        current,
        this.plugin,
        (x) => {
          if (x.encrypted && !x.unlocked) return showMessage(this.t.locked);
          if (trail.length && !x.subFileCount) {
            void openDocument(this.plugin, x.id);
            return;
          }
          void this.go(
            place([
              ...trail,
              { id: x.id, name: x.name, path: trail.length ? x.path : "/" },
            ]),
          );
        },
      );
    } catch {
      showMessage(this.t.error);
    }
  }
  private directories = new Map<
    string,
    { stamp: number; items: Promise<Item[]> }
  >();
  private directory(trail: Crumb[], fresh = false) {
    const book = trail[0].id,
      path = trail.at(-1)!.path,
      key = book + path;
    const hit = this.directories.get(key);
    if (!fresh && hit && Date.now() - hit.stamp < 5000) return hit.items;
    const items = children(book, path);
    if (this.directories.size >= 8)
      this.directories.delete(this.directories.keys().next().value!);
    this.directories.set(key, { stamp: Date.now(), items });
    items.catch(() => {
      if (this.directories.get(key)?.items === items)
        this.directories.delete(key);
    });
    return items;
  }
  private check(item?: Item) {
    const box = node("input", item ? "de-check" : "de-check-all");
    box.type = "checkbox";
    box.setAttribute("aria-label", item?.name || this.t.all);
    box.ondblclick = (e) => e.stopPropagation();
    box.onclick = (e) => {
      e.stopPropagation();
      if (this.busy) return;
      const ids = new Set(this.ids);
      if (!item) this.paint(box.checked ? this.items.map((x) => x.id) : []);
      else {
        if (box.checked) ids.add(item.id);
        else ids.delete(item.id);
        this.paint([...ids], undefined, "preserve");
      }
    };
    return box;
  }
  private history: Quick;
  private preview: Preview;
  private native?: { item: Item; event: MouseEvent };
  started = false;
  private get viewPrefs() {
    return (
      this.plugin.prefs.folders[this.current.trail.at(-1)?.id ?? ""] ??
      this.plugin.prefs
    );
  }
  applyPreviewSetting() {
    this.preview.overrideMode = undefined;
    this.refreshPreview();
  }
  private togglePreview(
    mode: "always" | "off" = this.preview.panel.hidden ? "always" : "off",
  ) {
    this.preview.overrideMode = mode;
    this.refreshPreview();
  }
  private previewTimer?: number;
  private cancelAutoPreview() {
    clearTimeout(this.previewTimer);
    this.previewTimer = undefined;
  }
  refreshPreview(details?: boolean, delay = 160) {
    this.cancelAutoPreview();
    const item =
      (this.results || this.target.book) && this.ids.size === 1
        ? this.selected
        : undefined;
    this.preview.show(
      item,
      item
        ? item.folder
          ? item.folder + "/" + segment(item.name)
          : pathOf([...this.current.trail, item])
        : "",
      this.ids.size > 1,
      details,
      delay,
    );
    this.root.classList.toggle("de-split", !this.preview.panel.hidden);
    this.nav
      .querySelector(".de-preview-toggle")
      ?.setAttribute("aria-pressed", String(!this.preview.panel.hidden));
  }
  private inspect(details: boolean) {
    this.preview.overrideMode =
      this.plugin.prefs.preview === "auto" ? undefined : "always";
    this.refreshPreview(details);
  }
  async reveal(id: string) {
    const seq = this.sequence;
    try {
      const info = await read("block/getBlockInfo", { id });
      const trail = await this.resolve(info.box, info.rootID || id);
      if (this.active && seq === this.sequence)
        await this.locate({
          trail: trail.slice(0, -1),
          selected: trail.at(-1)!.id,
          scroll: 0,
        });
    } catch {
      showMessage(this.t.unavailable);
    }
  }
  extendMenu(id: string, menu: Pick<Menu, "addItem">) {
    if (this.native?.item.id !== id) return false;
    const { item, event } = this.native;
    const run = (action: () => void) => () =>
      void window.setTimeout(() => {
        if (this.active && this.items.includes(item)) action();
      }, 0);
    menu.addItem({
      label: this.t.manage,
      icon: "iconDocExplorer",
      submenu: [
        {
          label: this.quick.has(id) ? this.t.unpin : this.t.pin,
          click: run(() => this.quick.toggle({ id, book: false })),
        },
        {
          label: this.t.copyPath,
          click: run(() => this.copy(pathOf([...this.current.trail, item]))),
        },
        { label: this.t.preview, click: run(() => this.inspect(false)) },
        { label: this.t.details, click: run(() => this.inspect(true)) },
        {
          label: this.t.moreActions,
          click: run(() => this.menu(event, item, true)),
        },
      ],
    });
    return true;
  }
  private items: Item[] = [];
  private ids = new Set<string>();
  private anchor = "";
  private clip?: { items: Item[]; copy: boolean; ids: Set<string> };
  private cancelGesture?: () => void;
  private editor?: HTMLInputElement;
  private writing = false;
  private picker?: HTMLDialogElement;
  private get target(): Target {
    const { trail } = this.current;
    return {
      book: trail[0]?.id ?? "",
      parent: trail.length > 1 ? trail.at(-1)?.id : undefined,
    };
  }
  private get selected() {
    return this.items.find((x) => x.id === this.current.selected);
  }
  private get busy() {
    return (
      this.cancelGesture ||
      this.writing ||
      this.editor ||
      this.root.hasAttribute("aria-busy")
    );
  }
  private element(item: Item) {
    return this.grid.children[this.items.indexOf(item)] as HTMLElement;
  }
  private async change(action: () => Promise<string | void>) {
    if (!this.active || this.busy) return;
    this.writing = true;
    clearTimeout(this.timer);
    try {
      const selected = await action();
      if (!this.active) return;
      if (selected) {
        this.current.selected = selected;
        this.ids = new Set([selected]);
      }
    } catch (error) {
      showMessage(
        error instanceof Error && error.message === "Cycle"
          ? this.t.cycle
          : this.t.failed,
      );
    } finally {
      this.directories.clear();
      this.hover.clear();
      this.writing = false;
      if (this.active) {
        await this.go(this.current, "refresh");
        if (this.active) {
          this.grid.focus({ preventScroll: true });
          this.grid
            .querySelector(".de-selected")
            ?.scrollIntoView({ block: "nearest" });
        }
      }
    }
  }
  private edit(item?: Item) {
    if (this.busy || !this.active || this.results) return;
    clearTimeout(this.timer);
    const target = this.target;
    const book = !target.book;
    if (!item && this.query) {
      this.search.value = "";
      this.filter();
    }
    if (book && this.grid.hidden) {
      this.plugin.prefs.foldBooks = false;
      this.sections();
    }
    const tile = item ? this.element(item) : node("div", "de-tile de-selected");
    if (!tile) return;
    const label = tile.querySelector(".de-label") as HTMLElement;
    if (!item) {
      tile.append(node("span", "de-icon", book ? "📚" : "📄"));
      if (this.viewPrefs.layout === "table") {
        const cell = node("div");
        cell.dataset.col = "name";
        cell.append(...tile.childNodes);
        tile.append(cell);
      }
      this.grid.prepend(tile);
    } else label.hidden = true;
    const input = node("input", "de-input");
    this.editor = input;
    input.value = item?.name ?? (book ? this.t.newBook : this.t.newDoc);
    input.setAttribute("aria-label", item ? this.t.rename : input.value);
    const finish = (commit: boolean) => {
      if (this.editor !== input) return;
      const name = input.value.trim();
      if (commit && !name) {
        showMessage(this.t.invalid);
        input.focus();
        return;
      }
      this.editor = undefined;
      input.remove();
      if (!item) tile.remove();
      else label.hidden = false;
      this.grid.focus({ preventScroll: true });
      if (!commit || name === item?.name) return;
      void this.change(async () => {
        if (!item) return create(target, name);
        if (book)
          await read("notebook/renameNotebook", { notebook: item.id, name });
        else await read("filetree/renameDocByID", { id: item.id, title: name });
        return item.id;
      });
    };
    input.onblur = () => finish(false);
    input.onkeydown = (e) => {
      e.stopPropagation();
      if (e.isComposing) return;
      if (e.key === "Enter" || e.key === "Escape") {
        e.preventDefault();
        finish(e.key === "Enter");
      }
    };
    input.ondblclick = (e) => e.stopPropagation();
    (tile.querySelector('[data-col="name"]') ?? tile).append(input);
    tile.scrollIntoView({ block: "nearest" });
    input.focus();
    input.select();
  }
  private get group() {
    return this.items.filter((x) => this.ids.has(x.id));
  }
  private paint(
    ids: string[],
    anchor = ids.at(-1) ?? "",
    intent: "select" | "click" | "preserve" = "select",
  ) {
    this.quickGrid.querySelector(".de-marked")?.classList.remove("de-marked");
    this.ids = new Set(ids);
    this.anchor = anchor;
    this.current.selected = ids.at(-1) ?? "";
    this.items.forEach((item, i) => {
      const el = this.grid.children[i];
      const on = this.ids.has(item.id);
      if (this.plugin.prefs.checkMode !== "off") {
        const check = el.querySelector<HTMLInputElement>(".de-check");
        if (check) check.checked = on;
      }
      if (el.getAttribute("aria-pressed") === String(on)) return;
      el.classList.toggle("de-selected", on);
      el.setAttribute("aria-pressed", String(on));
    });
    this.cancelAutoPreview();
    // A manual dismissal in automatic mode lasts until the next document click.
    if (intent === "click" && this.plugin.prefs.preview === "auto")
      this.preview.overrideMode = undefined;
    const canOpen =
      this.plugin.prefs.preview === "auto" &&
      this.preview.panel.hidden &&
      (this.results || this.target.book) &&
      ids.length === 1;
    // Selection for a menu or gesture must not move the tile under the pointer.
    if (canOpen && intent === "click") {
      this.previewTimer = window.setTimeout(
        () => this.refreshPreview(undefined, 0),
        250,
      );
    } else if (!canOpen || intent !== "preserve") this.refreshPreview();
    const master = this.grid.querySelector<HTMLInputElement>(".de-check-all");
    if (master) {
      master.checked = ids.length === this.items.length && !!ids.length;
      master.indeterminate = !!ids.length && ids.length < this.items.length;
    }
    this.count.textContent =
      (this.query && !this.results
        ? this.t.found + " " + this.items.length + " / " + this.all.length
        : String(this.items.length)) +
      " " +
      (this.target.book || this.results ? this.t.items : this.t.bookCount) +
      (ids.length ? "  ·  " + this.t.selected + " " + ids.length : "");
    if (ids.length && this.plugin.prefs.showTotal && this.target.book) {
      const selected = this.group;
      if (selected.length && selected.every((x) => x.size != null)) {
        const bytes = selected.reduce((sum, x) => sum + x.size!, 0);
        this.count.textContent +=
          " · " +
          this.t.totalSize +
          " " +
          (bytes < 1024
            ? bytes + " B"
            : bytes < 1048576
              ? (bytes / 1024).toFixed(1) + " KB"
              : (bytes / 1048576).toFixed(2) + " MB");
      }
    }
    this.count.title = this.count.textContent;
    this.remember();
  }
  private pick(item: Item, e: MouseEvent | KeyboardEvent) {
    if (this.busy) return;
    const additive = e.ctrlKey || e.metaKey;
    if (this.results) return this.paint([item.id], item.id, "click");
    if (!this.target.book) return this.paint([item.id]);
    const start = this.items.findIndex((x) => x.id === this.anchor);
    if (e.shiftKey && start >= 0) {
      const end = this.items.indexOf(item);
      const range = this.items.slice(
        Math.min(start, end),
        Math.max(start, end) + 1,
      );
      this.paint(
        [
          ...new Set([
            ...(additive ? this.ids : []),
            ...range.map((x) => x.id),
          ]),
        ],
        this.anchor,
      );
    } else if (additive) {
      const next = new Set(this.ids);
      if (!next.delete(item.id)) next.add(item.id);
      this.paint([...next], item.id);
    } else
      this.paint(
        [item.id],
        item.id,
        e instanceof MouseEvent ? "click" : "select",
      );
  }
  private cut(items: Item[] = [], copy = false) {
    this.clip = items.length
      ? { items, copy, ids: new Set(items.map((x) => x.id)) }
      : undefined;
    this.grid
      .querySelectorAll(".de-cut")
      .forEach((x) => x.classList.remove("de-cut"));
    if (items.length) {
      if (!copy)
        this.items.forEach((x, i) => {
          if (this.clip?.ids.has(x.id))
            this.grid.children[i].classList.add("de-cut");
        });
      showMessage(copy ? this.t.copyHint : this.t.cutHint);
    }
  }
  private transfer(items: Item[], dest: Target, copy = false) {
    if (!dest.book || !items.length) return;
    void this.change(async () => {
      const ids = items.map((x) => x.id);
      if (copy) {
        ids.length = 0;
        for (const item of items) {
          try {
            ids.push((await read("filetree/duplicateDoc", { id: item.id })).id);
          } catch {
            showMessage(this.t.partial + " " + ids.length + "/" + items.length);
            return;
          }
        }
      }
      try {
        await move(ids, dest);
      } catch (error) {
        if (copy) {
          showMessage(this.t.copyLeft);
          return;
        }
        throw error;
      }
      if (!copy && ids.some((x) => this.clip?.ids.has(x))) this.cut();
      if (dest.book === this.target.book && dest.parent === this.target.parent)
        this.ids = new Set(ids);
    });
  }
  private drop(items: Item[], target: Drop) {
    const { level, item, mode } = target;
    const { book } = this.target;
    if (level !== undefined) {
      this.transfer(items, {
        book,
        parent: level ? this.current.trail[level].id : undefined,
      });
    } else if (item && mode === "inside")
      this.transfer(items, { book, parent: item.id });
    else if (item) {
      if (this.viewPrefs.groupBy !== "ungrouped")
        return showMessage(this.t.groupHint);
      if (this.query) return showMessage(this.t.filterSort);
      if (this.viewPrefs.sort !== "original" || this.viewPrefs.first)
        return showMessage(this.t.sortHint);
      void this.change(async () => {
        const params = {
          sourceIDs: items.map((x) => x.id),
          targetID: item.id,
          position: mode,
          respectSort: true,
        };
        const preview = await read("filetree/reorderDocs", {
          ...params,
          preview: true,
        });
        if (preview?.conflict) {
          showMessage(this.t.sortHint);
          return;
        }
        if (preview?.changed) {
          const result = await read("filetree/reorderDocs", params);
          if (result?.conflict) showMessage(this.t.sortHint);
        }
      });
    }
  }
  private remove(items: Item[], book: boolean) {
    if (!items.length) return;
    const origin = this.target;
    const escaped = items
      .map((item) => "「" + node("div", "", item.name).innerHTML + "」")
      .join("、");
    const title = book
      ? this.t.closeBook
      : this.t.delete + " (" + items.length + ")";
    const message = book
      ? this.t.closeHint
      : items.length === 1
        ? this.t.deleteHint + items[0].subFileCount
        : this.t.descendants;
    confirm(
      title,
      '<div style="max-height:35vh;overflow:auto">' +
        escaped +
        "</div><br>" +
        message,
      () => {
        void this.change(async () => {
          if (book) {
            await read("notebook/closeNotebook", { notebook: items[0].id });
            return;
          }
          // Recheck the confirmation snapshot before deleting anything in a changed folder.
          const path = origin.parent
            ? (await read("block/getBlockInfo", { id: origin.parent })).path
            : "/";
          const latest = new Map(
            (await children(origin.book, path)).map((x) => [x.id, x]),
          );
          if (
            !this.active ||
            items.some((item) => {
              const now = latest.get(item.id);
              return (
                !now ||
                now.name !== item.name ||
                now.path !== item.path ||
                now.subFileCount !== item.subFileCount
              );
            })
          ) {
            showMessage(this.t.changed);
            return;
          }
          let count = 0;
          for (const item of items) {
            if (!this.active) return;
            try {
              await read("filetree/removeDocByID", { id: item.id });
              if (this.clip?.ids.has(item.id)) this.cut();
              count++;
            } catch {
              showMessage(this.t.partial + " " + count + "/" + items.length);
              return;
            }
          }
        });
      },
    );
  }
  private get canUndoRename() {
    const undo = this.batch.undo;
    return (
      !!undo &&
      !this.results &&
      undo.book === this.target.book &&
      undo.path === this.current.trail.at(-1)?.path
    );
  }
  private keys(e: KeyboardEvent) {
    if (
      !this.busy &&
      !e.isComposing &&
      e.altKey &&
      !e.ctrlKey &&
      !e.metaKey &&
      e.key.toLowerCase() === "p"
    ) {
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) this.togglePreview();
      return;
    }
    if ((e.target as Element).closest(".de-preview")) return;
    if (this.busy || e.isComposing || e.target === this.range) return;
    if (
      (e.target instanceof HTMLInputElement &&
        !e.target.matches(".de-check,.de-check-all")) ||
      (e.target as Element).closest(
        ".de-pins,.de-heading,.de-recent,.de-browse,.de-options,textarea,select,[contenteditable=true]",
      )
    )
      return;
    const item = this.selected;
    const ctrl = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    if (e.altKey) {
      if (ctrl || e.shiftKey) return;
      const trail = this.current.trail;
      if (
        key === "i" &&
        !this.results &&
        this.target.book &&
        this.ids.size > 1
      ) {
        if (!e.repeat) {
          const rect = (
            this.grid.querySelector(".de-selected") || this.grid
          ).getBoundingClientRect();
          this.batch.icons(this.group, this.target.book, trail.at(-1)!.path, {
            x: Math.max(0, rect.left),
            y: Math.max(0, rect.top),
          });
        }
      } else if (key === "arrowleft" && this.past.length)
        void this.go(this.past.at(-1)!, "back");
      else if (key === "arrowright" && this.future.length)
        void this.go(this.future.at(-1)!, "forward");
      else if (key === "arrowup" && trail.length)
        void this.go(place(trail.slice(0, -1)));
      else return;
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (e.repeat && ["delete", "v", "x", "c", "f2", "z"].includes(key)) {
      e.preventDefault();
      return;
    }
    if (ctrl && e.shiftKey && key === "c") {
      const paths = this.group.map((x) =>
        x.folder
          ? x.folder + "/" + segment(x.name)
          : pathOf([...this.current.trail, x]),
      );
      void this.copy(
        paths.length ? paths.join("\n") : pathOf(this.current.trail),
      );
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (
      this.results &&
      (["delete", "f2"].includes(key) ||
        (ctrl && ["x", "c", "v", "a", "n"].includes(key)))
    ) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (ctrl && key === "l") this.editPath();
    else if (ctrl && key === "f") {
      this.search.focus();
      this.search.select();
    } else if (
      key === "enter" &&
      (ctrl || e.shiftKey) &&
      item &&
      (this.target.book || this.results)
    )
      openDocument(this.plugin, item.id, ctrl ? "tab" : "window");
    else if (ctrl && key === "a" && this.target.book)
      this.paint(this.items.map((x) => x.id));
    else if (ctrl && key === "c" && item && this.target.book)
      this.cut(this.group, true);
    else if (ctrl && e.shiftKey && key === "n") this.edit();
    else if (ctrl && !e.shiftKey && key === "z" && this.canUndoRename)
      this.batch.revert();
    else if (
      key === "f2" &&
      !ctrl &&
      !e.shiftKey &&
      this.ids.size > 1 &&
      this.target.book
    )
      this.batch.rename(
        this.group,
        this.all,
        this.target.book,
        this.current.trail.at(-1)!.path,
      );
    else if (key === "f2" && item && this.ids.size === 1) this.edit(item);
    else if (key === "delete" && item && this.target.book)
      this.remove(this.group, false);
    else if (ctrl && key === "x" && item && this.target.book)
      this.cut(this.group);
    else if (ctrl && key === "v" && this.clip && this.target.book)
      this.transfer(this.clip.items, this.target, this.clip.copy);
    else if (key === "escape") {
      this.cut();
      this.paint([]);
    } else if (key === "f5") void this.go(this.current, "refresh");
    else return;
    e.preventDefault();
    e.stopPropagation();
  }
  private async menu(e: MouseEvent, item?: Item, custom = false) {
    if (this.editor) {
      e.stopPropagation();
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    if (this.busy) return;
    const t = this.t,
      target = this.target,
      book = !target.book;
    this.cancelAutoPreview();
    if (item && !this.ids.has(item.id))
      this.paint([item.id], item.id, "preserve");
    if (this.results) {
      if (!item) return;
      const menu = new Menu("de-result");
      const add = (label: string, fn: () => unknown) =>
        menu.addItem({
          label,
          click: () => {
            if (this.items.includes(item)) fn();
          },
        });
      add(t.newTab, () => openDocument(this.plugin, item.id, "tab"));
      if (desktop())
        add(t.newWindow, () => openDocument(this.plugin, item.id, "window"));
      add(t.parentFolder, () => this.reveal(item.id));
      add(this.quick.has(item.id) ? t.unpin : t.pin, () =>
        this.quick.toggle({ id: item.id, book: false }),
      );
      add(t.copyPath, () => this.copy(item.folder + "/" + segment(item.name)));
      add(t.preview, () => this.inspect(false));
      add(t.details, () => this.inspect(true));
      menu.open({ x: e.clientX, y: e.clientY });
      return;
    }
    if (
      item &&
      !book &&
      !custom &&
      this.plugin.prefs.nativeMenu &&
      typeof openDocTreeMenu === "function"
    ) {
      if (this.ids.size === 1) {
        const pending = (this.native = { item, event: e });
        try {
          const shown = await openDocTreeMenu({
            position: { x: e.clientX, y: e.clientY },
            items: [{ notebookId: target.book, id: item.id }],
          });
          // A false result may also mean SiYuan already dismissed/replaced the menu.
          if (!shown && this.native === pending && this.active)
            showMessage(this.t.menuUnavailable);
          return;
        } catch {
          if (
            !this.active ||
            !this.items.includes(item) ||
            this.native !== pending
          )
            return;
        } finally {
          if (this.native === pending) this.native = undefined;
        }
      }
    }
    const menu = new Menu("document-explorer");
    const position = { x: e.clientX, y: e.clientY };
    const add = (
      label: string,
      run: () => unknown,
      accelerator = "",
      warning = false,
    ) => {
      menu.addItem({
        label,
        accelerator,
        warning,
        click: () => {
          window.setTimeout(() => {
            if (this.active) run();
          }, 0);
        },
      });
    };
    const clipped = this.clip;
    if (!item) {
      add(
        t.copyPath,
        () => this.copy(pathOf(this.current.trail)),
        "Ctrl+Shift+C",
      );
      if (!book)
        add(
          t.all,
          () => {
            this.grid.focus();
            this.paint(this.items.map((x) => x.id));
          },
          "Ctrl+A",
        );
      add(book ? t.newBook : t.newDoc, () => this.edit(), "Ctrl+Shift+N");
      if (!book) menu.addItem(this.templateMenu());
      if (clipped && !book)
        add(
          t.paste,
          () => this.transfer(clipped.items, target, clipped.copy),
          "Ctrl+V",
        );
      menu.addSeparator();
      menu.addItem({
        label: t.layout,
        submenu: this.viewOptions(),
      });
      menu.addItem({
        label: t.view,
        disabled: this.viewPrefs.layout !== "large",
        submenu: [32, 48, 72, 96, 128].map((size) => ({
          label: size + " px",
          checked: this.viewPrefs.size === size,
          click: () => this.zoom(size),
        })),
      });
      menu.addItem({
        label: t.sort,
        submenu: this.orderOptions(),
      });
      if (!book) menu.addItem(this.groupOptions());
      if (this.canUndoRename)
        add(t.undoRename, () => this.batch.revert(), "Ctrl+Z");
      const folder = this.current.trail.at(-1)?.id;
      if (folder)
        menu.addItem({
          label: t.localView,
          checked: !!this.plugin.prefs.folders[folder],
          click: () => {
            const prefs = this.plugin.prefs;
            if (prefs.folders[folder]) delete prefs.folders[folder];
            else prefs.folders[folder] = normalize(prefs);
            this.plugin.save(true);
            this.style();
            void this.go(this.current, "refresh");
          },
        });
      add(t.refresh, () => this.go(this.current, "refresh"), "F5");
      add(t.settings, () => this.plugin.openSetting());
    } else {
      const group = this.group;
      const multi = group.length > 1;
      if (multi && !book) {
        const path = this.current.trail.at(-1)!.path;
        const here = this.current;
        const valid = () =>
          here === this.current && !this.results && !this.busy;
        add(
          t.batchRename,
          () =>
            valid() && this.batch.rename(group, this.all, target.book, path),
          "F2",
        );
        add(
          t.batchIcon,
          () => valid() && this.batch.icons(group, target.book, path, position),
          "Alt+I",
        );
        add(
          t.resetIcon,
          () =>
            valid() &&
            this.batch.icons(group, target.book, path, position, true),
        );
        menu.addSeparator();
      }
      add(
        t.copyPath,
        () =>
          this.copy(
            group.map((x) => pathOf([...this.current.trail, x])).join("\n"),
          ),
        "Ctrl+Shift+C",
      );
      const into = book
        ? { book: item.id }
        : { book: target.book, parent: item.id };
      const enter = () =>
        this.go(
          place([
            ...this.current.trail,
            { id: item.id, name: item.name, path: book ? "/" : item.path },
          ]),
        );
      const setIcon = (icon: string) =>
        this.change(async () => {
          if (book)
            await read("notebook/setNotebookIcon", { notebook: item.id, icon });
          else
            await read("attr/setBlockAttrs", { id: item.id, attrs: { icon } });
        });
      if (item.encrypted && !item.unlocked) return showMessage(t.locked);
      if (!multi) {
        if (book || item.subFileCount) add(t.enter, enter);
        if (!book) {
          add(t.preview, () => this.inspect(false));
          add(t.details, () => this.inspect(true));
          add(
            t.newTab,
            () => openDocument(this.plugin, item.id, "tab"),
            "Ctrl+Enter",
          );
          menu.addItem({
            label: t.newWindow,
            disabled: !desktop(),
            accelerator: "Shift+Enter",
            click: () => {
              if (desktop()) openDocument(this.plugin, item.id, "window");
            },
          });
        }
        add(this.quick.has(item.id) ? t.unpin : t.pin, () =>
          this.quick.toggle({ id: item.id, book }),
        );
        add(book ? t.newDoc : t.child, async () => {
          await enter();
          if (this.current.trail.at(-1)?.id === item.id) this.edit();
        });
        menu.addSeparator();
        add(t.rename, () => this.edit(item), "F2");
        add(t.icon, () =>
          openEmoji({
            position,
            targetID: book ? undefined : item.id,
            selectedCB: (icon) => setIcon(icon),
          }),
        );
        if (item.icon) add(t.resetIcon, () => setIcon(""));
      }
      if (!book) {
        menu.addSeparator();
        add(t.cut, () => this.cut(group), "Ctrl+X");
        add(t.copyDoc, () => this.cut(group, true), "Ctrl+C");
        add(t.move, () => {
          this.picker = chooseTarget(group, t, (dest) =>
            this.transfer(group, dest),
          );
        });
        const copy = (text: string) =>
          navigator.clipboard.writeText(text).then(
            () => showMessage(t.copied),
            () => showMessage(t.failed),
          );
        add(t.copyMarkdown, () =>
          copy(
            group
              .map(
                (x) =>
                  "[" +
                  x.name.replaceAll("]", "\\]") +
                  "](siyuan://blocks/" +
                  x.id +
                  ")",
              )
              .join("\n"),
          ),
        );
        add(t.copyLink, () =>
          copy(group.map((x) => "siyuan://blocks/" + x.id).join("\n")),
        );
        add(t.copyID, () => copy(group.map((x) => x.id).join("\n")));
      }
      if (!multi && clipped && !clipped.items.some((x) => x.id === item.id))
        add(t.pasteInto, () =>
          this.transfer(clipped.items, into, clipped.copy),
        );
      menu.addSeparator();
      add(
        book
          ? t.closeBook
          : t.delete + (multi ? " (" + group.length + ")" : ""),
        () => this.remove(group, book),
        book ? "" : "Delete",
        true,
      );
    }
    menu.open(position);
  }

  async start() {
    try {
      await this.initialize();
    } finally {
      this.started = this.active;
    }
  }
  private async initialize() {
    this.active = true;
    this.home.onscroll = () => {
      if (!this.target.book && !this.results) {
        this.current.scroll = this.home.scrollTop;
        this.remember();
      }
    };
    this.clock = window.setInterval(() => {
      const now = new Date().toDateString();
      if (now !== this.day) {
        this.day = now;
        this.root
          .querySelectorAll<HTMLImageElement>("img[data-dynamic]")
          .forEach(
            (img) => (img.src = img.dataset.dynamic + "&_de=" + Date.now()),
          );
      }
    }, 60000);
    this.host.replaceChildren(this.root);
    this.root.append(this.nav, this.grid, this.preview.panel, this.foot);
    this.addSplitter();
    this.grid.tabIndex = 0;
    this.root.addEventListener(
      "keydown",
      (e) => {
        if (e.altKey && e.key.toLowerCase() === "p") this.keys(e);
      },
      true,
    );
    this.root.onkeydown = (e) => this.keys(e);
    this.grid.ondblclick = (e) => {
      if (
        e.target === this.grid &&
        this.plugin.prefs.doubleUp &&
        this.target.book &&
        !this.query &&
        !this.busy
      )
        void this.go(place(this.current.trail.slice(0, -1)));
    };
    this.root.addEventListener("pointerdown", () => this.hover.hide(), true);
    this.root.addEventListener("contextmenu", () => this.hover.hide(), true);
    this.grid.ondragstart = (e) => e.preventDefault();
    this.grid.onpointerdown = (e) => {
      this.cancelAutoPreview();
      if (
        e.button !== 0 ||
        !e.isPrimary ||
        e.pointerType === "touch" ||
        this.results ||
        this.busy ||
        !this.target.book ||
        (e.target as Element).closest("input,button,.de-columns") ||
        e.clientY >=
          this.grid.getBoundingClientRect().top + this.grid.clientHeight ||
        e.clientX >=
          this.grid.getBoundingClientRect().left + this.grid.clientWidth
      )
        return;
      clearTimeout(this.timer);
      this.cancelGesture = gesture(
        e,
        this.grid,
        this.items,
        this.ids,
        (ids) => this.paint(ids, undefined, "preserve"),
        (items, target) => this.drop(items, target),
        () => {
          this.cancelGesture = undefined;
        },
      );
    };
    this.grid.oncontextmenu = (e) => this.menu(e);
    this.grid.onclick = (e) => {
      if (e.target === this.grid) this.paint([]);
    };
    this.grid.onscroll = () => {
      this.hover.hide();
      if (!this.target.book && !this.results) return;
      this.current.scroll = this.grid.scrollTop;
      this.remember();
    };
    Object.assign(this.range, {
      type: "range",
      min: 32,
      max: 128,
      step: 8,
      title: this.t.size,
    });
    this.range.oninput = () => this.zoom(Number(this.range.value));
    for (const mode of modes)
      this.buttons.append(
        tool(mode, this.t[mode], () => this.changeLayout(mode)),
      );
    this.foot.append(
      this.count,
      this.buttons,
      button("−", "−", () => this.zoom(this.viewPrefs.size - 8)),
      this.range,
      button("+", "+", () => this.zoom(this.viewPrefs.size + 8)),
    );
    this.root.addEventListener(
      "wheel",
      (e) => {
        if (!e.ctrlKey) return;
        e.preventDefault();
        e.stopPropagation();
        if (
          !this.cancelGesture &&
          !(e.target as HTMLElement).closest(".de-preview")
        )
          this.zoom(this.viewPrefs.size - Math.sign(e.deltaY) * 8);
      },
      { passive: false },
    );
    this.style();
    this.grid.textContent = this.t.loading;
    const { book, doc, scroll, selected } = this.plugin.prefs;
    if (!book) return this.go({ trail: [], scroll, selected }, "restore");
    this.cancelAutoPreview();
    const seq = ++this.sequence;
    try {
      const trail = await this.resolve(book, doc);
      if (seq === this.sequence)
        await this.go({ trail, scroll, selected }, "restore");
    } catch {
      if (seq === this.sequence) await this.go(place(), "restore");
    }
  }

  private async resolve(book: string, doc: string) {
    const chain: Crumb[] = [];
    let id = doc;
    while (id) {
      if (!this.active) throw Error("Closed");
      const info = await read("block/getBlockInfo", { id });
      if (!info?.path || chain.some((c) => c.id === id))
        throw Error("Missing document");
      book = info.box;
      chain.unshift({ id, path: info.path, name: info.rootTitle });
      id = info.path.split("/").at(-2);
    }
    const n = (await notebooks()).find((n) => n.id === book);
    if (!n || (n.encrypted && !n.unlocked)) throw Error("Unavailable notebook");
    return [{ id: book, name: n.name, path: "/" }, ...chain];
  }

  private table: Table;
  private buttons = node("div", "de-modes");
  redraw() {
    if (this.busy) return;
    this.plugin.save();
    this.style();
    this.render(true);
    if (!this.target.book) this.sections();
    this.grid.focus({ preventScroll: true });
  }
  private changeLayout(mode: Mode) {
    if (this.busy) return;
    this.viewPrefs.layout = mode;
    this.redraw();
    this.grid
      .querySelector(".de-selected")
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
  private changeSort(key: string, fromHeader = false) {
    if (this.busy) return;
    const prefs = this.viewPrefs;
    if (fromHeader)
      prefs.desc =
        prefs.sort === key ? !prefs.desc : key === "mtime" || key === "ctime";
    prefs.sort = key;
    this.redraw();
  }
  private viewOptions() {
    return modes.map((mode) => ({
      label: this.t[mode],
      checked: this.viewPrefs.layout === mode,
      click: () => this.changeLayout(mode),
    }));
  }
  private orderOptions() {
    const p = this.viewPrefs,
      t = this.t;
    return [
      ...sorts.map((k) => ({
        label: this.table.label(k),
        checked: p.sort === k,
        click: () => this.changeSort(k),
      })),
      ...[false, true].map((desc) => ({
        label: desc ? t.desc : t.asc,
        checked: p.sort !== "original" && p.desc === desc,
        disabled: p.sort === "original",
        click: () => {
          p.desc = desc;
          this.redraw();
        },
      })),
      {
        label: t.first,
        checked: p.first,
        click: () => {
          p.first = !p.first;
          this.redraw();
        },
      },
    ];
  }
  private viewMenu(b: HTMLElement) {
    if (!b.isConnected || this.busy) return;
    const menu = new Menu("de-layout");
    for (const item of this.viewOptions()) menu.addItem(item);
    menu.addSeparator();
    menu.addItem(this.groupOptions());
    menu.addItem({ label: this.t.sort, submenu: this.orderOptions() });
    const rect = b.getBoundingClientRect();
    menu.open({ x: rect.right, y: rect.bottom + 4, isLeft: true });
  }
  private addSplitter() {
    const handle = node("div", "de-divider de-splitter");
    handle.title = this.t.resizePreview;
    const set = (percent: number) => {
      this.plugin.prefs.previewWidth = percent;
      this.root.style.setProperty("--de-preview-width", percent + "%");
    };
    resize(
      handle,
      (_, x) => {
        const r = this.root.getBoundingClientRect();
        set(
          Math.min(
            65,
            Math.max((240 / r.width) * 100, ((r.right - x) / r.width) * 100),
          ),
        );
      },
      () => this.plugin.save(),
      () => set(34),
    );
    this.root.append(handle);
  }

  style() {
    const mode = this.viewPrefs.layout;
    this.root.dataset.check = this.plugin.prefs.checkMode;
    this.root.dataset.layout = mode;
    this.root.style.setProperty(
      "--de-preview-width",
      this.plugin.prefs.previewWidth + "%",
    );
    this.buttons
      .querySelectorAll("button")
      .forEach((b, i) =>
        b.setAttribute("aria-pressed", String(modes[i] === mode)),
      );
    this.nav
      .querySelector(".de-layout")
      ?.replaceChildren(glyph(mode), glyph("down"));
    this.range.parentElement?.classList.toggle(
      "de-fixed-size",
      mode !== "large",
    );

    this.root.style.setProperty("--de-size", this.viewPrefs.size + "px");
    this.range.value = String(this.viewPrefs.size);
    const history = this.nav.querySelector<HTMLElement>(".de-history");
    if (history) history.hidden = !this.plugin.prefs.recordHistory;
    this.foot.hidden = !this.plugin.prefs.status;
  }
  private zoom(size: number) {
    if (this.viewPrefs.layout !== "large") return;
    this.viewPrefs.size = Math.min(128, Math.max(32, size));
    this.style();
    this.plugin.save();
  }
  private remember() {
    if (this.current.search) return;
    const { trail, scroll, selected } = this.current;
    Object.assign(this.plugin.prefs, {
      book: trail[0]?.id ?? "",
      doc: trail.length > 1 ? trail.at(-1)!.id : "",
      scroll,
      selected,
    });
    this.plugin.save();
  }
  private all: Item[] = [];
  private home = node("div", "de-home");
  private quickGrid = node("div", "de-pins");
  private quick: Quick;
  private search = node("input", "de-search");
  private address?: ReturnType<typeof address>;
  private day = new Date().toDateString();
  private clock?: number;
  private get query() {
    return this.search.value.trim().toLowerCase();
  }
  private async visit(pin: { id: string; book: boolean }, fromHome = false) {
    const token = this.sequence;
    try {
      const resolve = this.resolve.bind(this);
      const dest = pin.book
        ? place(await resolve(pin.id, ""))
        : await byId(resolve, pin.id);
      if (!this.active || token !== this.sequence) return;
      if (fromHome && dest.selected) {
        await openDocument(this.plugin, dest.selected);
        return;
      }
      await this.locate(dest);
    } catch {
      showMessage(this.t.unavailable);
    }
  }
  private async locate(dest: Place) {
    await this.go(dest, "locate");
    if (dest.selected)
      this.grid
        .querySelector(".de-selected")
        ?.scrollIntoView({ block: "center" });
  }
  private async copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      showMessage(this.t.copied);
    } catch {
      showMessage(this.t.failed);
    }
  }
  private editPath() {
    if (this.busy) return;
    const field = this.nav.querySelector(".de-address")!;
    this.address?.close();
    const editor = address(
      this.current.trail,
      this.t,
      this.resolve.bind(this),
      (dest) => this.locate(dest),
    );
    this.address = editor;
    field.append(editor.input, editor.panel);
    editor.input.focus();
    editor.input.select();
  }
  private controls() {
    const { trail } = this.current,
      t = this.t;
    const bar = node("div", "de-address"),
      path = node("div", "de-path");
    const home = button(t.home, t.home, () => this.go(place()));
    home.prepend(glyph("home"));
    path.append(home);
    trail.forEach((c, i) => {
      const part = button(c.name, c.name, () =>
        this.go(place(trail.slice(0, i + 1))),
      );
      if (i < trail.length - 1) part.dataset.level = String(i);
      const arrow = tool(
        "next",
        t.browseLevel + " · " + (trail[i - 1]?.name || t.home),
        () => this.dropdown(arrow, trail.slice(0, i), c.id),
      );
      arrow.className = "de-crumb";
      path.append(arrow, part);
    });
    if (trail.length) {
      const end = tool("next", t.browseLevel + " · " + trail.at(-1)!.name, () =>
        this.dropdown(end, trail, ""),
      );
      end.className = "de-crumb";
      path.append(end);
    }
    bar.append(path);
    bar.onclick = (e) => {
      if (e.target === path || e.target === bar) this.editPath();
    };
    bar.oncontextmenu = (e) => {
      if (e.target instanceof HTMLInputElement) return;
      e.preventDefault();
      e.stopPropagation();
      const m = new Menu("de-path-menu");
      m.addItem({
        label: t.copyPath,
        click: () => {
          void this.copy(pathOf(trail));
        },
      });
      m.open({ x: e.clientX, y: e.clientY });
    };
    const find = node("div", "de-find");
    const clear = tool("clear", t.clear, () => {
      this.search.value = "";
      this.filter();
      this.search.focus();
    });
    this.search.placeholder = t.search;
    this.search.setAttribute("aria-label", t.search);
    clear.className = "de-clear";
    this.search.oninput = (e) => {
      if (!(e as InputEvent).isComposing) this.filter();
    };
    this.search.addEventListener("compositionend", this.endComposition);
    const options = tool("down", t.scope, () => this.options(options));
    this.search.onkeydown = (e) => {
      e.stopPropagation();
      if (e.isComposing) return;
      if (e.key === "Enter") {
        e.preventDefault();
        this.filter(true);
      }
      if (e.key === "Escape") {
        this.search.value = "";
        this.filter();
        this.grid.focus();
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "l") {
        e.preventDefault();
        this.editPath();
      }
    };
    find.append(
      tool("search", t.search, () => this.search.focus()),
      this.search,
      clear,
      options,
    );
    const cur = trail.at(-1);
    const star = tool("star", t.quick, () =>
      this.quick.menu(
        star,
        cur ? { id: cur.id, book: trail.length === 1 } : undefined,
      ),
    );
    star.classList.toggle("de-pinned", !!cur && this.quick.has(cur.id));
    const prev = tool("back", t.back, () => this.go(this.past.at(-1)!, "back"));
    const next = tool("forward", t.forward, () =>
      this.go(this.future.at(-1)!, "forward"),
    );
    const up = tool("up", t.up, () => this.go(place(trail.slice(0, -1))));
    prev.disabled = !this.past.length;
    next.disabled = !this.future.length;
    up.disabled = !trail.length;
    const recent = tool("recent", t.recent, () => this.history.recent(recent));
    recent.hidden = !this.plugin.prefs.recordHistory;
    recent.classList.add("de-history");
    const preview = tool("panel", t.preview + " (Alt+P)", () =>
      this.togglePreview(),
    );
    preview.classList.add("de-preview-toggle");
    preview.setAttribute("aria-pressed", String(!this.preview.panel.hidden));
    const layoutButton = tool(this.viewPrefs.layout, t.layout, () =>
      window.setTimeout(() => this.viewMenu(layoutButton), 0),
    );
    layoutButton.className = "de-layout";
    layoutButton.append(glyph("down"));
    const refresh = tool("refresh", t.refresh, () =>
      this.go(this.current, "refresh"),
    );
    refresh.className = "de-refresh";
    this.nav.replaceChildren(
      prev,
      next,
      up,
      refresh,
      this.creation(),
      bar,
      find,
      star,
      recent,
      layoutButton,
      preview,
      tool("settings", t.settings, () => this.plugin.openSetting()),
    );
    this.syncCreation();
    path.scrollLeft = path.scrollWidth;
  }
  private sections() {
    if (this.results) return;
    const prefs = this.plugin.prefs;
    const heading = (
      label: string,
      key: "foldBooks" | "foldQuick" | "foldRecent",
      grid: HTMLElement,
    ) => {
      const b = button(label, label, () => {
        prefs[key] = !prefs[key];
        this.plugin.save();
        sync();
      });
      b.className = "de-heading";
      b.disabled = !!this.query;
      b.onkeydown = (e) => e.stopPropagation();
      const sync = () => {
        grid.hidden = prefs[key] && !this.query;
        b.setAttribute("aria-expanded", String(!grid.hidden));
        b.replaceChildren(
          glyph(grid.hidden ? "next" : "down"),
          document.createTextNode(label),
        );
      };
      sync();
      return b;
    };
    this.quickGrid.onmousedown = () => this.paint([]);
    this.quick.draw(this.quickGrid, this.query);
    this.home.replaceChildren();
    if (this.quickGrid.children.length)
      this.home.append(
        heading(this.t.quick, "foldQuick", this.quickGrid),
        this.quickGrid,
      );
    this.home.append(heading(this.t.books, "foldBooks", this.grid), this.grid);
    this.recentList.invalidate();
    if (
      prefs.showRecent &&
      prefs.recordHistory &&
      prefs.opened.length &&
      !this.query
    ) {
      const head = heading(this.t.recentDocs, "foldRecent", this.recentRoot);
      this.home.append(head, this.recentRoot);
      const load = () => {
        if (!this.recentRoot.hidden)
          void this.recentList.draw(
            this.recentRoot,
            this.plugin,
            this.all,
            (id) => this.reveal(id),
          );
      };
      head.addEventListener("click", load);
      load();
    }
    this.home.scrollTop = this.current.scroll;
  }
  private async refreshPins() {
    if (!this.active) return;
    this.controls();
    if (!this.target.book) {
      if ((await this.quick.load(this.all)) && this.active && !this.target.book)
        this.sections();
    }
  }
  private endComposition = () => this.filter();
  private scope: Scope = "here";
  private body = false;
  private homeLocal = false;
  private results?: Item[];
  private generation = 0;
  private debounce?: number;
  private message = "";
  private more?: () => void;
  private get effective(): Scope {
    return this.target.book ? this.scope : "everywhere";
  }
  storeSearch() {
    const p = this.plugin.prefs;
    p.scope = p.rememberSearch ? this.scope : "here";
    p.body = p.rememberSearch && this.body;
    this.plugin.save();
  }
  private options(b: HTMLElement) {
    const t = this.t,
      p = this.plugin.prefs;
    const pop = node("div", "de-options");
    pop.popover = "auto";
    const choice = (label: string, on: boolean, run: () => void) => {
      const entry = button(label, label, () => {
        run();
        this.storeSearch();
        if (this.query) this.filter(true);
        draw();
      });
      entry.setAttribute("aria-pressed", String(on));
      pop.append(entry);
    };
    const draw = () => {
      pop.replaceChildren(node("strong", "", t.scope));
      if (!this.target.book)
        choice(t.localHome, this.homeLocal, () => (this.homeLocal = true));
      for (const s of scopes) {
        if (!this.target.book && s !== "everywhere") continue;
        choice(
          s === "here" ? t.currentScope : t[s],
          this.effective === s && (!!this.target.book || !this.homeLocal),
          () => {
            this.homeLocal = false;
            this.scope = s;
          },
        );
      }
      if (this.target.book || !this.homeLocal) {
        pop.append(node("strong", "", t.contentMode));
        for (const v of [false, true])
          choice(v ? t.full : t.titles, this.body === v, () => {
            this.body = v;
            this.homeLocal = false;
          });
      }
      const label = node("label", "", t.rememberSearch),
        toggle = node("input", "b3-switch");
      toggle.type = "checkbox";
      toggle.checked = p.rememberSearch;
      toggle.onchange = () => {
        p.rememberSearch = toggle.checked;
        this.storeSearch();
      };
      label.append(toggle);
      pop.append(label);
    };
    draw();
    this.nav.append(pop);
    const r = b.getBoundingClientRect();
    pop.style.top =
      Math.min(r.bottom + 5, Math.max(0, innerHeight - 370)) + "px";
    pop.style.left = Math.max(0, r.right - 244) + "px";
    pop.ontoggle = () => {
      if (!pop.matches(":popover-open")) pop.remove();
    };
    pop.showPopover();
  }
  private filter(now = false, restore = false) {
    if (this.editor || this.writing || this.cancelGesture) return;
    this.more = undefined;
    const seq = ++this.generation;
    clearTimeout(this.debounce);
    const q = this.search.value.trim(),
      scope = this.effective,
      body = this.body;
    const remote =
      q && (this.target.book ? scope !== "here" || body : !this.homeLocal);
    const previous = this.current.search;
    if (!remote) {
      this.results = undefined;
      if (previous) {
        this.current.scroll = previous.scroll;
        this.ids = new Set(previous.ids);
        this.current.selected = previous.ids.at(-1) || "";
        delete this.current.search;
      } else this.current.scroll = 0;
      this.syncCreation();
      this.render(true);
      if (!this.target.book) {
        this.root.insertBefore(this.home, this.foot);
        this.sections();
      }
      return;
    }
    const state = {
      pages: restore ? previous?.pages || 1 : 1,
      q,
      scope,
      body,
      scroll: previous?.scroll ?? this.current.scroll,
      ids: previous?.ids ?? [...this.ids],
    };
    this.current.search = state;
    const selected = restore ? this.current.selected : "",
      scroll = restore ? this.current.scroll : 0;
    this.current.scroll = 0;
    this.results = [];
    this.syncCreation();
    this.message = this.t.loading;
    this.home.remove();
    this.root.insertBefore(this.grid, this.foot);
    this.grid.hidden = false;
    this.render(false);
    const alive = () => this.active && seq === this.generation;
    const pages = lookup(
      state,
      this.current.trail,
      this.all,
      alive,
      state.pages,
    );
    let restored = false;
    const next = async () => {
      if (!alive()) return;
      this.more = undefined;
      this.message = this.t.loading;
      this.render(true);
      try {
        const batch = await pages.next();
        if (!alive() || batch.done) return;
        const { items, more, page } = batch.value;
        this.results = items;
        state.pages = page;
        this.message = "";
        if (more) this.more = next;
        if (!restored && selected && items.some((x) => x.id === selected)) {
          this.ids = new Set([selected]);
          this.current.scroll = scroll;
          restored = true;
        }
        this.render(true);
      } catch {
        if (alive()) {
          this.message = this.t.error;
          this.render(true);
        }
      }
    };
    this.debounce = window.setTimeout(next, now ? 0 : body ? 400 : 250);
  }
  private syncCreation() {
    this.nav
      .querySelectorAll<HTMLButtonElement>(".de-create button")
      .forEach((b) => (b.disabled = !!this.results));
  }
  private async chooseTemplate(initial = "") {
    const loc = this.current,
      target = this.target;
    if (this.busy || !target.book || this.results) return;
    try {
      const files = await templates(this.plugin);
      if (
        !this.active ||
        this.current !== loc ||
        this.busy ||
        this.results ||
        this.picker?.open
      )
        return;
      this.picker = picker(
        this.plugin,
        files,
        [this.t.home, ...loc.trail.map((x) => x.name)].join(" › "),
        async (path, title) => {
          if (!this.active || this.current !== loc || this.results) return;
          this.search.value = "";
          let created: string | undefined;
          await this.change(
            async () =>
              (created = await fromTemplate(this.plugin, target, title, path)),
          );
          if (created && this.active && this.plugin.prefs.autoOpen)
            openDocument(this.plugin, created);
        },
        files.includes(initial) ? initial : "",
      );
    } catch {
      showMessage(this.t.error);
    }
  }
  private templateMenu() {
    const t = this.t;
    const recent = this.plugin.prefs.recentTemplates;
    return {
      label: t.template,
      submenu: [
        ...recent.map((path) => ({
          label: path
            .replace(/\.md$/i, "")
            .replaceAll("&", "&amp;")
            .replaceAll("<", "&lt;")
            .replaceAll(">", "&gt;"),
          click: () => {
            void this.chooseTemplate(path);
          },
        })),
        {
          label: t.browseTemplates,
          click: () => {
            void this.chooseTemplate();
          },
        },
      ],
    };
  }
  private creation() {
    const t = this.t,
      book = !!this.target.book,
      wrap = node("div", "de-create");
    const arrow = tool("down", t.newOptions, () =>
      window.setTimeout(() => {
        if (!arrow.isConnected || this.results) return;
        const m = new Menu("de-create-menu");
        if (book) {
          m.addItem({
            label: t.newDoc,
            accelerator: "Ctrl+Shift+N",
            click: () => {
              this.edit();
            },
          });
          m.addItem(this.templateMenu());
          m.addSeparator();
        }
        m.addItem({
          label: t.newBook,
          click: () => {
            if (book)
              void this.go(place()).then(() => {
                if (!this.target.book) this.edit();
              });
            else this.edit();
          },
        });
        const r = wrap.getBoundingClientRect();
        m.open({ x: r.left, y: r.bottom });
      }, 0),
    );
    wrap.append(
      tool("plus", book ? t.newDoc : t.newBook, () => this.edit()),
      arrow,
    );
    return wrap;
  }
  private render(
    retain: boolean,
    preserve = retain && this.preview.panel.hidden,
  ) {
    this.hover.hide();
    this.grid.classList.toggle("de-results", !!this.results);
    const query = this.query;
    this.table.reset();
    const path = pathOf(this.current.trail);
    const details = this.viewPrefs.layout === "table";
    const sorted = ordered(
      this.results ??
        (query
          ? this.all.filter((x) => x.name.toLowerCase().includes(query))
          : this.all),
      this.viewPrefs,
    );
    const grouped =
      this.target.book &&
      !this.results &&
      this.viewPrefs.groupBy !== "ungrouped"
        ? groups(sorted, this.viewPrefs.groupBy, this.t)
        : [];
    this.labels = grouped.map((g) => g.key);
    if (!retain && this.current.selected) {
      const current = grouped.find((g) =>
        g.list.some((x) => x.id === this.current.selected),
      );
      if (current) this.folded.delete(current.key);
    }
    const displayed = grouped.filter((g) => !this.folded.has(g.key));
    const items = (this.items = grouped.length
      ? displayed.flatMap((g) => g.list)
      : sorted);
    const book = !this.target.book && !this.results;
    this.grid.replaceChildren(
      ...items.map((item, i) => {
        const el = this.tile(item, book);
        if (details) this.table.row(el, item, item.folder || path, book);
        if (item.folder) {
          const link = details
            ? el.querySelector<HTMLElement>("[data-col=path]")!
            : node("span", "", item.folder);
          link.classList.add("de-parent");
          link.title = item.folder;
          link.tabIndex = 0;
          link.setAttribute("role", "link");
          link.onclick = (e) => {
            e.stopPropagation();
            void this.reveal(item.id);
          };
          link.onkeydown = (e) => {
            if (e.key === "Enter") {
              e.stopPropagation();
              link.click();
            }
          };
          link.ondblclick = (e) => e.stopPropagation();
          if (!details) el.querySelector(".de-label")!.append(link);
        }
        el.dataset.index = String(i);
        return el;
      }),
    );
    // Keep tile indices stable for marquee and drag hit testing. Headers use CSS order.
    let offset = 0;
    grouped.forEach(({ key, label, list }, i) => {
      const collapsed = this.folded.has(key);
      const head = button(label + " (" + list.length + ")", label, () => {
        if (collapsed) this.folded.delete(key);
        else this.folded.add(key);
        this.redraw();
      });
      head.setAttribute("aria-expanded", String(!collapsed));
      head.className = "de-group";
      head.prepend(glyph(collapsed ? "next" : "down"));
      head.style.order = String(i * 2);
      this.grid.append(head);
      if (!collapsed)
        for (const _ of list)
          (this.grid.children[offset++] as HTMLElement).style.order = String(
            i * 2 + 1,
          );
    });
    if (details) {
      const header = this.table.header(this.viewPrefs);
      if (!book && !this.results && this.plugin.prefs.checkMode !== "off")
        header.firstElementChild?.prepend(this.check());
      this.grid.append(header);
    }
    if (this.results)
      this.grid.append(
        node(
          "div",
          "de-summary",
          [
            this.t.results,
            this.effective === "here"
              ? this.t.currentScope
              : this.t[this.effective],
            this.body ? this.t.full : this.t.titles,
            this.message,
          ]
            .filter(Boolean)
            .join(" · "),
        ),
      );
    if (this.results && this.more) {
      const more = button(this.t.moreHits, this.t.moreHits, this.more);
      more.className = "de-more";
      this.grid.append(more);
    }
    if (!sorted.length && (!this.results || (!this.message && !this.more))) {
      const empty = node("div", "de-empty", this.t.empty);
      if (!book && !this.query && !this.results) {
        empty.textContent = this.t.emptyDir;
        const tools = node("div");
        tools.append(
          button("＋ " + this.t.newDoc, this.t.newDoc, () => this.edit()),
          button(this.t.template, this.t.template, () => this.chooseTemplate()),
        );
        empty.append(tools);
      }
      this.grid.append(empty);
    }
    const kept = items
      .filter((x) =>
        retain ? this.ids.has(x.id) : x.id === this.current.selected,
      )
      .map((x) => x.id);
    this.paint(
      kept,
      kept.includes(this.anchor) ? this.anchor : kept.at(-1),
      preserve ? "preserve" : "select",
    );
    this.grid.scrollTop = this.current.scroll;
  }
  private async go(
    target: Location,
    mode = "push",
    passive = false,
  ): Promise<void> {
    if (!this.active || this.editor || this.writing || this.cancelGesture)
      return;
    clearTimeout(this.timer);
    this.cancelAutoPreview();
    const seq = ++this.sequence;
    this.recentList.invalidate();
    this.history.invalidate();
    this.quick.invalidate();
    let { trail } = target;
    this.root.setAttribute("aria-busy", "true");
    this.hover.hide();
    this.root.classList.toggle("de-refreshing", mode === "refresh");
    try {
      // Resolve saved IDs again so moving or renaming a document does not leave stale breadcrumbs.
      if (trail.length && ["refresh", "back", "forward"].includes(mode)) {
        trail = await this.resolve(
          trail[0].id,
          trail.length > 1 ? trail.at(-1)!.id : "",
        );
        if (seq !== this.sequence) return;
        target = { ...target, trail };
      }
      const items = trail.length
        ? await this.directory(
            trail,
            !["back", "forward"].includes(mode) &&
              !(
                mode === "push" &&
                trail.length < this.current.trail.length &&
                trail.at(-1)?.id === this.current.trail[trail.length - 1]?.id
              ),
          )
        : await notebooks();
      if (seq !== this.sequence) return;
      // Do not rebuild thousands of tiles for an update elsewhere in the workspace.
      if (
        passive &&
        trail.length &&
        !this.results &&
        JSON.stringify(trail) === JSON.stringify(this.current.trail) &&
        items.length === this.all.length
      ) {
        const changed = items.filter((x, i) => {
          const y = this.all[i];
          return (
            x.id !== y.id ||
            x.name !== y.name ||
            x.path !== y.path ||
            x.icon !== y.icon ||
            x.subFileCount !== y.subFileCount ||
            x.mtime !== y.mtime ||
            x.size !== y.size ||
            x.ctime !== y.ctime
          );
        });
        if (!changed.length) return;
        if (
          changed.length <= 32 &&
          !this.query &&
          this.viewPrefs.groupBy === "ungrouped" &&
          this.viewPrefs.sort === "original" &&
          !this.viewPrefs.first &&
          this.viewPrefs.layout !== "table" &&
          items.every((x, i) => x.id === this.all[i].id)
        ) {
          const old = this.all;
          this.items = this.all = items;
          this.items.forEach((x, i) => {
            if (x === old[i] || !changed.includes(x)) return;
            const tile = this.tile(x, false);
            tile.dataset.index = String(i);
            this.grid.children[i].replaceWith(tile);
          });
          this.paint([...this.ids], this.anchor, "preserve");
          return;
        }
      }
      if (mode === "back") {
        this.past.pop();
        this.future.push(this.current);
      }
      if (mode === "forward") {
        this.future.pop();
        this.past.push(this.current);
      }
      if (
        (mode === "push" || mode === "locate") &&
        (!!this.results || trail.at(-1)?.id !== this.current.trail.at(-1)?.id)
      ) {
        this.past.push(this.current);
        this.future = [];
      }
      ++this.generation;
      clearTimeout(this.debounce);
      this.results = undefined;
      this.more = undefined;
      if (!target.search && !items.some((item) => item.id === target.selected))
        target.selected = "";
      this.current = target;
      this.style();
      const preserve =
        (mode === "refresh" || mode === "locate") && this.preview.panel.hidden;
      this.preview.reset();
      if (mode !== "restore" && mode !== "refresh" && trail.length)
        this.plugin.record(trail.at(-1)!.id, trail.length === 1);
      const focused =
        this.root.contains(document.activeElement) ||
        ["push", "back", "forward"].includes(mode);
      const searching = document.activeElement === this.search;
      if (target.search) {
        this.search.value = target.search.q;
        this.scope = target.search.scope;
        this.body = target.search.body;
        this.homeLocal = false;
      } else if (mode !== "refresh") this.search.value = "";
      this.all = items;
      this.controls();
      this.grid.hidden = false;
      if (!trail.length) {
        this.root.insertBefore(this.home, this.foot);
        this.sections();
        if (this.plugin.prefs.pins.length)
          void this.quick.load(items).then((ok) => {
            if (ok && this.active && seq === this.sequence) this.sections();
          });
      } else {
        this.home.remove();
        this.root.insertBefore(this.grid, this.foot);
      }
      if (target.search) this.filter(true, true);
      else this.render(mode === "refresh", preserve);
      if (mode === "locate" && target.selected)
        this.grid.querySelector(".de-selected")?.classList.add("de-located");
      if (searching && mode === "refresh") this.search.focus();
      else if (focused) this.grid.focus({ preventScroll: true });
      if (!trail.length) this.home.scrollTop = target.scroll;
    } catch (error) {
      if (seq !== this.sequence) return;
      if ((mode === "restore" || mode === "refresh") && trail.length)
        return this.go(place(), "restore");
      this.controls();
      if (!this.grid.children.length) this.grid.textContent = this.t.error;
      showMessage(this.t.error);
    } finally {
      if (seq === this.sequence) {
        this.root.removeAttribute("aria-busy");
        this.root.classList.remove("de-refreshing");
      }
    }
  }

  private tile(item: Item, book: boolean) {
    const el = node("div", "de-tile");
    el.tabIndex = 0;
    if (this.clip && !this.clip.copy && this.clip.ids.has(item.id))
      el.classList.add("de-cut");
    el.oncontextmenu = (e) => this.menu(e, item);
    el.setAttribute("role", "button");
    el.setAttribute("aria-label", item.name);
    const label = node("span", "de-label", item.name);
    if (item.keyword) highlight(label, item.keyword);
    if (!book && !this.results && this.plugin.prefs.checkMode !== "off")
      el.append(this.check(item));
    el.append(iconFor(item, book), label);
    if (!book && this.plugin.prefs.hoverInfo)
      this.hover.attach(
        el,
        item,
        this.plugin,
        () => !!this.busy || !!this.picker?.open,
      );
    if (item.id === this.current.selected) el.classList.add("de-selected");
    const open = () => openDocument(this.plugin, item.id);
    el.onauxclick = (e) => {
      if (!book && e.button === 1) {
        e.preventDefault();
        openDocument(this.plugin, item.id, "tab");
      }
    };
    el.onmousedown = (e) => {
      if (e.button === 1) e.preventDefault();
    };
    const enter = () => {
      if (book && item.encrypted && !item.unlocked)
        return showMessage(this.t.locked);
      if (this.results) return open();
      if (!book && !item.subFileCount) return open();
      const crumb = {
        id: item.id,
        name: item.name,
        path: book ? "/" : item.path,
      };
      return this.go(place([...this.current.trail, crumb]));
    };
    el.onclick = (e) => this.pick(item, e);
    el.ondblclick = (e) => {
      this.cancelAutoPreview();
      if (!e.ctrlKey && !e.metaKey && !e.shiftKey) enter();
    };
    el.onkeydown = (e) => {
      if (e.target !== el) return;
      if (e.key === "Enter" && !e.ctrlKey && !e.metaKey && !e.shiftKey) enter();
      if (e.key === " ") {
        e.preventDefault();
        this.pick(item, e);
      }
    };
    if (!book && item.subFileCount && !this.results) {
      const shortcut = tool("open", this.t.open, open);
      shortcut.addEventListener("dblclick", (e) => e.stopPropagation());
      el.append(shortcut);
      if (!this.plugin.prefs.hoverInfo)
        el.append(
          node("span", "de-tip", item.subFileCount + " " + this.t.children),
        );
    } else if (book || !this.plugin.prefs.hoverInfo) label.title = item.name;
    return el;
  }

  schedule() {
    this.directories.clear();
    this.hover.clear();
    if (this.picker?.open || this.results) return;
    if (!this.active || this.busy) return;
    clearTimeout(this.timer);
    this.timer = window.setTimeout(
      () => this.go(this.current, "refresh", true),
      450,
    );
  }
  dispose() {
    this.batch.close();
    this.recentList.invalidate();
    this.hover.clear();
    this.directories.clear();
    clearTimeout(this.debounce);
    ++this.generation;
    this.table.reset();
    this.cancelAutoPreview();
    this.preview.reset();
    this.started = false;
    clearInterval(this.clock);
    this.history.invalidate();
    this.quick.dispose();
    this.address?.close();
    this.cancelGesture?.();
    this.picker?.close();
    ++this.sequence;
    clearTimeout(this.timer);
    if (this.active) this.plugin.save(true);
    this.active = false;
    this.root.remove();
  }
}
