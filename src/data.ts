import { fetchSyncPost } from "siyuan";

export interface Item {
  folder?: string;
  partialMetadata?: boolean;
  hits?: string[];
  keyword?: string;
  id: string;
  name: string;
  icon: string;
  path: string;
  subFileCount: number;
  ctime?: number;
  mtime?: number;
  size?: number;
  hSize?: string;
  closed?: boolean;
  encrypted?: boolean;
  unlocked?: boolean;
}

export async function read(route: string, body: Record<string, unknown> = {}) {
  const result = await fetchSyncPost("/api/" + route, body);
  if (!result || result.code !== 0) throw new Error(route);
  return result.data;
}

export async function notebooks(): Promise<Item[]> {
  return ((await read("notebook/lsNotebooks")).notebooks ?? []).filter(
    (n: Item) => !n.closed,
  );
}

export async function children(
  notebook: string,
  path: string,
): Promise<Item[]> {
  const { files } = await read("filetree/listDocsByPath", {
    notebook,
    path,
    maxListCount: 0,
    ignoreMaxListHint: true,
  });
  return (files ?? []).map((f: Item) => ({
    ...f,
    name: f.name.replace(/\.sy$/, ""),
  }));
}

export function iconFor(item: Item, book: boolean) {
  const span = document.createElement("span");
  span.className = "de-icon";
  const kind = book ? "note" : item.subFileCount ? "folder" : "file";
  const fallback = { note: "1f5c3", folder: "1f4d1", file: "1f4c4" }[kind];
  const original = window.siyuan?.storage?.["local-images"]?.[kind];
  const candidates = [item.icon, original, fallback];
  function next() {
    while (candidates.length) {
      const value = candidates.shift();
      if (!value) continue;
      if (/^[\da-f]{1,6}(-[\da-f]{1,6})*$/i.test(value)) {
        const codes = value.split("-").map((s: string) => parseInt(s, 16));
        if (codes.length > 32 || codes.some((c: number) => c > 0x10ffff))
          continue;
        span.textContent = String.fromCodePoint(...codes);
        return;
      }
      if (
        !value.includes("/") &&
        /\p{Extended_Pictographic}/u.test(value) &&
        !value.includes(".")
      ) {
        span.textContent = value;
        return;
      }
      let src = "";
      if (/^\/?api\/icon\/getDynamicIcon\?/.test(value)) {
        const params = new URLSearchParams(
          value.slice(value.indexOf("?") + 1).replaceAll("&amp;", "&"),
        );
        if (params.get("type") === "8") params.set("id", item.id);
        src = "/api/icon/getDynamicIcon?" + params;
      } else if (
        /\.(png|gif|jpe?g|svg|webp|avif|ico)$/i.test(value) &&
        !/[:\\?#]|\.\./.test(value)
      ) {
        src = "/emojis/" + value.split("/").map(encodeURIComponent).join("/");
      }
      if (!src) continue;
      const img = document.createElement("img");
      img.alt = "";
      img.loading = "lazy";
      if (src.startsWith("/api/")) img.dataset.dynamic = src;
      img.onerror = next;
      img.src = src;
      span.replaceChildren(img);
      return;
    }
  }
  next();
  return span;
}
