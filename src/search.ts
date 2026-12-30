import { read, notebooks, Item } from "./data";
import { Crumb, segment } from "./address";
export const scopes = ["here", "deep", "notebook", "everywhere"] as const;
export type Scope = (typeof scopes)[number];
export type Search = { scope: Scope; body: boolean; q: string };
export function highlight(el: HTMLElement, keyword: string) {
  const text = el.textContent || "";
  if (!keyword) return;
  const regex = new RegExp(
    keyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
    "gi",
  );
  let start = 0;
  el.replaceChildren();
  for (const match of text.matchAll(regex)) {
    const mark = document.createElement("mark");
    mark.textContent = match[0];
    el.append(text.slice(start, match.index), mark);
    start = match.index! + match[0].length;
  }
  el.append(text.slice(start));
}
export async function* lookup(
  { q, scope, body }: Search,
  trail: Crumb[],
  local: Item[],
  alive: () => boolean,
  resumePages: number,
  pageSize = 100,
  batch = 5,
) {
  const books = (await notebooks()).filter(
    (b) =>
      (!b.encrypted || b.unlocked) &&
      (scope === "everywhere" || b.id === trail[0]?.id),
  );
  if (!books.length) {
    yield { items: [] as Item[], more: false, page: 1 };
    return;
  }
  const prefix =
    (scope === "here" || scope === "deep") && trail.length > 1
      ? trail.at(-1)!.path.slice(0, -3)
      : "";
  const existing = new Map(local.map((x) => [x.id, x]));
  const found = new Map<string, Item>();
  const hits = new Map<string, string[]>();
  for (let page = 1; alive(); page++) {
    const res = await read("search/fullTextSearchBlock", {
      query: q,
      page,
      pageSize,
      method: 0,
      searchHPath: false,
      paths: books.map((b) => b.id + prefix),
      ...(!body ? { types: { document: true } } : {}),
    });
    if (!alive()) return;
    for (const book of books) {
      if (!alive()) return;
      const ids = new Set<string>();
      for (const block of res.blocks ?? []) {
        const id = block.rootID || block.id;
        if (
          block.box !== book.id ||
          !id ||
          (!body && block.type !== "NodeDocument") ||
          (prefix && !block.path?.startsWith(prefix + "/")) ||
          (scope === "here" && !existing.has(id))
        )
          continue;
        if (!found.has(id)) ids.add(id);
        if (!hits.has(id)) hits.set(id, []);
        const lines = hits.get(id)!;
        if (block.type !== "NodeDocument" && lines.length < 3) {
          const line = String(block.content || "")
            .replace(/<\/?mark>/gi, "")
            .replaceAll("&lt;", "<")
            .replaceAll("&gt;", ">")
            .replaceAll("&amp;", "&");
          const at = Math.max(
            0,
            line.toLowerCase().indexOf(q.toLowerCase()) - 55,
          );
          if (line) lines.push((at ? "…" : "") + line.slice(at, at + 160));
        }
      }
      if (!ids.size) continue;
      const data = await read("filetree/getDocPaths", {
        notebook: book.id,
        ids: [...ids],
        includeIcons: true,
      });
      if (!alive()) return;
      for (const d of data.documents ?? []) {
        if (!ids.has(d.id)) continue;
        const parts = d.segments.map((s: { text: string }) => s.text);
        const name = parts.pop() || d.title.text;
        const folder = "/" + [book.name, ...parts].map(segment).join("/");
        found.set(d.id, {
          id: d.id,
          path: d.path,
          name,
          icon: typeof data.icons?.[d.id] === "string" ? data.icons[d.id] : "",
          subFileCount: 0,
          partialMetadata: !existing.has(d.id),
          ...existing.get(d.id),
          folder,
          hits: hits.get(d.id),
          keyword: q,
        });
      }
    }
    const more = page < res.pageCount && !!res.blocks?.length;
    if (!more || (page >= resumePages && page % batch === 0))
      yield { items: [...found.values()], more, page };
    if (!more) return;
  }
}
