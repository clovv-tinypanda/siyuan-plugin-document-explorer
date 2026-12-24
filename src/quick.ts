import type DocumentExplorer from "./index";
import { Item, notebooks, read, iconFor } from "./data";
import { Menu, showMessage } from "siyuan";
import { glyph } from "./icons";

type Pin = { id: string; book: boolean };
export class Quick {
  private version = 0;
  private data = new Map<string, Item>();
  private t: DocumentExplorer["i18n"];
  constructor(
    private plugin: DocumentExplorer,
    private visit: (pin: Pin, fromHome?: boolean) => void,
    private update: () => void,
  ) {
    this.t = plugin.i18n;
  }
  has(id: string) {
    return this.plugin.prefs.pins.some((p) => p.id === id);
  }
  toggle(pin: Pin) {
    const prefs = this.plugin.prefs;
    prefs.pins = this.has(pin.id)
      ? prefs.pins.filter((x) => x.id !== pin.id)
      : [...prefs.pins, { id: pin.id, book: pin.book }];
    this.plugin.save(true);
    this.update();
  }
  async load(books?: Item[], pins = this.plugin.prefs.pins) {
    const seq = ++this.version;

    const ready = new Map<string, Item>();
    if (pins.length) {
      const open = books ?? (await notebooks());
      for (let i = 0; i < pins.length; i += 6) {
        if (seq !== this.version) return false;
        await Promise.all(
          pins.slice(i, i + 6).map(async (pin) => {
            try {
              const info = pin.book
                ? null
                : await read("block/getBlockInfo", { id: pin.id });
              const n = open.find(
                (x) => x.id === (pin.book ? pin.id : info?.box),
              );
              if (!n || (n.encrypted && !n.unlocked)) return;
              ready.set(
                pin.id,
                pin.book
                  ? n
                  : {
                      id: pin.id,
                      name: info.rootTitle,
                      icon: info.rootIcon,
                      path: info.path,
                      subFileCount: 0,
                    },
              );
            } catch {
              /* Keep unavailable shortcuts removable. */
            }
          }),
        );
      }
    }
    if (seq !== this.version) return false;
    this.data = ready;
    return true;
  }
  invalidate() {
    this.version++;
    this.data.clear();
  }
  async recent(anchor: HTMLElement) {
    await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
    const prefs = this.plugin.prefs,
      t = this.t,
      pins = prefs.recent;
    try {
      if (
        !(await this.load(undefined, pins)) ||
        !anchor.isConnected ||
        pins !== prefs.recent
      )
        return;
    } catch {
      return showMessage(t.error);
    }
    const menu = new Menu("de-recent");
    for (const pin of pins) {
      const item = this.data.get(pin.id);
      const span = document.createElement("span");
      span.textContent = item?.name ?? t.unavailable;
      menu.addItem({
        label: span.innerHTML,
        disabled: !item,
        click: () => this.visit(pin),
      });
    }
    if (!pins.length) menu.addItem({ label: t.empty, disabled: true });
    else {
      menu.addSeparator();
      menu.addItem({
        label: t.clearRecent,
        click: () => {
          prefs.recent = [];
          this.plugin.save(true);
        },
      });
    }
    const rect = anchor.getBoundingClientRect();
    menu.open({ x: rect.right, y: rect.bottom + 4, isLeft: true });
  }
  async menu(anchor: HTMLElement, current?: Pin) {
    // SiYuan dismisses menus during the bubbling click. Empty pins need no
    // network request, so even an awaited load can finish before that handler.
    await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
    if (!anchor.isConnected) return;
    const rect = anchor.getBoundingClientRect();
    try {
      if (!(await this.load()) || !anchor.isConnected) return;
    } catch {
      return showMessage(this.t.error);
    }
    const menu = new Menu("de-quick");
    if (current)
      menu.addItem({
        label: this.has(current.id) ? this.t.unpin : this.t.pinHere,
        click: () => this.toggle(current),
      });
    const pins = this.plugin.prefs.pins;
    if (!pins.length && !current)
      menu.addItem({ label: this.t.quickEmpty, disabled: true });
    if (current && pins.length) menu.addSeparator();
    for (const pin of pins) {
      const item = this.data.get(pin.id);
      const label = document.createElement("span");
      label.textContent = item?.name ?? this.t.unavailable + " · " + pin.id;
      menu.addItem({
        label: label.innerHTML,
        click: () => {
          if (item) this.visit(pin);
          else showMessage(this.t.unavailable);
        },
        action: "iconClose",
        actionLabel: this.t.unpin,
        bind: (el) => {
          const action = el.querySelector<HTMLElement>(".b3-menu__action");
          if (action)
            action.onclick = (e) => {
              e.stopPropagation();
              menu.close();
              this.toggle(pin);
            };
        },
      });
    }
    menu.open({ x: rect.right, y: rect.bottom + 4, isLeft: true });
  }
  draw(grid: HTMLElement, query: string) {
    grid.replaceChildren();
    const pins = this.plugin.prefs.pins;
    let from: Pin | undefined;
    for (const pin of pins) {
      const item = this.data.get(pin.id);
      const name = item?.name ?? this.t.unavailable + " · " + pin.id;
      if (!name.toLowerCase().includes(query)) continue;
      const tile = document.createElement("div");
      tile.className = "de-tile de-pin";
      tile.tabIndex = 0;
      tile.title = name;
      const label = document.createElement("span");
      label.className = "de-label";
      label.textContent = name;
      tile.append(item ? iconFor(item, pin.book) : glyph("star"), label);
      const open = () =>
        item ? this.visit(pin, true) : showMessage(this.t.unavailable);
      if (pin.book) tile.ondblclick = open;
      tile.onclick = (event) => {
        // The second click of a double-click must not open another tab.
        if (!pin.book && event.detail < 2) open();
        grid.querySelector(".de-marked")?.classList.remove("de-marked");
        tile.classList.add("de-marked");
      };
      tile.onkeydown = (e) => {
        e.stopPropagation();
        if (e.key === "Enter") open();
      };
      tile.oncontextmenu = (e) => {
        e.preventDefault();
        e.stopPropagation();
        const menu = new Menu("de-unpin");
        menu.addItem({ label: this.t.unpin, click: () => this.toggle(pin) });
        menu.open({ x: e.clientX, y: e.clientY });
      };
      tile.draggable = !query;
      tile.ondragstart = (e) => {
        from = pin;
        e.stopPropagation();
        e.dataTransfer?.setData("application/x-de-pin", pin.id);
      };
      tile.ondragover = (e) => {
        if (from && from !== pin) {
          e.preventDefault();
          e.stopPropagation();
          tile.dataset.drop = "inside";
        }
      };
      tile.ondragleave = () => delete tile.dataset.drop;
      tile.ondragend = () => {
        from = undefined;
        grid
          .querySelectorAll("[data-drop]")
          .forEach((x) => x.removeAttribute("data-drop"));
      };
      tile.ondrop = (e) => {
        if (!from || from === pin) return;
        e.preventDefault();
        e.stopPropagation();
        const next = pins.slice();
        next.splice(pins.indexOf(from), 1);
        next.splice(pins.indexOf(pin), 0, from);
        this.plugin.prefs.pins = next;
        this.plugin.save(true);
        this.update();
      };
      grid.append(tile);
    }
  }
}
