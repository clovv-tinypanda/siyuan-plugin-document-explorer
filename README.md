# Document Explorer

Browse and manage your SiYuan document tree with large icons, just like in Windows File Explorer.

Document Explorer displays your existing notebook structure and custom icons in a dedicated desktop tab. Select multiple documents with clicks or by dragging a selection box, drag to reorder them, or move, copy, and delete them in batches. When you open a note, the explorer keeps your place.

[简体中文](README.zh-CN.md)

![Large document icons and the document preview pane](preview.png)

## Phones and tablets in v2.0.0

Tap the blue four-square button at the top of either mobile sidebar, or choose **Open Document Explorer** from the SiYuan plugin menu. Automatic launch is off by default. You can start at Home or restore the last folder.

- Tap a parent to browse children or its arrow to read the parent. Tap a leaf to open the native editor. Long press to preview, pin or copy a link. Pull down to refresh. Tap a breadcrumb arrow to switch folders.
- Home shows shortcuts, notebooks and five recent documents. Long press a shortcut to rename it, change its icon, move it up or down, or unpin it.
- Search titles or full text by scope. Tap a result path to locate the document. Reopening Explorer repeats the query and restores the position and highlight within the session. Enable the optional floating button to return from the editor.
- Choose preview first on phones. Drag the handle to expand or dismiss the sheet. At 760 CSS pixels or wider, tap a leaf to preview on the right, then open the full document in SiYuan.
- Creation and management controls are hidden by default. Enable them to create from templates and manage documents. Large folders load 120 items per batch. Select all covers loaded items. Moves and deletions include descendants, copies exclude them. Completed operations remain if a batch fails.
- Mobile layout, launch and reading preferences stay on this device. Pins and recent history use plugin storage. Shortcuts for physical keyboards, drag operations and bulk rename remain desktop features.

## Desktop browsing and organizing

See Settings → Actions for the shortcut list. In the grid, including checkboxes, F2 renames one or multiple documents. Alt+I sets icons for multiple documents. Ctrl+Shift+C copies paths. Ctrl+Z asks to undo the last bulk rename in its original folder. Alt+Left/Right/Up navigates back, forward or up. F5 refreshes. On Mac, use ⌘ for Ctrl.

- Click breadcrumb arrows to browse children, with parent documents first. Filter lists longer than 15 entries. Documents without children open directly.
- Group by date, type, name or size from View or the background menu. Chinese initials are approximate. Select All covers expanded items only. Disable grouping before reordering siblings. Moving into folders still works.
- Customize pinned names and icons on Home without altering originals. Recent documents shows 10 entries, expandable to 100. Click a path to locate a document. IDs and visit times are stored locally by the plugin. By default only documents opened from Explorer are tracked. Optionally include editor load and switch events in this SiYuan window. Hiding the section keeps its history. Disabling recording clears both histories.
- Enable hover or permanent checkboxes in View. Details has a select-all checkbox. The status bar sums known sizes. Disable the 800 ms hover card in Preview.
- Select documents in one folder to copy paths, change or reset icons, or rename using prefixes, suffixes, literal or regex replacement, removal or sequential numbers in display order. Preview changes before confirming. Empty names and collisions block execution. Closing progress stops remaining operations. Completed writes remain.
- In the original folder, right-click the background to undo the last bulk rename in this tab. Only successful changes are included. Undo expires on tab closure and stops if names conflict or have changed. Icon changes cannot be undone.
- Actions controls optional double-click to go up and bulk icon confirmation.

## Install

Requires SiYuan 3.9.0 or later. Supports desktop and mobile interfaces. Android is the primary mobile target. Physical iOS devices have not been tested. Public publishing pages are excluded.

