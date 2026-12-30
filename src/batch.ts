import type Plugin from "./index";
import { Item, children, read } from "./data";
import { element, action, form } from "./tools";
import { showMessage, openEmoji } from "siyuan";
type Rename = { id: string; old: string; next: string };
type Job = { book: string; path: string; rows: Rename[] };
type Change = (fn: () => Promise<void>) => Promise<void>;
const rules = [
  "prefix",
  "suffix",
  "replaceText",
  "numbering",
  "removeText",
  "regex",
];
export function conflicts(rows: Rename[], all: Item[]) {
  const used = new Set(all.map((x) => x.name.trim().normalize()));
  const counts = new Map<string, number>();
  for (const r of rows) {
    const key = r.next.normalize();
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return rows.map(
    (r) =>
      !r.next.trim() ||
      r.next.length > 512 ||
      /[\r\n\0]/.test(r.next) ||
      (r.old !== r.next &&
        (used.has(r.next.normalize()) || counts.get(r.next.normalize())! > 1)),
  );
}
// Keep arbitrary expressions away from the UI thread and bound execution time.
function regexNames(names: string[], pattern: string, replacement: string) {
  const url = URL.createObjectURL(
    new Blob(
      [
        `onmessage=({data:[names,p,r]})=>{
 try{const re=new RegExp(p,'gu');postMessage(names.map(n=>n.replace(re,r).slice(0,513)))}catch{postMessage(null)}}`,
      ],
      { type: "text/javascript" },
    ),
  );
  return new Promise<string[]>((resolve, reject) => {
    const w = new Worker(url);
    const finish = (values?: string[]) => {
      clearTimeout(timer);
      w.terminate();
      values ? resolve(values) : reject();
    };
    const timer = setTimeout(() => finish(), 800);
    w.onerror = () => finish();
    w.onmessage = (e) => finish(e.data);
    w.postMessage([names, pattern, replacement]);
  }).finally(() => URL.revokeObjectURL(url));
}
export class Batch {
  undo?: Job;
  private dialog?: HTMLDialogElement;
  private stopped = false;
  constructor(
    private plugin: Plugin,
    private change: Change,
  ) {}
  close() {
    this.stopped = true;
    this.dialog?.close();
  }
  private show(title: string) {
    this.dialog?.close();
    return (this.dialog = form(title));
  }
  private async execute(job: Job, icon?: string) {
    if (this.stopped) return;
    const t = this.plugin.i18n;
    await this.change(async () => {
      const current = await children(job.book, job.path);
      const names = new Map(current.map((x) => [x.id, x.name]));
      if (
        job.rows.some((r) => names.get(r.id) !== r.old) ||
        (icon === undefined && conflicts(job.rows, current).some(Boolean))
      ) {
        showMessage(t.changedElsewhere);
        return;
      }
      if (this.stopped) return;
      const d = this.show(icon === undefined ? t.batchRename : t.batchIcon);
      const progress = element("progress"),
        stats = element("div"),
        failed = element("div", "", "de-failures");
      const reverse: Rename[] = [];
      progress.max = job.rows.length;
      progress.value = 0;
      d.append(progress, stats, failed);
      d.showModal();
      let count = 0;
      for (const r of job.rows) {
        if (this.stopped || !d.open) break;
        try {
          if (icon === undefined) {
            await read("filetree/renameDocByID", { id: r.id, title: r.next });
            reverse.push({ id: r.id, old: r.next, next: r.old });
          } else {
            let next = icon;
            if (/^(?:\/)?api\/icon\/getDynamicIcon\?/.test(icon)) {
              const params = new URLSearchParams(icon.split("?")[1]);
              if (params.get("type") === "8") {
                params.set("id", r.id);
                next = "/api/icon/getDynamicIcon?" + params;
              }
            }
            await read("attr/setBlockAttrs", {
              id: r.id,
              attrs: { icon: next },
            });
          }
          count++;
        } catch {
          failed.append(element("p", r.old));
        }
        progress.value++;
        stats.textContent = progress.value + " / " + progress.max;
      }
      if (reverse.length)
        this.undo = this.undo === job ? undefined : { ...job, rows: reverse };
      progress.remove();
      stats.textContent =
        t.doneCount +
        " " +
        count +
        " · " +
        t.failCount +
        " " +
        (job.rows.length - count);
      if (!d.open && !this.stopped) showMessage(stats.textContent);
    });
  }
  private confirm(job: Job, icon?: string) {
    const t = this.plugin.i18n;
    const d = this.show(t.verifyBatch);
    const list = element("section");
    if (icon !== undefined)
      d.append(
        element(
          "strong",
          icon ? this.plugin.i18n.batchIcon : this.plugin.i18n.resetIcon,
        ),
      );
    for (const r of job.rows)
      list.append(
        element("div", icon === undefined ? r.old + " → " + r.next : r.old),
      );
    const foot = element("footer");
    foot.append(
      action(t.cancel, () => d.close()),
      action(t.applyChanges, () => {
        d.close();
        void this.execute(job, icon);
      }),
    );
    d.append(list, foot);
    d.showModal();
  }
  revert() {
    if (this.undo) this.confirm(this.undo);
  }
  icons(
    items: Item[],
    book: string,
    path: string,
    position: { x: number; y: number },
    reset = false,
  ) {
    const apply = (icon: string) => {
      if (this.stopped || typeof icon !== "string") return;
      const job = {
        book,
        path,
        rows: items.map((x) => ({ id: x.id, old: x.name, next: x.name })),
      };
      if (this.plugin.prefs.confirmBatch) this.confirm(job, icon);
      else void this.execute(job, icon);
    };
    if (reset) apply("");
    else openEmoji({ position, targetID: items[0].id, selectedCB: apply });
  }
  rename(items: Item[], all: Item[], book: string, path: string) {
    const t = this.plugin.i18n;
    const d = this.show(t.batchRename);
    const mode = element("select", "", "b3-select");
    for (const key of rules) mode.append(new Option(t[key], key));
    const fields = element("div", "", "de-fields"),
      list = element("section"),
      status = element("div"),
      foot = element("footer");
    let rows: Rename[] = [],
      seq = 0,
      timer: number | undefined;
    const submit = action(t.applyChanges, () => {
      if (!submit.disabled)
        this.confirm({
          book,
          path,
          rows: rows.filter((r) => r.next !== r.old),
        });
    });
    const field = (label: string, initial = "", max = 256) => {
      const input = element("input", "", "b3-text-field");
      input.placeholder = label;
      input.setAttribute("aria-label", label);
      input.value = initial;
      input.maxLength = max;
      const caption = element("label", label);
      caption.append(input);
      fields.append(caption);
      return input;
    };
    let first: HTMLInputElement,
      second: HTMLInputElement,
      sep: HTMLInputElement;
    const update = () => {
      clearTimeout(timer);
      submit.disabled = true;
      const token = ++seq,
        key = mode.value,
        a = first.value,
        b = second?.value ?? "";
      const names = items.map((x) => x.name);
      const draw = async () => {
        try {
          if (
            !a ||
            (key === "numbering" &&
              (!/^\d{1,9}$/.test(a) || !/^([1-9]|10)$/.test(b)))
          )
            throw Error();
          const next =
            key === "regex"
              ? await regexNames(names, a, b)
              : names.map((name, i) => {
                  switch (key) {
                    case "prefix":
                      return a + name;
                    case "suffix":
                      return name + a;
                    case "numbering":
                      return (
                        String(Number(a) + i).padStart(Number(b), "0") +
                        sep.value +
                        name
                      );
                    case "removeText":
                      return name.split(a).join("");
                    default:
                      return name.split(a).join(b);
                  }
                });
          if (seq !== token || !d.isConnected) return;
          rows = items.map((x, i) => ({
            id: x.id,
            old: x.name,
            next: next[i].trim(),
          }));
          const bad = conflicts(rows, all);
          const count = rows.filter((r) => r.old !== r.next).length;
          list.replaceChildren();
          for (const [i, r] of rows.entries()) {
            const el = element("div", "", "de-pair");
            el.append(element("span", r.old), element("span", r.next));
            if (bad[i]) el.classList.add("de-error");
            list.append(el);
          }
          status.textContent = bad.some(Boolean)
            ? t.conflict
            : count
              ? count + " / " + items.length
              : t.noChange;
          submit.disabled = bad.some(Boolean) || !count;
        } catch {
          if (token === seq) {
            list.replaceChildren();
            for (const name of names) {
              const el = element("div", "", "de-pair");
              el.append(element("span", name), element("span", "—"));
              list.append(el);
            }
            status.textContent = t.invalidRule;
          }
        }
      };
      timer = window.setTimeout(draw, key === "regex" ? 240 : 80);
    };
    const build = () => {
      fields.replaceChildren();
      const key = mode.value;
      if (key === "numbering") {
        first = field(t.startAt, "1", 9);
        second = field(t.pad, "3", 2);
        sep = field(t.separator, " - ", 30);
      } else {
        first = field(["prefix", "suffix"].includes(key) ? t[key] : t.findText);
        if (["regex", "replaceText"].includes(key))
          second = field(t.replaceWith);
      }
      update();
      first.focus();
    };
    fields.oninput = update;
    mode.onchange = build;
    const head = element("div", "", "de-pair");
    head.append(element("strong", t.oldName), element("strong", t.newName));
    foot.append(
      status,
      action(t.cancel, () => d.close()),
      submit,
    );
    d.append(mode, fields, head, list, foot);
    d.showModal();
    build();
  }
}
