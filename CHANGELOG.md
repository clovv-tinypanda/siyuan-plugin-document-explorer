# Document Explorer

## 2.0.0

新增手机全屏浏览与平板双栏预览，支持触控导航、搜索定位、快速访问、最近文档和可选的悬浮返回按钮。移动端独立设置默认优先阅读，可按需开启新建和长按管理操作。

Added full-screen mobile browsing and split tablet preview, touch navigation, search and location, pins, recent documents and an optional floating return button. Mobile settings prioritize reading with opt-in creation and management.

## 1.5.0

新增地址栏下拉导航、分组视图、首页最近文档、快捷方式自定义、悬停信息、复选框、批量重命名与撤销、批量设置图标。优化目录缓存、状态栏和空目录操作，设置分为六类。 新增批量操作及目录导航快捷键，在「设置 → 操作与管理」提供速查表。修复使用复选框选择文档后快捷键失效的问题。

Added breadcrumb navigation, grouping, recent documents, shortcut customization, hover information, checkboxes, bulk rename with undo and bulk icon changes. Improved folder caching, status and empty states, and organized settings into six categories. Added bulk action and navigation shortcuts, a shortcut reference in Settings → Actions, and a fix for shortcuts after checkbox selection.

## 1.4.3

更新集市和中英文 README 的宣传图，展示大图标视图与「旅行手记」正文预览。插件功能不变。

Updated the marketplace and README screenshot to show the large icon view and Travel Journal preview. No functional changes.

## 1.4.2

修复启用自动启动后，打开独立文档窗口会额外启动资源管理器的问题。独立窗口仍支持手动打开资源管理器。

Prevent automatic startup from opening an extra Explorer tab in standalone document windows. Manual opening remains available.

## 1.4.1

首页快速访问支持单击文档。有子文档时进入目录，没有子文档时按设置在新页签或独立窗口打开正文。

Click a pinned document on Home to browse its children. Documents without children open directly in the configured tab or window.

## 1.4.0

新增按目录、笔记本或全部笔记本搜索标题和正文，支持命中高亮、路径定位与返回。支持从模板新建文档、最近模板和创建后自动打开。设置按通用、视图、预览、搜索与新建分类。

Added scoped title and content search, highlighted matches and navigation between results and folders. Create documents from templates with recent picks and optional automatic opening. Settings are grouped into General, View, Preview, and Search and creation.

## 1.3.0

新增小图标、列表和可自定义列的详细信息视图，扩展排序与目录视图记忆。支持拖动预览分隔线，支持从文档页签、标题按钮和块引用定位文档。

Added small icons, list and configurable details views, additional sorting options, per-folder layouts, a resizable preview and location actions for document tabs, titles and block references.

## 1.2.1

右键选中文档时不再弹出自动预览，已展开的预览面板保持原位。单击后等待约 250 毫秒再展开自动预览，双击或拖拽会取消等待。

Right-clicking a document keeps the preview pane in its current position or leaves it closed. Automatic previews wait 250 ms before opening so a double-click or drag can cancel them.

## 1.2.0

新增只读预览、文档详情、最近访问和目录专属视图。单篇文档支持思源原生右键菜单，可从正文或文档树定位到资源管理器。

Added read-only previews, details, recent visits and per-folder views. Single documents now support the native SiYuan menu. Locate a document from its editor or the document tree.

## 1.1.0

更新了导航栏图标和首页布局，支持编辑地址、复制路径、筛选当前目录、固定快速访问和选择正文打开方式。修复了部分思源动态图标回退为默认图标的问题。

Updated the toolbar and Home layout. Added editable paths, path copying, current-directory filtering, Quick Access pins and document opening preferences. Fixed fallback icons for SiYuan dynamic icons.

## 1.0.1

更新了中英文插件简介和 README 开头，更直观地介绍类似 Windows 文件资源管理器的大图标浏览与文档管理方式。插件功能和设置保持不变。

Updated the English and Chinese plugin descriptions and README introductions to highlight the large-icon view familiar to Windows File Explorer users. Features and settings are unchanged.

## 1.0.0

First stable release. Browse notebook hierarchies in a dedicated tab with custom icons and navigation history. Select, reorder, move and copy multiple documents. This release also checks document names, paths and direct child counts again before deletion and caches tile positions during rectangle selection.

首个正式版。独立页签支持大图标浏览、目录历史、文档管理、框选和拖拽。相比 0.3.0，新增删除前复核，优化框选性能和旧配置读取，更新中英文说明与安装包检查。

## 0.3.0

Multi-selection, rectangle selection, drag and drop, batch commands.

## 0.2.0

Inline creation, rename, notebook management, clipboard and document actions.

## 0.1.0

Initial browser, navigation, icon zoom and saved location.