Once listed, search the SiYuan marketplace for **Document Explorer**. For manual installation, download `package.zip` from [Releases](https://github.com/clovv-tinypanda/siyuan-plugin-document-explorer/releases). Quit SiYuan and extract directly into `data/plugins/siyuan-plugin-document-explorer/` in your workspace. Restart SiYuan and enable the plugin. Back up the workspace before upgrading. Replace the plugin files and keep the plugin storage to retain preferences.

## Browse

Click the four-square toolbar icon or run **Open Document Explorer**. Home lists open notebooks. Double-click a parent to enter it or a leaf to open it. Hover over a parent and click ↗ to open its text. Use breadcrumbs and history to navigate. Ctrl + wheel or the bottom slider changes the icon size.

The last location is restored. Settings control icon size, status bar and auto-open. Auto-open defaults to off and applies only to the main window. SiYuan may independently restore an open tab.

## Views and sorting

- Switch between large icons, small icons, list and details from View, the status bar or the folder background menu. Zoom applies to large icons.
- Right-click a column header to choose fields or reset columns. Drag the separator to resize, or double-click to fit. Name is required. File size comes from SiYuan. Word counts load on demand for visible rows.
- Click Name, Created, Modified, Child documents or Document size to sort. Click again to reverse. View → Sort by offers the original tree order and an independent option to show parents first. Display sorting leaves SiYuan's tree unchanged.
- Drag the preview divider in the side-by-side layout. Double-click to restore 34%. Preview width and column settings are shared across folders.
- Right-click a loaded document tab and choose Show in Document Explorer. You can also use the optional title button, the block reference menu or assign a shortcut in SiYuan. References locate their containing document. Tab and title integration depend on SiYuan’s desktop UI structure.

## Find a document

- Click the empty area of the address bar or press Ctrl+L. Enter a path such as `/Book/Projects/Plan`, a document ID or a SiYuan block link. A leaf is selected in its parent directory. Right-click the address bar to copy the path.
- Press Ctrl+F to filter the current folder by title. Select All covers visible documents only. Use the search arrow to include subfolders, the notebook or all open, unlocked notebooks, and optionally search content. Home searches all notebooks by default, with a separate filter for notebooks and quick access.
- Content and wider searches use the SiYuan index and group hits by document. Click a result path to locate the document before moving, deleting or renaming it. Back returns to results. Escape in the search field clears the query.
- Inside a notebook, use + for a blank document or the adjacent arrow or background context menu for New from template. Browse SiYuan Markdown templates by folder or name. Verify the destination and use trusted templates only.
- In Settings → Search and creation, remember scope and mode, turn off automatic opening after template creation or clear the five recent template paths. The plugin does not persist queries.
- Right-click a document or notebook to pin it to Quick Access. Click a pinned document on Home to browse its children or open the document directly if it has none. Drag shortcuts to reorder them. Unpinning keeps the original document.
- Choose a new tab or a separate window in settings. The web client uses tabs. The Explorer tab stays open.

## Preview and locate

- The preview button and Alt+P toggle the pane without changing the saved mode. In automatic mode, click a document to reopen a dismissed pane. Settings offer Off (default), Always show and Show when one document is selected. In narrow windows the pane moves below the grid. The read-only excerpt shows up to 60 top-level blocks and about 24,000 characters. Complex blocks may be simplified and external images are skipped. Details shows the path, timestamps and statistics.
- Right-click a single document for SiYuan’s native menu. Under Plugins → Explorer actions, choose More actions to open the original plugin menu. You can disable the native menu in settings. Multi-selection keeps the plugin menu.
- From the document title icon or a single document in the native tree, choose Plugins → Show in Document Explorer.
- The clock lists up to 20 recent Explorer visits. Only IDs and notebook flags are kept in plugin storage. Clear the list from the menu or turn off tracking to erase it.
- Right-click the folder background and enable folder-specific view, icon size and sorting before changing the view. Disable it to revert to global settings.

## Organize

- Choose ＋ or Ctrl + Shift + N for a notebook at Home or a document in a folder. F2 renames. Enter saves, Escape or losing focus cancels.
- Right-click for child documents, icons, links, IDs and move destinations. Closing a notebook leaves its content intact. Right-click empty space to refresh or change the display order.
- Ctrl/Cmd-click toggles, Shift-click selects a range, Ctrl + A selects all. Drag from empty space for a rectangle. Notebook selection is single only.
- Ctrl + X / C / V cuts, copies and pastes within this tab. Moves include descendants. Copies exclude them. Drop onto a document to nest or onto a breadcrumb to move up. Escape cancels dragging.
- Drop at a blue line to reorder siblings in SiYuan. This requires manual sorting and the Document tree view order. Clear filtering and turn off parent priority first. In lists and details, the upper and lower edges reorder rows and the middle moves into a document.
- Delete asks for confirmation and removes all descendants. Back up first. Batch changes can partially complete and have no separate plugin undo.

## Data and limitations

The plugin uses SiYuan workspace APIs and saves settings and location in plugin storage. It does not send notes to third-party services. External image URLs fall back to default icons.

Cross-folder copies are created at the source and then moved. SiYuan 3.9.0 may briefly report a tree item as unavailable. Refresh the destination before retrying.

## Development

Use Node 24, pnpm 11 and Chrome. Run `pnpm install --frozen-lockfile` then `pnpm verify` to build, run browser tests and inspect the ZIP. Use `pnpm dev` for watch mode. Report issues with versions and reproduction steps. Remove private notes, paths and tokens from screenshots.

MIT License · clovv-tinypanda
