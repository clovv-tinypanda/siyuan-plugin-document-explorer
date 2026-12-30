import { read, Item, iconFor } from "./data";
import { value } from "./layout";
import type Plugin from "./index";
export function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  text = "",
  cls = "",
) {
  const node = document.createElement(tag);
  node.className = cls;
  node.textContent = text;
  return node;
}
export function action(text: string, run: () => unknown) {
  const b = element("button", text);
  b.type = "button";
  b.onclick = () => {
    void run();
  };
  return b;
}
export function form(title: string) {
  const d = element("dialog", "", "de-form");
  const h = element("header", title);
  h.append(action("×", () => d.close()));
  d.append(h);
  d.onclose = () => d.remove();
  d.onkeydown = (e) => e.stopPropagation();
  document.body.append(d);
  return d;
}
export function browse(
  anchor: HTMLElement,
  items: Item[],
  book: boolean,
  current: string,
  plugin: Plugin,
  visit: (x: Item) => void,
) {
  if (!anchor.isConnected) return;
  const popup = element("div", "", "de-browse");
  popup.popover = "auto";
  const input = element("input", "", "b3-text-field");
  input.placeholder = plugin.i18n.search;
  const list = element("div");
  const draw = () => {
    list.replaceChildren();
    for (const x of items) {
      if (!x.name.toLowerCase().includes(input.value.toLowerCase())) continue;
      const btn = action("", () => {
        popup.hidePopover();
        visit(x);
      });
      btn.append(iconFor(x, book), element("span", x.name));
      btn.title = x.name;
      if (x.id === current) btn.append(element("b", "✓"));
      list.append(btn);
    }
    if (!list.childElementCount) list.append(element("p", plugin.i18n.empty));
  };
  if (items.length > 15) popup.append(input);
  popup.append(list);
  input.oninput = draw;
  popup.onkeydown = (e) => e.stopPropagation();
  anchor.closest(".de-nav")!.append(popup);
  popup.ontoggle = () => {
    if (!popup.matches(":popover-open")) popup.remove();
  };
  const r = anchor.getBoundingClientRect();
  popup.style.left = Math.max(0, Math.min(innerWidth - 295, r.left)) + "px";
  popup.style.top = r.bottom + 6 + "px";
  popup.style.maxHeight = Math.max(80, innerHeight - r.bottom - 15) + "px";
  draw();
  popup.showPopover();
  if (input.isConnected) input.focus();
}
export class Hover {
  private timer?: number;
  private card?: HTMLElement;
  private stats = new Map<
    string,
    { time: number; words?: number; refs?: number; children?: number }
  >();
  private running = false;
  clear() {
    this.stats.clear();
    this.hide();
  }
  hide() {
    clearTimeout(this.timer);
    this.card?.remove();
    this.card = undefined;
  }
  attach(tile: HTMLElement, x: Item, plugin: Plugin, blocked: () => boolean) {
    const t = plugin.i18n;
    tile.onmouseenter = (e) => {
      this.hide();
      if (!plugin.prefs.hoverInfo || e.buttons || blocked()) return;
      this.timer = window.setTimeout(async () => {
        if (
          !tile.isConnected ||
          blocked() ||
          document.querySelector(
            "#commonMenu:not(.fn__none),dialog[open],:popover-open",
          )
        )
          return;
        const box = (this.card = element("aside", "", "de-card"));
        box.append(element("strong", x.name));
        const field = (name: string, v: unknown) => {
          const row = element("div", name);
          const out = element("span", String(v ?? "—"));
          row.append(out);
          box.append(row);
          return out;
        };
        field(t.created, value(x, "ctime", ""));
        field(t.updated, value(x, "mtime", ""));
        field(t.sizeCol, value(x, "size", ""));
        const words = field(t.words, "…"),
          children = field(
            t.childCount,
            x.partialMetadata ? "—" : (x.subFileCount ?? 0),
          ),
          refs = field(t.references, "…");
        document.body.append(box);
        const r = tile.getBoundingClientRect();
        box.style.left =
          Math.max(
            4,
            Math.min(innerWidth - box.offsetWidth - 8, e.clientX + 12),
          ) + "px";
        box.style.top =
          Math.max(
            4,
            r.bottom + box.offsetHeight + 8 < innerHeight
              ? r.bottom + 4
              : r.top - box.offsetHeight - 4,
          ) + "px";
        const key = x.id + ":" + x.mtime;
        let data = this.stats.get(key);
        if (!data || Date.now() - data.time > 30000) {
          if (this.running) {
            words.textContent = refs.textContent = "—";
            return;
          }
          this.running = true;
          const [a, b] = await Promise.all([
            read("block/getTreeStat", { id: x.id }).catch(() => null),
            read("block/getDocInfo", { id: x.id }).catch(() => null),
          ]);
          this.running = false;
          if (this.card !== box) return;
          data = {
            time: Date.now(),
            words: a?.stat?.wordCount,
            refs: b?.refCount,
            children: b?.subFileCount,
          };
          if (this.stats.size >= 250)
            this.stats.delete(this.stats.keys().next().value!);
          this.stats.set(key, data);
        }
        words.textContent = String(data.words ?? "—");
        refs.textContent = String(data.refs ?? "—");
        if (data.children != null) children.textContent = String(data.children);
      }, 800);
    };
    tile.onmouseleave = () => this.hide();
  }
}
