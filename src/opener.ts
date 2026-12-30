import { openWindow, openTab, getFrontend } from "siyuan";
import type DocumentExplorer from "./index";
export function desktop() {
  return (
    typeof getFrontend === "function" &&
    ["desktop", "desktop-window"].includes(getFrontend()) &&
    typeof openWindow === "function"
  );
}
export function openDocument(
  plugin: DocumentExplorer,
  id: string,
  mode = plugin.prefs.mode,
) {
  plugin.record(id, false, true);
  if (mode === "window" && desktop()) return openWindow({ doc: { id } });
  return openTab({ app: plugin.app, doc: { id }, removeCurrentTab: false });
}
