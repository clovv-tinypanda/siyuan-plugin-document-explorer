import { highlight } from "./search";
import type DocumentExplorer from "./index";
import { Item, read } from "./data";
import { glyph } from "./icons";
import { openDocument } from "./opener";

function el(tag: string, text = "") {
  const n = document.createElement(tag);
  n.textContent = text;
  return n;
}
function date(value?: string) {
  return (
    value
      ?.match(/^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)/)
      ?.slice(1)
      .join("")
      .replace(/(....)(..)(..)(..)(..)(..)/, "$1-$2-$3 $4:$5:$6") ?? "—"
  );
}

// Only recreate presentation elements. Never mount editor HTML or load remote media.
function excerpt(
  body: HTMLElement,
  data: { content: string; blockCount: number },
  empty: string,
  more: string,
  keyword = "",
) {
  if (typeof data.content !== "string") throw Error("Missing content");
  const tpl = document.createElement("template");
  tpl.innerHTML = data.content;
  tpl.content
    .querySelectorAll(
      ".protyle-attr,script,style,iframe,object,embed,svg,button",
    )
    .forEach((n) => n.remove());
  const blocks = Array.from(tpl.content.children);
  let left = 24000;
  function copy(node: Node, parent: HTMLElement, depth = 0) {
    if (left <= 0 || depth > 32) return;
    if (node.nodeType === Node.TEXT_NODE) {
      const text =
        node.textContent?.replaceAll("\u200b", "").slice(0, left) ?? "";
      if (keyword && text.toLowerCase().includes(keyword.toLowerCase())) {
        const span = el("span", text);
        highlight(span, keyword);
        parent.append(span);
      } else parent.append(text);
      left -= text.length;
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE || !(node instanceof Element))
      return;
    const type = node.getAttribute("data-type") ?? "";
    if (node.tagName === "IMG") {
      const src =
        node.getAttribute("data-src") || node.getAttribute("src") || "";
      if (
        /^\/?assets\/[\w./-]+\.(png|webp|jpe?g|gif|avif)$/i.test(src) &&
        !src.includes("..")
      ) {
        const image = document.createElement("img");
        image.loading = "lazy";
        image.src = "/" + src.replace(/^\//, "");
        parent.append(image);
      } else parent.append(node.getAttribute("alt") || "▧");
      return;
    }
    const tag =
      type === "NodeHeading"
        ? "h3"
        : type === "NodeBlockquote"
          ? "blockquote"
          : type === "NodeCodeBlock"
            ? "pre"
            : type === "NodeListItem"
              ? "li"
              : type === "NodeList"
                ? "ul"
                : type === "strong"
                  ? "strong"
                  : type === "em"
                    ? "em"
                    : type === "code"
                      ? "code"
                      : /^(TABLE|TBODY|THEAD|TR|TD|TH|BR|DIV|P|HR)$/.test(
                            node.tagName,
                          )
                        ? node.tagName
                        : "span";
    const out = el(tag);
    parent.append(out);
    for (const child of node.childNodes) copy(child, out, depth + 1);
  }
  for (const block of blocks.slice(0, 60)) copy(block, body);
  if (!body.textContent?.trim() && !body.querySelector("img"))
    body.append(el("p", empty));
  if (left <= 0 || blocks.length > 60 || data.blockCount > blocks.length)
    body.append(el("small", more));
}
export class Preview {
  readonly panel = el("aside");
  private timer?: number;
  private seq = 0;
  private details = false;
  private key = "";
  overrideMode?: "always" | "off";
  constructor(
    private plugin: DocumentExplorer,
    private close: () => void,
    private openItem?: (item: Item) => void,
  ) {
    this.panel.className = "de-preview";
    this.panel.hidden = true;
  }
  reset() {
    this.seq++;
    clearTimeout(this.timer);
    this.key = "";
    this.panel.replaceChildren();
    this.panel.hidden = true;
  }
  show(
    item: Item | undefined,
    path: string,
    multi: boolean,
    details = this.details,
    delay = 160,
  ) {
    const mode = this.overrideMode ?? this.plugin.prefs.preview;
    const key = JSON.stringify([
      mode,
      item?.keyword,
      item?.hits,
      item?.id,
      path,
      multi,
      details,
    ]);
    if (this.key === key) return;
    this.reset();
    this.key = key;
    this.details = details;
    if (mode === "off" || (mode === "auto" && !item)) return;
    const t = this.plugin.i18n;
    const head = el("header"),
      body = el("section");
    const tab = (title: string, selected: boolean) => {
      const b = el("button", title);
      b.setAttribute("aria-pressed", String(selected));
      b.onclick = () => this.show(item, path, multi, title === t.details);
      return b;
    };
    const close = el("button");
    close.append(glyph("clear"));
    close.title = t.closePreview;
    close.onclick = this.close;
    head.append(tab(t.preview, !details), tab(t.details, details), close);
    this.panel.hidden = false;
    this.panel.append(head, body);
    if (!item) {
      body.textContent = multi ? t.multiPreview : t.selectDoc;
      return;
    }
    const title = el("h2", item.name),
      content = el("article", t.loading);
    const open = el("button", t.open);
    open.onclick = () =>
      this.openItem ? this.openItem(item) : openDocument(this.plugin, item.id);
    body.append(title);
    if (item.keyword && !details) {
      highlight(title, item.keyword);
      for (const line of item.hits ?? []) {
        const snippet = el("p", line);
        snippet.className = "de-hit";
        highlight(snippet, item.keyword);
        body.append(snippet);
      }
    }
    body.append(content);
    this.panel.append(open);
    const seq = this.seq,
      id = item.id;
    this.timer = window.setTimeout(async () => {
      try {
        if (details) {
          const [info, stats] = await Promise.all([
            read("block/getDocInfo", { id }),
            read("block/getTreeStat", { id }).catch(() => null),
          ]);
          if (seq !== this.seq) return;
          content.replaceChildren();
          const fields = [
            [t.addressLabel, path],
            ["ID", id],
            [t.created, date(id)],
            [t.updated, date(info.ial?.updated)],
            [t.childCount, info.subFileCount],
            [t.references, info.refCount],
            [t.words, stats?.stat?.wordCount],
            [t.blocks, stats?.stat?.blockCount],
          ];
          for (const [name, value] of fields)
            if (value != null)
              content.append(el("small", name), el("div", String(value)));
        } else {
          const data = await read("filetree/getDoc", { id, mode: 0, size: 60 });
          if (seq !== this.seq) return;
          content.replaceChildren();
          excerpt(content, data, t.noPreview, t.morePreview, item.keyword);
          if (item.keyword) {
            const text = content.textContent || "";
            body.querySelectorAll(".de-hit").forEach((hit) => {
              if (text.includes(hit.textContent || "")) hit.remove();
            });
          }
        }
      } catch {
        if (seq === this.seq) content.textContent = t.unavailable;
      }
    }, delay);
  }
}
