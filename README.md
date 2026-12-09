# MarkDeck

MarkDeck is a Markdown-first teaching presentation editor. It parses Markdown, previews slides, and exports an offline HTML presentation inside a ZIP archive. The Tauri desktop app supports creating, opening, and saving MarkDeck projects.

## Requirements

- Node.js `23.11.0` (see `.node-version`)
- pnpm `10.12.1` (pinned in `package.json`)
- Rust `1.93.0` is pinned for the Tauri desktop app; the browser prototype does not require Rust to run.

## Development

```sh
corepack pnpm install
corepack pnpm dev
```

Open the local URL printed by Vite. In Chrome or Edge on `localhost`/HTTPS, the browser app supports creating, opening, and saving projects after you grant directory access. If the browser does not support the File System Access API, you can continue with the sample presentation; its edits are stored in browser local storage.

## Desktop app

```sh
corepack pnpm tauri:dev
```

The desktop app starts at the project screen. Create a project to generate `project.yaml`, `lesson.md`, `themes/`, `layouts/`, `assets/`, and `exports/` in a chosen folder, or open an existing MarkDeck project folder. Use **保存** or `Cmd/Ctrl+S` to write Markdown changes. Saves detect external edits and report a conflict rather than overwriting them.

The browser app uses the browser's directory picker and requires explicit read/write permission. Browser file handles last for the current page session; after reloading, open the project again.

Open the **主题** workspace to switch or create themes, then manage layouts grouped by cover, contents, title, body, and custom page types. The 16:9 canvas lets you add, drag, and resize rectangles; duplicate or delete layouts; and undo/redo edits with the toolbar or `Cmd/Ctrl+Z` and `Cmd/Ctrl+Shift+Z`. The inspector sets component size, background, typography, and content binding. For example, bind a rectangle to `presentation.title` or `slide.title`. Layouts and global colors/fonts are stored in the theme YAML, while uploaded rectangle backgrounds are saved under the project's `assets/` directory. Changes preview immediately; use **保存** or `Cmd/Ctrl+S` to persist them. App light/dark appearance remains independent from presentation styling.

Course-specific cover details stay in the Markdown Front Matter:

```yaml
---
title: 面向对象程序设计（Java）
subtitle: 第一章：Java 与面向对象
author: 郝老师
department: 计算机科学系
theme: classroom
---
```

The same layout renderer is used by the editor, fullscreen player, and exported HTML. Themes are stored as separate YAML files in `themes/`; the active theme is recorded in `project.yaml`. Layout images embedded by the theme are included in exported HTML for offline viewing.

To package the desktop app, run `corepack pnpm tauri:build`.

## Validation and build

```sh
corepack pnpm test
corepack pnpm lint
corepack pnpm build
```

The **导出 HTML** action downloads `markdeck-presentation.zip`. Extract it and open `index.html` in Chrome. The HTML embeds KaTeX fonts, theme layout images, and player controls for offline use. Fullscreen is requested only after clicking the playback control. General Markdown media files are not copied into exports yet; this is planned for a later milestone.

## Current scope

The current scope includes Markdown parsing, depth-aware outline, live preview, basic slide navigation, fullscreen playback, standalone HTML export, project management through Tauri or the browser File System Access API, and project-scoped theme and layout editing.
