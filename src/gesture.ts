import type { Item } from "./data";
export type Drop = {
  element: HTMLElement;
  mode: "before" | "after" | "inside";
  item?: Item;
  level?: number;
};

export function gesture(
  e: PointerEvent,
  grid: HTMLElement,
  items: Item[],
  selection: Set<string>,
  choose: (ids: string[]) => void,
  drop: (sources: Item[], target: Drop) => void,
  done: () => void,
) {
  const root = grid.parentElement!;
  const source = (e.target as Element).closest<HTMLElement>(".de-tile");
  const origin = items[Number(source?.dataset.index)];
  const moving = origin
    ? selection.has(origin.id)
      ? items.filter((x) => selection.has(x.id))
      : [origin]
    : [];
  const ids = new Set(moving.map((x) => x.id));
  const base = e.ctrlKey || e.metaKey ? selection : new Set<string>();
  const bounds = grid.getBoundingClientRect();
  const x = e.clientX - bounds.left + grid.scrollLeft,
    y = e.clientY - bounds.top + grid.scrollTop;
  const overlay = document.createElement("div");
  overlay.className = source ? "de-drag" : "de-box";
  if (source)
    overlay.textContent =
      moving.length > 1 ? String(moving.length) : origin.name;
  let target: Drop | undefined,
    started = false,
    frame = 0,
    px = e.clientX,
    py = e.clientY;
  const abort = new AbortController(),
    signal = abort.signal;
  const clear = () => {
    if (target) delete target.element.dataset.drop;
    target = undefined;
  };
  // Geometry is relative to the scrollable grid and remains valid while scrolling.
  let boxes: { left: number; top: number; right: number; bottom: number }[] =
    [];
  let prior = selection;
  function draw() {
    const delta = py < bounds.top + 24 ? -14 : py > bounds.bottom - 24 ? 14 : 0;
    const oldScroll = grid.scrollTop;
    if (delta && py >= bounds.top && py <= bounds.bottom)
      grid.scrollTop += delta;
    if (source) {
      overlay.style.left = px + 12 + "px";
      overlay.style.top = py + 12 + "px";
      clear();
      const element = document
        .elementFromPoint(px, py)
        ?.closest<HTMLElement>("[data-index],[data-level]");
      if (element && root.contains(element)) {
        const item = items[Number(element.dataset.index)];
        if (item && !ids.has(item.id)) {
          const rect = element.getBoundingClientRect(),
            ratio = ["list", "table"].includes(root.dataset.layout ?? "")
              ? (py - rect.top) / rect.height
              : (px - rect.left) / rect.width;
          target = {
            element,
            item,
            mode: ratio < 0.18 ? "before" : ratio > 0.82 ? "after" : "inside",
          };
        } else if (element.dataset.level !== undefined)
          target = {
            element,
            level: Number(element.dataset.level),
            mode: "inside",
          };
        if (target) element.dataset.drop = target.mode;
      }
    } else {
      const a =
          Math.max(0, Math.min(grid.clientWidth, px - bounds.left)) +
          grid.scrollLeft,
        b =
          Math.max(0, Math.min(grid.clientHeight, py - bounds.top)) +
          grid.scrollTop;
      const left = Math.min(x, a),
        top = Math.min(y, b),
        right = Math.max(x, a),
        bottom = Math.max(y, b);
      Object.assign(overlay.style, {
        left: left + "px",
        top: top + "px",
        width: right - left + "px",
        height: bottom - top + "px",
      });
      const picked = new Set(base);
      for (let i = 0; i < boxes.length; i++) {
        const box = boxes[i];
        if (box.top >= bottom) break;
        if (box.left < right && box.right > left && box.bottom > top)
          picked.add(items[i].id);
      }
      if (
        prior.size !== picked.size ||
        [...picked].some((id) => !prior.has(id))
      ) {
        choose([...picked]);
        prior = picked;
      }
    }
    if (grid.scrollTop !== oldScroll) frame = requestAnimationFrame(draw);
  }
  function finish(commit = false) {
    if (signal.aborted) return;
    abort.abort();
    cancelAnimationFrame(frame);
    const destination = target;
    clear();
    overlay.remove();
    if (started) {
      if (grid.hasPointerCapture(e.pointerId))
        grid.releasePointerCapture(e.pointerId);
      const prevent = (event: Event) => {
        event.preventDefault();
        event.stopImmediatePropagation();
      };
      root.addEventListener("click", prevent, true);
      setTimeout(() => root.removeEventListener("click", prevent, true), 0);
      if (!commit) choose([...selection]);
    }
    done();
    if (commit && started && destination) drop(moving, destination);
  }
  window.addEventListener(
    "pointermove",
    (m) => {
      if (m.pointerId !== e.pointerId) return;
      if (!started) {
        if (Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) < 5)
          return;
        started = true;
        grid.focus({ preventScroll: true });
        grid.setPointerCapture(e.pointerId);
        if (source) choose([...ids]);
        else
          boxes = items.map((_, i) => {
            const tile = grid.children[i] as HTMLElement;
            const left = tile.offsetLeft,
              top = tile.offsetTop;
            return {
              left,
              top,
              right: left + tile.offsetWidth,
              bottom: top + tile.offsetHeight,
            };
          });
        (source ? document.body : grid).append(overlay);
      }
      px = m.clientX;
      py = m.clientY;
      cancelAnimationFrame(frame);
      draw();
    },
    { signal },
  );
  window.addEventListener(
    "pointerup",
    (m) => {
      if (m.pointerId === e.pointerId) finish(true);
    },
    { signal, capture: true },
  );
  grid.addEventListener("lostpointercapture", () => finish(), { signal });
  window.addEventListener("pointercancel", () => finish(), { signal });
  window.addEventListener("resize", () => finish(), { signal });
  window.addEventListener("blur", () => finish(), { signal });
  window.addEventListener(
    "keydown",
    (k) => {
      if (k.key === "Escape") {
        k.stopPropagation();
        finish();
      }
    },
    { signal, capture: true },
  );
  return () => finish();
}
