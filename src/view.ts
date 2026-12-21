import { gesture, Drop } from "./gesture";
import { create, move, chooseTarget, Target } from "./manage";
import { Menu, openEmoji, confirm, openTab, showMessage } from "siyuan";
import type DocumentExplorer from "./index";
import { children, iconFor, Item, notebooks, read } from "./data";

type Crumb = { id: string; name: string; path: string };
type Location = { trail: Crumb[]; scroll: number; selected: string };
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
    this.t = plugin.i18n;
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
    if (this.busy || !this.active) return;
    clearTimeout(this.timer);
    const target = this.target;
    const book = !target.book;
    const tile = item ? this.element(item) : node("div", "de-tile de-selected");
    if (!tile) return;
    const label = tile.querySelector(".de-label") as HTMLElement;
    if (!item) {
      tile.append(node("span", "de-icon", book ? "📚" : "📄"));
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
    tile.append(input);
    tile.scrollIntoView({ block: "nearest" });
    input.focus();
    input.select();
  }
  private get group() {
    return this.items.filter((x) => this.ids.has(x.id));
  }
  private paint(ids: string[], anchor = ids.at(-1) ?? "") {
    this.ids = new Set(ids);
    this.anchor = anchor;
    this.current.selected = ids.at(-1) ?? "";
    this.items.forEach((item, i) => {
      const el = this.grid.children[i];
      const on = this.ids.has(item.id);
      if (el.getAttribute("aria-pressed") === String(on)) return;
      el.classList.toggle("de-selected", on);
      el.setAttribute("aria-pressed", String(on));
    });
    this.count.textContent =
      this.items.length +
      " " +
      this.t.items +
      (ids.length ? "  ·  " + this.t.selected + " " + ids.length : "");
    this.remember();
  }
  private pick(item: Item, e: MouseEvent | KeyboardEvent) {
    if (this.busy) return;
    const additive = e.ctrlKey || e.metaKey;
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
    } else this.paint([item.id]);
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
      if (this.plugin.prefs.sort !== "original")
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
  private keys(e: KeyboardEvent) {
    if (this.busy || e.isComposing || e.altKey || e.target === this.range)
      return;
    const item = this.selected;
    const ctrl = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    if (e.repeat && ["delete", "v", "x", "c"].includes(key)) {
      e.preventDefault();
      return;
    }
    if (ctrl && key === "a" && this.target.book)
      this.paint(this.items.map((x) => x.id));
    else if (ctrl && key === "c" && item && this.target.book)
      this.cut(this.group, true);
    else if (ctrl && e.shiftKey && key === "n") this.edit();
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
  private menu(e: MouseEvent, item?: Item) {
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
      if (clipped && !book)
        add(
          t.paste,
          () => this.transfer(clipped.items, target, clipped.copy),
          "Ctrl+V",
        );
      menu.addSeparator();
      menu.addItem({
        label: t.view,
        submenu: [32, 48, 72, 96, 128].map((size) => ({
          label: size + " px",
          checked: this.plugin.prefs.size === size,
          click: () => this.zoom(size),
        })),
      });
      menu.addItem({
        label: t.sort,
        submenu: ["original", "ascending", "descending"].map((sort) => ({
          label: t[sort],
          checked: this.plugin.prefs.sort === sort,
          click: () => {
            this.plugin.prefs.sort = sort;
            void this.go(this.current, "refresh");
          },
        })),
      });
      add(t.refresh, () => this.go(this.current, "refresh"), "F5");
      add(t.settings, () => this.plugin.openSetting());
    } else {
      if (!this.ids.has(item.id)) this.paint([item.id]);
      const group = this.group;
      const multi = group.length > 1;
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
        if (!book)
          add(t.open, () =>
            openTab({
              app: this.plugin.app,
              doc: { id: item.id },
              removeCurrentTab: false,
            }),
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
    this.active = true;
    this.host.replaceChildren(this.root);
    this.root.append(this.nav, this.grid, this.foot);
    this.grid.tabIndex = 0;
    this.root.onkeydown = (e) => this.keys(e);
    this.grid.ondragstart = (e) => e.preventDefault();
    this.grid.onpointerdown = (e) => {
      if (
        e.button !== 0 ||
        !e.isPrimary ||
        e.pointerType === "touch" ||
        this.busy ||
        !this.target.book ||
        (e.target as Element).closest("input,button") ||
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
        (ids) => this.paint(ids),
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
    this.foot.append(
      this.count,
      button("−", "−", () => this.zoom(this.plugin.prefs.size - 8)),
      this.range,
      button("+", "+", () => this.zoom(this.plugin.prefs.size + 8)),
    );
    this.root.addEventListener(
      "wheel",
      (e) => {
        if (!e.ctrlKey) return;
        e.preventDefault();
        e.stopPropagation();
        if (!this.cancelGesture)
          this.zoom(this.plugin.prefs.size - Math.sign(e.deltaY) * 8);
      },
      { passive: false },
    );
    this.style();
    this.grid.textContent = this.t.loading;
    const { book, doc, scroll, selected } = this.plugin.prefs;
    if (!book) return this.go({ trail: [], scroll, selected }, "restore");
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

  style() {
    this.root.style.setProperty("--de-size", this.plugin.prefs.size + "px");
    this.range.value = String(this.plugin.prefs.size);
    this.foot.hidden = !this.plugin.prefs.status;
  }
  private zoom(size: number) {
    this.plugin.prefs.size = Math.min(128, Math.max(32, size));
    this.style();
    this.plugin.save();
  }
  private remember() {
    const { trail, scroll, selected } = this.current;
    Object.assign(this.plugin.prefs, {
      book: trail[0]?.id ?? "",
      doc: trail.length > 1 ? trail.at(-1)!.id : "",
      scroll,
      selected,
    });
    this.plugin.save();
  }
  private navigation() {
    const { back, forward, up, refresh, home } = this.t;
    const trail = this.current.trail;
    const prev = button("←", back, () => this.go(this.past.at(-1)!, "back"));
    const next = button("→", forward, () =>
      this.go(this.future.at(-1)!, "forward"),
    );
    const parent = button("↑", up, () => this.go(place(trail.slice(0, -1))));
    prev.disabled = !this.past.length;
    next.disabled = !this.future.length;
    parent.disabled = !trail.length;
    const path = node("div", "de-path");
    path.append(button("⌂  " + home, home, () => this.go(place())));
    trail.forEach((c, i) =>
      path.append(
        node("span", "", "›"),
        button(c.name, c.name, () => this.go(place(trail.slice(0, i + 1)))),
      ),
    );
    Array.from(path.querySelectorAll("button"))
      .slice(1, -1)
      .forEach((b, i) => (b.dataset.level = String(i)));
    this.nav.replaceChildren(
      prev,
      next,
      parent,
      button("↻", refresh, () => this.go(this.current, "refresh")),
      button("＋", trail.length ? this.t.newDoc : this.t.newBook, () =>
        this.edit(),
      ),
      path,
    );
    path.scrollLeft = path.scrollWidth;
  }

  private async go(target: Location, mode = "push"): Promise<void> {
    if (!this.active || this.editor || this.writing || this.cancelGesture)
      return;
    clearTimeout(this.timer);
    const seq = ++this.sequence;
    let { trail } = target;
    this.root.setAttribute("aria-busy", "true");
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
        ? await children(trail[0].id, trail.at(-1)!.path)
        : await notebooks();
      if (seq !== this.sequence) return;
      if (mode === "back") {
        this.past.pop();
        this.future.push(this.current);
      }
      if (mode === "forward") {
        this.future.pop();
        this.past.push(this.current);
      }
      if (
        mode === "push" &&
        trail.at(-1)?.id !== this.current.trail.at(-1)?.id
      ) {
        this.past.push(this.current);
        this.future = [];
      }
      if (!items.some((item) => item.id === target.selected))
        target.selected = "";
      const sort = this.plugin.prefs.sort;
      if (sort === "ascending" || sort === "descending")
        items.sort(
          (a, b) =>
            a.name.localeCompare(b.name, undefined, { numeric: true }) *
            (sort === "ascending" ? 1 : -1),
        );
      this.items = items;
      const focused =
        this.root.contains(document.activeElement) ||
        mode === "push" ||
        mode === "back" ||
        mode === "forward";
      this.current = target;
      this.navigation();
      this.grid.replaceChildren(
        ...items.map((item, i) => {
          const el = this.tile(item, !trail.length);
          el.dataset.index = String(i);
          return el;
        }),
      );
      if (!items.length)
        this.grid.append(node("div", "de-empty", this.t.empty));
      if (focused) this.grid.focus({ preventScroll: true });
      this.grid.scrollTop = target.scroll;
      const kept =
        mode === "refresh"
          ? items.filter((x) => this.ids.has(x.id)).map((x) => x.id)
          : target.selected
            ? [target.selected]
            : [];
      this.paint(kept, kept.includes(this.anchor) ? this.anchor : kept.at(-1));
    } catch (error) {
      if (seq !== this.sequence) return;
      if ((mode === "restore" || mode === "refresh") && trail.length)
        return this.go(place(), "restore");
      this.navigation();
      if (!this.grid.children.length) this.grid.textContent = this.t.error;
      showMessage(this.t.error);
    } finally {
      if (seq === this.sequence) this.root.removeAttribute("aria-busy");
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
    el.append(iconFor(item, book), label);
    if (item.id === this.current.selected) el.classList.add("de-selected");
    const open = () =>
      openTab({
        app: this.plugin.app,
        doc: { id: item.id },
        removeCurrentTab: false,
      });
    const enter = () => {
      if (book && item.encrypted && !item.unlocked)
        return showMessage(this.t.locked);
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
      if (!e.ctrlKey && !e.metaKey && !e.shiftKey) enter();
    };
    el.onkeydown = (e) => {
      if (e.target !== el) return;
      if (e.key === "Enter") enter();
      if (e.key === " ") {
        e.preventDefault();
        this.pick(item, e);
      }
    };
    if (!book && item.subFileCount) {
      const shortcut = button("↗︎", this.t.open, open);
      shortcut.addEventListener("dblclick", (e) => e.stopPropagation());
      el.append(
        shortcut,
        node("span", "de-tip", item.subFileCount + " " + this.t.children),
      );
    } else label.title = item.name;
    return el;
  }

  schedule() {
    if (!this.active || this.busy) return;
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.go(this.current, "refresh"), 450);
  }
  dispose() {
    this.cancelGesture?.();
    this.picker?.close();
    ++this.sequence;
    clearTimeout(this.timer);
    if (this.active) this.plugin.save(true);
    this.active = false;
    this.root.remove();
  }
}
