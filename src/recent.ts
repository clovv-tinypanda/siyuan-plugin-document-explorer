import type Plugin from "./index";
import { read, iconFor, Item } from "./data";
import { segment } from "./address";
import { openDocument } from "./opener";
import { element, action } from "./tools";
export class Recent {
  expanded = false;
  private seq = 0;
  invalidate() {
    this.seq++;
  }
  async draw(
    root: HTMLElement,
    plugin: Plugin,
    books: Item[],
    visit: (id: string) => void,
  ) {
    const token = ++this.seq,
      p = plugin.prefs,
      t = plugin.i18n;
    const list = element("div", "", "de-recent-list"),
      footer = element("footer");
    const ids = p.opened;
    const valid = () =>
      token === this.seq && root.isConnected && p.recordHistory && p.showRecent;
    const refresh = () => {
      plugin.save(true);
      plugin.refreshRecent();
    };
    const clear = action(t.clearDocs, () => {
      p.opened = [];
      refresh();
    });
    root.replaceChildren(list, footer);
    const all = action(this.expanded ? t.less : t.seeAll, () => {
      this.expanded = !this.expanded;
      refresh();
    });
    const header = element("div", "", "de-recent-header");
    header.append(
      element("span", t.nameCol),
      element("span", t.pathCol),
      element("span", t.visited),
    );
    list.append(header);
    let count = 0;
    for (let i = 0; i < ids.length; i += 10) {
      if (!valid()) return;
      const batch = ids.slice(i, i + 10);
      const data = await Promise.all(
        batch.map(async (x) => {
          try {
            const info = await read("block/getBlockInfo", { id: x.id });
            const book = books.find(
              (b) => b.id === info.box && (!b.encrypted || b.unlocked),
            );
            if (book && info.rootTitle) return { x, info, book };
          } catch {}
        }),
      );
      if (!valid()) return;
      const folders = new Map<string, string>();
      for (const book of new Set(data.map((a) => a?.book).filter(Boolean))) {
        if (!valid() || !book) return;
        const ids = data.filter((a) => a?.book === book).map((a) => a!.x.id);
        try {
          const result = await read("filetree/getDocPaths", {
            notebook: book.id,
            ids,
          });
          for (const d of result.documents ?? [])
            folders.set(
              d.id,
              "/" +
                [
                  book.name,
                  ...d.segments
                    .slice(0, -1)
                    .map((s: { text: string }) => s.text),
                ]
                  .map(segment)
                  .join("/"),
            );
        } catch {}
      }
      if (!valid()) return;
      for (const entry of data) {
        if (!entry) continue;
        const { x, info, book } = entry;
        if (!this.expanded && count === 10) break;
        const row = element("div");
        const open = action(info.rootTitle, () => openDocument(plugin, x.id));
        open.title = info.rootTitle;
        open.prepend(iconFor({ id: x.id, icon: info.rootIcon } as Item, false));
        const folder = action(folders.get(x.id) || "/" + book.name + "/…", () =>
          visit(x.id),
        );
        folder.title = folder.textContent!;
        const date = new Date(x.time),
          stamp = element(
            "time",
            date.toDateString() === new Date().toDateString()
              ? date.toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                })
              : date.toLocaleDateString(),
          );
        stamp.title = date.toLocaleString();
        const remove = action("×", () => {
          p.opened = p.opened.filter((a) => a.id !== x.id);
          refresh();
        });
        remove.title = t.removeRecent;
        row.append(open, folder, stamp, remove);
        list.append(row);
        count++;
      }
      if (!this.expanded && count >= 10) break;
    }
    if (!valid()) return;
    if (!count) list.replaceChildren(element("p", t.empty));
    if (ids.length > 10) footer.append(all);
    footer.append(clear);
  }
}
