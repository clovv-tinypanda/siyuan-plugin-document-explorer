import { Plugin, Setting, openTab, showMessage } from "siyuan";
import { Explorer } from "./view";

const type = "explorer";
const file = "explorer.json";
const icon = "iconDocExplorer";
export default class DocumentExplorer extends Plugin {
  prefs = {
    auto: false,
    status: true,
    size: 72,
    sort: "original",
    book: "",
    doc: "",
    scroll: 0,
    selected: "",
  };
  private views = new Map<Element, Explorer>();
  private ready!: Promise<void>;
  private timer?: number;
  private writes = Promise.resolve();
  private stopped = false;
  private pending = false;

  onload() {
    const owner = this;
    this.ready = this.loadData(file)
      .then((data) => {
        if (data && typeof data === "object") {
          for (const key of Object.keys(
            this.prefs,
          ) as (keyof typeof this.prefs)[]) {
            if (typeof data[key] === typeof this.prefs[key])
              Object.assign(this.prefs, { [key]: data[key] });
          }
          this.prefs.size = Math.max(32, Math.min(128, this.prefs.size));
          if (
            !["ascending", "descending", "original"].includes(this.prefs.sort)
          )
            this.prefs.sort = "original";
        }
        this.settings();
      })
      .catch(() => {
        this.settings();
        showMessage(this.i18n.error);
      });
    this.addIcons(
      '<symbol id="iconDocExplorer" viewBox="0 0 32 32"><path d="M2 2h12v12H2zM18 2h12v12H18zM2 18h12v12H2zM18 18h12v12H18z"/></symbol>',
    );
    this.addTab({
      type,
      init() {
        const el = this.element;
        const view = new Explorer(el, owner);
        owner.views.set(el, view);
        void owner.ready.then(() => {
          if (owner.views.get(el) === view) view.start();
        });
      },
      destroy() {
        owner.views.get(this.element)?.dispose();
        owner.views.delete(this.element);
      },
    });
    this.addTopBar({
      icon,
      title: this.i18n.explorer,
      position: "left",
      callback: () => this.launch(),
    });
    this.addCommand({
      langKey: "explorer",
      hotkey: "",
      callback: () => this.launch(),
    });
    this.eventBus.on("ws-main", this.onChange);
  }

  async onLayoutReady() {
    await this.ready;
    if (!this.stopped && this.prefs.auto && !this.getOpenedTab()[type]?.length)
      this.launch();
  }

  private async launch() {
    if (this.pending) return;
    this.pending = true;
    try {
      await openTab({
        app: this.app,
        custom: {
          id: this.name + type,
          icon,
          title: "Document Explorer",
          data: {},
        },
        removeCurrentTab: false,
        openNewTab: false,
      });
    } finally {
      this.pending = false;
    }
  }

  private onChange = (event: CustomEvent) => {
    if (
      /doc|notebook|rename|sort|move|icon|attr|syncfin/i.test(
        event.detail?.cmd ?? "",
      )
    )
      this.views.forEach((view) => view.schedule());
  };

  save(immediate = false) {
    clearTimeout(this.timer);
    const flush = () => {
      this.timer = undefined;
      const value = { ...this.prefs };
      this.writes = this.writes
        .then(async () => {
          await this.saveData(file, value);
        })
        .catch(() => {
          showMessage(this.i18n.saveError);
        });
    };
    if (immediate) flush();
    else this.timer = window.setTimeout(flush, 300);
  }

  private settings() {
    this.setting = new Setting({});
    for (const key of ["auto", "status", "size"] as const) {
      this.setting.addItem({
        title: this.i18n[key],
        createActionElement: () => {
          const input = document.createElement("input");
          if (key === "size") {
            Object.assign(input, {
              type: "range",
              min: "32",
              max: "128",
              step: "8",
              value: this.prefs.size,
            });
          } else
            Object.assign(input, {
              type: "checkbox",
              className: "b3-switch",
              checked: this.prefs[key],
            });
          input.onchange = () => {
            if (key === "size") this.prefs.size = Number(input.value);
            else this.prefs[key] = input.checked;
            this.views.forEach((v) => v.style());
            this.save(true);
          };
          return input;
        },
      });
    }
  }

  onunload() {
    this.stopped = true;
    this.eventBus.off("ws-main", this.onChange);
    this.views.forEach((view) => view.dispose());
    this.views.clear();
    if (this.timer) this.save(true);
  }
}
