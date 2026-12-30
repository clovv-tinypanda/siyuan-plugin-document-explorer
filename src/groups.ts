import type { Item } from "./data";
export const grouping = [
  "ungrouped",
  "byUpdated",
  "byCreated",
  "byKind",
  "byName",
  "bySize",
] as const;
export type Grouping = (typeof grouping)[number];
const dates = ["today", "yesterday", "thisWeek", "thisMonth", "earlier"];
const sizes = ["< 10 KB", "10 KB – < 100 KB", "100 KB – < 1 MB", "≥ 1 MB"];
const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
const boundary = "阿芭擦搭蛾发噶哈击喀垃妈拿哦啪期然撒塌挖昔压匝";
const initials = "ABCDEFGHJKLMNOPQRSTWXYZ";
const pinyin = new Intl.Collator("zh-CN-u-co-pinyin");
function initial(name: string) {
  const c = name.trim()[0] || "";
  if (/[0-9]/.test(c)) return "digits";
  if (/[a-z]/i.test(c)) return c.toUpperCase();
  if (/\p{Script=Han}/u.test(c)) {
    for (let i = boundary.length - 1; i >= 0; i--)
      if (pinyin.compare(c, boundary[i]) >= 0) return initials[i];
  }
  return "others";
}
export function groups(
  items: Item[],
  mode: Grouping,
  t: Record<string, string>,
) {
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  const ago = (days: number) =>
    new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() - days,
    ).getTime() / 1000;
  const starts = [
    ago(0),
    ago(1),
    ago((now.getDay() + 6) % 7),
    ago(now.getDate() - 1),
    0,
  ];
  const keys =
    mode === "byName"
      ? [...letters, "digits", "others"]
      : mode === "bySize"
        ? sizes
        : mode === "byKind"
          ? ["withChildren", "noChildren"]
          : dates;
  const map = new Map([...keys, "unknown"].map((k) => [k, [] as Item[]]));
  for (const x of items) {
    let k: string | undefined;
    if (mode === "byName") k = initial(x.name);
    else if (mode === "byKind")
      k = x.partialMetadata
        ? undefined
        : x.subFileCount
          ? "withChildren"
          : "noChildren";
    else if (mode === "bySize")
      k =
        x.size == null
          ? undefined
          : sizes[
              [10240, 102400, 1048576, Infinity].findIndex((n) => x.size! < n)
            ];
    else {
      const time = mode === "byUpdated" ? x.mtime : x.ctime;
      if (time) k = dates[starts.findIndex((n) => time >= n)];
    }
    map.get(k || "unknown")!.push(x);
  }
  return [...map]
    .filter(([, v]) => v.length)
    .map(([key, list]) => ({ key, label: t[key] || key, list }));
}
