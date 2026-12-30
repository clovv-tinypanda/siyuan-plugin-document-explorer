import { Item, children, notebooks, iconFor, read } from "./data";
export type Crumb = { id: string; name: string; path: string };
export type Place = { trail: Crumb[]; selected: string; scroll: number };
export type Resolve = (book: string, doc: string) => Promise<Crumb[]>;
export const segment = (name: string) =>
  name
    .replaceAll("%", "%25")
    .replaceAll("/", "%2F")
    .replaceAll("\\", "%5C")
    .replace(/^\.{1,2}$/, (x) => "%2E".repeat(x.length));
export const pathOf = (trail: Crumb[]) =>
  "/" + trail.map((x) => segment(x.name)).join("/");
const list = (trail: Crumb[]) =>
  trail.length ? children(trail[0].id, trail.at(-1)!.path) : notebooks();
export async function byId(resolve: Resolve, id: string): Promise<Place> {
  const info = await read("block/getBlockInfo", { id });
  const root = info.rootID || id;
  const trail = await resolve(info.box, root);
  if ((await list(trail)).length) return { trail, selected: "", scroll: 0 };
  return { trail: trail.slice(0, -1), selected: root, scroll: 0 };
}
export function address(
  trail: Crumb[],
  t: Record<string, string>,
  resolve: Resolve,
  go: (place: Place) => void,
) {
  const input = document.createElement("input"),
    panel = document.createElement("div");
  input.className = "de-location";
  input.setAttribute("aria-label", t.address);
  panel.className = "de-suggestions";
  input.value = pathOf(trail);
  let seq = 0,
    timer = 0,
    active = -1;
  let choices: ((submit: boolean) => void)[] = [];
  const cache = new Map<string, Promise<Item[]>>();
  const close = () => {
    seq++;
    clearTimeout(timer);
    input.onblur = null;
    panel.remove();
    input.remove();
  };
  const done = (place: Place) => {
    close();
    go(place);
  };
  const reset = () => {
    panel.replaceChildren();
    active = -1;
    choices = [];
  };
  const feedback = (msg: string) => {
    reset();
    panel.textContent = msg;
  };
  function sync() {
    Array.from(panel.querySelectorAll("button")).forEach((b, i) =>
      b.classList.toggle("de-active", i === active),
    );
    panel.querySelector(".de-active")?.scrollIntoView({ block: "nearest" });
  }
  async function lookup(commit: boolean, base?: Crumb[], remaining?: string[]) {
    const token = ++seq;
    reset();
    try {
      const raw = input.value;
      const id = raw
        .trim()
        .match(/^(?:siyuan:\/\/blocks\/)?(\d{14}-[a-z0-9]{7})(?:[?#].*)?$/i);
      if (!base && id) {
        if (commit) {
          const result = await byId(resolve, id[1]);
          if (seq === token) done(result);
        }
        return;
      }
      const normalized = raw.replaceAll("\\", "/");
      const parts = remaining ?? normalized.replace(/^\/+/, "").split("/");
      const path = base ?? (normalized.startsWith("/") ? [] : [...trail]);
      for (let i = 0; i < parts.length; i++) {
        const part = parts[i],
          last = i === parts.length - 1;
        if (part === "..") {
          path.pop();
          continue;
        }
        if (part === "." || (!part && (!last || commit))) continue;
        const text = part
          .replace(/%2f/gi, "/")
          .replace(/%5c/gi, "\\")
          .replace(/%2e/gi, ".")
          .replace(/%25/gi, "%");
        const key = path.at(-1)?.id ?? "";
        if (!cache.has(key)) cache.set(key, list(path));
        const entries = await cache.get(key)!;
        if (seq !== token) return;
        const q = text.toLowerCase();
        const exact = entries.filter((item) => item.name === text);
        const matches = entries.filter((item) =>
          item.name.toLowerCase().includes(q),
        );
        const strict = commit || !last;
        const options = strict
          ? exact.length
            ? exact
            : matches.filter((x) => x.name.toLowerCase() === q)
          : matches.sort(
              (a, b) =>
                Number(b.name.toLowerCase().startsWith(q)) -
                Number(a.name.toLowerCase().startsWith(q)),
            );
        if (!options.length) return feedback(t.missing);
        const append = (item: Item) => [
          ...path,
          { id: item.id, name: item.name, path: path.length ? item.path : "/" },
        ];
        const finish = (item: Item) => {
          if (item.encrypted && !item.unlocked) return feedback(t.locked);
          const leaf = path.length && !item.subFileCount;
          done({
            trail: leaf ? path : append(item),
            selected: leaf ? item.id : "",
            scroll: 0,
          });
        };
        if (strict && options.length === 1) {
          const item = options[0];
          if (item.encrypted && !item.unlocked) return feedback(t.locked);
          if (last) return finish(item);
          path.push(append(item).at(-1)!);
          continue;
        }
        if (strict) panel.append(t.multiple);
        for (const item of options.slice(0, strict ? options.length : 10)) {
          const b = document.createElement("button");
          b.append(
            iconFor(item, !path.length),
            document.createTextNode(
              item.name + (strict ? " · " + item.id : ""),
            ),
          );
          const select = (submit: boolean) => {
            if (item.encrypted && !item.unlocked) return feedback(t.locked);
            if (!last)
              return void lookup(commit, append(item), parts.slice(i + 1));
            if (submit) return finish(item);
            const leaf = path.length && !item.subFileCount;
            input.value = pathOf(append(item)) + (leaf ? "" : "/");
            if (leaf) {
              reset();
              choices = [() => finish(item)];
              active = 0;
            } else void lookup(false, append(item), [""]);
          };
          b.onmousedown = (e) => e.preventDefault();
          b.onclick = () => select(true);
          choices.push(select);
          panel.append(b);
        }
        return;
      }
      if (commit) done({ trail: path, selected: "", scroll: 0 });
    } catch {
      if (token === seq) {
        cache.clear();
        feedback(t.missing);
      }
    }
  }
  input.onblur = close;
  input.oninput = () => {
    seq++;
    reset();
    clearTimeout(timer);
    timer = window.setTimeout(() => lookup(false), 150);
  };
  input.onkeydown = (e) => {
    e.stopPropagation();
    if (e.isComposing) return;
    if (e.key === "Escape") close();
    else if (e.key === "Enter") {
      clearTimeout(timer);
      if (active >= 0) choices[active](true);
      else void lookup(true);
    } else if (e.key === "Tab" && choices.length)
      choices[Math.max(active, 0)](false);
    else if (["ArrowUp", "ArrowDown"].includes(e.key) && choices.length) {
      active =
        active === -1
          ? e.key === "ArrowUp"
            ? choices.length - 1
            : 0
          : (active + (e.key === "ArrowUp" ? -1 : 1) + choices.length) %
            choices.length;
      sync();
    } else return;
    e.preventDefault();
  };
  return { input, panel, close };
}

export async function resolveTrail(
  book: string,
  doc: string,
  active = () => true,
) {
  const chain: Crumb[] = [];
  let id = doc;
  while (id) {
    if (!active) throw Error("Closed");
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
