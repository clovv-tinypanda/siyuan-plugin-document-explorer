import { getAllTabs } from "siyuan";
import type DocumentExplorer from "./index";

// Keep the host-specific tab menu and title DOM isolated from Explorer.
export class Locate {
  private target?: { id: string; head: HTMLElement };
  private timer?: number;
  private action?: HTMLElement;
  private buttons = new Map<HTMLElement, HTMLButtonElement>();
  constructor(
    private plugin: DocumentExplorer,
    private reveal: (id: string) => void,
  ) {}
  private capture = (e: MouseEvent) => {
    this.target = undefined;
    if (!(e.target instanceof Element) || typeof getAllTabs !== "function")
      return;
    const head = e.target.closest<HTMLElement>('[data-type="tab-header"]');
    if (!head) return;
    const tab = getAllTabs("Editor").find((t) => t.headElement === head);
    const model = tab?.model;
    const root =
      model && "editor" in model
        ? (model.editor as { protyle?: { block?: { rootID?: string } } })
            ?.protyle?.block?.rootID
        : undefined;
    const id =
      root ||
      tab?.panelElement?.querySelector<HTMLElement>(
        ".protyle-title[data-node-id]",
      )?.dataset.nodeId;
    if (id) this.target = { id, head };
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => (this.target = undefined), 1000);
  };
  private button() {
    const b = document.createElement("button");
    b.type = "button";
    b.innerHTML =
      '<svg class="b3-menu__icon"><use href="#iconDocExplorer"></use></svg>';
    b.setAttribute("aria-label", this.plugin.i18n.locate);
    return b;
  }
  private opened = (event: CustomEvent) => {
    const { menu, name } = event.detail;
    const hit = this.target;
    this.target = undefined;
    if (name !== "tab" || !hit?.head.isConnected) return;
    const items = (menu as HTMLElement).querySelector<HTMLElement>(
      ":scope > .b3-menu__items",
    );
    if (!items) return;
    this.closed();
    const b = (this.action = this.button());
    b.className = "b3-menu__item de-tab-locate";
    const label = document.createElement("span");
    label.className = "b3-menu__label";
    label.textContent = this.plugin.i18n.locate;
    b.append(label);
    b.onclick = (e) => {
      e.stopPropagation();
      window.siyuan.menus?.menu.remove();
      this.reveal(hit.id);
    };
    items.prepend(b);
  };
  private closed = () => {
    this.action?.remove();
    this.action = undefined;
  };
  private reference = (e: CustomEvent) => {
    const { menu, element } = e.detail;
    const id = element?.dataset.id;
    if (id)
      menu.addItem({
        icon: "iconDocExplorer",
        label: this.plugin.i18n.locate,
        click: () => this.reveal(id),
      });
  };
  sync = () => {
    for (const [title, b] of this.buttons)
      if (
        !title.isConnected ||
        !b.isConnected ||
        !this.plugin.prefs.titleButton
      ) {
        b.remove();
        this.buttons.delete(title);
      }
    if (!this.plugin.prefs.titleButton || typeof getAllTabs !== "function")
      return;
    for (const tab of getAllTabs("Editor")) {
      const title = tab.panelElement?.querySelector<HTMLElement>(
        ".protyle-title[data-node-id]",
      );
      if (!title || this.buttons.has(title)) continue;
      const b = this.button();
      b.className = "de-title-locate ariaLabel";
      b.contentEditable = "false";
      b.onmousedown = (e) => {
        e.preventDefault();
        e.stopPropagation();
      };
      b.onclick = (e) => {
        e.stopPropagation();
        const id = title.dataset.nodeId;
        if (id) this.reveal(id);
      };
      title.append(b);
      this.buttons.set(title, b);
    }
  };
  private frame = 0;
  private queue = () => {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(this.sync);
  };
  listen(enabled: boolean) {
    const bus = this.plugin.eventBus;
    const op = enabled ? "on" : "off";
    bus[op]("common-menu-open", this.opened);
    bus[op]("common-menu-closed", this.closed);
    bus[op]("open-menu-blockref", this.reference);
    for (const key of [
      "loaded-protyle-static",
      "loaded-protyle-dynamic",
      "switch-protyle",
      "destroy-protyle",
    ] as const)
      bus[op](key, this.queue);
    if (enabled) document.addEventListener("contextmenu", this.capture, true);
    else {
      document.removeEventListener("contextmenu", this.capture, true);
      clearTimeout(this.timer);
      cancelAnimationFrame(this.frame);
      this.closed();
      for (const b of this.buttons.values()) b.remove();
      this.buttons.clear();
    }
  }
}
