import { children, notebooks, read, Item } from "./data";

export type Target = { book: string; parent?: string };

export async function create(target: Target, title: string): Promise<string> {
  if (!target.book)
    return (await read("notebook/createNotebook", { name: title })).notebook.id;
  const id = (window as any).Lute.NewNodeID();
  const data = await read("filetree/createDocByParent", {
    notebook: target.book,
    parentID: target.parent ?? null,
    id,
    title: { format: "plain", text: title },
    markdown: "",
  });
  return data.id;
}

export async function move(sources: string[], target: Target) {
  const info = await read("block/getBlockInfo", { id: sources[0] });
  if (!info?.path) throw Error("Source unavailable");
  const parent = target.parent
    ? await read("block/getBlockInfo", { id: target.parent })
    : null;
  if (target.parent && (!parent?.path || parent.box !== target.book))
    throw Error("Invalid destination");
  if (
    sources.some(
      (source) =>
        target.parent === source || parent?.path.split("/").includes(source),
    )
  )
    throw Error("Cycle");
  if (
    info.box === target.book &&
    (info.path.split("/").at(-2) || undefined) === target.parent
  )
    return;
  await read("filetree/moveDocsByID", {
    fromIDs: sources,
    toID: target.parent ?? target.book,
  });
}

export function chooseTarget(
  sources: Item[],
  t: Record<string, string>,
  submit: (dest: Target) => void,
) {
  const dialog = document.createElement("dialog");
  dialog.className = "de-dialog";
  const title = document.createElement("strong");
  title.textContent =
    t.move +
    " · " +
    sources
      .map((x) => x.name)
      .slice(0, 3)
      .join("、") +
    (sources.length > 3 ? "… (" + sources.length + ")" : "");
  const path = document.createElement("div");
  const list = document.createElement("div");
  list.className = "de-destinations";
  const footer = document.createElement("footer");
  const button = (name: string, callback: () => void) => {
    const b = document.createElement("button");
    b.className = "b3-button b3-button--outline";
    b.textContent = name;
    b.onclick = callback;
    return b;
  };
  const trail: Item[] = [];
  let request = 0;
  const accept = button(t.here, () => {
    if (!trail.length) return;
    dialog.close();
    submit({
      book: trail[0].id,
      parent: trail.length > 1 ? trail.at(-1)!.id : undefined,
    });
  });
  const up = button("↑ " + t.up, () => {
    trail.pop();
    load();
  });
  async function load() {
    const seq = ++request;
    up.disabled = !trail.length;
    accept.disabled = true;
    path.textContent = [t.home, ...trail.map((x) => x.name)].join(" › ");
    list.textContent = t.loading;
    try {
      const items = trail.length
        ? await children(
            trail[0].id,
            trail.length === 1 ? "/" : trail.at(-1)!.path,
          )
        : await notebooks();
      if (seq !== request) return;
      list.replaceChildren();
      for (const item of items) {
        const row = button(item.name + "  ›", () => {
          trail.push(item);
          load();
        });
        row.disabled =
          sources.some((s) => s.id === item.id) ||
          !!(item.encrypted && !item.unlocked);
        list.append(row);
      }
      if (!items.length) list.textContent = t.empty;
      accept.disabled = !trail.length;
    } catch {
      if (seq === request) list.textContent = t.error;
    }
  }
  footer.append(
    up,
    button(t.cancel, () => dialog.close()),
    accept,
  );
  dialog.append(title, path, list, footer);
  dialog.onclose = () => dialog.remove();
  document.body.append(dialog);
  dialog.showModal();
  load();
  return dialog;
}
