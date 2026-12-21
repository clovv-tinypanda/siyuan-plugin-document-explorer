# Document Explorer

Browse and manage your SiYuan document tree with large icons, just like in Windows File Explorer.

Document Explorer displays your existing notebook structure and custom icons in a dedicated tab. Select multiple documents with clicks or by dragging a selection box, drag to reorder them, or move, copy, and delete them in batches. When you open a note, the explorer keeps your place.

[简体中文](README.zh-CN.md)

![Selecting documents in the explorer](preview.png)

## Install

Requires SiYuan 3.9.0 or later. Targets desktop clients and desktop browsers connected to Windows, macOS or Linux backends. Mobile and public publishing pages are excluded.

Once listed, search the SiYuan marketplace for **Document Explorer**. For manual installation, download `package.zip` from [Releases](https://github.com/clovv-tinypanda/siyuan-plugin-document-explorer/releases). Quit SiYuan and extract directly into `data/plugins/siyuan-plugin-document-explorer/` in your workspace. Restart SiYuan and enable the plugin. Back up the workspace before upgrading. Replace the plugin files and keep the plugin storage to retain preferences.

## Browse

Click the four-square toolbar icon or run **Open Document Explorer**. Home lists open notebooks. Double-click a parent to enter it or a leaf to open it. Hover over a parent and click ↗ to open its text. Use breadcrumbs and history to navigate. Ctrl + wheel or the bottom slider changes the icon size.

The last location is restored. Settings control icon size, status bar and auto-open. Auto-open defaults to off. SiYuan may independently restore an open tab.

## Organize

- Choose ＋ or Ctrl + Shift + N for a notebook at Home or a document in a folder. F2 renames. Enter saves, Escape or losing focus cancels.
- Right-click for child documents, icons, links, IDs and move destinations. Closing a notebook leaves its content intact. Right-click empty space to refresh or change the display order.
- Ctrl/Cmd-click toggles, Shift-click selects a range, Ctrl + A selects all. Drag from empty space for a rectangle. Notebook selection is single only.
- Ctrl + X / C / V cuts, copies and pastes within this tab. Moves include descendants. Copies exclude them. Drop onto a document to nest or onto a breadcrumb to move up. Escape cancels dragging.
- Drop at a blue line to reorder siblings in SiYuan. This requires manual sorting and the Document tree view order. Name sorting affects only this view.
- Delete asks for confirmation and removes all descendants. Back up first. Batch changes can partially complete and have no separate plugin undo.

## Data and limitations

The plugin uses SiYuan workspace APIs and saves settings and location in plugin storage. It does not send notes to third-party services. External image URLs fall back to default icons.

Cross-folder copies are created at the source and then moved. SiYuan 3.9.0 may briefly report a tree item as unavailable. Refresh the destination before retrying.

## Development

Use Node 24, pnpm 11 and Chrome. Run `pnpm install --frozen-lockfile` then `pnpm verify` to build, run browser tests and inspect the ZIP. Use `pnpm dev` for watch mode. Report issues with versions and reproduction steps. Remove private notes, paths and tokens from screenshots.

MIT License · clovv-tinypanda
