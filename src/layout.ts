import { grouping, Grouping } from "./groups";
import { Item, read } from "./data";
export const modes = ["large", "small", "list", "table"] as const;
export type Mode = (typeof modes)[number];
export const sorts = [
  "original",
  "name",
  "ctime",
  "mtime",
  "subFileCount",
  "size",
] as const;
export const fields = [
  "name",
  "mtime",
  "ctime",
  "subFileCount",
  "words",
  "size",
  "path",
  "id",
] as const;
export type Field = (typeof fields)[number];
export const defaults = fields.slice(0, 4);
export type Layout = {
  groupBy: Grouping;
  layout: Mode;
  sort: string;
  desc: boolean;
  first: boolean;
  size: number;
};
export function normalize(raw: Partial<Layout>): Layout {
  return {
    groupBy: grouping.find((x) => x === raw.groupBy) ?? "ungrouped",
    layout: raw.layout && modes.includes(raw.layout) ? raw.layout : "large",
    sort:
      raw.sort === "ascending" || raw.sort === "descending"
        ? "name"
        : (sorts.find((k) => k === raw.sort) ?? "original"),
    desc: raw.sort === "descending" || raw.desc === true,
    first: raw.first === true,
    size: Number.isFinite(raw.size)
      ? Math.min(128, Math.max(32, raw.size!))
      : 72,
  };
}
export function ordered(items: Item[], prefs: Layout) {
  const { sort, desc, first } = prefs;
  if (sort === "original" && !first) return items;
  const collator = new Intl.Collator(undefined, { numeric: true });
  return items.slice().sort((a, b) => {
    if (first && !!a.subFileCount !== !!b.subFileCount)
      return a.subFileCount ? -1 : 1;
    if (sort === "original") return 0;
    if (sort === "name")
      return collator.compare(a.name, b.name) * (desc ? -1 : 1);
    const key = sort as "ctime" | "mtime" | "size" | "subFileCount";
    const l = a[key],
      r = b[key];
    if (l == null || r == null) return Number(l == null) - Number(r == null);
    return (l - r) * (desc ? -1 : 1);
  });
}
export function value(item: Item, key: Field, path: string) {
  if (key === "path") return path;
  if (key === "words") return "…";
  if (key === "size")
    return item.hSize || (item.size != null ? item.size + " B" : "—");
  if (key === "ctime" || key === "mtime") {
    const seconds = item[key];
    if (!seconds) return "—";
    const d = new Date(seconds * 1000);
    const two = (n: number) => String(n).padStart(2, "0");
    return (
      d.getFullYear() +
      "/" +
      two(d.getMonth() + 1) +
      "/" +
      two(d.getDate()) +
      " " +
      two(d.getHours()) +
      ":" +
      two(d.getMinutes())
    );
  }
  return String(item[key] ?? "—");
}
export const widths: Record<Field, number> = {
  name: 225,
  mtime: 166,
  ctime: 166,
  subFileCount: 112,
  size: 110,
  words: 98,
  id: 230,
  path: 270,
};
export class WordCounts {
  private observer?: IntersectionObserver;
  private cells = new Map<HTMLElement, Item>();
  private queue = new Set<HTMLElement>();
  private cache = new Map<string, string>();
  private running = 0;
  reset() {
    this.observer?.disconnect();
    this.observer = undefined;
    this.queue.clear();
    this.cells.clear();
  }
  watch(cell: HTMLElement, item: Item, grid: HTMLElement) {
    this.observer ??= new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const el = e.target as HTMLElement;
          if (e.isIntersecting && this.cells.has(el)) this.queue.add(el);
          else this.queue.delete(el);
        }
        this.pump();
      },
      { root: grid },
    );
    this.cells.set(cell, item);
    this.observer.observe(cell);
  }
  private pump() {
    while (this.queue.size && this.running < 4) {
      const el = this.queue.values().next().value!;
      this.queue.delete(el);
      const item = this.cells.get(el);
      if (!item) continue;
      this.observer?.unobserve(el);
      const key = item.id + ":" + item.mtime;
      if (item.mtime && this.cache.has(key)) {
        el.textContent = this.cache.get(key)!;
        continue;
      }
      this.running++;
      void read("block/getTreeStat", { id: item.id })
        .then((data) => {
          if (!this.cells.has(el)) return;
          el.textContent = String(data.stat.wordCount);
          if (this.cache.size >= 2000)
            this.cache.delete(this.cache.keys().next().value!);
          if (item.mtime) this.cache.set(key, el.textContent);
        })
        .catch(() => (el.textContent = "—"))
        .finally(() => {
          this.running--;
          this.pump();
        });
    }
  }
}
