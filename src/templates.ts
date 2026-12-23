import { fetchSyncPost, showMessage } from "siyuan";
import { Target } from "./manage";
import { read } from "./data";
import type Plugin from "./index";
const nameOf = (path: string) => path.split("/").pop()!.replace(/\.md$/i, "");
export async function templates(plugin: Plugin): Promise<string[]> {
  const data: { path: string; isDir: boolean }[] = await read(
    "template/manage",
    { action: "list", path: "" },
  );
  const files = data
    .filter((x) => !x.isDir && /\.md$/i.test(x.path))
    .map((x) => x.path);
  const recent = plugin.prefs.recentTemplates.filter((x) => files.includes(x));
  if (recent.length !== plugin.prefs.recentTemplates.length) {
    plugin.prefs.recentTemplates = recent;
    plugin.save();
  }
  return files;
}
export async function fromTemplate(
  plugin: Plugin,
  target: Target,
  title: string,
  path: string,
) {
  const id = (window as any).Lute.NewNodeID();
  const res = await fetchSyncPost("/api/filetree/createDocByParent", {
    notebook: target.book,
    parentID: target.parent ?? null,
    id,
    title: { format: "plain", text: title },
    markdown: "",
    docCreateTemplatePath: path,
  }).catch(() => null);
  if (!res || res.code !== 0) {
    const committed =
      (res?.data as { commitState?: string } | undefined)?.commitState ===
        "committed" ||
      (await read("block/getBlockInfo", { id }).catch(() => null))?.rootID ===
        id;
    showMessage(
      committed ? plugin.i18n.partial : plugin.i18n.checkCreate,
      6000,
    );
    return committed ? id : undefined;
  }
  plugin.prefs.recentTemplates = [
    path,
    ...plugin.prefs.recentTemplates.filter((x) => x !== path),
  ].slice(0, 5);
  plugin.save();
  return res.data?.id || id;
}
export function picker(
  plugin: Plugin,
  files: string[],
  dest: string,
  submit: (path: string, title: string) => void,
  initial = "",
) {
  const t = plugin.i18n;
  const dialog = document.createElement("dialog");
  dialog.className = "de-template";
  dialog.setAttribute("aria-label", t.template);
  const el = (tag: string, text = "") => {
    const e = document.createElement(tag);
    e.textContent = text;
    return e;
  };
  const btn = (text: string, action: () => void) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = text;
    b.onclick = action;
    return b;
  };
  const header = el("header", t.template);
  header.append(btn("×", () => dialog.close()));
  const input = document.createElement("input"),
    title = document.createElement("input");
  input.placeholder = t.searchTemplates;
  title.placeholder = t.docName;
  for (const field of [input, title]) {
    field.className = "b3-text-field";
    field.setAttribute("aria-label", field.placeholder);
  }
  const main = el("main"),
    nav = el("nav"),
    list = el("section");
  main.append(nav, list);
  const footer = el("footer");
  let selected = initial,
    dir = "",
    edited = false;
  const create = btn(t.createDoc, () => {
    if (!selected || !title.value.trim() || !dialog.open) return;
    dialog.close();
    submit(selected, title.value.trim());
  });
  create.className = "b3-button";
  const sync = () => (create.disabled = !selected || !title.value.trim());
  title.oninput = () => {
    edited = !!title.value;
    sync();
  };
  const focus = () => {
    title.focus();
    title.select();
  };
  function draw() {
    const source = dir === "/" ? plugin.prefs.recentTemplates : files;
    const visible = source.filter(
      (x) =>
        (dir === "/" || x.startsWith(dir)) &&
        x.toLowerCase().includes(input.value.trim().toLowerCase()),
    );
    if (!visible.includes(selected)) selected = "";
    list.replaceChildren();
    for (const path of visible) {
      const row = btn(nameOf(path), () => {
        selected = path;
        if (!edited) title.value = nameOf(path);
        list
          .querySelector("[aria-pressed=true]")
          ?.setAttribute("aria-pressed", "false");
        row.setAttribute("aria-pressed", "true");
        sync();
      });
      row.title = path;
      row.setAttribute("aria-pressed", String(path === selected));
      if (path.includes("/"))
        row.append(el("small", path.slice(0, path.lastIndexOf("/"))));
      row.ondblclick = focus;
      list.append(row);
    }
    if (!visible.length) list.append(el("p", t.empty));
    sync();
  }
  const dirs = new Set(["", "/"]);
  for (const file of files) {
    let prefix = "";
    for (const part of file.split("/").slice(0, -1)) {
      prefix += part + "/";
      dirs.add(prefix);
    }
  }
  for (const d of dirs) {
    const b = btn(
      d === "/" ? t.recentTemplates : d ? d.split("/").at(-2)! : t.allTemplates,
      () => {
        dir = d;
        nav
          .querySelector("[aria-pressed=true]")
          ?.setAttribute("aria-pressed", "false");
        b.setAttribute("aria-pressed", "true");
        draw();
      },
    );
    b.style.paddingLeft = 12 + Math.max(0, d.split("/").length - 2) * 14 + "px";
    b.setAttribute("aria-pressed", String(!d));
    nav.append(b);
  }
  input.oninput = draw;
  footer.append(
    btn(t.cancel, () => dialog.close()),
    create,
  );
  const label = el("label", t.docName);
  label.append(title);
  const location = el("div", t.destination + "　" + dest);
  location.title = dest;
  dialog.append(header, input, main, label, location, footer);
  dialog.onkeydown = (e) => {
    e.stopPropagation();
    if (!e.isComposing && e.key === "Enter" && e.target === title)
      create.click();
  };
  dialog.onclose = () => dialog.remove();
  document.body.append(dialog);
  title.value = initial ? nameOf(initial) : "";
  draw();
  dialog.showModal();
  if (initial) focus();
  else input.focus();
  return dialog;
}
