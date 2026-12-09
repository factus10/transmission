# CLAUDE.md — Excel Browser

Electron app for macOS, built as **two separate single-arch apps — Apple Silicon (arm64) and Intel (x64), never universal** — plus a **Windows x64 NSIS installer** (per-user, unsigned, built only on Windows by `.github/workflows/build-windows.yml`; see *Windows build* below). Runs on **Electron 44** (Chromium 152, Node 24) — keep it on a supported major (the latest three); `docs/dev/BUILD_SIGNED_BINARIES.md` notes what to check on a bump. Designed primarily for **Screaming Frog crawl exports** (`.xlsx`). Shows rows in a left sidebar, loads each row's URL in an embedded webview, and provides a persistent **field bar above the browser** for reading metadata and recording content audit decisions.

---

## Client confidentiality (hard rule)

This repository is public. **Never put a real client's name, domain, URL, page title, people, or audit figures in code, comments, docs, tests, fixtures, file names, commit messages, PR text or release notes.** That holds even when the detail explains a bug well. Examples always use the fictional sample: **Alpha University / Beta College / `alpha.edu`** (`mcp/sample/make-sample-project.js`). When a real audit motivated a change, keep the technical point and drop whatever identifies it: write "a flat site with ~1,400 articles under one node", never which site, and round any measured figure.

`scripts/check-denylist.js` enforces this. It runs as a **pre-commit** and **commit-msg** hook (`.githooks/`, enabled by `npm install` through the `prepare` script) and in CI (`.github/workflows/denylist.yml`, over the tree and every pushed commit message). The terms live in **one file, `scripts/denylist.json`, as salted hashes**, because a plaintext list would publish the names it protects. Errors therefore cite an entry number, never a term. To add a term: `node scripts/check-denylist.js --add "Name" [--case-sensitive]` (case-sensitive is for acronyms that are ordinary words in lower case). Never bypass a hit with `--no-verify`; reword instead. Covered by `test/denylist.test.js`.

---

## Commands

```bash
npm install          # first-time setup (postinstall runs electron-rebuild; a no-op while better-sqlite3's N-API prebuild covers the platform)
npm run rebuild      # rebuild native deps against Electron (only compiles if no prebuild matches)
npm test             # unit tests (node:test, no deps) — see docs/dev/TESTING.md
npm run dev          # run with DevTools open
npm start            # run normally
npm run build        # .dmg for arm64 AND x64 → dist/  (two single-arch builds; no universal, no zip)
npm run build:win    # Windows x64 installer → dist/  (on Windows only; afterPack.js fails a cross-build)
```

---

## Layout

```
┌─ titlebar (file name, save status, [?]) ──────────────────────┐
├─ view switcher  [Audit] [Table] [Sitemap] [Redirects] ──────┤
├─ sidebar ──┬─ main panel ──────────────────────────────────── ┤
│            │  ┌─ field-bar-top ──────────────────────────── ┐ │
│  row list  │  │  [← 3/47 →]  [meta fields...]          [⚙] │ │
│  (with N/R │  ├─ field-bar-audit ───────────────────────── ┤ │
│  indicators│  │  [KKE ▼]  [Tags: chip chip +]  [Notes]    │ │
│  & KKE     │  ├─ webview-toolbar ──────────────────────── ┤  │
│   badges)  │  │  [←][→][↺] [url bar] [↗]                  │ │
│            │  └─ webview ─────────────────────────────── ┘  │
└────────────┴───────────────────────────────────────────────── ┘
```

Note: **Table View** (Cmd+T), **Sitemap** (Cmd+Shift+T), and **Redirect Editor** (Cmd+Shift+R) all hide the sidebar and go full-width. The `.tv-active` class on `#app` controls this layout switch and is used by all three views.

**View switcher** (`#view-switcher`) sits between the OS titlebar and the app shell. Always visible. Five tabs: Audit · Table · Sitemap · Redirects · Menus. `setupViewSwitcher()` wires the clicks; `refreshViewSwitcher()` keeps the active state in sync with the underlying `_tableViewOpen` / `_navEditorOpen` / `_redirectEditorOpen` / `_menusViewOpen` flags and is called from each view's open/close functions. The four full-panel views (Table/Sitemap/Redirects/Menus) no longer carry their own **"Back to Audit"** buttons — they were vestigial once the view switcher became always-visible (its Audit tab is the way back). The `close*`/`returnToAuditView` functions remain (called by the switcher and menus); only the per-view button + its wiring were removed.

**Menu organization (post-reorg):**
- **App menu (macOS) / File (Win/Linux)** — Preferences (Cmd+,)
- **File** — Open · Open Recent · Save · Save As Project… (Cmd+Shift+S) · Import/Merge · Merge Auditor · Save/Load Template · Export… (unified dialog `openUnifiedExportDialog()`) · Export Full Workbook (.xlsx)… · Package for Handoff…
- **Edit** — standard
- **View** — Audit (Cmd+1) · Table (Cmd+T) · Sitemap (Cmd+Shift+T) · Redirects (Cmd+Shift+R) · Menus (Cmd+Shift+M) · Audit Progress (Cmd+P) · zoom · fullscreen · (dev items in source builds)
- **Project** — Project Settings · Triage Non-200 Pages · Triage URL Variants · Create Sitemap from Audit · Glossary · Audience Library · Fill Audiences from Section · Suggest Audiences with AI · Content Type Registry · Target Spec Library · Component Library · AI Suggest for Unreviewed · Run Rubric · Refresh GA KKE · Recompute Suggested KKE
- **Migration** — Pre-Handoff Check · Migration Tracker · Export Redirect Map (CSV) · Redirect Chain Check · Redirect Health Check
- **Reports** — Executive Summary · Content Inventory by Section · SME Review Status · Menu Report · Sitemap Coverage Report · Component Inventory · Content Type Crosswalk · Audience Coverage · Audience × Section Matrix · Audience Debt · Site Consolidation Overview · Cross-Site Duplicate Overlap · Migration Direction Brief · Migration Checklist · Net New Content Brief · Redirect Map Report
- **SME** — Export / Import / Compare KKE vs SME / Resolve
- **Help** — Getting Started · Product Tour · Keyboard Shortcuts · Transmission Help · Online Documentation (`DOCS_SITE_URL` → the published docs site, opened in the system browser via `openDocsSite()`; gated by `isTrustedUpdateUrl`) · Check for Updates…

Platform-conditional Preferences placement: `process.platform === 'darwin'` → app menu; otherwise → File menu. `buildMenu()` uses a `send(channel)` factory to reduce boilerplate.

The unified Export dialog (`File → Export…`, Cmd+Shift+E) opens via `menu-export-dialog` and offers five destinations: Filtered Rows (xlsx) · Audit Decisions (CSV/JSON) · Redirect Map (CSV) · Migration Tracker (xlsx multi-sheet) · Client Export (column profiles, xlsx).

**Removed in Chunk iii:** the `Tree` and `Redirects` buttons that lived in the audit bar's Decide cluster. Those views are now reached via the view switcher. Lingering references to `#btn-navtree` / `#btn-redirects` in renderer code are null-safe.

The **sidebar KKE filter** is a checkbox dropdown (replaces the old single-select). Multiple statuses can be checked simultaneously; all checked items are OR'd. The button label updates dynamically. Saved filters store an array of checked values; backward compatible with old string filter values.

The **sidebar toolbar** is two rows: Row 1 is a full-width search input with clear button. Row 2 has the KKE filter dropdown, Group filter, row count, and Saved filters dropdown. The "+" save button (`btn-save-filter`) is hidden; instead, "+ Save current filter..." is the last option in the saved filters dropdown (same pattern as groups).

**Site order sort** (`state.sortOrder === 'tree'`, the **Site order** toggle inside the Address header, `.site-order-btn`): `applySort()` → `sortRowsBySiteOrder(list, urlCol)`. Placed rows (a `Sitemap_ID` that resolves) come first, in `navDisplayOrder()`: a DFS over `state.navTree`'s child arrays, which is the editor's own display order. It deliberately does not use `parentNumber`, which can go stale. Unplaced rows follow, ordered by `compareUrlTreeKeys(urlTreeKey(a), urlTreeKey(b))`: host (`normalizeSourceHost`), then path segments one at a time (numeric collation, a parent before its children), then query string. Segment-wise is load-bearing, because a string sort puts `/about-us` between `/about` and `/about/team`. `_siteOrderDepth` (origIndex → level) indents the URL cell in `renderVisibleRows()` and is empty in every other mode. Covered by `test/site-order.test.js`.

**Search scope selector** (`#search-scope`): a `<select>` attached to the left side of `#search-input` inside `#search-wrap`. Options: "All fields" / "URL" / "Title". `applyFilter()` reads its value: `url` → matches only `row[state.urlColumn]`; `title` → matches only `row['Title 1']` (with `'Title'` fallback); `all` → the existing `Object.values(row).some(...)` behavior. A `change` listener on `#search-scope` updates `els.searchInput.placeholder` and re-runs `applyFilter()` when `state.filterText` is non-empty. The select is enabled alongside `#search-input` when a file is open.

**Extra KKE columns** in the sidebar: A "+" button in the column header strip lets users add extra KKE-type columns (SME Decision, Final KKE, etc.) as badge columns in sidebar rows. Stored in `state.extraKkeCols` and persisted in prefs. A gear icon next to "KKE" opens App Settings for column mapping. URL cells in sidebar rows are horizontally scrollable on hover.

---

## File structure

```
main.js          — Main process: file I/O, IPC, menus, prefs
claude-extension.js — Builds the Claude desktop extension (.mcpb) from mcp/ and reads whether Claude has it installed
project-store.js — SQLite persistence for .transmission project files (better-sqlite3)
column-order.js  — Where the app's own columns go in the header row (pure; used on every open)
miro.js          — Miro integration: encrypted token storage, REST client, sitemap exporter
server/miro-auth — Cloudflare Worker holding the Miro client secret (OAuth code→token exchange)
preload.js       — contextBridge: exposes window.electronAPI
src/
  index.html     — DOM structure (no inline scripts/styles)
  help.html      — Help window (separate BrowserWindow)
  renderer.js    — All UI logic (no Node APIs)
  sitemap-layout.js — Pure box-tree geometry + colour/style resolution, shared by the webview engine AND host-side callers (the Miro exporter). Loaded BEFORE sitemap-template.js.
  sitemap-template.js — Visual Sitemap engine: window.SitemapTemplate.build(data) → standalone HTML (app/client/print). Loaded before renderer.js.
  treemap-template.js — Treemap engine: window.TreemapTemplate.build(data) → standalone HTML (same three modes).
  page-guides.js — Page Guides renderer (UMD: window.PageGuides / require in main): a small markdown parser + the guide model → HTML report body or .docx parts. Dependency-free; main passes JSZip to buildDocx().
  sankey-template.js — Content Flow engine: window.SankeyTemplate.build(data) → standalone HTML (same three modes). Current site → new sitemap, as a Sankey.
  styles.css     — All styling via CSS custom properties
assets/
  icon.icns      — App icon (provide before building)
package.json     — Dependencies + Electron Builder config
mcp/             — MCP server over .transmission files (read + a proposals queue), packaged as a Claude Code plugin with five strategist skills (mcp/skills/) and a sample-project generator (mcp/sample/). Ships as an electron-builder extraResource (Contents/Resources/mcp) for the ✦ launch button, NOT in the JS bundle. Zero deps; needs Node 22.13+. See the MCP server section.
```

---

## Project files (.transmission)

A `.transmission` file is a **SQLite database** (better-sqlite3, WAL mode) that replaces xlsx as the working format. XLSX remains import/export only. `ProjectStore` in `project-store.js` is the only module that touches the DB.

- **Schema v2** (versioned via `PRAGMA user_version`; bump `SCHEMA_VERSION` + add a `_migrate()` step for changes): `meta` (key/value: sheetName, createdAt, savedAt), `headers` (pos, name), `rows` (idx, JSON per row — preserves arbitrary crawl columns losslessly), `nav_nodes` (idx, JSON per flat node in renderer save shape), `settings` (key, JSON value — the whole `projectSettings` object), `changelog` (timestamp, **auditor** = `os.userInfo().username`, row, url, field, old/new value), and — v2 — `proposals` (`PROPOSALS_DDL`: id, created_at, batch, source, url, field, value, rationale, status pending/accepted/rejected, resolved_at, resolved_by), the one table an **outside** process may write (see the MCP server section). `saveAll()` never touches it, which is what lets the queue survive autosave. `readProposals()` / `countProposals()` / `resolveProposals(ids, status, by)` are the app's accessors; v1 files gain the table in `_migrate()`.
- **The renderer is unchanged architecturally** — `state.editedRows` stays in memory; only persistence is swapped. `save-file` IPC routes by extension: `.transmission` → `projectStore.saveAll()` (one transaction, ~5ms at 4k rows); anything else → legacy `writeWorkbook`. The existing 2s debounced autosave therefore becomes effectively instant for projects.
- **Open** routes through `openAnyPath(filePath)` (open dialog, recents, `get-last-file`, macOS `open-file` event for Finder double-click — `fileAssociations` registered in package.json). `readProject()` loads the DB, then runs the same post-processing as the xlsx path via shared helpers `computeColumnMap()` + `injectAndOrderAuditColumns()` (extracted from `readWorkbook`) — so audit columns added by app updates get injected into old projects on open. The nav tree is rebuilt by `navTreeFromFlatNodes()`, which renders the flat nodes into an in-memory sheet and feeds the real `parseNavSheet()` (identical tree semantics, zero duplicated logic).
- **File → Save As Project…** (Cmd+Shift+S, `menu-save-as-project` → renderer `saveAsProject()` → `save-as-project` IPC) converts the open spreadsheet + in-session edits into a project and switches the session to it. This is the migration path: "open spreadsheet → Save As Project."
- **File → Export Full Workbook (.xlsx)…** (`menu-export-workbook` → `exportFullWorkbook()` → `export-workbook` IPC) writes a complete xlsx (data + all structural sheets) to a chosen path. For projects it exports the **full** changelog from the DB with `opts.replaceChangeLog` so re-exports don't duplicate entries. The from-scratch Sitemap branch in `writeWorkbook` now writes the full column set (Notes/Phase/Node_Type/build metadata), since projects always export from scratch (`navSheetInfo = null`).
- **Safety:** `before-quit` checkpoints + closes the DB (no stale `-wal`/`-shm` sidecars); a rolling backup per project is written to `userData/backups/` on open via SQLite's online backup API. Opening a project created by a newer schema version fails with a clear "update the app" error.
- `buildSavePayload({ fullNav, drainLog })` in renderer.js builds the save/export payload; `fullNav` forces the complete nav tree (Save As Project, exports), `drainLog:false` leaves `_sessionChangeLog` intact (exports). Failed saves restore drained changelog entries.
- **Export profiles:** `openProfileExportDialog()` (unified Export dialog → "Client Export") exports a chosen column subset over filtered/all rows via the generic `export-migration-tracker` IPC (which accepts an optional `title`). Built-ins (`builtinExportProfiles()`: Client Summary, Full) are computed from current headers; user profiles persist in `projectSettings.exportProfiles` = `[{name, columns}]` (travels with the project).
- **Package for Handoff:** File → Package for Handoff… (`menu-package-handoff` → renderer `packageForHandoff()` saves if dirty → `package-handoff` IPC). Main checkpoints the WAL (`ProjectStore.checkpoint()`), zips the `.transmission` + a README.txt via JSZip, writes to a chosen path, and reveals in Finder.

## Decision vocabulary (Migrate / Revise / Archive, formerly Keep / Evolve / Kill)

The three core decisions were renamed: **Keep → Migrate, Evolve → Revise, Kill → Archive** (Consolidate and Exclude unchanged). **The app is MRA-only.** There is no vocabulary preference: every label, report, export and saved file uses MRA. KKE is something the app *reads*, never something it writes, with one deliberate exception (the SME export option below). It exists because client projects begun before the rename keep producing KKE worksheets for months.

**One module does all the translating:** `src/terminology.js` (UMD: `window.Terminology` in the renderer, `require` in main). `mcp/lib/terminology.js` is a **byte-identical copy**, because `mcp/` ships on its own outside the app bundle. `test/terminology.test.js` fails if the two differ, so after editing one, `cp src/terminology.js mcp/lib/terminology.js`.

- **What it translates.** Decision values (`value()`, case-insensitive, idempotent because the two value sets are disjoint). Column headers (`header()`: `MRA_Recommendation`/`KKE_Recommendation`, `Final_MRA`/`Final_KKE`, `Suggested_MRA(_Sources)`, `GA_MRA_Recommendation`). Structural sheet names (`sheet()`: `MRA_Settings` / `MRA_ChangeLog` / `MRA_Glossary` ↔ `KKE_*`). The track value `Archive/Redirect` ↔ `Kill/Redirect`. Rubric keys (`rubricKey()`). SME decisions keep their `Change: X` shape (`smeDecision()`). `Suggested_*_Sources` JSON gets its recs and tally keys translated, but not `winner`, which names a source. Table helpers: `convertTableInPlace()` / `convertTable()` (a header is renamed only when its target name isn't already present), plus `convertChangeLog()`, `convertColumnMap()` and `convertSettings()` (kkeFilter, saved filters, columnMap, rubric keys without clobbering a non-blank MRA rubric, the `\u0000`-joined `consolidateReviewed` signatures, the treemap's color overrides). It can translate both ways; only the SME export ever asks for `'kke'`.
- **Opening a file (main.js):** `readWorkbook()` / `readProject()` convert to MRA in two passes: `normalizeTableToMra(headers, rows, null)`, then `computeColumnMap()`, then the same call again with the column map, so a decision column mapped to a custom header has its values converted too. `currentColumnMap` remembers the map. Settings run through `convertSettings(…,'mra')`; structural sheets are found under either name via `findStructuralSheet()`. **So an old KKE file opens as MRA, and every renderer code path only ever sees MRA.**
- **Saving (main.js):** `payloadAsMra()` normalizes headers, rows and the change log once more before every save. `writeWorkbook()` writes the structural sheets under their MRA names, renaming any existing `KKE_*` sheet first so nothing is duplicated, and rewrites an existing change-log sheet in MRA even when the session added no entries. A KKE file is therefore MRA after its first save.
- **Everything else that comes in is translated too, permanently.** `import-audit-merge-read-sheet` (SME import, Import/Merge, Merge Auditor) runs `translateIncomingTable()`, the same two passes, and returns `legacyVocabulary: {legacy, cells, renamedHeaders}`. The renderer's `legacyVocabularyText()` / `noteLegacyVocabulary()` say so (in the import dialog's file line and the result toast), because an auditor should see a client's decisions being re-worded rather than discover it. `load-audit-template` converts the template's column references, `columnMap`, `projectSettings` and filter. `get-prefs` passes `visibleFields` / `sidebarColumns` / `tableColumns` / `extraKkeCols` through `headerRefsToMra()`, and `computeColumnMap()` converts the per-user `columnMappings` tier, so prefs saved before the rename still point at the right columns. Rubric folders and proposals are translated as well (below).
- **`parseSmeDecision()` translates on its own**, so it is right whatever path a value arrived by (an SME_Decision typed into Table View, say): `Change: Kill` → a change to Archive, and a bare `Keep` beside a Migrate recommendation counts as agreement rather than a no-op change.
- **SME export, "Use Keep / Kill / Evolve wording"** (`#sme-export-legacy-wording`): the only KKE output. It passes `vocabulary:'kke'` to `buildSmeWorkbookBuffer()`, which converts that one worksheet's headers, values and dropdown options. Deliberately **not sticky** (reset each time the dialog opens): it's for one client at a time, and the worksheet imports back as MRA either way.
- **Custom-state collisions:** `maybeWarnCustomStateCollision()` (end of `loadData()`, once per session) warns when a custom state is literally named Migrate, Revise or Archive, since it would now be counted and filtered as the built-in. Renaming is left to the auditor, who alone knows what the custom state meant.
- **Hotkeys:** 1 Migrate · 2 Revise · 3 Archive · 0 clear. (Under KKE they were 1 Keep · 2 Kill · 3 Evolve, so 2 and 3 swapped meaning.)
- **Rubric files:** the bundled `rubrics/` are `migrate.md` / `revise.md` / `archive.md`. `rubricFilePath()` falls back to a legacy `keep.md` etc. when the new name is missing, and `write-rubric-file` saves under the new name. `parseRubricSet()` reads legacy keys, and `parseThen()` normalizes a legacy decision word.
- **MCP server:** the `Project` constructor runs the same two-pass conversion, so the server always reports MRA whatever the file stores. As input it accepts either spelling: `resolveField()` (so `KKE_Recommendation` resolves), filter values on decision fields, proposal fields and values, and `changelog({field})`, which matches both spellings in the log. The virtual field is `@effective_decision`, and `@effective_kke` still works as an alias. Proposals are written in MRA, and main normalizes them again in `proposals-list`.
- **Code identifiers were deliberately NOT renamed** (`effectiveKke`, `kkeCol`, `state.kkeFilter`, `columnMap.kke`, `customKkeStates`, `allKkeStates`, the `thresholds.keep` GA config key, `menu-*-kke-*` channels). Only values, column names, sheet names, CSS class/variable tokens (`--kke-migrate`, `.kke-badge.migrate`, `row-kke-archive`) and user-visible text changed.
- **Reading this file:** elsewhere in CLAUDE.md, "KKE" still names the decision *concept* (a "KKE state", "the KKE mix"), as the code identifiers do. The decision *values* are written in MRA.

---

## Process model

**Main process** (`main.js`) owns:
- All file system access (SheetJS read/write, ExcelJS for SME export, JSZip for xlsx post-processing)
- Visual Sitemap PDF export (`export-sitemap-pdf`): loads a print-mode sitemap HTML in a hidden window and `printToPDF`s it (the live/client sitemap rendering is renderer-side via a `<webview>` — see `src/sitemap-template.js`)
- `prefs.json` in `app.getPath('userData')` — visibleFields + tagLibrary
- Native dialogs and menus
- All `ipcMain.handle()` endpoints

**Renderer** (`src/renderer.js`) owns:
- All DOM and UI state
- Calls `window.electronAPI.*` exclusively — no Node APIs
- Custom `showPrompt(title, placeholder, defaultValue)` → Promise (replaces native `prompt()` which is blocked in Electron)

**Preload** (`preload.js`) is the only bridge via `contextBridge`. New main↔renderer communication always requires changes to both `main.js` AND `preload.js`.

---

## IPC channels

| Direction       | Channel            | Payload / Return                              |
|-----------------|--------------------|-----------------------------------------------|
| renderer → main | `open-file-dialog` | none                                          |
| renderer → main | `get-last-file`    | → `FileData \| null`                          |
| renderer → main | `save-file`        | `{ headers, rows, allNavNodes?, projectSettings? }` → `{ success, error? }` — routes to SQLite for `.transmission`, SheetJS otherwise  |
| renderer → main | `save-as-project`  | same payload as `save-file` (+ full nav) → `{ success, filePath?, error? }` — creates a `.transmission` project, switches session to it |
| renderer → main | `export-workbook`  | same payload as `save-file` (+ full nav) → `{ success, filePath?, error? }` — writes a complete xlsx to a chosen path |
| main → renderer | `menu-save-as-project` | none — File → Save As Project… (Cmd+Shift+S) |
| main → renderer | `menu-export-workbook` | none — File → Export Full Workbook (.xlsx)… |
| renderer → main | `package-handoff`  | none → `{ success, filePath?, error? }` — checkpoint + zip the open project for handoff |
| main → renderer | `menu-package-handoff` | none — File → Package for Handoff… |
| renderer → main | `proposals-pending` | none → `{ supported, count, reason? }` — pending proposals in the open project (`supported:false` + reason for a spreadsheet session) |
| renderer → main | `proposals-list` | none → `{ success, proposals[] }` — pending proposals `{id, createdAt, batch, source, url, field, value, rationale}` |
| renderer → main | `proposals-resolve` | `{ ids, status: 'accepted'\|'rejected' }` → `{ success, resolved }` — called AFTER the renderer has applied accepted values |
| renderer → main | `claude-launch-status` | none → `{ projectOk, projectReason, cliFound, cliPath, desktopAppFound, desktopAppPath, extension:{installed,version,enabled}, extensionCurrent, appVersion, pluginDir, platform }` |
| renderer → main | `claude-launch` | `{ mode: 'chat'\|'app'\|'terminal' }` → `{ success, command?, error? }` — `chat` hands the Claude app the desktop extension (no CLI); otherwise opens `claude --plugin-dir <bundled mcp>` with `TRANSMISSION_PROJECT` set; errors `claude-not-found` / `unsupported-platform` carry the command for the clipboard |
| renderer → main | `load-rubrics` | `{ texts? }` → `{ rubrics, source: 'project'\|'library'\|'none', dir? }` — the page-level rubrics (no Consolidate); `texts` = the project's own (`projectRubricTexts()`), which win when non-blank |
| renderer → main | `read-rubric-library` | none → `{ success, dir, files: {status: markdown} }` — the personal library, all five statuses (for Copy from my library) |
| main → renderer | `menu-rubrics` | none — Project → Rubrics… (`openRubricEditor('project')`) |
| main → renderer | `menu-review-proposals` | none — Project → Review Proposals… |
| main → renderer | `menu-open-in-claude` | none — Project → Open in Claude… |
| renderer → main | `open-external`    | url string                                    |
| renderer → main | `get-prefs`        | → `{ visibleFields, tagLibrary, autoAdvance, groupLibrary, sidebarWidth, sortOrder, filterText, rubricDir, claudeApiKey, sidebarColumns, customKkeStates, tableColumns, extraKkeCols, kkeFilter, showSmeFields }` |
| renderer → main | `save-prefs`       | `{ ...partial prefs }` — merges into saved prefs |
| main → renderer | `file-opened`      | `FileData`                                    |
| main → renderer | `menu-save`        | none                                          |
| main → renderer | `save-success`     | filePath string                               |
| renderer → main | `export-progress-pdf` | `{ html, defaultName }` → `{ success, filePath?, error? }` |
| main → renderer | `menu-audit-view` | none — switch to default audit view (Cmd+1)   |
| main → renderer | `menu-table-view` | none                                          |
| main → renderer | `menu-nav-tree`  | none — switch to navigation tree (Cmd+Shift+T) |
| main → renderer | `menu-redirect-editor` | none — switch to redirect editor (Cmd+Shift+R) |
| main → renderer | `menu-menus` | none — switch to the Menus view (Cmd+Shift+M) |
| main → renderer | `menu-sme-export` | none                                          |
| main → renderer | `menu-sme-import` | none                                          |
| main → renderer | `menu-sme-resolve` | none                                         |
| main → renderer | `menu-consolidate-review` | none — SME → Review Consolidations… (`openConsolidateReviewDialog()`) |
| renderer → main | `sme-export`       | `{ headers, rows, settings }` → `{ success, filePath?, error? }` — uses ExcelJS for xlsx with data validation |
| renderer → main | `import-audit-merge-open` | none → `{ filePath, sheetNames }` — opens file picker, returns available sheets |
| renderer → main | `import-audit-merge-read-sheet` | `{ filePath, sheetName }` → `{ headers, rows }` — reads a specific sheet for merge |
| renderer → main | `save-audit-template` | `{ config }` → `{ success, filePath?, error? }` — exports audit config as `.kke-template.json` |
| renderer → main | `load-audit-template` | none → `{ success, config?, error? }` — imports a `.kke-template.json` file |
| renderer → main | `sme-export-multi` | `{ groups }` → `{ success, error? }` — split SME export by Content Owner into separate files |
| main → renderer | `menu-merge-auditor` | none — triggers multi-auditor merge dialog |
| main → renderer | `menu-report-executive-summary` | none — opens Executive Summary report |
| main → renderer | `menu-report-content-inventory` | none — opens Content Inventory by Section report |
| main → renderer | `menu-report-sme-status` | none — opens SME Review Status report |
| main → renderer | `menu-report-redirect-map` | none — opens Redirect Map Report |
| main → renderer | `menu-report-net-new` | none — opens Net New Content Brief |
| main → renderer | `menu-report-migration-checklist` | none — opens Migration Checklist |
| main → renderer | `menu-import-merge` | none — opens import/merge dialog |
| main → renderer | `menu-settings` | none — opens App Settings |
| main → renderer | `menu-project-settings` | none — opens Project Settings |
| main → renderer | `menu-save-template` | none — triggers save audit template |
| main → renderer | `menu-load-template` | none — triggers load audit template |
| main → renderer | `menu-progress` | none — opens progress dashboard |
| main → renderer | `menu-export-redirects` | none — export redirect map CSV |
| main → renderer | `menu-redirect-chain-check` | none — run redirect chain check |
| main → renderer | `menu-redirect-health-check` | none — opens the Redirect Health Check |
| main → renderer | `menu-nav-coverage` | none — run nav coverage report |
| main → renderer | `menu-glossary` | none — opens tag/group glossary editor |
| main → renderer | `menu-content-type-registry` | none — opens ContentTypeRegistry editor |
| main → renderer | `menu-pattern-library` | none — opens PatternLibrary editor |
| main → renderer | `menu-design-pattern-library` | none — opens DesignPatternLibrary editor |
| main → renderer | `menu-report-design-patterns` | none — opens Component Inventory report |
| main → renderer | `menu-report-content-crosswalk` | none — opens Content Type Crosswalk report (`reportContentTypeCrosswalk()`) |
| main → renderer | `menu-ga-kke-refresh` | none — re-runs GA KKE computation with current config |
| main → renderer | `menu-suggested-kke-recompute` | none — recomputes Suggested_MRA orchestrator |
| main → renderer | `menu-rubric-batch` | none — runs rubric assessment on filtered rows |
| main → renderer | `menu-export-migration-tracker` | none — opens Migration Tracker Export dialog |
| main → renderer | `menu-export-dialog` | none — opens unified Export chooser modal |
| renderer → main | `export-migration-tracker` | `{ defaultName, sheets }` → `{ success, filePath?, error? }` — writes multi-sheet xlsx |
| renderer → main | `get-default-content-type-registry` | none → `Array<{contentType, defaultContentNature, defaultMigrationTrack, notes}>` |
| renderer → main | `get-default-pattern-library` | none → `Array<{patternName, description, buildGuidanceDefault, writerBriefDefault, defaultMigrationTrack, notes}>` |
| renderer → main | `get-default-design-pattern-library` | none → `Array<{name, category, complexity, description, dsUrl, aliases, notes}>` — the 57-entry `DEFAULT_DESIGN_PATTERN_LIBRARY` |
| renderer → main | `get-default-audience-library` | `{kind}` → `Array<{name, tier, color, description, notes}>` — one of the `AUDIENCE_STARTER_SETS` (`higher-ed` \| `general`), each with `AUDIENCE_NONE_ENTRY` appended |
| renderer → main | `get-audience-starter-sets` | none → `Array<{kind, label, hint, count}>` — drives the seed chooser |
| main → renderer | `menu-audience-library` | none — opens Project Settings on the Audience tab |
| main → renderer | `menu-audience-inherit` | none — opens Fill Audiences from Section |
| main → renderer | `menu-audience-ai` | none — opens Suggest Audiences with AI (or the review queue when one is pending) |
| renderer → main | `get-claude-models` | none → `Array<{id, label, hint, effort}>` — the model picker's single source of truth |
| renderer → main | `suggest-audiences-llm` | `{pages, audiences, jobs, apiKey, model}` → `{results[], usage} \| {error}` — one batched, schema-constrained audience-tagging request |
| main → renderer | `menu-report-audience-coverage` | none — opens the Audience Coverage report |
| main → renderer | `menu-report-build-status` | none — opens the Build Status report |
| main → renderer | `menu-report-audience-matrix` | none — opens the Audience × Section Matrix report |
| main → renderer | `menu-report-audience-debt` | none — no menu item any more; still routed to Audience Coverage (Debt became its Risks section) |
| main → renderer | `menu-report-jobs-coverage` | none — opens the Jobs Coverage report |
| main → renderer | `menu-report-site-consolidation` | none — opens the Site Consolidation Overview |
| main → renderer | `menu-report-cross-site-dupes` | none — opens the Cross-Site Duplicate Overlap report |
| renderer → main | `export-redirects-multi` | `{files:[{fileName, rows}]}` → `{success, dir?, files?, count?, error?}` — folder picker, one redirect CSV per source site (mirrors `sme-export-multi`) |
| renderer → main | `export-report-html` | `{ html, defaultName }` → `{ success, filePath?, error? }` — saves HTML report file |
| renderer → main | `export-page-guides-docx` | `{ model, defaultName }` → `{ success, filePath?, error? }` — builds the Page Guides `.docx` from the model (`src/page-guides.js` + JSZip) and saves it |
| main → renderer | `menu-page-guides` | none — Reports → Page Guides… (`openPageGuidesDialog()`) |
| renderer → main | `export-sitemap-pdf` | `{ html, defaultName }` → `{ success, filePath?, error? }` — loads a print-mode sitemap HTML (from `SitemapTemplate.build`) in a hidden window, waits for `document.title==='READY'`, then `printToPDF({ preferCSSPageSize:true })` to one page sized to the tree |
| renderer → main | `export-viz-png` | `{ html, defaultName }` → `{ success, filePath?, error? }` — same hidden-window print-mode HTML, screenshotted instead of printed (`capturePage`); sizes the window to `window.__EXPORT_SIZE__` and re-fits if the OS clamps it |
| renderer → main | `stage-view-html` | html string → `file://` URL — writes generated diagram HTML to `<temp>/transmission-views/` for a `<webview>` too big for a `data:` URL (see *Loading large diagrams*). Cleared on launch and quit |
| main → renderer | `menu-non200-triage` | none — opens non-200 triage dialog |
| main → renderer | `menu-url-variant-triage` | none — opens the URL Variant Triage dialog |
| main → renderer | `menu-create-sitemap-from-audit` | none — opens the Create Sitemap from Audit dialog |
| renderer → main | `check-for-updates` | none → `{ available, current, latest, notes, changelogUrl, downloadUrl, publishedAt } \| { error }` — fetches `update-manifest.json` and compares to `app.getVersion()` |
| renderer → main | `open-changelog-window` | url string — opens the changelog URL in a small internal `BrowserWindow` (rejects untrusted hosts; loaded with `Cache-Control: no-cache`, since Pages serves the page with `max-age=600` and a cached copy would show the *previous* release to someone who just got an update prompt) |
| main → renderer | `menu-check-updates` | none — Help → Check for Updates… |
| renderer → main | `miro-status`      | none → `{ hasToken, encryptionAvailable, connectAvailable }` |
| renderer → main | `miro-connect`     | none → `{ success, teamId?, scope?, expiring?, error? }` — opens the browser, polls the auth worker, stores the token in main |
| renderer → main | `miro-cancel-connect` | none — aborts an in-flight connect |
| renderer → main | `miro-set-token`   | token string → `{ success, error? }` — the paste fallback |
| renderer → main | `miro-clear-token` | none → `{ success }` |
| renderer → main | `miro-test-connection` | none → `{ success, boards[], total, error? }` — delegates to `searchBoards({limit:50})`; the lightweight "is the token alive" probe |
| renderer → main | `miro-search-boards` | `{ query?, limit?, offset?, sort? }` → `{ success, boards[], total, offset, limit, error? }` — **server-side** board search (name/description via Miro's `query`, paged via `offset`); the workable path when a token sees thousands of boards. Each board carries `modifiedAt` for recency display |
| renderer → main | `miro-get-board` | `{ boardId }` → `{ success, board?, error? }` — resolves one board by id: used for a pasted board link AND to re-read a remembered board's *current* name before offering a re-export (rename-safe) |
| renderer → main | `miro-token-info`  | none → `{ success, type, scopes[], team, organization, user, error? }` — answers "connected but I see no boards" (wrong team) |
| renderer → main | `miro-create-board` | `{ name, description }` → `{ success, board?, error? }` |
| renderer → main | `miro-create-frame` / `miro-create-items-bulk` / `miro-create-connector` / `miro-list-items` | board-writing primitives used by the exporter |
| renderer → main | `miro-delete-board` | `{ boardId }` → `{ success, error? }` — deletes a whole board (Miro moves it to the team's trash). Requires an explicit id; **confirms nothing itself** — the caller must ask the user first, since only the renderer knows which board and what's on it. Caller: the export-result toast's **Delete board** action |
| renderer → main | `miro-probe-write` | `{ boardId }` → creates one off-palette shape, reports what Miro stored, deletes it — proves `boards:write` (which `miro-test-connection` cannot) |
| renderer → main | `miro-export-sitemap` | `{ boardId, plan }` → `{ success, frameId, shapes, connectors, edgeFailures, skippedEdges, error? }` |
| renderer → main | `miro-cancel-export` | none → `{ success }` |
| main → renderer | `miro-export-progress` | `{ phase, done, total }` — pushed during export; a 400-node board takes ~a minute and silence reads as a hang |
| main → renderer | `update-check-result` | update-check result object — pushed once, ~3s after launch, only when `available` is true |

`FileData` = `{ filePath, headers, rows, urlColumn, navTree?, projectSettings? }`

---

## State object (renderer.js)

```js
{
  filePath:      null,       // absolute path to open file
  headers:       [],         // all column names (audit cols appended if missing)
  rows:          [],         // original rows — never mutated
  editedRows:    [],         // deep-cloned working copy — all edits go here
  urlColumn:     null,       // auto-detected header for URL (default: 'Address')
  selectedIndex: null,       // origIndex of selected row in editedRows
  filteredRows:  [],         // [{ row, origIndex }] after search filter
  filterText:    '',
  isDirty:       false,

  visibleFields: [],         // headers shown in field-bar-top (from prefs)
  tagLibrary:    [],         // full vocabulary of available tags (from prefs)
  groupLibrary:  [],         // global group vocabulary (from prefs)
  pageTypeLibrary: [],       // global page-type vocabulary (from prefs, seeded with defaults on first run)
  contentThemeLibrary: [],   // per-project content-theme vocabulary (mirrors state.projectSettings.contentThemeLibrary)
  fieldFilters:  [],         // active arbitrary-field filters: [{field, operator, value}]

  pickerVisible:   [],       // working copy during field picker editing
  pickerSelected:  { available: null, visible: null },

  navTreeDirty:  false,      // true when nav editor has unsaved changes
  projectSettings: {},       // key/value pairs from MRA_Settings sheet (includes savedFilters, contentThemeLibrary, glossary, gaKkeConfig)
  navFoldState:  {},         // nodeId → boolean, persists fold across re-renders
  tableColumns:  [],         // column config for Table View (persisted in prefs)
  extraKkeCols:  [],         // extra KKE-type columns shown as badge columns in sidebar rows (persisted in prefs)
  showSmeFields: false,      // whether SME Decision / Final KKE / Content Owner are visible in audit bar (persisted in prefs)
  showMigrationFields: false,// whether Content_Nature / Migration_Track are visible in audit bar (persisted in prefs)
  showDesignPatterns: false, // whether Design Patterns cluster is visible in audit bar (persisted in prefs)
  showAudienceFields: false, // whether the Audience cluster is visible (prefs; auto-reveals once a library exists)
  audienceLibrary: [],       // per-project { name, tier, color, description, notes }[]; Audiences sheet + projectSettings
  siteLibrary: [],           // per-project { label, hosts[], cms, owner, inScope, color, notes }[]; Sites sheet + projectSettings
  jobLibrary: [],            // per-project { label, statement, audiences[], notes }[]; Jobs sheet + projectSettings
  hideBlankMetadata: true,   // whether blank read-only meta fields are hidden in field-bar-top (persisted in prefs)
  collapsedClusters: {},     // per-cluster collapsed state {decide, classify, tag, review, migrate, cms, patterns} (persisted in prefs)
  pageStatusLibrary: [],     // Phase 2 — { name, color }[] per-project Page_Status vocabulary
  assigneeLibrary: [],       // Phase 2 — string[] per-project assignee names (unified pool for builder + writer)
  patternLibrary: [],        // Phase 2 — per-project page patterns; structural sheet PatternLibrary
  designPatternLibrary: [],  // per-project UI/design patterns { name, category, complexity, description, dsUrl, aliases, notes }[]; structural sheet DesignPatternLibrary
}
```

**Not on `state` — module-level variables in renderer.js.** These three are plain
module-scope bindings, *not* keys on `state`. `state` is a plain object with no
guard, so `state._sessionChangeLog.push(…)` would throw on undefined (or, if you
initialized it first, silently write to a dead property that nothing reads or
persists). Always use the bare name:

| Variable | Where | What |
|----------|-------|------|
| `_sessionChangeLog` | `const`, renderer.js:119 | Audit-trail entries `[{timestamp, row, url, field, from, to}]`. Written by `logChange()`; drained into the save payload by `buildSavePayload()`. |
| `_globalSearchMatches` | `let`, renderer.js:1281 | Cmd+F matches — `[{origIndex, row}]` in audit view; `[{nodeId}]` when the Sitemap is open. |
| `_globalSearchCurrent` | `let`, renderer.js:1282 | Index into `_globalSearchMatches` for the current match. |

Column mapping entries in `state.columnMap` include: `smeDecision`, `smeNotes`, `contentOwner`, `finalKke` (in addition to existing mappings).

**Column mapping persistence:** `computeColumnMap(headers, filePath, projectMap)` resolves per key: `projectSettings.columnMap` (file-level — travels with the project/workbook between auditors) > `prefs.columnMappings[basename]` (per-user, legacy) > auto-detect; saved names are honored only if still present in headers. Applying a mapping in App Settings writes BOTH tiers and saves the file before reloading (so the reload can't discard unsaved edits).

`state.projectSettings.glossary` = `{ tags: { name: markdownNotes }, groups: { name: markdownNotes } }` — persisted in the `MRA_Glossary` sheet.

`state.projectSettings.contentThemeLibrary` = array of theme strings — persisted in the `MRA_Settings` sheet as JSON.

`state.projectSettings.savedFilters` = array of `{name, filterText, kkeFilter, groupFilter, fieldFilters}` — persisted in `MRA_Settings`. Field filters travel with saved filter combos.

`state.projectSettings.gaKkeConfig` = `{ columnMap: {sessions, engagementRate, avgSessionDuration, viewsPerSession}, weights: {...}, thresholds: {keep, evolve}, missingPolicy: 'skip'|'zero', computedAt: ISO, lastRun: {computed, skipped, total} }` — or `{ dismissed: true }` if the user declined setup. Serialized into `MRA_Settings` sheet as JSON under `gaKkeConfig`.

**Nav node objects** (`state.navNodes`) include extension fields: `refNodeId` (alias to another node), `inMenu` ('Y' / '' — **legacy**: round-tripped but no longer edited in the UI; its controls were repurposed to `collapse`), `collapse` ('Y' / '' — collapse this node's subtree in the Visual Sitemap), `url` (external URL), `urlOverride` (URL-path override — see below), `breadcrumbParentId` (breadcrumb re-root — see below), `notes` (markdown), `phase` ('Future' / 'Stretch' / 'Archived' / custom / ''). Each is read from / written to a column on the Sitemap sheet (added on save if missing).

**URL override (decouples URL from hierarchy):** `node.urlOverride` (Sitemap `Url_Path` column) lets a page's URL diverge from where it sits in the menu. The IA — tree position, breadcrumb (labels), sortID, page counts — is unaffected; only `computedPath` (the URL) changes. `recalcDerivedFields()` builds `computedPath` via `computeNodeUrlPath(node)`: a node's own (normalized) override IS its path verbatim; otherwise it climbs ancestors collecting slugs **until the nearest ancestor override**, which becomes the new root and **re-roots the whole subtree** below it (descendants append their slugs to the override base). With no overrides in the chain this is identical to the old ancestor-slug join. Because every downstream URL consumer (redirects, `effectiveConsolidateUrl`, Migration Tracker target, URL-change detection, `cascadeNavChangesToRows`) reads `computedPath`, no consumer needed changes — only the derivation did. `normalizeUrlOverride(s)` strips leading/trailing slashes so overrides match the stored no-leading-slash convention. Edited in the modal node editor (`#_nne-urlpath`, routed through `onNavNodeEdit('urlOverride', …)` so the subtree recalcs and assigned-page URLs cascade); the tree path cell prefixes an overridden path with `↪` in accent color; the nav stats bar tallies `N URL overrides`. Round-trips in both xlsx (`Url_Path` column) and `.transmission` (flat-node JSON via `NAV_HEADER_TO_KEY`).

**Breadcrumb override (decouples the on-page breadcrumb from hierarchy):** `node.breadcrumbParentId` (Sitemap `Breadcrumb_Parent` column) sets an **arbitrary breadcrumb top**, independent of both physical containment AND the URL. `node.breadcrumb` stays the full physical label chain (IA context / row `Sitemap_Destination`); the *page* breadcrumb is computed live by `computePageBreadcrumbLabels(node)` / `pageBreadcrumbOf(node)`, which walk the breadcrumb-parent chain: `''` = inherit the physical parent (default), `'__root__'` (`BREADCRUMB_ROOT`) = the trail starts here, `<nodeId>` = re-root onto that node (continuing up *its* chain). The walk is cycle-safe (visited Set) and falls back to the physical parent if a `breadcrumbParentId` dangles. Descendants inherit the re-root automatically (they hit the override while climbing), so you only set it at the re-root point. Two **optional per-project cosmetics** in `projectSettings` (Project Settings → Identity): `breadcrumbHomeLabel` (prepended to every trail unless already the first crumb) and `breadcrumbMaxDepth` (advisory — `breadcrumbExceedsCap()` flags longer trails; never enforced). This is **display-only** — it does NOT affect `computedPath`, rows, or menus — so the editor select (`#_nne-bcparent`: inherit / root / pick-a-node via the reused `showMenuNodePicker`) commits the value directly in `commitEdits` (no cascade). Tree breadcrumb cell marks overrides with `↰` (accent) and over-cap with `⚠` (red); stats bar tallies `N breadcrumb overrides` / `⚠ N over depth`. `hasBreadcrumbOverride()` is the predicate. Round-trips in xlsx (`Breadcrumb_Parent` column) and `.transmission`.

**Phase 2, Chunk α — nav node build/write metadata:** nav nodes carry build + write annotations for the migration delivery deliverable. Six new fields, read/written via Sitemap columns (auto-added on save):
- `buildPattern` — selected pattern name (free-text for α; library lands in β)
- `buildGuidance` — markdown notes for the page builder
- `writerBrief` — markdown notes for the content writer
- `pageStatus` — controlled vocab from `state.pageStatusLibrary` (per-project, seeded with `DEFAULT_PAGE_STATUSES`)
- `buildAssignee` — controlled vocab from `state.assigneeLibrary` (per-project, starts empty)
- `writeAssignee` — same library as `buildAssignee` (unified pool)
- `migrateAssignee` — same library; the **Migrator** role (Sitemap `Migrate_Assignee` column). Owns mapping source content into the new CMS; the mapping reference itself lives on the target spec, not per node. Surfaced in the Migrate section of the node editor, the build filter, assignee usage/cascade, the Migration Tracker Sitemap Plan column, and the Migration Direction Brief report.

**Node Purpose (`node.purpose`, Sitemap column `Page_Purpose`, markdown) and Page Guides (issue #6).** Why the page exists, written for the CLIENT — deliberately separate from `notes`, which is the audit's internal working log. Round-trips like `Node_Audiences`: `NAV_HEADER_TO_KEY`, `parseNavSheet`, both `writeWorkbook` Sitemap paths (`ensureCols` + `clampCell` on write), `buildSavePayload`, `MOJI_FIELDS`. Node editor **Purpose** section (`#_nne-purpose`, `.nne-pill-purpose`, above Notes) with markdown toolbar + sanitizer and an optional **Insert starter outline** (`NAV_PURPOSE_SCAFFOLD`). `isNavPurposeScaffoldOnly()` makes an untouched outline save as blank, and **`navNodePurpose(node)` is the one read path** (badge `U` / `.ne-build-purpose`, Build filter `__purpose__has`/`__purpose__none` — in BOTH `index.html` and `populateNavBuildFilter()`, the `purpose` export column, Page Guides) so a bare outline never counts. Target Spec `purposeDefault` (`Purpose_Default` column, 10th) fills a blank Purpose via `applyPatternToNode()`. Cmd+F in the Sitemap searches it; the MCP `get_sitemap` reports it.
- **Page Guides** (`openPageGuidesDialog()` — Reports menu `menu-page-guides`, and Sitemap Export ▾ `#btn-nav-export-page-guides`). `buildPageGuidesModel(opts)` → `{model, counts}`: walks `state.navTree` depth-first (heading nesting must agree with page order), scope all / filtered (`getNavNodesForExport`) / branch, eligibility `pageGuidesEligible()` (no aliases, external links, Fragments; phased opt-in). Headers are never "missing" a purpose; in nested mode a Header with no purpose still heads its pages (`headingOnly`). **Levels count SHOWN ancestors only**, so skipping a page never leaves an H2→H4 gap. Source pages come from `navLiveSourcePagesByNode()` (extracted from `gatherAssigneeBriefData()`, which now uses it). **The model never reads `node.notes`** — a test asserts it, and that no Notes text reaches the model, HTML or any `.docx` part. `src/page-guides.js` renders the model: `toHtml()` → `showReport()`/`exportReport()` (PDF/HTML), `docxParts()`/`buildDocx(model, JSZip)` → Word (Title + Heading2–6 with `outlineLvl`, a TOC field with the page list as cached result, one numbering instance per list so numbered lists restart, external-link relationships, XML-illegal control chars stripped). Markdown headings inside a field are **demoted to bold** so they can't pose as pages in the outline. Options persist in `projectSettings.pageGuides`. Covered by `test/page-purpose.test.js` and `test/page-guides.test.js`.

**Libraries persisted in `projectSettings`:**
- `pageStatusLibrary` = `[{ name, color }]` — seeded on first open with 6 defaults (Not Started, In Progress, Built, In Review, Published, Blocked); user can add inline via `+ New…` (auto-colored from `PAGE_STATUS_AUTO_COLORS` cycle).
- `assigneeLibrary` = `string[]` — alphabetically sorted; inline `+ New…` adds + persists. Unified pool for all three roles (builder / writer / migrator). `computeAssigneeUsage()` returns `{build, write, migrate}` per name; rename/delete cascade across all three node fields.

**`openNavNodeEditor()`** is structured as a stack of labeled, color-pilled blocks (the `.nne-section` / `.nne-section-header` / `.nne-section-pill` pattern) so the long form is scannable rather than a flat field list: a tinted read-only **Context** panel (`.nne-context-panel` — Parent / Breadcrumb / Computed Path / Page breadcrumb), then **Identity** (slate pill — Label, Slug, Collapse, Node type `#_nne-node-type` Page/Header/Fragment with live `#_nne-node-type-hint`, Phase), **Addressing & breadcrumb** (teal pill — External URL, URL override, Breadcrumb parent, Reference), **Notes** (gray pill — "Migration notes"), then **Build** (blue — pattern + status + builder + guidance), **Write** (violet — writer + brief), and **Migrate** (amber — migrator assignee `#_nne-massignee`; the mapping reference itself lives on the target spec, not the node). Section pills use inline hex backgrounds (matching the existing Build/Write/Migrate pills). Inline-add behavior implemented via the reusable `buildInlineAddSelect({ wrapEl, selectId, options, currentValue, placeholder, newPromptTitle, onNewValue, decorator })` helper. The `decorator` callback (used for Page_Status) renders a color swatch next to the select.

Pattern picker (Chunk β): `Build_Pattern` is now an inline-add select over `state.patternLibrary`. On selection, `applyPatternToNode(pattern, dialog)` fills any blank `Build_Guidance` / `Writer_Brief` fields from the pattern's defaults. For any field that already has content, `showApplyPatternDialog(pattern, conflicts)` opens a two-column diff modal letting the user choose Keep / Append / Replace per field (decision D from planning — never silently clobbers).

**Phase 2, Chunk ε — Migration Tracker Export:** File → Export Migration Tracker… opens `openMigrationTrackerExportDialog()` with sheet/option toggles. `runMigrationTrackerExport(opts)` assembles four sheets via `buildNavPlanSheet`, `buildSourcePagesSheet`, `buildRedirectsSheet`, `buildArchiveSheet`, then ships them to main via `exportMigrationTracker` IPC which writes the xlsx with SheetJS.
- **Sitemap Plan** — one row per sitemap node (filterable by phase / refs): Sort, Number, Breadcrumb, Label, URL, Page Status, Build Pattern, Builder, Writer, Migrator, Build Guidance, Writer Brief, Migration Notes, Source Page Count, **Source Page URL(s)** (the assigned live page URLs, ` | `-joined; same Archive/Consolidate exclusion as the count), **Consolidated-In URL(s)** (URLs of pages consolidating into one of the node's assigned pages — matched on each assigned page's current Address against the consolidation identity `_ConsolidateTargetId`, deduped, ` | `-joined), Net New, Phase, In Menu, External URL, Readiness Warnings.
- **Source Pages** — audit rows joined to their nav node (KKE, Final KKE, Suggested KKE, Page Type, Group, Primary Tag, target breadcrumb / path / pattern / status). Archive/Exclude inclusion toggled by user.
- **Redirects** — Archive rows + non-Archive URL changes. `404` sentinel surfaces as "(404)" with disposition "404 — intentional deindex".
- **Archive** — Archive rows with notes + tags, for client reference.

Default file name: `{project-slug}-migration-tracker-YYYY-MM-DD.xlsx`. Header row is frozen on each sheet; column widths are pre-tuned.

**Nav-node export column control + Build-filter scope (shared engine):** the Sitemap Plan columns are defined once in `navExportColumnDefs()` (`{key,label,wch,get(node,ctx)}`; `navExportDefaultColumnKeys()` = all keys in order). `navExportContext()` supplies page counts / URL builder / net-new test to the getters; `buildNavNodesSheet(nodes, colKeys, sheetName)` renders the `{name,aoa,cols}` sheet for any node list + chosen column keys (empty/omitted keys → all columns). `getNavNodesForExport({includePhased,includeRefs,respectBuildFilter,buildFilter,phaseFilter})` returns the export node set in `sortNodesForNavigation` order; `respectBuildFilter` keeps only nodes that **directly** match `buildFilter` via `matchesNavBuildFilter` (same predicate as the on-screen Build-filter match count). `buildNavPlanSheet(planOpts)` now delegates to these (accepts `respectBuildFilter`, `buildFilter`, `columns`).
- The **Migration Tracker dialog** adds an *Only nodes matching the active Build filter* toggle (reads `#nav-build-filter`; disabled + labelled "no Build filter set" when none active, else shows the filter label + match count) and a **Sitemap Plan columns** checkbox grid (`navExportColumnsHtml('_mte', …)` / `readNavExportColumns(modal,'_mte')`, with All/None buttons).
- The **Sitemap toolbar** Export ▾ menu gains *Filtered nodes → Excel (choose columns)…* → `openNavNodesExportDialog()`: a Rows scope (current Build+Phase filters vs all, pre-selecting "filtered" when a filter is active) + the same column grid (`_nne` prefix), then `runNavNodesExport(nodes, colKeys)` ships a single-sheet xlsx (`{slug}-sitemap-nodes-YYYY-MM-DD.xlsx`) via the `exportMigrationTracker` IPC. Reuses `navExportColumnsHtml` / `readNavExportColumns`.

**Migration Direction Brief — source pages + consolidation flag:** `gatherAssigneeBriefData(role, person)` (Reports → Migration Direction Brief…) now attaches per nav-node `sourcePages` = the live source rows assigned to it (`Sitemap_ID == node.id`, excluding Archive/Consolidate) as `{url, title, mergeCount}`, plus a node-level `mergeTotal`. `mergeCount` is the number of distinct pages being **consolidated into** that source page — computed from a `_ConsolidateTargetId → rows` map (`rowIsConsolidate` + `consolidateTargetAddr`), matched against the page's current Address (the consolidation identity). `summary.consolidatedIn` totals merges across the person's pages. The built-in HTML (`assigneeBriefBuiltinHtml`) lists each node's source page(s) under its row, each with a **merges N** pill when `mergeCount > 0` (no expansion of which pages — "list pages, flag consolidations"); the node count cell shows `(+N)`. The template context (`assigneeBriefContext`) exposes `sourcePages` + `mergeTotal` per page and `summary.consolidatedIn`.

**Phase 2, Chunk δ — Nav editor build indicators + filters:**
- `buildNavRowBuildIndicators(node)` adds inline chips to every nav row when build metadata is present (positive-only signal — no warnings):
  - `.ne-status-pill` — colored status pill (color from `pageStatusLibrary` entry, ~13% opacity background)
  - `.ne-build-badge` — small letter circle: `P` (pattern), `G` (build guidance), `W` (writer brief)
  - `.ne-assignee-chip` — builder (🔧) / writer (✎) chip with `assigneeShort()` name
- `computeNodeReadinessWarnings(node)` exists but returns `[]` intentionally — readiness warnings were dropped because build/writer guidance is often the exception rather than the rule on a large site. Function kept in place so callers (stats bar, export column, filter predicate) continue to work without raising warnings. Re-enable by adding rules back to the function.
- Stats bar adds: per-status tallies. (Readiness count line is inert.)
- "Build:" filter dropdown in the nav toolbar (`#nav-build-filter`) with options grouped: any/no status, any/no assignee, any/no pattern, has/no guidance content (build guidance OR writer brief). `matchesNavBuildFilter(node, filter)` is the predicate. Also supports `status:NAME` / `assignee:NAME` forms (not yet exposed in UI, reserved for future per-value filters).
- Page-count cache (`_navPageCountsCacheMap`) invalidated on each `renderNavEditor()` call.

Modal is draggable via `makeModalDraggable()`. Each markdown textarea has a toolbar via `attachMarkdownToolbar(textarea)`. Prev/Next navigation in the editor header uses `sortNodesForNavigation(state.navNodes)` for sortID-based ordering.

The node row's label is **static text** (`.ne-label-text`), not an editable input — single-click does nothing, double-click opens the editor. The pencil button (`.ne-edit-btn`) is the explicit affordance. Renaming a node happens only via the editor.
```

---

## Audit columns

Columns are injected into every file if not already present:

| Column               | Type         | UI               |
|----------------------|--------------|------------------|
| `MRA_Recommendation` | Controlled   | Buttons (4+ states) |
| `Tags`               | Free (CSV)   | Chip input       |
| `Notes`              | Free text    | Notes popover    |
| `Redirect_Destination` | URL        | Redirect editor  |
| `SME_Decision`       | Controlled   | Dropdown (Approve, Change: Migrate/Archive/Revise/Exclude) |
| `SME_Notes`          | Free text    | Notes field      |
| `Content_Owner`      | Free text    | Text field       |
| `Final_MRA`          | Controlled   | Dropdown (same values as KKE, includes Consolidate) |
| `Consolidate_Into`   | Path (display) | **Derived display** — the master (consolidated-into) page's clean *relative new path*, recomputed from the identity column. Set via Consolidate picker. Backed by `_ConsolidateTargetId` |
| `_ConsolidateTargetId` | URL (internal) | **Stable identity** — the master page's current Address. The source of truth every engine consumer keys off; survives the master later gaining/overriding its new-site path. `_`-prefixed: hidden from Table View, never user-edited |
| `_RedirectSource` | Controlled (internal) | **Redirect provenance** — `auto` (the app derived the destination from the sitemap), `manual` (a person typed or picked it), or blank (unknown — every file predating the column). The fact whose absence causes the stale-redirect family of bugs; see the Redirect provenance section. `_`-prefixed: hidden from Table View, never user-edited |
| `Published_Status`   | Controlled   | Dropdown (Published / Unpublished / Draft / 404); for CMS-export workflows |
| `Page_Type`          | Controlled   | UI label **Content Type**. Dropdown with global library (`state.pageTypeLibrary`, prefs) + custom add. Key into the registry crosswalk |
| `Content_Theme`      | Controlled   | Dropdown with per-project library (`state.contentThemeLibrary`, projectSettings) |
| `Target_Content_Type` | Free text   | New-CMS content type; auto-filled (blanks only) from the registry crosswalk via `applyContentTypeRegistryDefaults()`; `#target-ct-hint` `→ Target` readout |
| `GA_MRA_Recommendation` | Controlled (computed) | GA-derived recommendation; rolled into Suggested_MRA (Chunk D). Standalone audit-bar badge is hidden when Suggested_MRA is populated. |
| `GA_Score`           | Numeric (computed) | 0–1 composite score backing GA_MRA_Recommendation |
| `Content_Nature`     | Controlled   | UI label **Renders as**: Page / Content Object (shown as "Record (own page)") / Fragment ("Fragment (embeddable, no URL)") / Generated; default blank. Hidden behind "Show Migration fields" toggle. `isFragmentRow()` keys on the `Fragment` value for nature-aware downstream. Vocabulary + labels: `CONTENT_NATURE_OPTIONS` / `contentNatureLabel()` |
| `Migration_Track`    | Controlled (Phase 1) | Scripted / Migrate Records / Configure / Manual Rebuild / Merge / Archive/Redirect; ghost suggestion derived from KKE + Content_Nature |
| `Suggested_MRA`      | Controlled (computed, Phase 1) | Unified suggestion from GA + Rubric (Chunk D); replaces standalone GA_MRA badge |
| `Suggested_MRA_Sources` | JSON sidecar | Per-source breakdown for the Suggested_MRA badge tooltip |
| `Source_CMS_URL`     | URL          | Admin/edit URL in source CMS — audit bar CMS link cluster, sidebar dot indicator |
| `New_CMS_URL`        | URL          | Admin/edit URL in new CMS — audit bar CMS link cluster, sidebar dot indicator |
| `Design_Patterns`    | Free (CSV)   | Comma-separated design pattern names (UI components on the page); chip input in `.cluster-patterns` |
| `Audiences`          | Free (CSV)   | Every audience this page serves; chip input in `.cluster-audience` (tier-grouped picker) |
| `Source_Site`        | Derived (display) | Which source site the page came from — the matching `siteLibrary` label, else the normalized host. Read-only; recomputed by `recomputeAllSourceSites()` |
| `Jobs_Served`        | Free (CSV)   | Which jobs-to-be-done this page does work for; chip input in `.cluster-audience`, hidden until the project has a job library |
| `Primary_Audience`   | Controlled   | Who it's *mainly* for. Auto-filled when exactly one audience is tagged; the single-value key every downstream consumer reads |
| `Page_ID`            | Fixed ID (read-only) | Zero-padded per-page identifier, first column. See *Page ID* below |
| `Page_Breadcrumb`    | Derived (display) | The page's **on-page breadcrumb** for its assigned sitemap node — `pageBreadcrumbOf(node)`, honoring the breadcrumb-parent axis + Home prefix (e.g. `Home > Departments > Chemistry`). Distinct from `Sitemap_Destination` (the physical IA label chain). Read-only; recomputed by `recomputeAllPageBreadcrumbs()` |

**`Page_ID` (fixed, sortable page identifier):** the `#` column is `origIndex + 1`, which shifts on deletion; `Page_ID` never changes. Pure core in renderer.js: `formatPageId(n, prefix, digits)` (zero-padded so text sort = numeric sort; width from `pageIdDigits(settings)` = `projectSettings.pageIdDigits` clamped to 3–10, default `PAGE_ID_DIGITS_DEFAULT` 5), `parsePageIdNumber(val)` (trailing digits, so an old prefix or an Excel-numeric `1` still reads), `sanitizePageIdPrefix()` (rejects a prefix ending in a digit — it would read as part of the number — or with spaces/commas, max 10), and `assignPageIds(rows, prefix, nextHint)` (first occurrence of a number keeps it, later duplicates and blanks get new numbers from `max(nextHint, highest+1)`, valid ones are re-written in the current format). `ensurePageIds()` applies it to `state.editedRows` and stores the high-water mark in `projectSettings.pageIdNext`, so a deleted page's number is never reused. On a file's first numbering it records `pageIdDigits` = `pageIdDigitsFor(rowCount)` (room for 10× the page count, min 5); an already-numbered file with no setting gets 5, so it never widens on its own. It returns `overflow` when the highest number is wider than the padding (text sort breaks), and `loadData()` toasts it. The digits field (`#ps-page-id-digits`) refuses a width below the highest number in use. Called from `loadData()` (dirties + toasts when it wrote anything), `addNewRow()`, `promoteHubNodeToRow()`, Import/Merge's add-new path (which never copies an imported `Page_ID` onto a new row), and `buildSavePayload()` as the safety net. The prefix is `projectSettings.pageIdPrefix` (Project Settings → Identity, `#ps-page-id-prefix`); both fields commit on `change`, since each rewrites every ID. Read-only: Table View and the field bar edit only whitelisted columns. Column order puts it first (`LEAD`). In the MCP server's `KNOWN_AUDIT_COLUMNS`; leads the Tracker's Source Pages sheet. Covered by `test/page-id.test.js`.

**`Page_Breadcrumb` (derived breadcrumb column):** because the breadcrumb axis is decoupled from the sitemap hierarchy (`breadcrumbParentId`), a row's `Sitemap_Destination` no longer reflects the actual on-page breadcrumb. `Page_Breadcrumb` carries it. `computeRowPageBreadcrumb(row)` resolves the row's `Sitemap_ID` → node → `pageBreadcrumbOf(node)`. It's written wherever `Sitemap_Destination` is (assign direct/child, `createFirstNavNodeFromPage`, `cascadeNavChangesToRows`, node delete/reassign) and cleared on unassign. `recomputeAllPageBreadcrumbs()` refreshes every placed row for edits that don't cascade — breadcrumb-parent overrides + the `breadcrumbHomeLabel` — and backfills once on file open (idempotent, un-dirtied). Shows in Table View by default; read-only in the field bar.

**Client review (`Client_Review` / `_Priority` / `_Reason`; Phases 1–2 of `docs/dev/CLIENT_REVIEW_PROPOSAL.md`):** the auditor's question to the client. Status `Needs decision` (reviewed, can't make the call; MRA may stay blank) or `Please confirm` (made a call, low confidence; the dialog requires an MRA), priority `Normal`/`Urgent` (consequence, deliberately a separate axis from confidence), reason from `projectSettings.clientReviewReasons` (`clientReviewReasons()` falls back to `DEFAULT_CLIENT_REVIEW_REASONS` only when the key is absent; an emptied list is honored). The question itself goes in Notes.
- **"Open" is derived, never stored:** `clientReviewIsOpen(row)` = a status is set and `parseSmeDecision(SME_Decision).reviewed` is false. SME import has no client-review logic, and nothing clears the request; it stays as the record of what was asked. `clientReviewAwaitingDecision()` ("Reviewed, undecided") = `Needs decision` with a blank **effective** KKE.
- **Single write path:** `setClientReview(origIndex, {status, priority, reason}, undoItems?)`, one `pushBulkEditUndo` (or appended to a caller's `undoItems`, for batches) + `logChange` per field; a blank status clears all three, a status with no priority writes `Normal`. UI: `#btn-client-review` (Decide cluster, `updateClientReviewButton()` from `populateAuditFields()`), the `C` key, `openClientReviewDialog()` (an `openModal`), sidebar `.row-ind-client` "?" (urgent / confirm / answered modifiers), filters `_client-review-open` / `_client-review-urgent` / `_client-review-undecided`, Project Settings → Decision states list (`renderClientReviewReasonList()`, rename/delete cascade onto rows as one undo entry).
- **Unreviewed is unchanged on purpose:** `gatherProgressStats()` still counts a Needs-decision row with a blank decision as `unreviewed` (it agrees with the sidebar filter and every report), and reports `awaitingClient` beside it. `jumpToNextUnreviewed()` (`]`) skips those rows, since they aren't the auditor's next piece of work.
- **SME export:** the three columns are included only when some exported row has a status (so projects that don't use it get the old worksheet), open items sort first by `clientReviewSortRank()`, and the filter-type select has *Open client-review items only*.
- **Reports:** `clientReviewTallies(rows)` (pure: open items in `clientReviewSortRank` order, `byOwner` / `byReason` ranked urgent-first, `answered`) feeds `clientReviewReportHtml()`, the *Questions to the Client* section of SME Review Status (absent when nothing was ever asked). The Executive Summary adds a finding, a next step and a *Waiting on your team* line. `runPreHandoffCheck()` has *No urgent client questions still open*; Normal-priority items deliberately don't block.
- **Bulk:** Multi-bar actions `client-review` / `client-review-priority` / `client-review-reason` → `bulkClientReview(targets, action, value)`, special-cased in the Apply handler (after the generic confirm) so the batch is ONE undo entry. A status keeps each row's priority/reason; priority/reason skip rows with no request; Please confirm skips rows with no effective decision; skip counts go in the toast.
- **MCP mirror:** the columns in `KNOWN_AUDIT_COLUMNS`, the three filters in `SUPPORTED_SPECIAL_FILTERS` (server methods `clientReviewStatus/IsUrgent/IsOpen`; open = status + blank SME_Decision), and `Client_Review` / `_Priority` / `_Reason` in `PROPOSAL_FIELDS` (flag `clientReview`; reasons from `settings.clientReviewReasons`, else `DEFAULT_CLIENT_REVIEW_REASONS`). Priority/reason are skipped on a page with no request and Please confirm on one with no decision, unless the same batch proposes it (`_batchClientReview`). App side: `proposalFieldKind()` → `'client-review'`, applied through `setClientReview(i, next, [])`, and `resolveProposalGroups()` writes statuses before priorities/reasons. Covered by `test/client-review.test.js` and the *client review* block of `test/mcp-server.test.js`.

**Schema additions:** `Page_ID`, `Content_Nature`, `Migration_Track`, `Target_Content_Type`, `Suggested_MRA`, `Suggested_MRA_Sources`, `Source_CMS_URL`, `New_CMS_URL`, `Audiences`, `Primary_Audience`, `Jobs_Served`, `Source_Site`, `Page_Breadcrumb`, `_ConsolidateTargetId`, `_Suggested_Audiences`, `_RedirectSource`, `Client_Review`, `Client_Review_Priority`, `Client_Review_Reason` are appended to the `auditCols` injection list inside `injectAndOrderAuditColumns()` in `main.js` — the single source of truth for which columns get added to every file on open.

**Column order (`column-order.js`, issue #2):** `orderAuditColumns(headers, columnMap, urlCol)` puts every column the app adds in one of three places, on every open (xlsx and `.transmission`), and again after the sitemap columns are added: **lead** (`Page_ID`, `Final_MRA`, then `MRA_Recommendation`), **work** right after the URL column (`WORK_AFTER_URL`: Tags, Notes, Group, Primary Tag, Consolidate_Into, Redirect_Destination, the SME triad, the client-review triad), and **tail** after every crawl column (`TAIL_GROUPS`: classification, audience, sitemap, source/CMS, suggestions, then every `_` column). Anything unlisted (crawl, imported, computed) keeps its relative order; columns before the URL stay before it. Lower-case list entries are `columnMap` keys, so a custom-mapped header moves too. It reorders `headers` only — rows are keyed by name — and is idempotent. **A new injected column needs a place in `column-order.js`**, or `test/column-order.test.js` fails.

**Phase 1, Chunk D — Suggested_MRA unified badge + sidebar filters + settings:** thin orchestrator over the existing GA + Rubric pipelines.
- **Sidebar filters** (`renderKkeFilterOptions()`): two special filters — `_suggested-disagree` (sources internally disagreed; reads `Suggested_MRA_Sources.disagreement`) and `_suggested-mismatch` (Suggested_MRA differs from the user's KKE call). Both registered in the `specialFilters` Set in `applyFilter()`.
- **Settings dialog:** the standalone File → Suggested KKE Settings… dialog was retired — per-source weight tuning (GA + Rubric, 0–5 each, with "Save weights & recompute") now lives inline in Project Settings' Suggestions tab (`refreshSuggestionsTab()`). Persists to `state.projectSettings.suggestedKkeConfig.weights`.
- **Rubric folded under Suggested:** File → Run Rubric on filtered rows… (`menu-rubric-batch`) calls `runBatchAssessment()`, which already chains into `computeSuggestedKke()` automatically. The per-row Assess button + in-popover Batch Assess button stay (the latter retitled to indicate it feeds Suggested_MRA).
- **Orchestrator architecture:** writes two columns — `Suggested_MRA` (the winning rec) and `Suggested_MRA_Sources` (JSON sidecar with per-source breakdown). Does NOT refactor GA or Rubric; reads their outputs (`GA_MRA_Recommendation`, `GA_Score`, `_AssessmentResult`) and consolidates them.
- `computeSuggestedKke()` runs automatically after a GA compute pass and after a rubric batch assessment. Also triggerable via File → Recompute Suggested KKE.
- `pickWinner(sources, weights)` uses weighted-tally voting; ties resolve to the first source's rec deterministically. Source weights live in `state.projectSettings.suggestedKkeConfig.weights` (default `{ ga: 1.0, rubric: 1.0 }`).
- **Disagreement detection:** when sources produce distinct recs, the badge gets `.suggested-kke-disagree` class (dashed amber border + ⚠ glyph). The popover highlights the disagreement banner.
- **Audit-bar badge** (`#suggested-kke-badge`) renders `"GA: Archive"` / `"Rubric: Revise"` with ⚠ on disagreement. Click opens a `.suggested-kke-popover` showing all sources with their recs + winner. Hides the legacy `#ga-kke-badge` automatically when populated.
- **One-time migration on file open:** rows with `GA_MRA_Recommendation` or `_AssessmentResult` populated but blank `Suggested_MRA` get seeded via `pickWinner()`. Toast confirms the count. Dirty flag set so the seeded values persist on save.

**Audit-bar space-saving UX (post Chunk C):**
- **Blank metadata fields are hidden by default** in `#field-bar-top` (controlled by `state.hideBlankMetadata`, persisted in app prefs). Title and editable fields always show; blank read-only fields are skipped in `renderMetaFields()`. A `#btn-toggle-blank-meta` icon button (⊘/◉) in the field-bar-top toggles.
- **Clusters are click-to-collapse.** Each `.audit-cluster[data-cluster]` has a clickable `.cluster-pill` with a chevron (`.cluster-chev`); clicking adds/removes `.collapsed` on the cluster. Collapsed clusters hide all children except the pill and a `.cluster-summary` span that shows a short inline readout (e.g., `"Article / blog post · Published · News"`). State persists per-cluster in `state.collapsedClusters` (object keyed by cluster name, in app prefs). `refreshClusterSummaries(row)` rebuilds the summary text on row selection. Per-cluster summary builders: `summarizeDecide/Classify/Tag/Review/Migrate/Cms`.

**Audit-bar cluster system (Phase 1 Chunk C UX pass):** the audit bar is structured as a vertical flow of labeled cluster cards rather than a flat field list. Each cluster is a `.audit-cluster` with a `.cluster-pill` label on the left edge:
- `.cluster-decide` — KKE buttons + Notes/Nav/Tree/Redirects buttons (blue pill)
- `.cluster-classify` — Page Type / Theme / Published / Group (slate pill)
- `.cluster-tag` — Primary Tag / Tags (violet pill)
- `.cluster-patterns` — Component chip input (label: "Components"), hidden behind `state.showDesignPatterns` (violet pill); `#design-pattern-fields-wrap`; toggled by `#qt-patterns` quick-chip ("Components") and `#pref-show-design-patterns`
- `.cluster-audience` — Primary audience + audience chips (rose pill), hidden behind `state.showAudienceFields`; `#audience-fields-wrap`; toggled by `#qt-audience` ("Audience") or `#pref-show-audience-fields`. **Auto-reveals** the first time a project's audience library is non-empty — otherwise the feature hides behind a toggle nobody has a reason to find
- `.cluster-review` — SME workflow, hidden behind `state.showSmeFields` (teal pill); reuses `#sme-fields-wrap` ID
- `.cluster-migrate` — Content Nature / Track + ghost, hidden behind `state.showMigrationFields` (amber pill); reuses `#migration-fields-wrap` ID
- `.cluster-cms` — Source / New CMS links, 50/50 split, stacks under 900px (green pill)

`.audit-cluster` is `flex: 1 1 100%` so each cluster occupies its own row in `#field-bar-audit` (which is `flex-direction: column; gap: 6px`). Fields wrap freely inside a cluster. Old `.audit-divider` and `.audit-row-break` separators are hidden inside `#field-bar-audit` since clusters provide structure. Per-field `.audit-label` text is preserved but lighter (10px, slate-500); the cluster pill carries the higher-order framing.

**Phase 1 Chunk C — Migration classification UI:** `Content_Nature` and `Migration_Track` dropdowns live in `#migration-fields-wrap` (the `.cluster-migrate` cluster). Hidden by default behind `state.showMigrationFields` (App Settings → "Show Migration fields"; per-user pref). `applyMigrationFieldsVisibility()` toggles via `.hidden` class. `populateMigrationFields(row)` syncs both dropdowns and the ghost suggestion. The ghost (`#migration-track-suggestion`) appears next to the Track dropdown when its value is blank; click to accept. Suggestion derivation: `deriveMigrationTrackSuggestion(row)` uses Final_MRA (or MRA_Recommendation), Content_Nature (or registry-default-by-Page_Type as fallback). Mapping: Archive→Archive/Redirect, Consolidate→Merge, Revise→Manual Rebuild, Migrate+Page→Scripted, Migrate+Content Object→Migrate Records, Migrate+Generated→Configure, Exclude→blank. Setup wired via `setupMigrationFieldsHandlers()` in init. The KKE click handler also calls `populateMigrationFields()` so the ghost refreshes when KKE changes.

**ContentTypeRegistry default flow:** when a row's `Page_Type` changes, `applyContentTypeRegistryDefaults(origIndex, forUI)` looks up the registry via `lookupContentTypeRegistry()`. Primary lookup is case-insensitive exact match; fallback splits the page type on common separators (` / `, `,`, ` | `) and tries each token. Handles cases like `"Article / blog post"` matching the registry's `"Article"` or `"Blog Post"` entry without forcing the user to add every compound variant. If the matched entry has a default, it fills the row's `Content_Nature` and/or `Migration_Track` only when those fields are blank — never overwriting human input. Each filled field is logged via `logChange()`.

**Audience tagging (who each page serves):** turns audience-prioritization / JTBD workshop output into an actual audit input rather than a deck nobody consults. Two columns — `Audiences` (CSV set, chip input) and `Primary_Audience` (single "mainly for" call) — over a **per-project** library `state.audienceLibrary` = `[{name, tier, color, description, notes}]`, persisted BOTH in `projectSettings.audienceLibrary` and as its own visible **`Audiences` structural sheet** (`parseAudienceLibrarySheet` / `writeAudienceLibrarySheet` in main.js; excluded from the `MRA_Settings` JSON blob like the other sheet-backed libraries). Per-project, *not* global prefs — unlike components, an audience list doesn't transfer between clients. Seeded opt-in from `AUDIENCE_STARTER_SETS` — **two** lists (`higher-ed`, `general`) picked explicitly in `openAudienceSeedChooser()`, since "who is this site for" has no universal answer and quietly loading higher-ed audiences into a company audit is worse than no seed at all. Both come in entirely at `Secondary` — deliberately NOT pre-tiered, since a guessed ranking would feed a fabricated number into the KKE vote. Entries are re-coloured through `nextAudienceColor()` on the way in, because the two sets share a base palette and stacking them would otherwise hand out a duplicate.

- **Tiers** (`AUDIENCE_TIERS`): Primary / Secondary / Tertiary / Not a target. The picker (`renderAudienceList`) groups by tier rather than alphabetically so the workshop's ranking stays in front of the auditor at the moment of tagging.
- **`AUDIENCE_NONE` (`'— None (no target audience)'`) is load-bearing.** A **blank** `Audiences` cell means *unreviewed*; this reserved entry means *reviewed and serves nobody*. Only the latter argues Archive. `toggleAudience()` keeps the two mutually exclusive in both directions. Collapsing them would make the suggestion engine read every untouched row in a fresh project as a Archive call.
- **`Primary_Audience` is its own column, not "first in the list"** — deriving it would make sitemap colours depend on chip insertion order. `syncPrimaryAudience()` auto-fills it when exactly one audience is tagged and clears it when the named primary is un-tagged; it only repaints the audit bar for `state.selectedIndex`, since it also runs per-row inside bulk loops.
- **Audience votes in `Suggested_MRA`** (`audienceSourceVote()` inside `gatherRowSources()`, weight `audience` in `defaultSourceWeights()`, tunable in Project Settings → Suggestions): Primary-tier → **Migrate**; all-Tertiary/Not-a-target → **Revise**; `— None` → **Archive**; **untagged and Secondary-only abstain**. Abstention is the important half — an untagged project is completely unaffected. `refreshSuggestedKkeForRow(origIndex)` (over the extracted `writeSuggestedKkeForRow`) updates one row after a chip click instead of re-running the whole file through `computeSuggestedKke()`.
- **Bulk tagging is the adoption path**, so it shipped with Phase 1: `add-audience` / `remove-audience` / `primary-audience` in `applyMultiAction()`. Setting a primary in bulk also adds it to the row's set — otherwise the set-based and primary-based reports disagree.
- **Filters:** `_needs-audience` (Migrate/Revise, untagged — the tagging worklist), `_audience-orphan` (reviewed, everything it serves is off-priority — the Archive worklist), and `_audience-suggested` (an AI suggestion is waiting — the review queue), all in the `specialFilters` set.
- **Sitemap/treemap colouring:** only `Primary_Audience` is exposed via `SITEMAP_ROW_FIELDS`, with `valueColors` from the library. The multi-value `Audiences` column is deliberately absent — `computeNavRowFieldAggregates()` treats each cell as ONE value, so a CSV cell would aggregate as its own opaque `"Alumni, Donors"` pseudo-value.
- **Multi-site (consolidation) awareness:** `makeSectionResolver()` groups report sections by breadcrumb where a row is placed and by URL path otherwise, stripping the shared leading prefix on BOTH axes (`sharedPrefixDepth`) — a crawl rooted below the domain (`alpha.edu/college/…`) and a sitemap with a single site-root node each collapse every page into one bucket otherwise. Path prefixes are computed **per host**, and when the crawl spans more than one source site (`normalizeSourceHost`, which folds away `www.` only) unplaced rows are labelled `domain › Section` so two sites' `/about` pages can't silently merge. `sharedPrefixDepth` requires **two** paths to call something a prefix, or a lone page's own parent directory gets stripped as if it were site-wide.
- **Reports:** `reportAudienceCoverage()` (per audience in tier order: pages, primary count, KKE mix, top sections, under-served-Primary flag, untagged tail), `reportAudienceMatrix()` (audience × top-level section cross-tab, cells shaded by share), `reportAudienceDebt()` (serves-only-non-priority · priority-content-marked-Archive · tagged-with-4+). All three measure coverage against `audienceScopeRows()` — Migrate/Revise/Consolidate/unreviewed — **not** the whole crawl, or a fully-tagged audit would report ~15% coverage.
**Audiences on the sitemap (node-level IA intent):** a nav node's `audiences` (CSV, Sitemap column `Node_Audiences`, in `NAV_HEADER_TO_KEY` / `parseNavSheet` / both `writeWorkbook` Sitemap paths / `buildSavePayload`) says who a branch is for. `nodeOwnAudiences(node)` = the node's own, restricted to live library names, `AUDIENCE_NONE` excluded. `navEffectiveAudienceMap()` resolves inheritance by walking `state.navTree` (nearest own setting wins; not `parentNumber`). The fill is `sitemapAudienceFillPlan({nodeIds?, origIndexes?})` over `audienceFillTargets()` (same eligibility as every other fill), written by `applySitemapAudienceFill()` through `writeAudienceDecision()` as ONE `pushBulkEditUndo`. Triggers: `commitEdits()` in the node editor → `maybeOfferNodeAudienceFill(node)` (confirm with the count); `assignNav()` → `fillRowAudiencesFromSitemap(i)` (one page, toast); `openAudienceInheritDialog()` offers the sitemap first (`opts.skipSitemap` / `quietIfNothing` on the re-entry). Blanks only, never `— None`, for the same reasons as inherit-from-section. The other bulk-assign paths deliberately do NOT fill (a freshly generated tree has no audiences, and a bulk write should be asked for); the Fill dialog is their route. UI: `renderNodeAudiencePicker()` (tier-grouped checkboxes + inherited hint), `.ne-audience-chip` in `buildNavRowBuildIndicators()` for OWN audiences only. Coloring: node field `audiences` (label *Audience (sitemap)*, offered once any node sets one) carries the EFFECTIVE value. The treemap reads it through `navNodeFieldValue(node, key, audienceMap)`, since its other fields are read straight off `node[key]`. `renameAudienceAcrossRows()` cascades renames/deletes onto nodes too. Covered by `test/sitemap-audiences.test.js`.

**Jobs-to-be-done (Phase 3):** the other half of the workshop output — audiences answer *who*, jobs answer *what they came to do*. `Jobs_Served` (CSV) over `state.jobLibrary` on the `Jobs` sheet.
- **A job's `audiences` is a LIST, not one owner.** Most jobs are audience-specific, but some ("find who to contact") genuinely aren't, and forcing those onto one audience would distort the coverage gap.
- **The picker hoists the row's own audiences' jobs to the top** (`renderJobList`) — on a library of any size that's the difference between picking from three relevant jobs and scrolling forty. Cross-cutting jobs group under "Any audience".
- **The Jobs field is hidden until the library is non-empty** (`applyJobsFieldVisibility()`), since most projects never run a JTBD workshop and an always-empty chip input is noise.
- **The payoff is the inverse question.** `reportJobsCoverage()` leads with *jobs nothing answers* — the strongest brief for net-new content available, because it traces back to the client's own words. The same list is appended to the **Net New Content Brief**, which otherwise only finds gaps in the sitemap you drew.
- `_needs-job` filter (Migrate/Revise, untagged) is the tagging worklist; `add-job` / `remove-job` in `applyMultiAction()` are the bulk path.

- Audience columns also flow into the Migration Tracker **Source Pages** sheet and the **SME export** (SMEs are frequently the only people who know who actually reads a page).

**Audience at scale (Phase 4):** Phases 1–3 made audience taggable and made it pay off; nothing made it *affordable*. Two volume tools, deliberately different in how much they're trusted. Both share `writeAudienceDecision(origIndex, {audiences, primary, jobs}, undoItems)` — the single write path behind inherit, the review dialog, and the per-row Accept, so all three change-log, land in one `pushBulkEditUndo()` entry, and re-run the row's `Suggested_MRA` vote identically. `audienceFillTargets({onlyFiltered, skipSuggested})` is the shared eligibility set (in scope, Migrate/Revise/Consolidate/unreviewed, untagged).

- **Inherit from section** (`Project → Fill Audiences from Section…`) is free, deterministic and needs no API key, so it **writes `Audiences` directly** — the dialog *is* the review, and it's one `Cmd+Z`. `computeSectionAudienceProfiles({minEvidence:3, minShare:0.5})` runs over `makeSectionResolver()` and only ever propagates a decision the auditor already made in the same section: an audience must appear on ≥50% of the section's tagged pages, and a section needs ≥3 tagged pages before it may speak for its untagged ones. Both bars are load-bearing — without `minEvidence` two tagged pages would fill two hundred. **`AUDIENCE_NONE` is never inherited**: propagating it would assert "serves nobody" (a Archive vote) onto pages no one has looked at, collapsing the blank-means-unreviewed distinction the whole feature rests on. Only blanks are filled; an existing tag is never overwritten.
- **AI suggestion** (`Project → Suggest Audiences with AI…`) costs credits and can be wrong in novel ways, so it **never writes `Audiences`**. Results land in `_Suggested_Audiences` (internal JSON, `_`-prefixed, hidden from Table View, round-trips through save so the queue survives a session) and the auditor accepts or rejects — the same "never touches your human column" contract `Suggested_MRA` has. Two review surfaces: `openAudienceSuggestionReview()` groups pending suggestions **by the suggested set**, which is what makes thousands reviewable (a few dozen distinct answers, each judged once from its sample paths and confidence mix), and `renderAudienceSuggestionGhost()` offers the same suggestion inline in the audience cluster for page-by-page work. `_audience-suggested` filter finds the queue.
- **Batching is the whole point.** The rubric path's one-row-per-request (~1s/row) is an hour for 3,600 pages. `AUDIENCE_AI_BATCH_SIZE = 20` pages share one prompt so the audience library — the bulk of the tokens — is sent once per batch rather than once per page, and `AUDIENCE_AI_CONCURRENCY = 3` workers pull from a shared cursor. Esc sets `_audienceAiAbort`; everything suggested up to that point is kept. `skipSuggested` keeps a second run from paying to re-answer pages already in the queue.
- **Structured outputs constrain the answer to the library.** `suggest-audiences-llm` sends a JSON Schema whose `audiences`/`primary` items are an **enum of this project's audience names**, so the model cannot invent an audience — no fence-stripping, no fuzzy matching. `ingestAudienceSuggestions()` still filters against the live library (a library edited between request and response would otherwise slip through) and drops empty-audience results, which are the model's honest abstention on metadata too thin to judge.

**Claude API surface (main.js):** every call goes through `callClaudeMessages({apiKey, model, system, prompt, schema, maxTokens, effort})` — raw HTTPS rather than `@anthropic-ai/sdk`, because this is the only Claude call surface in the app and an npm dependency in a signed/notarized build costs more than the helper does. It checks `stop_reason === 'refusal'` before reading `content` (safety classifiers decline with a 200 and an empty content array, which otherwise looks like a parse failure) and unwraps the API's JSON error envelope. `CLAUDE_MODELS` is the single source of truth for the model picker — Opus 5 (default) / Sonnet 5 / Haiku 4.5, with an `effort` flag because Haiku 4.5 rejects `output_config.effort`; the renderer reads it over `get-claude-models` rather than keeping a second copy. The per-project choice persists in `projectSettings.audienceAiModel`. `assess-row-llm` was migrated onto the same helper (it pinned the long-retired `claude-sonnet-4-20250514`).

**Source sites (consolidation audits):** Transmission otherwise models an audit as *one site becoming one site*; in a merger the unit of work is often the **site**, which has an owner, a CMS to export from, its own redirect configuration, and its own in-scope decision. See `docs/dev/SOURCE_SITE_PROPOSAL.md`.

- **A registry, not host-parsing.** `state.siteLibrary` = `[{label, hosts[], cms, owner, inScope, color, notes}]` on the `Sites` sheet. `hosts` is a **list** because host ≠ site: `normalizeSourceHost()` folds away `www.` only (always the same site), while `careers.example.com` may be the same site or a separate property being retired — the auditor decides, by moving hosts between entries in Project Settings → Sites. `seedSiteLibraryFromData()` auto-creates one entry per un-covered host on open.
- **`Source_Site` is derived-but-stored** (`computeRowSourceSite()` / `recomputeAllSourceSites()`), following the `Page_Breadcrumb` precedent: materializing it means filtering, Table View, saved filters, `SITEMAP_ROW_FIELDS` colouring and every export get the dimension for free instead of each re-parsing hosts. Recomputed on open and after any registry edit (rename, host move) — the column stores the *label*, so a rename must cascade.
- **`reportRows()` is the canonical report row set** and excludes rows whose site is marked out of scope. It returns `state.editedRows` **by reference** when nothing is out of scope, so single-site projects are provably unchanged. Applied across Executive Summary, Content Inventory, SME Status, Redirect Map, Migration Checklist, Net New, Component Inventory, Content Type Crosswalk, the tracker sheets, `audienceScopeRows()`, and **`gatherProgressStats()`** — which had counted `state.editedRows` directly, so the progress dashboard, its PDF, the Executive Summary and SME Review Status all measured against the whole crawl while `scopeDisclosureHtml()` printed "N pages are excluded from every figure below" above them. The banner was simply false, and completion percentages could never reach 100% on a project with a retired property. The dashboard and the progress PDF get their own inline disclosure, since neither routes through `showReport()`. The `'No data loaded'` guards deliberately still read `state.editedRows` — an all-out-of-scope project isn't an empty file.
- **Redirect maps split per source domain** (`buildRedirectsSheets()` returns an ARRAY; `redirectRuleForRow()` is the shared per-row rule so sheets and CSV can't drift). Each retiring domain deploys its own redirect config, so a merged list has to be split by hand downstream. `redirectSheetName()` handles Excel's 31-char cap, its forbidden characters, and collisions between long domains. Single-site projects get one sheet named `Redirects`, unchanged.
- **Reports:** `reportSiteConsolidation()` (per site: pages, KKE mix, audiences served, cross-site overlap, redirect rules required — counted via `redirectRuleForRow()` so rules still awaiting a destination are included, else it reports zero on exactly the project that hasn't written its redirects yet) and `reportCrossSiteDuplicates()` (`crossSiteDuplicateGroups()` reuses the Title/H1/Meta fingerprints `detectDuplicates()` already computes, grouped by site). `_crossSiteDupSet` backs the `_cross-site-duplicate` sidebar filter.
- **`maybeWarnMissingSiteDomain()`** fires when 2+ sites are in scope and `siteDomain` is unset, because `getRedirectBaseUrl()`'s fallback is *the first row that parses* — fine on one domain, arbitrary across several.

**URL variant triage (canonical-driven):** a crawl is not a content inventory — much of it is alternate views of the same page. `classifyUrlVariants()` groups rows by their declared `rel=canonical` (`canonicalCol()` finds the column; Screaming Frog's `Canonical Link Element 1`), which the app ingested for years and never read. The declaration is **authoritative** where a parameter-name rule would be a guess about someone else's CMS — see `docs/dev/URL_VARIANT_TRIAGE_PROPOSAL.md`.

- **The default action differs by kind, and this is the crux.** `defaultVariantAction()` returns `exclude` for a group whose variants differ from the canonical **by query string alone** (same path → the canonical's own redirect already covers them; a rule each would bury the ones that matter) and `consolidate` for **different-path** variants (that URL genuinely dies, so it needs a rule). Consolidate writes `_ConsolidateTargetId` = the canonical's Address — the same identity `applyConsolidateTarget()` uses — so `resolveRedirectDestinations()` needs no changes.
- **Skips out-of-scope sites** (reads `reportRows()`): a property nobody is migrating never gets decisions written into it by a bulk action.
- **Records, never hides.** Every affected row keeps its place and gets a logged KKE value; `openUrlVariantTriageDialog()` has the same skip-already-decided toggle Non-200 triage has, and `maybeOfferUrlVariantTriage()` only *offers* on open.
- **Dominant-canonical guard:** if one target absorbs >50% of a 200+ row triage, confirm first — that shape is equally a huge paginated list (legitimate) and a CMS pointing every canonical at one URL (catastrophic), and the shape alone can't tell them apart.
- Filters `_url-variant` and `_variant-target-missing` are populated inside `detectDuplicates()` so they can't drift from what the dialog would show.

**Bulk-edit undo (`'bulk-edit'` actions):** `pushBulkEditUndo(items, label)` records `[{origIndex, field, oldValue, newValue}]` as ONE undo entry — a triage touching thousands of rows must reverse in one Cmd+Z, not blow the 100-action stack. `applyBulkEditUndo()` replays in reverse on undo so a row written twice in one action unwinds to its genuine starting value. Used by URL variant triage and (retro-fitted) Non-200 triage.

**`detectDuplicates()` skips Archive/Exclude rows.** The duplicates filter is a worklist of duplicate content still needing a decision; counting already-dispositioned rows made it match 68% of a real crawl (about 9,000 of 13,000) and answer nothing. Same reasoning as `_navPageCountsCache()` excluding Archive/Consolidate.

**Sidebar "Unclassified" filter:** `#btn-unclassified-filter` toggles a `Content_Nature is-blank` field filter. `refreshUnclassifiedButton()` syncs the button's `.active` class with current `state.fieldFilters` (called after chip removal, saved-filter restore, etc.). Composable with KKE filter and other field filters. Source/New CMS URL fields are wired through `populateCmsLinks()` and `setupCmsLinkHandlers()` in renderer; clicking the ↗ icon opens via `open-external`. Sidebar `.row-ind-cms` indicator (◐ source only / ◑ new only / ⊜ both) appears when either CMS URL is populated. Table View hides `Suggested_MRA_Sources`, `Source_CMS_URL`, `New_CMS_URL`, and `Design_Patterns` by default (`TV_HIDDEN_BY_DEFAULT` set); user reveals via column picker.

**Design Pattern inventory:** `Design_Patterns` column stores comma-separated pattern names per page (same storage pattern as `Tags`). Pattern vocabulary lives in `state.designPatternLibrary` = `[{name, category, complexity, description, dsUrl, aliases, notes}]` — **app-level (global), stored in `prefs.json`** (same tier as `tagLibrary` and `pageTypeLibrary`). Self-seeds from `DEFAULT_DESIGN_PATTERN_LIBRARY` (57 entries) on first run via async `getDefaultDesignPatternLibrary()` IPC call. Returns immediately with `[]` while async resolves; populated in seconds. The `DesignPatternLibrary` xlsx structural sheet is still read/written for backward compat and per-project additions — any names in the sheet not already in the prefs library are merged in on file open. Visibility controlled by `state.showDesignPatterns` (per-user app pref); `applyDesignPatternsVisibility()` adds/removes `.hidden` from `#design-pattern-fields-wrap` (`.cluster-patterns`, violet pill). Toggle via the `Components` quick-chip in `#cluster-quick-toggles` (`#qt-patterns`) or App Settings `#pref-show-design-patterns`. Core functions: `getRowDesignPatterns()` / `setRowDesignPatterns(patterns)` / `renderDesignPatternChips(patterns)` / `populateDesignPatterns(row)` — called from `populateAuditFields()`. Dropdown (`#design-pattern-dropdown`) is opened by `#btn-add-design-pattern`; `renderDesignPatternList(filter)` groups entries by `.category` with `.dp-category-header` sticky headers, shows `.dp-option-complexity` badge (Low/Medium/High), highlights already-selected entries; typing opens a "Create [name]" option. `setupDesignPatternHandlers()` wires the button, search input, create button, and outside-click-to-close. Library editor: `openDesignPatternLibraryEditor()` — two-pane master/detail using `.pl-modal` styles. **Seed defaults** calls `getDefaultDesignPatternLibrary` IPC (returns `DEFAULT_DESIGN_PATTERN_LIBRARY`, 57 entries across 12 categories). Cluster summary: `summarizePatterns(row)` → first 2 names + count overflow. Report: `reportDesignPatterns()` — per-component frequency table with KKE breakdown, one-off flag (≤2 pages), top 15 co-occurring pairs. Accessible via Reports → Component Inventory… (`menu-report-design-patterns` IPC). Sidebar filter for patterns uses existing field-filter system (`Design_Patterns contains X`).

**Sitemap `Node_Type`:** active, three values — `''` (Page), `'Header'` (structural grouping), `'Fragment'` (shared/embedded content). Set via the node editor's Node type select. **Fragment** nodes keep their computed path as a repository location but have no menu/breadcrumb/redirect; they render as their own layer (`.ne-fragment-badge` `FRAG` + `.ne-row-fragment`), are excluded from hub/empty/net-new counts (tree render + stats buckets), get a stats tally, and (being not-in-menu) are absent from the in-menu IA. `Nav_Layer` remains reserved (recognized in `parseNavSheet()`, preserved on rewrite, no UI). Existing files round-trip cleanly.

**Nature-aware downstream (`isFragmentRow(row)` = `Content_Nature === 'Fragment'`):** rows that render as a Fragment have no public URL, so they're skipped in `resolveRedirectDestinations()`, the Redirect Editor list (`renderRedirectEditor`), the tracker `buildRedirectsSheet()`, the need-placement count + `_needs-placement` filter, and Sitemap Coverage (`showNavCoverageReport()` also skips Header/Fragment nodes). `isFragmentRow` is a hoisted function declaration so earlier call sites resolve.

**Record vs Fragment (`splitContentObjectFragments()`):** `Content Object` used to mean both a structured record with its own page (what `DEFAULT_CONTENT_TYPE_REGISTRY` seeds News/Article/Event/Faculty Profile with, hence Migrate+Content Object → Migrate Records) and, via a later UI label, an embeddable no-URL fragment, which is what `isFragmentRow()` keyed on. So registry-seeded news posts were silently dropped from redirects, placement checks and coverage (over 600 rows on a real audit). `Content Object` now means **Record**; `Fragment` is its own stored value. `loadData()` repairs existing files once, right after `state.projectSettings` loads (it needs the run-once flag `projectSettings.contentNatureSplit`): a `Content Object` row **with a crawl status code** was reached at its own URL so it stays a record; one **without** keeps its old fragment treatment (→ `Fragment`, change-logged), so behavior only changes where the crawl proves a URL exists. Run-once, because re-running would override someone who later set an uncrawled row back to Record. Migrate+Fragment also suggests Migrate Records. Covered by `test/content-nature.test.js`.

**Content type crosswalk:** `Page_Type` (UI label **Content Type**) is the key into `state.projectSettings.contentTypeRegistry` (entries: `{contentType, defaultContentNature, targetContentType, targetSpec, defaultMigrationTrack, notes}`). `applyContentTypeRegistryDefaults()` fills blank `Content_Nature` (UI **Renders as**), `Migration_Track`, and `Target_Content_Type`; `updateTargetContentTypeHint(row)` drives the `#target-ct-hint` `→ Target` readout in the audit bar. `Content_Nature` UI label is **Renders as** (Page / "Fragment (embeddable)" = stored `Content Object` / Generated). Crosswalk report: `reportContentTypeCrosswalk()` (`menu-report-content-crosswalk`).

**Redirect provenance (`_RedirectSource`, `writeRedirectDestination()`):** records who wrote each `Redirect_Destination` — `'auto'` (derived from the sitemap), `'manual'` (typed or picked by a person), blank (unknown). Without it `resolveRedirectDestinations()` must guess from the value alone whether it may re-derive, and on Migrate/Revise pages it guesses "human, never touch" — which is why a redirect derived from a since-deleted sitemap survives forever.

`writeRedirectDestination(row, value, source)` is the **single write path**; all 19 sites that used to assign the column directly now go through it, so value and provenance cannot drift. `source` is `'auto'`, `'manual'`, `'inherited'`, or `'keep'` (rewrite the value, leave provenance alone — used where a changed site domain or default destination rewrites every destination in place, which edits an existing decision rather than making a new one). Clearing a destination clears its provenance: an empty cell has no author. The helper deliberately does NOT log, dirty, or re-render — call sites keep doing that their own way, so slotting it in changed no behavior.

Classification worth knowing: the Redirect Editor's **nav picker** counts as `'manual'`, not `'auto'`. It derives the URL from a node, but the *person* chose which node, and it need not be the row's own assigned node — marking it auto would let a later re-derive silently overwrite their pick. Non-200 triage copying the crawl's `Redirect URL` is likewise `'manual'`: it is a triage decision, not something the sitemap can reproduce.

**What reads it (B and C).** `resolveRedirectDestinations()` checks provenance before every heuristic: `'manual'` returns immediately in *all* branches (so a hand-typed Archive destination that happens to equal the project default is no longer overwritten), and on the non-Archive branch `'auto'` re-derives unconditionally — including **clearing** the destination when the page stops moving (unplaced, or placed on a node whose path is already its URL). That asymmetric `if (existing) return;` was the bug: Archive/Consolidate self-healed and Migrate/Revise froze forever. `clearNavAssignment()` likewise clears an `'auto'` destination along with the five Sitemap fields, since a redirect derived from an assignment is meaningless once the assignment is gone; it takes `opts.keepRedirect` for `promptKillCleanup`/`promptBulkKillCleanup`, which ask about the redirect **separately** and run *before* the row's KKE is written — without the flag the Archive exemption hasn't taken effect yet and an explicit "keep the redirect" would be silently overridden.

**`'inherited'` — a 3xx the live site already redirects (carry-forward).** Screaming Frog reports a `Redirect URL` for every 3xx it crawls, and Non-200 triage copies it in. That value used to be recorded as `'manual'`, which froze it: the resolver treats manual as untouchable, so a rule written on day one still pointed at the target's **old** URL on day ninety, after the target moved. It is not a decision anybody made — it is the old site's answer — so it gets its own provenance and is re-derived on every save exactly as `'auto'` is.

- **`crawlRedirectUrl(row)`** reads the hop (blank unless the row is 3xx). `deriveAutoDestination`'s Archive branch consults it at priority **consolidation master > sitemap node > inherited hop > project default** — below the two a person chose, above a blanket fallback.
- **It is resolved, never copied**: `resolveFinalUrl()` already followed a target's `Computed Path`, consolidate chain and explicit 404, so an inherited rule inherits its target's fate for free. One addition was needed — `resolveFinalUrl` now follows a target that is *itself* an untriaged 3xx via its own `crawlRedirectUrl`, collapsing a live-site A→B→C into one hop instead of shipping a rule to B (a URL being retired). Cycle-safe via the existing visited Set, which matters because a live redirect loop is exactly where it bites.
- **The `looksAutoDerived` test cannot be reused here** — the moment the target moves, the new destination differs from the copied one, isn't the project default and isn't a loop, so it would fail the test and freeze. `src === 'inherited'` therefore re-derives unconditionally, keeping its provenance so classification can still tell where the value came from.

**Inherited-redirect classification (`classifyInheritedRedirect()` / `inheritedRedirectFindings()`):** resolution handles the tractable cases silently; this names the ones needing a person. `INHERITED_REDIRECT_CLASSES` is the ordered table (each with an `actionable` flag): `no-target`, `loop`, `dead` (target is 4xx), `undecided`, `target-retired`, `uncrawled`, `out-of-scope`, `external`, `retired` (explicit 404), `ok`.
- **`undecided` is keyed on the KKE decision, NOT on sitemap placement, and that choice is the point.** The obvious version of this check — *warn when the destination isn't placed in the new sitemap* — is wrong for a migration that preserves URLs 1:1 in the new CMS: such a project has no tree at all, and the warning would fire on every row. Whether a page is *placed* depends on how you work; whether it has been *decided* does not. An undecided target may turn out to be Archive, at which point the rule points at nothing. Two tests pin this by asserting the same URL-preserving project reports zero findings, and one finding once its destination's KKE is cleared.
- **`target-retired`** covers the decided-but-doomed case: a Archive target with no destination of its own, or a Consolidate target with no master. The test is *did resolution move past the target* (`isSelfRedirect(targetUrl, resolved)`) — if the target had somewhere to go, `resolveFinalUrl()` would already have followed it, so stopping on it is the whole signal. A Archive target that *does* carry a redirect is therefore `ok`, not a finding.
- **`Exclude` on a destination is not a finding.** Exclude means "not part of this inventory" (an alternate view, an internal tool) — the page generally still exists, and it is a decision someone made.
- **`uncrawled` vs `external` is the load-bearing split.** `resolveFinalUrl` returns a URL verbatim when it isn't in `rowByUrl`, which conflates "off somebody else's domain — normal, carry it" with "on a site we're migrating but never crawled — a hole in the data". `knownSourceHosts()` (the union of `siteLibrary` hosts) separates them; an unparseable/relative destination degrades to `uncrawled` rather than being claimed as off-site.
- Surfaced by the `_redirect-needs-review` sidebar filter (the actionable classes; builds the resolver context once, and only when the filter is on) and counted in `runPreHandoffCheck()` under *Inherited redirects resolve to pages that will exist* — the right home for "don't ship yet", since inherited redirects re-derive on every save and deciding the destination pages repairs most findings without touching a redirect. Also by `checkRedirectChains()`, which was upgraded from an `alertDialog` list into a real `showReport()` covering both inherited classes and chains. `ok`/`retired` are counted but not listed — on a real crawl `ok` is thousands of rows and printing them buries the groups that need work.

**Blank is not `'manual'`.** Every existing project reads back blank, so any consumer must fall back to the value-shape heuristics (see the health check) rather than treating unknown as human-authored. Concretely: unknown + a non-blank value keeps the old cautious behavior (fill blanks only, never rewrite), so **no existing file changes behavior** — silently rewriting ambiguous values is the failure being repaired, and the health check is where a human confirms those.

**Redirect Health Check (`computeRedirectHealth()` / `openRedirectHealthCheck()`, Migration menu):** the recovery tool for redirects that contradict the sitemap. It exists because nothing records *who wrote a redirect* — so `resolveRedirectDestinations()` treats any existing value on a Migrate/Revise page as a human decision and never revisits it (unlike its Archive/Consolidate branches, which re-derive anything `looksAutoDerived`). A sitemap that is built, used, and deleted therefore leaves its derived redirects behind to contradict the tree that replaces it; `clearNavAssignment()` clears the five Sitemap fields but not `Redirect_Destination`. The pattern that produces this at scale is building a **current-state** sitemap in the working file (see `docs/RUNNING_AN_AUDIT.md`). Found on a real 3k-row audit: roughly three-quarters of ~1,300 redirect values were fossils of a deleted tree, including ~20 pages redirecting to themselves.

- Five buckets, one row each, in `REDIRECT_HEALTH_CATEGORIES` order: `self` (destination = the page's own URL — a loop, checked first and for **every** decision including Archive/Consolidate, where it means a consolidate target resolved back to its own page), `orphan` (Migrate/Revise, unplaced, still carrying a redirect), `stale` (placed, destination ≠ the node's URL), `settled` (placed on a node whose path already *is* the page's URL — nothing is moving), and `review` (**not fixable**).
- **`isSelfRedirect(pageUrl, dest)` is the shared definition of a loop**, used by BOTH `computeRedirectHealth()`'s `self` bucket and `computeAutoDestination()`. It has to be shared: when the two disagreed, they undid each other — the check cleared a loop and the next `resolveRedirectDestinations()` derived it straight back, so the loop was unfixable from the UI (and on a 2-page consolidate cycle the fix turned one loop into two, because clearing row A let the resolver derive a fresh loop on row B). `resolveFinalUrl()` bails out of a cycle by returning the last URL it saw, which is seeded to the row's own Address — so a self-redirect is a *normal* output of the derivation, not an edge case. `computeAutoDestination()` therefore nulls it (a derivation landing on its own page is not a destination), and the Archive/Consolidate branches count an existing loop as auto-derived garbage so files already carrying one self-heal on save. Hosts are compared only when both sides have one — path-only made `alpha.edu/about` → `beta.edu/about` a false loop on a consolidation.
- **The confidence heuristic is the whole design.** A destination that still resolves to a live node might be a deliberate "send this to the parent" call, so it goes to `review` and is never auto-changed; only values that resolve to nothing — or point at the page itself — are treated as machine-written. This is a stand-in for provenance: once `_RedirectSource` exists the guessing goes away and this stays useful only for legacy files.
- **Check order is load-bearing:** `dest === want` must be tested *before* `livePaths.has(dp)`, because a correct destination is by definition a live node path — testing the other way round reported every healthy row as needing review (nearly 200 of them on the file above).
- Skips out-of-scope sites (`reportRows()`) and fragments; blank means undecided and `'404'` is deliberate, so neither is touched. `applyRedirectHealthFixes()` writes the chosen groups as ONE `pushBulkEditUndo` entry, so a thousand-row repair is a single Cmd+Z. Also reported (counts only, no fixing) as a check inside `runPreHandoffCheck()`.

**Redirect_Destination = "404" sentinel:** literal string `"404"` means "let this URL return 404 — do not write a redirect rule." Distinct from blank (TBD). Recognized by:
- `resolveRedirectDestinations()` — propagates 404 through consolidate chains; preserves explicit 404 values
- Redirect Editor — `redirect-dest-404` CSS class on the input + a `re-404-btn` toggle button next to nav picker
- Redirect Map Report — three sections: Archive redirects, URL-changed redirects, Intentional 404s
- Migration Checklist — excludes 404 rows from the redirect manifest table

**Archive cleanup flow:** switching to Archive on a row with existing nav assignment (`Sitemap_ID` populated) or redirect destination (`Redirect_Destination` populated) triggers `promptKillCleanup(origIndex)` — a modal asking whether to clear either/both. Helpers `clearNavAssignment(row, origIndex)` and `clearRedirectDestination(row, origIndex)` log each cleared field to the change log. `clearNavAssignment` also calls `updateNavBadge(row)` when the affected row is the currently-selected one, so the audit-bar Sitemap button refreshes immediately. Applies to: single-row KKE button, Final KKE select, the Multi-bar's `kke` → `Archive` action (aggregate modal via `promptBulkKillCleanup`, from `setupMultiBar()`'s Apply handler — rows already Archive are skipped, and cancelling the cleanup cancels the whole action), and Table View `tvStartInlineEdit` for KKE-type columns.

**Consolidate flow:** `Consolidate` is a 5th built-in KKE state. Clicking the button or selecting it via keyboard opens `openConsolidatePicker(origIndex)` — a virtual-scrolled list of every page in the inventory with filter input and sortable headers. `applyConsolidateTarget(origIndex, targetUrl)` sets KKE=Consolidate (only if no Consolidate intent already exists — preserves SME-imposed Final_MRA) plus the **two-column target model** (see below). `clearConsolidateTarget(origIndex)` is the inverse. The redirect resolver in `resolveRedirectDestinations()` and the redirect editor's group-builder both chase the consolidate target (via its identity) through the master's `Computed Path`, chained Consolidates, and explicit redirects (cycle-safe via a visited Set seeded with the source URL).

**Consolidate target = identity + derived display (two columns, issue #1):** the consolidation target is stored as **two columns** to decouple a stable reference from a readable display:
- `_ConsolidateTargetId` (internal, `_`-prefixed) = the master page's **current Address** — the stable *identity*. This is what every engine consumer keys off (`consolidateTargetAddr(row)` reads it, falling back to a legacy `Consolidate_Into` literal for pre-migration / off-inventory rows; `findConsolidateTargetRow(row)` resolves it to the master row). It never changes when the master later gains or overrides its new-site path, so the link survives nav assignment and URL overrides — **no retroactive sweep needed.**
- `Consolidate_Into` (user-facing) = the master's clean **relative new path** — a *derived display* (`consolidateDisplayPath(master)` = master's `Computed Path`, or its current path as a stand-in until placed in the nav tree). `refreshConsolidateDisplay(row)` / `refreshAllConsolidateDisplays()` recompute it from the identity; `resolveConsolidateIntoUrls()` (run before every save) and `cascadeNavChangesToRows()` (once, post-cascade) keep it fresh. **Never authoritative.**

**Consolidate guardrails.** `Consolidate` is the one KKE value that isn't a
finished decision — it says the page goes away without saying where its content
and its redirect go — so three checks sit on the write path:
- **Self-consolidation and cycles are blocked** in `applyConsolidateTarget()`.
  `sameConsolidateUrl(a,b)` is a loose compare (trailing slash / case) used *only*
  by the guards — the stored identity stays the Address verbatim.
  `consolidateChainReaches(startUrl, backToUrl)` walks the chain (cycle-safe) so
  `A→B→A` is refused as well: it is the same defect one step removed, a redirect
  loop plus content that lands nowhere. `openConsolidatePicker()` also excludes
  candidates **by URL**, not just by index, since a crawl can list one Address
  twice and picking the twin would consolidate a page into itself.
- **The target is nudged to Revise** (`maybeUpgradeConsolidateTargetToEvolve()`,
  run *after* the source row is written so declining leaves the consolidation
  exactly as asked). Receiving another page's content is work, and Revise is how
  this audit signals work; `Migrate` claims the page is unchanged when it no longer
  is, and `Archive`/`Exclude` is a destination being removed. Overridable — an
  auditor may have a reason. It writes `Final_MRA` too when one is already set,
  or "Set to Revise" would silently do nothing on an SME-resolved row. Skipped
  when the target is already `Revise`, or is itself `Consolidate` (a chain — the
  cycle and dead-target checks already speak to that).
- **Consolidation follows the EFFECTIVE KKE.** `rowIsConsolidate()` is
  `effectiveKke(row) === 'Consolidate'` (Final_MRA wins). It used to OR the two
  columns, so a client Final of Migrate over a recommended Consolidate was ignored:
  the page kept its target, redirect and worklist entries. `rowMentionsConsolidate()`
  keeps the old OR for the load-time identity migration only (a stored target
  must not be dropped because a client since overrode it);
  `rowHasInactiveConsolidateTarget()` names the leftover. `applyConsolidateTarget()`
  confirms before overriding a non-Consolidate Final, since writing only
  `MRA_Recommendation` would store a target nothing acts on. `afterEffectiveKkeChange()`
  runs after a Final dropdown edit: into Consolidate → opens the picker; out of it →
  offers to clear the now-inactive target. The audit bar's `#final-kke-override`
  chip (`updateFinalOverrideChip()`) shows a differing Final beside the
  recommendation-bound buttons, always visible (not behind Show SME fields). The
  sidebar KKE badge gets `.kke-badge-overridden` in that case, and an overridden
  target's `C` gets `.row-ind-inactive`.
- **Consolidation review (SME → Review Consolidations…, `menu-consolidate-review`
  → `openConsolidateReviewDialog()`)**: `consolidateReviewKindRaw()` returns
  `client-consolidate` (Final Consolidate, recommendation not), `client-override`
  (recommendation Consolidate, Final not, target still stored) or `client-notes`
  (both Consolidate, SME_Notes non-blank). Reviewed rows are recorded in
  `projectSettings.consolidateReviewed[address] = consolidateReviewSignature(row)`
  (recommendation + Final + target), so a row comes back when any of those change:
  approving one decision says nothing about the next. `applyConsolidateTarget()`
  marks a row reviewed. The `_consolidate-review` filter backs it, and
  `maybeOfferConsolidateReview()` runs after an SME import (when there are no
  conflicts left) and after a Resolve session that wrote Final values.
  `openConsolidatePicker(i, onDone)` takes an optional callback, fired after a
  target is set or cleared (not on cancel).
- **The Consolidate status dot is rebuilt by `renderKkeButtons()`.** It used to be
  static HTML inside the Consolidate button, which that rebuild destroyed on every
  file open, leaving `els.consolidateIndicator` pointing at a detached node.
- **Finding the unfinished ones**: the `_consolidate-no-target` filter and the
  Pre-Handoff Check's "Consolidate pages point to a target" check both predate
  this, but a filter buried in a checkbox list is only found by someone who
  already suspects the problem — so `refreshConsolidateTodoButton()` puts the
  live count in the sidebar (`#btn-consolidate-todo`, hidden at zero, click to
  toggle the filter; same active-state contract as `refreshUnclassifiedButton`).

`effectiveConsolidateUrl(master)` resolves the master's **absolute new-site URL** — used only to write `Redirect_Destination` (redirects always stay absolute). One-time migration in `loadData()` converts legacy projects: for consolidating rows with a `Consolidate_Into` value but no identity, it resolves the stored URL back to its inventory master, stores that master's Address as `_ConsolidateTargetId`, and rewrites `Consolidate_Into` to the relative path (toast + dirty flag; idempotent; off-inventory targets keep their legacy literal). Table View shows a plain-language `COLUMN_HELP` tooltip explaining the `Consolidate_Into` column.

**Consolidation Candidates workflow:** `openConsolidationCandidates()` is a Nav Editor toolbar action (`btn-nav-consolidate-candidates`) that opens a modal listing every nav node with 2+ assigned pages. `buildConsolidationCandidates()` groups rows by `Sitemap_ID`, returns groups sorted by size desc. Each group renders with radio buttons; `applyConsolidationGroup(group, targetOrigIndex)` sets the target to Revise (preserving Migrate/Revise), the rest to Consolidate pointing at the master (identity `_ConsolidateTargetId` = master Address + derived `Consolidate_Into` display) and clears their nav + explicit redirect. Skipped groups are session-only (a `Set` inside the modal closure).

**Duplicate-destination guard (proactive, single-row):** complements the bulk Consolidation Candidates workflow above by catching the same mistake the moment it happens, rather than requiring the user to run that workflow. `findEvolveDestinationConflicts(origIndex)` returns other rows sharing this row's `Sitemap_ID` that are also Migrate/Revise (empty if this row isn't Migrate/Revise or has no `Sitemap_ID`). `maybeWarnDuplicateDestination(origIndex)` calls it and, if there's a conflict, opens a `confirmDialog` — "Did you mean to Consolidate?" — naming the other page(s); confirming calls `applyConsolidateTarget(origIndex, otherUrl)` (single conflict) or opens `openConsolidatePicker(origIndex)` (2+ conflicts, so the user picks). Hooked from two call sites: the main KKE button click handler (after setting KKE to Migrate/Revise) and `assignNav()`'s direct-assign branch (after assigning an existing row to a node that already has a page — the create-child branch can't conflict since it makes a new Sitemap_ID).

**Consolidate picker "Go to page →":** when the picker (`openConsolidatePicker`) has a `currentTarget`, the "Currently consolidating to" panel includes a button that resolves the target row by URL, closes the picker, closes whichever full-panel view is open (Table/Nav/Redirects/Menus), and calls `selectRow(targetIdx)` — same navigate-to-row pattern the Redirect Editor's clickable title uses.

**Duplicate Sitemap_ID detection:** `detectDuplicateNavIds()` returns `[{ id, nodes[] }]` for IDs assigned to 2+ nodes. `fixDuplicateNavIds()` keeps the first node's ID and renumbers the rest using next-available padded numbers. `renderNavEditor()` shows a red ⚠ link in the toolbar stats when duplicates exist.

**Multi-bar (unified action bar):** `setupMultiBar()` wires the single bottom-of-sidebar action bar that replaces the old `batch-bar` (filtered) and `bulk-bar` (selected). `getMultiBarTargets()` returns the target rows: multi-selected wins; otherwise filtered rows when filters are narrowing the list; otherwise empty. `applyMultiAction(row, origIndex, action, value)` handles each value-driven action (`kke`, `published`, `page-type`, `content-theme`, `group`, `primary-tag`, `add-tag`). Two actions are **not** value-driven and are special-cased in both the `#multi-action` change handler and the Apply click handler — `assign-nav` opens `openBulkNavAssignDialog()`, `delete-rows` opens `openDeleteRowsDialog()` (ahead of the generic confirm, since routing a permanent deletion through "apply value to N rows" would understate it). `updateMultiBar()` shows/hides the bar and updates the label between "Apply to N selected:" and "Apply to N filtered:". The legacy `updateBulkBar` / `updateBatchBar` names are kept as shims so existing call sites keep working.

**Content vs non-content rows (`isNonContentRow()` / `nonContentKind()`):** a crawl is a list of URLs that responded, not a list of pages, and the headline number in a client report has to say which it counts. A stakeholder reading *"13,000 pages audited"* asks whether they are really migrating 13,000 pages; the honest answer subtracts the inherited redirects and the dead URLs.

- **Derived from the crawl's `Status Code`, not stored** — so it is correct retroactively in every existing project and needs no decision from the user. A file with no Status Code column reports everything as content, i.e. exactly the pre-existing behavior. `nonContentKind()` returns `'redirect'` (3xx), `'gone'` (4xx) or `''`.
- **5xx is deliberately CONTENT.** A 500 is a page that exists and is broken — Triage Non-200 defaults it to `Revise` for that reason — so dropping it would hide real work rather than reveal padding. Only 3xx (a signpost to somewhere else) and 4xx (gone) are non-content.
- **Orthogonal to KKE.** `Exclude` is a person's decision about scope; this is a fact about what the URL returned. Keeping the axes separate is what lets a report say "6,500 content pages, 2,000 of them being killed, *plus* 4,100 inherited redirects" instead of blurring them into one inflated total.
- **`gatherProgressStats()` returns BOTH readings** — the existing all-rows keys are untouched (`total`, `reviewed`, `pct`, `kkeCounts`) and content-only ones are added (`contentTotal`, `contentKkeCounts`, `contentReviewed`, `contentUnreviewed`, `contentPct`, `nonContent`, `nonContentRedirects`, `nonContentGone`). Both are legitimate and answer different questions: **auditor progress covers every row** (a redirect still has to be triaged), **the client's inventory is content only**. Consumers pick the one they mean rather than one number silently standing for both.
- **Sections are tallied twice on purpose** — `groups` (all rows) backs the progress dashboard's *By group*, which must agree with the auditor's own all-rows total; `contentGroups` backs the Executive Summary's *By Section*, which says "N pages" to a client and must agree with the content-page figure above it. A single tally would contradict whichever surface it wasn't built for.
- **`reportExecutiveSummary()` is entirely content-only** — headline, KKE bar, `kkeStatsRows`, the findings percentages, and *By Section*. It leads with `URLs crawled` → `— existing redirects (3xx)` → `— not found / gone (4xx)` → `Content pages audited`, plus a note explaining the exclusion, and all of that appears **only when non-content rows exist** so a clean 200-only inventory renders exactly as before. Without this the Archive percentage on a real higher-ed crawl reported about two-thirds when the content answer was under a third.
- The progress dashboard shows the split beneath its (unchanged) all-rows total. Sidebar filters `_inherited-redirect` and `_non-content` are how you check a reported figure against the rows. Covered by `test/content-counts.test.js`.

**Permanent row deletion (`delete-rows` Multi-bar action):** the only destructive operation in the app — everything else edits a cell, and a crawl export otherwise round-trips losslessly. It exists because a crawl arrives with rows that aren't pages (a stray export, a merge that doubled a section) and the alternative is round-tripping through Excel, which loses the audit columns and the change log.

- **`deleteRows(origIndexes)`** splices BOTH `state.rows` and `state.editedRows` (index-parallel — `editedRows` is a clone of `rows` and `addNewRow()` pushes to both), **descending**, since splicing low-to-high shifts the indices still to be removed.
- **The undo stack is CLEARED, not remapped, and that is the load-bearing decision.** Every undo entry addresses its row by `origIndex` — the field-edit actions directly, and the `'bulk-edit'` / `'nav-delete'` snapshots inside their `items` lists. A splice silently re-points all of them, so undoing afterwards would write an old value into a *different* row and report success. Remapping means reaching into three action shapes and dropping entries for deleted rows; getting it subtly wrong is silent corruption in a client audit. `state.multiSelected` and `_globalSearchMatches` are cleared for the same reason; `state.selectedIndex` is shifted down by the count of deletions above it, or nulled if its own row went.
- **Each deletion is change-logged** (`field: '(row deleted)'`, `from`: the URL) **before** the splice — `logChange()` reads the row out of `state.editedRows` by index and has nothing to read afterwards.
- **`deleteRowsImpact()` reports what the deletion BREAKS**, which is the part a row count can't convey: survivors whose `_ConsolidateTargetId` points at a doomed row (computed against survivors only — a target deleted *alongside* its sources is a section going away, not a dangling reference), plus counts of doomed rows that are sitemap-placed, carry a KKE decision, or carry a redirect destination.
- **`openDeleteRowsDialog()`** gates on typing `DELETE_ROWS_PHRASE` (`'PERMANENTLY DELETE'`); the `.btn-danger` primary stays `disabled` until it matches, so the modal-stack's Enter-to-primary can't fire it early. The dialog states whether the target set is the selection or the current filter — the Multi-bar's "filtered rows when nothing is selected" default is a much bigger deal for deletion than for setting a field. Covered by `test/delete-rows.test.js`.

**Bulk sitemap assignment (`assign-nav` Multi-bar action):** unlike the other actions, this one has no value dropdown — picking it and clicking Apply opens `openBulkNavAssignDialog(targets, onDone)` directly (special-cased in both the `#multi-action` change handler and the Apply click handler). Eligibility defaults to `effectiveKke(row)` (`Final_MRA || MRA_Recommendation`) being `Migrate`/`Revise` — mirroring `createSitemapFromAudit`'s own gate — with an `_bna-include-all` checkbox ("Include Archive / Exclude / unreviewed pages too") to opt into everything else; this is the path for building a "current state" sitemap snapshot that intentionally includes killed/consolidated pages. Regardless of that checkbox, if any eligible row's effective KKE is `Consolidate`, one batched `confirmDialog` ("Include Consolidate pages?") asks before they're swept in — declining drops just those rows from the run. The dialog opens with an optional **Suggested** banner (only shown when found) computed by `suggestBulkNavTarget(eligibleTargets)` — the bulk equivalent of the per-row Sitemap picker's auto-suggestion: it runs `suggestNavFromUrl()` (walk each page's URL up to the nearest ancestor page that's already assigned to a node) across every eligible target and offers whichever node the most of them agree on, with a `(N of M pages…)` count; **Use this** one-click-accepts it via the same `pickExistingNode()` path as manually picking. Below that, the dialog offers two ways to choose a destination: **pick an existing node** (reuses `showMenuNodePicker()` verbatim) or **create a new bucket** (a label input + optional parent picker, also via `showMenuNodePicker()`; blank parent = a fresh top-level node). `createBucketNode(label, parentNode)` makes the bucket — a child via the existing `createNavChildForPage()` when a parent is given, or a hand-built root node (mirroring `addNavRootNode()`'s shape) when not — deduping its slug against its siblings either way (`uniqueSiblingSlug()`, case-insensitive, alias/ref nodes excluded from the collision check, appends `-2`/`-3`/…). A placement-mode radio then picks how pages land under that destination: **Direct children** (default, unchanged) calls `bulkAssignRowsToBucket(targets, bucketNode)`, which creates one child node per target row under the bucket via `createNavChildForPage()`, deriving each child's slug from `extractSlug()` on the row's URL (deduped the same way) and its label from `extractPageTitle()` on `Title 1`/`Title` (falling back to the slug when blank) — the same URL-suggestion building blocks `suggestNavFromUrl()`/`createNavChildForPage()` already used for the single-row case, just looped. **Preserve URL structure** instead calls the new `bulkAssignRowsPreservingUrlStructure(targets, rootParent, maxDepth)` — mirrors `createSitemapFromAudit()`'s per-row segment-walk (`urlPathSegments` → nested `findOrCreateBucketNode()` calls → `assignRowToNodeDirect` or overflow into `bulkAssignRowsToBucketCore`), but seeded from the chosen destination (`rootParent`) instead of always starting at the true top level. Rows that already carry a `Sitemap_ID` are skipped (reported in the completion toast) — this is about fast initial placement of unplaced pages, not reorganizing existing ones; reorganize afterward with the Sitemap editor's drag-and-drop. No per-row `logChange()`, matching `assignNav()`'s existing single-row assignment (Sitemap fields aren't change-logged there either).

**Create Sitemap from Audit (Project → Create Sitemap from Audit…, `menu-create-sitemap-from-audit` IPC):** auto-generates a starter sitemap tree from the audit's own URL structure — a thin automation layer over the bulk-assign primitives above, not a second placement engine. `openCreateSitemapFromAuditDialog()` shows the eligible-row count (reactive to the include-all checkbox), a **Bucket depth** select (1–4, default 2), and an **Include Archive/Exclude/unreviewed pages too** checkbox (default off — same Migrate/Revise gate as the `_needs-placement` filter); if a sitemap already exists it shows a banner clarifying the tool only merges, never replaces. It also asks **what the tree is for** — *where pages are going* (default) or *where pages are today* — because that answer, not the tree's shape, is what decides whether deriving redirects from it means anything. Choosing the snapshot reveals a note explaining that placing a page writes its `Computed Path` and the resolver derives a redirect from it, plus a **Save a copy first…** button routed straight to `saveAsProject()` (which switches the session to the copy — exactly the intent: build the snapshot there, export from it, reopen the original). Asking the purpose beats warning about the mechanism: a warning nobody can act on is noise, and this one has a button. The flag is **not** persisted and does not change what `createSitemapFromAudit()` does — with provenance in place (B/C) the fossils are already prevented; this is about not manufacturing meaningless redirects in the first place. `createSitemapFromAudit({maxDepth, includeAllRows})` does the work: for each eligible row (unplaced, has a URL, KKE-gated unless `includeAllRows`), walks up to `maxDepth` of `urlPathSegments(url)` as nested buckets via `findOrCreateBucketNode(titleCaseFromSlug(seg), parent)` — find-or-create by label (case-insensitive), so pages sharing a path prefix land under the same section on repeated runs instead of duplicating it. If the row's full path fits within `maxDepth`, it's assigned **directly** to the deepest bucket reached via `assignRowToNodeDirect(row, node)` (no synthetic child) — this is what makes a landing page like `/about` merge into the very node that `/about/team` also nests under, regardless of which row is processed first: `findOrCreateBucketNode` returns the same node either way, and a node can be both a page and a container for its children like anywhere else in this data model. Rows whose path exceeds `maxDepth` fold the remaining depth into one leaf child instead — collected per deepest-bucket-reached into an `overflowByNode` map and run once each through `bulkAssignRowsToBucketCore()` (the refresh-free half of `bulkAssignRowsToBucket`, split out for exactly this — batching many buckets in one pass without a UI refresh per bucket).

The dialog also **predicts the tree before building it** (`predict(includeAll)` — tallies distinct first URL segments over the eligible rows, live on the include-all toggle). This is the cheapest place to catch a flat site, and it surfaces the one thing a user cannot infer: **bucket depth does not change the section count**, because sections come from the *first* segment. When the prediction trips `SITEMAP_MANY_ROOTS` it offers "put single-page sections under one section named …", which runs `groupNavRootsUnderBucket()` in the same step so what lands is a tree that opens. Whatever the outcome, a post-run `sitemapShapeNeedsAttention()` check opens the shape check rather than leaving the discovery for the moment they click Visual Sitemap.

**Hub node → content workflow:** hub nodes (children have assigned pages, node itself has none — the `isHub` "NEW" badge) already had visualization/reporting; two additions close the loop from "review" to "content in the pipeline." **Mark content status:** `openNavNodeEditor()` shows an amber "Net New" banner (only when `isHubNode` — same predicate as the tree's `isHub`, computed via `hasDescendantPages(node, _navPageCountsCache())`) pointing at the existing Build section's `Page_Status` field rather than duplicating a second bound control — one source of truth for the status. **Promote to a real page:** the banner's **Create Page** button, and a `.ne-net-new-badge` tooltip hint in the tree, both call `promoteHubNodeToRow(node)` — builds a blank row from `state.headers`, sets the URL to `getRedirectBaseUrl() + '/' + node.computedPath` (guards against an existing row at that URL), `Title 1`/`Title` = the node's label, `MRA_Recommendation = 'Migrate'`, tags it `net-new` (added to `state.tagLibrary` if new), pushes to **both** `state.rows` and `state.editedRows` (the same pattern the existing "New Page" sidebar button — `addNewRow()` — already uses; `state.rows` isn't actually immutable, just never *edited* in place), then `assignRowToNodeDirect()`s it to the node. No new "promoted" flag is needed — once the node has a direct page, `isHub`/`hasDescendantPages` naturally stop flagging it as net-new on the next render, in the tree and in every report/export that already computes hub status live (Net New Content Brief, Migration Tracker's Net New column).

**Field filter (arbitrary-column sidebar filter):** `state.fieldFilters = [{field, operator, value}, ...]`. `applyFilter()` AND-applies them to rows after the existing text/KKE/group filters. `openFieldFilterPopup()` builds the field/operator/value picker; operators include `is-blank`, `is-not-blank`, `contains`, `not-contains`, `equals`, `not-equals`, `starts-with`, `ends-with`, `greater-than`, `less-than` (`fieldFilterMatches(row, ff)` does the comparison). The two **ordering** operators are the only ones that aren't a case-insensitive text test: `fieldFilterCompare()` compares numerically when BOTH sides parse as numbers (`fieldFilterNumber()` strips comma grouping, since crawl and analytics exports write `1,234`) and otherwise falls back to a raw code-unit — i.e. ASCII-order, case-**sensitive** — string compare; folding case there would put `'Z'` on either side of `'a'` depending which got folded. A blank cell matches **neither** direction (blank is unreviewed throughout this app, not "smaller than everything"). Covered by `test/field-filter.test.js`. Active filters render as removable chips via `renderFieldFilterChips()`. Saved filters serialize fieldFilters alongside text/KKE/group.

**Non-200 Status Code Triage** (`Project → Triage Non-200 Pages…`, `menu-non200-triage` IPC): `openNon200TriageDialog()` groups `state.editedRows` by HTTP status code using `statusCodeCategory()` (returns `'3xx'`, `'4xx'`, `'5xx'`, or `null`) and `STATUS_CODE_LABELS` (maps common codes to human-readable labels). Renders a table: one row per code group with code + label, row count, and a KKE action dropdown pre-populated by `defaultTriageAction(code)` (sensible defaults: 3xx → Archive, 404 → Archive, 5xx → Exclude, etc.). "Apply" batch-sets KKE for all rows in each group that have a non-blank action selected. `maybeOfferNon200Triage()` is called at the end of `loadData()` and auto-offers the dialog when non-200 rows are present. Sidebar rows render a `.row-sc-badge` span with class `.row-sc-3xx` (amber) or `.row-sc-4xx` / `.row-sc-5xx` (red) when the row has a non-200 status code. Wired in `main.js` Project menu; `preload.js` exposes `onMenuNon200Triage: (cb) => ipcRenderer.on('menu-non200-triage', () => cb())`.

**Modal node editor:** `openNavNodeEditor(node)` opens a full property editor (Label, Slug, In Menu, External URL, **Phase**, **Notes**) with read-only context (Number, ID, parent, breadcrumb, computed path, page count). Save calls `onNavNodeEdit` for label/slug (so paths cascade through `recalcDerivedFields`), then directly assigns `inMenu` / `url` / `notes` / `phase` and triggers `state.navTreeDirty + setDirty(true)`. Live preview updates breadcrumb/computedPath as user types. Delete uses `executeDeleteNavNode` with reassignment options.

**Phase property on nav nodes:** `node.phase` is a string (empty = current build, otherwise `'Future'`, `'Stretch'`, `'Archived'`, or any custom value). Stored in Sitemap's `Phase` column (added on first save if missing). The render path adds `ne-row-phase` class + `data-phase` attribute for styling, and prepends a `ne-phase-badge` pill in the count cell. Phase filter `#nav-phase-filter` ('__current__' = empty phase only, '__nonblank__' = phased only) hides nodes via `return document.createDocumentFragment()` from `renderNavEditorNode`. On export, `showPhaseExportPrompt(phasedCount)` asks whether to include phased nodes; the user's choice is passed to main as `includePhase`.

**Node notes:** `node.notes` is markdown stored in Sitemap's `Notes` column. Surfaced as a hover `title` on the label input, and `ne-cell-has-notes` class drops a small `·` indicator. Edited only via the modal node editor.

**Sanitizer:** `sanitizeText(s)` strips multi-character mojibake (curated `_MOJIBAKE_MAP`), HTML entities (curated `_ENTITY_MAP`), control whitespace (VT/FF/NEL/LSEP/PSEP), NBSP, zero-width chars + soft hyphen, then collapses whitespace and trims. `attachSanitizer(el, onCommit)` wires paste + blur on text inputs/textareas. Used on nav editor label/slug inline inputs, and the modal node editor's Label/Slug/Notes textareas. Single-character accented Latin chars (`é`, `ü`) are deliberately not touched — only multi-character mojibake patterns get rewritten.

**Page Type / Content Theme libraries:** `state.pageTypeLibrary` (global, prefs-persisted, seeded with ~20 defaults on first run) and `state.contentThemeLibrary` (per-project, in `state.projectSettings.contentThemeLibrary`). Both populate via `populatePageTypeSelect` / `populateContentThemeSelect` with a `+ New …` option that runs `showPrompt`, sanitizes the value, and adds it to the appropriate library. **Content Type ↔ Registry two-way sync:** the dropdown vocabulary is global but the crosswalk is per-project, so `+ New content type…` *also* seeds a blank `ContentTypeRegistry` stub into `state.projectSettings.contentTypeRegistry` — guarded by `lookupContentTypeRegistry(val)` so it never duplicates a name already covered (exact or split). Keeps the dropdown and the crosswalk from drifting apart.

SME audit fields (SME_Decision, Final_MRA, Content_Owner) are wrapped in `#sme-fields-wrap` which uses `display: contents` when visible. Hidden by default; toggled via `state.showSmeFields` (persisted in app prefs).

KKE states: `''` (blank = not reviewed), `'Migrate'`, `'Archive'`, `'Revise'`, `'Consolidate'`, `'Exclude'` plus any user-defined custom states.

Tags are stored as a comma-separated string in the cell, e.g. `thin-content, outdated`.

---

## Preferences (prefs.json)

Stored in `app.getPath('userData')/prefs.json`:

```json
{
  "lastFile": "/path/to/file.xlsx",
  "visibleFields": ["Title 1", "Status Code", "Indexability Status", "Redirect URL"],
  "tagLibrary": ["thin-content", "outdated", "evergreen", ...],
  "showSmeFields": false,
  "customKkeStates": []
}
```

`visibleFields` — controls which headers appear in `#field-bar-top`. Excludes audit columns (KKE/Tags/Notes) which always appear in `#field-bar-audit`.

`tagLibrary` — the full vocabulary shown in the tag dropdown. User can create new tags on the fly; they are appended and persisted.

---

## URL auto-detection

`detectUrlColumn()` in `main.js` checks header names against:
```
['address', 'url', 'link', 'website', 'href', 'uri']
```
`Address` is listed first — it's the default in Screaming Frog exports. If no match is found, the renderer shows a column picker.

---

## Editable vs read-only fields

In `renderMetaFields()` (renderer.js), the `editableFields` Set controls which fields render as editable `<input>` vs read-only display:

```js
const editableFields = new Set([
  'Title 1', 'Meta Description 1', 'H1-1', 'H1-2', 'H2-1', 'H2-2'
]);
```

Add headers to this set to make them editable. Everything else is read-only.

---

## Data flow

### Open file
1. `openFileDialog()` in main → SheetJS reads file → injects audit cols if missing
2. `file-opened` event → `loadData()` in renderer
3. `visibleFields` filtered to only headers present in this file
4. `applyFilter()` → `renderRows()` → `renderColHeaders()`

### Select row
1. `selectRow(origIndex)` → shows `#content-area`
2. `renderMetaFields()` populates `#field-bar-top`
3. `populateAuditFields()` populates KKE select + tag chips + notes textarea
4. `loadUrl()` sets `webview.src`
5. `updateNavControls()` updates ← position / total →

### Navigate prev/next
1. `navigateRow(±1)` finds current position in `filteredRows`
2. Calls `selectRow(filteredRows[newPos].origIndex)`

### Edit a field
- Meta fields: `input` event → `editedRows[origIndex][field] = value` → `setDirty(true)`
- KKE: `change` event on `#kke-select`
- Tags: add via dropdown → `setRowTags()` → `renderTagChips()`
- Notes: `input` event on `#notes-textarea` (in popover)

### Save
1. `resolveRedirectDestinations()` populates `Redirect_Destination` for all Archive/URL-changed pages
2. `saveFile()` → `electronAPI.saveFile({ headers, editedRows, changeLog? })`
3. Main strips `_rowIndex`, writes xlsx via SheetJS, appends `_sessionChangeLog` entries to `MRA_ChangeLog` sheet
4. `save-success` event → `setDirty(false)` + toast

### Change logging
`logChange(origIndex, field, oldVal, newVal)` pushes an entry to `_sessionChangeLog` (a module-level `const` in renderer.js — **not** `state._sessionChangeLog`; see the State object section). Called automatically when MRA_Recommendation, SME_Decision, or Final_MRA changes. On save, entries are appended to the `MRA_ChangeLog` sheet and `_sessionChangeLog` is cleared.

---

## Full-panel views

Three full-panel views replace `#content-area` in `#main-panel`. All three hide the sidebar and go full-width using the `.tv-active` class on `#app`. All views are accessible via the View menu: Audit View (Cmd+1), Table View (Cmd+T), Sitemap (Cmd+Shift+T), Redirect Editor (Cmd+Shift+R).

### Sitemap editor (`#nav-editor`)
**Cmd+F in the Sitemap** searches nav nodes instead of audit rows: when `_navEditorOpen`, `globalSearchUpdate()` calls `navSearchMatches(query)` (matches label / breadcrumb / number / computedPath / path / url / notes / buildPattern / pageStatus / assignees, in `sortNodesForNavigation` order; only nodes currently present in `#nav-editor-body` so active Phase/Build/Depth filters are honored) and stores `[{nodeId}]`. `globalSearchNavigate(±1)` routes to `scrollToNavNode(id)`, which expands collapsed ancestors (re-render if needed), scrolls the row into view, and applies `.ne-row-search-current` (+ flash `.ne-row-highlight`); `clearNavSearchHighlight()` clears it on close/empty query.

Toggled via the **Tree** button. Hides sidebar via `.tv-active` class. Full tree with inline editing of labels and slugs, drag-and-drop reorder/reparent, add/delete nodes. Changes cascade to audit rows (`Sitemap_Destination`, `Computed Path`, `Sitemap_SortID`). On save, sends `allNavNodes` for full `Sitemap` sheet rewrite. Column widths are resizable via drag handles; widths live in one injected stylesheet (`applyNavColWidths()` / `navColWidthsCss()`, `#nav-col-widths-style`) that targets header AND body cells, never inline styles on cells, because `renderNavEditor()` rebuilds every row and rebuilt cells used to snap back (issue #4). Persisted as pref `navColWidths` (passed through `get-prefs`); `setupNavEditorColumnResize(prefs)` runs from init. The Node column (`.ne-left`) uses `flex:1` to absorb extra window width. **Clone branch** (⧉ button) deep-clones a node and all children as a sibling (structure only, no page assignments; top-level clone gets "(copy)" suffix). **Fold state** (`state.navFoldState`) persists collapsed/expanded state across re-renders. Nav changes snapshot old paths before recalculation to preserve page suffixes during moves. Supports a **Collapse** column (per-node sitemap collapse flag — the legacy InMenu checkbox/column + Set/Clear-Menu buttons + node-editor toggle were all repurposed to `node.collapse`; `inMenu` data is preserved for round-trip but no longer edited in the UI) and **duplicate slug detection** via `buildDuplicateSlugSet()`, `refreshDuplicateSlugHighlights()`, and `navSlugExistsInBranch()` which highlight conflicting slugs within the same branch. **Net new badge**: nodes with child pages assigned but no direct pages show a yellow "NEW" badge (`.ne-net-new-badge`) in the Pages column; row has a subtle yellow tint. Stats bar shows "X net new" count. **External URL**: nodes can have an external URL assigned (stored in `URL` column of Sitemap sheet); shows link icon in Pages column and URL in blue italic in Computed Path. **Depth filter**: dropdown filters tree to a specific depth; the **"Collapse"/"Expand"** buttons set/clear `node.collapse` on all visible nodes. **Pages column indicators**: link icon (external URL), arrow (reference to another node), NEW (net new), empty circle (empty leaf), or numeric count (clickable). **Reference picker**: 880px wide dialog with hierarchical sort by sortID, depth indentation, bold top-level nodes; number search matches from start, text search matches anywhere.

**Page preview pane (`#nav-preview-pane`, toolbar `#btn-nav-preview`):** a docked `<webview>` to the right of the tree (`#nav-editor-split` = `#nav-editor-main` [col headers + body] · `#nav-preview-resize` · the pane) so an auditor can see a node's actual page without leaving the Sitemap. State is the module-level `_navPreview` `{open, width, nodeId, pages, pos, url, timer}`, not `state`. While open, a click on a row (not on one of its controls) calls `previewNavNode(node, {origIndex?})`; clicking a page in `toggleNavPageList()` previews it too, and that list's old "leave for the Audit view" click moved to a per-item **Audit →** button. `navPreviewPagesFor(node)` = rows with that `Sitemap_ID` and a URL, live first, Archive/Consolidate after (by `effectiveKke`); with none it falls back to the node's external `url`. A reference node previews its target (`navPreviewTargetNode`). An empty node says why (`navPreviewEmptyReason`: Header / Fragment / hub via `navNodeContentStatus` / unassigned / broken ref). `renderNavEditor()` ends with `refreshNavPreview()`, which re-reads the node and reloads only if the URL changed; loads are debounced 250ms so clicking down the tree doesn't fire a load per row. `closeNavEditor()` → `suspendNavPreview()` sets the webview to `about:blank` (a playing video would keep playing hidden); `openNavEditor()` → `resumeNavPreview()` seeds from the Audit view's selected row when it's placed. Open state and width persist as prefs `navPreviewOpen` / `navPreviewWidth` (passed through `get-prefs`); the resize drag reuses `body.resizing-sidebar` so the webview can't swallow mouseup.

**Bulk multi-select + delete:** each row gets a checkbox (`.ne-col-select`, in `leftSection` right after the collapse `.ne-toggle`, before the number cell) bound to `state.navMultiSelected` (a `Set` of node ids). Plain click toggles one node via `setNavNodeSelected(nodeId, selected)`, which updates the Set and syncs that row's checkbox + a `.ne-row-selected` highlight directly in the DOM — no full `renderNavEditor()`, so scroll position and collapse state survive repeated clicks. Shift-click range-selects using `Array.from(document.querySelectorAll('#nav-editor-body [data-node-id]')).filter(el => el.offsetParent !== null)` — the `offsetParent !== null` filter is required: `renderNavEditorNode` always builds a collapsed branch's DOM (collapse is CSS-only, `.ne-children{display:none}`), so an unfiltered query would silently sweep hidden descendants into the range. A header checkbox (`#nav-select-all-visible`, inside the existing `.ne-col-hdr.ne-left` span) toggles every currently-visible id via `toggleNavSelectAllVisible()`. `renderNavEditor()` prunes `navMultiSelected` of any id no longer in `state.navNodes` on every render and calls `updateNavMultiBar()`, which shows/hides `#nav-multi-bar` (mirrors the sidebar's `#multi-bar`) with a live count + **Delete Selected…** / **Clear Selection**. **Select Empty Branches** (toolbar) walks `state.navTree` top-down via `_navPageCountsCache()` + `hasDescendantPages()`, selecting the topmost node of every branch with zero pages anywhere in its subtree without recursing into an already-selected empty branch's children. `bulkDeleteNavNodes(nodeIds)` prunes the selection to top-level-only (`isNavDescendantOf(n, other)` with an explicit `other !== n` guard — `isNavDescendantOf(X,X)` returns `true`, so omitting the guard would prune the whole selection to nothing), shows one `confirmDialog` covering the total node/page count, then runs `'delete-all'` + `'clear'` per pruned node, folding every node's undo snapshot into ONE combined `pushUndo` call.

**Delete undo (`'nav-delete'` actions):** `executeDeleteNavNode(node, mode, assignAction, reassignTarget)` — the shared wrapper behind the tree-row ✕, the node editor's own Delete button, and the "clear assignment + delete now-empty node" checkbox flow (all three funnel here; there is no other delete path) — captures a snapshot via `captureNavDeleteUndoSnapshot(node, mode)` before calling `executeDeleteNavNodeCore(...)` (the same logic, minus the final `renderNavEditor()`) and pushes one `{type:'nav-delete', items:[...]}` action. Each item keeps a **real reference** to the deleted node (not a clone — `cloneNavBranch()`'s hardcoded-field clone is a known way to silently drop extension fields, so cloning here would reintroduce that bug class) plus `parentId`/`wasRoot`/`index`/`mode`/`promotedCount` and the pre-mutation values of the 5 Sitemap fields on every affected row. `applyUndoAction()` branches on `action.type` before falling into the pre-existing KKE-only field-edit path. Undoing runs three preconditions per item before touching the tree — abort-with-toast (not silent corruption) if any fails: **(1)** no live node already has this id or (for delete-all) any descendant's id, since every id allocator scans current `state.navNodes` for its max with no persistent high-water mark, so a deleted id can be reused immediately by an unrelated create; **(2)** the parent still exists (`wasRoot` disambiguates "legitimately root" from "parent since deleted" — the latter must abort, never silently fall back to top-level); **(3)**, promote-mode only, every promoted child is still exactly where the delete left it (`_findNavNodeLocation` against the expected siblings array + index) — an ordinary drag/edit/delete on a promoted child in the meantime doesn't know or care about a pending undo snapshot, so splicing at a stale remembered index without this check risks displacing or deleting an unrelated node. Redo re-invokes `executeDeleteNavNodeCore` per **successfully-restored** item only and replaces `action.items` with fresh snapshots in place (the generic `redo()` already re-pushed the same action object onto `_undoStack`; mutating its `items` — rather than pushing a new stack entry — is what keeps that one slot accurate across repeated undo/redo cycles).

**Visual Sitemap (engine in `src/sitemap-template.js`):** the D3-in-a-hidden-window renderer is **retired**. Both sitemaps now share one interactive box-tree engine. `window.SitemapTemplate.build(data)` returns a **complete, self-contained HTML document** (CSS + an engine authored as a real function and inlined via `Function.toString()`, plus a JSON data blob on `window.__SITEMAP_DATA__`). It is reused for three surfaces by a `mode` flag:
- `'app'` — the live in-app view. Runs inside an Electron **`<webview src="data:…">`** in a `94vw` `openModal` (a webview is its own context, free of the app's `script-src 'self'` CSP — which forbids the inline scripts/eval an in-document render would need). The webview reports state/export/saveDefaults back to the host as tagged `console.log` lines (prefix `@@SITEMAP@@`) caught on the webview's `console-message` event.
- `'client'` — the client-shareable export: same engine, view/explore controls only (no settings panel, context menu, or export buttons), persists the viewer's collapse/numbers to `localStorage`. Written via `save-text-file`.
- `'print'` — static, lays out flush at 0,0, injects a dynamic `@page { size: … }` sized to the canvas, then flips `document.title='READY'`. The `export-sitemap-pdf` IPC loads it in a hidden window and `printToPDF({ preferCSSPageSize:true })` → one page sized to the tree.

The engine ports the `visual-sitemap-v15` prototype: per-node **horizontal vs vertical** auto-layout driven by two thresholds (**Vertical from depth** `vertDepth`, **or if children ≥** `childThresh`; whichever fires first; `99` = off), with a per-node right-click **context menu** to force horiz/vert or set a node color. Collapse/expand per node (stacked "has sub-pages" shadow), pan/zoom/fit, numbering toggle. **Color** resolves as: per-node override > first matching **color rule** > fallback. Rules (`{condition:{type:'depth'|'depthRange'|'parentId'|'value'|'external'|'field'|'always'}, color}`) are edited in the Settings panel's **Colors** tab (drag-reorder, add/delete, generators "by depth" / "by top-level section" / **"Mark external links"** / **"Color by field"**; each nav node carries `colorValue` = its top-level section label so value-rules tint whole subtrees — `navSectionRoots()` decides what counts as a section, see below). The `external` condition type matches `node.external` — stamped `true` for nav nodes with an external `url` set and for menu items of `kind:'link'` — so links pointing off-site can be colored distinctly regardless of section/depth. The **"Mark external links"** button (`renderColorsTab()`/`wireColorsTab()` in `src/sitemap-template.js`) inserts a single `{type:'external'}` rule at the very top of `colorRules` (so it wins over any existing depth/section scheme) rather than replacing the whole rule set like the other two generators; a duplicate-guard skips re-adding if one's already present.

**Sitemap shape check (`computeSitemapShape()` / `projectSitemapShape()` / `openSitemapShapeCheck()`):** a sitemap can be structurally valid and still be undrawable, and the tree that produces it is the *normal* output of `createSitemapFromAudit()` on a flat site. Deriving hierarchy from URL segments only yields an IA if the URLs carry one; a flat WordPress site (every article at `/some-long-slug`) yields one top-level section per page. A real audit: ~1,900 rows → **~550 top-level sections**, nearly one per distinct first URL segment, most holding a single page. That is an IA *finding*, not a bug — but the app used to report it as a blank viewport.

- **`measureSitemapLayout(roots, collapsedIds)` runs the REAL engine** (`window.SitemapLayout`, the pure module the webview and Miro exporter share) rather than estimating, so the size quoted is the size that renders — verified against a live DOM at ~38,000 × 105,000. It returns **`fitScale: null` when it cannot measure**, never `1`: a missing layout module reporting "fits at 100%" would make the check confidently declare a 105,000px tree healthy. `sitemapFitVerdict(null)` is `null`, and `sitemapShapeNeedsAttention()` falls back to `SITEMAP_MANY_ROOTS` (40).
- **Three buckets, each with a repair**: `singletons` (childless roots with ≤1 page — counted over *all* assigned rows including Archive/Consolidate, since this is a question about the tree's shape, not about what survives), `artifacts` (roots whose slug is in `SITEMAP_ARTIFACT_SLUGS` — tag/category/author/wp-*), `wide` (≥12 direct children, not already collapsed).
- **`projectSitemapShape(shape, keys)` is the load-bearing half.** It measures the hypothetical result of the ticked repairs **without mutating anything**, and the modal re-renders it on every checkbox change. On the audit above, all three repairs together still left ~90 sections at 2.4% — so a dialog that only *offered* fixes would have implied a cure it cannot deliver. The check says so explicitly and always offers "Open the diagram anyway".
- **The grouping bucket is created collapsed (`bucket.collapse = 'Y'`), and this is not cosmetic.** A depth-0 node lays its children out in ONE horizontal row (the child-count vertical flip needs `depth >= 1`; only `rootVertOver`, default 30, stacks a root), so an *expanded* bucket of ~450 sections produced an ~86,000px-wide canvas — moving the problem from height to width and improving the fit from 0.7% to 1.7%, i.e. not at all. Guarded by a test.
- **`withSiteRoot` answers "did we forget a root node?" by measuring it**, because the answer varies: on the audit above a site root gave ~106,000 × 17,000 (1.4% vs 0.7%) — a better aspect ratio, still unreadable. The modal reports the real numbers and only claims it helps when the measured fit clears `SITEMAP_FIT_CROWDED`.
- **Surfaces**: the nav stats bar (`computeSitemapShape({measure:false})` — the cheap path, because `renderNavEditor()` runs on every edit), a preflight in `generateNavSitemap()` (skippable via `{skipShapeCheck:true}`), and a live prediction inside `openCreateSitemapFromAuditDialog()`.

**Grouping undo (`'nav-group'` actions):** `groupNavRootsUnderBucket(nodes, label)` moves top-level sections under one new bucket as ONE undoable step — restructuring hundreds of sections by hand is not a thing anyone will do, so it has to be reversible. The reversal is exact because the source is always known: every moved node came from the top level at a recorded index (read *before* any mutation; `createBucketNode` appends at the end, so creating the bucket first doesn't disturb them), and the bucket is a node this function created. Following the `'nav-delete'` precedent the undo item holds a **real reference** to the bucket, not a clone. `undoNavGroup()` re-splices ascending (so each recorded index is valid as earlier ones refill), skips any node the user has since moved elsewhere, and only removes the bucket if it is empty again. `applyGroupNavRoots()` is shared by the forward op and redo so the two can't drift. `navStructuralRecalc(oldPaths)` is `moveNavNode()`'s tail extracted verbatim.

**Generic "color by field" rule (`type:'field'`):** the engine has **zero built-in knowledge** of which node fields are colorable — the host declares them via `DATA.fieldDefs = [{key, label, valueLabels?, valueColors?}]`, and every node carries its raw values on `node.fields` (stamped by `navToSitemap()` in renderer.js: `phase`, `nodeType`, `pageStatus`, `buildPattern`, `buildAssignee`, `writeAssignee`, `migrateAssignee` — see `navSitemapFieldDefs()`). Adding a new colorable dimension is a one-line change in `navSitemapFieldDefs()` + `navToSitemap()`'s `fields` object; nothing in `src/sitemap-template.js` needs to change. `matchesRule` checks `node.fields[c.field] === c.value`; `distinctFieldValues(key)` scans the live tree for every value actually present (including blank, so coverage gaps like "no Page Status set" are visible) to drive both the **Colors tab**'s field-select + "Color by field" button and the **+ Add rule** dialog's "A specific field value" option. `valueLabels` overrides display text for a raw value (e.g. blank `nodeType` → "Page"); `valueColors` lets a field reuse colors already assigned elsewhere in the app instead of cycling the generic palette — `pageStatus` uses this to pull each status's color straight from `state.pageStatusLibrary`, so the sitemap and the rest of the app agree on what "Published" looks like. Menus don't carry any of these fields, so `generateMenuSitemap()` simply omits `fieldDefs` and the engine hides the field-select UI entirely whenever the host declares none.

Settings panel also has **Layout** (card/gap px) and **Legend** (editable labels) tabs, plus **Save as my defaults** / **Reset to defaults**.

**Parent position (`parentAlign`: `'center'` | `'left'`).** In `sitemap-layout.js`'s horizontal branch the parent card is centred over its children's span, or with `'left'` placed at the span's left edge (`cardX = x`). Connectors need no special case: every level anchors the same way, so a parent's centre line is always its first child's (guarded by `test/sitemap-layout-align.test.js`). The control is in the Settings → Layout tab (`[data-align]`). `fitToScreen()` anchors a left-aligned tree at the left margin even when it fits. It flows through `serializableSettings()` → host → exports/Miro like every other layout constant. **The host's `baseData.settings` and the engine's `serializableSettings()` must list every persisted key**: `cardRadius`/`cardPadX`/`cardPadY` and the four `connector*` settings were missing from one side or the other, so they reset on reopen and never reached the exports. `openSitemapView()` strips `undefined` keys before sending, because the engine's `Object.assign` would copy an `undefined` over its own default.

**Fit-to-screen must never centre an axis that overflows.** `fitToScreen()` clamps the fit scale to `MIN_FIT = 0.02` (not the old `0.10`) and centres **per axis only where the content fits**, anchoring at `margin` otherwise. Both halves are load-bearing and the bug they fix was silent: a ~550-root tree lays out ~38,000 × 105,000 px, the fit was clamped *up* to 0.10, and the canvas was then centred horizontally (`tx = (vw − canvasW·scale) / 2 = −1255`), which pushed every card off the left edge. Measured against a live render: **none of ~1,750 cards inside the viewport** — the diagram read as "never built". The y-axis always had the `Math.max(margin, …)` guard; x never did. `zoomFloor()` (wheel zoom) is `max(MIN_FIT, min(0.10, fitScale))` so scrolling out can always reach what Fit shows — a fixed 0.10 floor would strand a tree that fits at 2%. See `computeSitemapShape()` for the host-side half.

**Loading large diagrams (`setWebviewHtml()` renderer / `loadHtmlIntoWindow()` main).** Every generated view (Visual Sitemap, Treemap, Content Flow webviews; the sitemap/report PDF and PNG hidden windows) used to load as a `data:` URL. Chromium rejects any URL over 2 MB, and percent-encoding inflates the HTML ~1.6x. A large flat-site sitemap can be ~2 MB of HTML (3.2 MB encoded), so the modal opened **blank, with no toolbar and no error**, which reads as "nothing is drawn". That is what the user originally reported, not a zoom problem. Past `VIEW_DATA_URL_MAX` (1.5 MB encoded, defined in BOTH files), main writes the page to `<temp>/transmission-views/` and the webview/window loads that `file://` URL instead. Smaller pages keep the data: URL. The directory is wiped on launch and on quit.

**Hide in diagram (`node.hideInVisual`, Sitemap column `Hide_In_Visual_Sitemap`, `'Y'`/`''`).** A node that belongs in the IA for mapping to the new CMS (Drupal `/user/NNN` profiles, a feed, a search page) but only clutters the box tree. `isNavHiddenInVisual(node)` is the predicate. A hidden node takes its **whole subtree** out of the Visual Sitemap (`generateNavSitemap()` filters `navTree` and every `children` list in `navToSitemap()`). That carries into the HTML/PDF/PNG/Miro exports, which are built from the same roots. The shape check reads the same pruned tree: `computeSitemapShape()` walks visible children only, `projectSitemapShape()` drops hidden roots, and `measureSitemapLayout()` / `sitemapAutoCollapsedIds()` lay out `navVisualSkeleton()`, which builds pruned `{id, stacked, children}` copies so `state.navTree` is never touched. **Nothing else reads the flag**: pages, paths, redirects, menu refs, reports, Treemap and Content Flow are unchanged, because those measure content, not the drawing. If every top-level node is hidden, `generateNavSitemap()` toasts instead of opening an empty diagram. UI: an **Identity → Hide in diagram** checkbox (`#_nne-hide-visual`) in the node editor, committed directly (no cascade), and a dashed `.ne-visual-hidden-badge` on the tree row with `.ne-row-visual-hidden` muting the label. Round-trips in xlsx (`NAV_HEADER_TO_KEY`, `parseNavSheet`, both `writeWorkbook` Sitemap paths) and `.transmission` (flat-node JSON). The MCP server reports it as `hiddenInDiagram`. Covered in `test/sitemap-shape.test.js`.

**Large branches (`autoCollapseOver`, default 25; `rootVertOver`, default 30; 0 = off).** Both live in `sitemap-layout.js`, so the webview, the exports, Miro and the host-side shape check agree. `rootVertOver` is a clause in `shouldBeVert()`: a **depth-0** node with more than N children goes vertical. Roots are otherwise exempt from `childThresh` (that's what keeps a homepage's sections across the top), and that exemption produced a ~100-card, 15,000px "User" row on a flat site. `autoCollapseIds(roots, settings)` returns every node **below depth 0** with more than `autoCollapseOver` children. Roots are never auto-collapsed, because that would hide the whole site.
- **It is a display default, never written to `node.collapse`.** The engine reports `autoIds` in its state and `applySitemapCollapseToNav(ids, autoIds)` skips them. Otherwise opening the diagram would tick ~20 Collapse checkboxes nobody set.
- **`autoExpanded` is session-only.** It is reported in state and passed to the three export builders (`sitemapExportClient/Pdf/Png`), so an export draws what's on screen. It is deliberately not persisted, so the default returns on the next open. A client viewer's restored `localStorage` view is exact and skips the rule.
- `refreshAuto()` (on a Layout-tab change, debounced 350ms, and on Reset to defaults) collapses newly-large branches. A branch that is no longer large goes back to its `initialSet` (the caller's own Collapse flags).
- In the webview the layout module is `window.__SITEMAP_LAYOUT__`, not `window.SitemapLayout`.
- `computeSitemapShape()` / `projectSitemapShape()` add `sitemapAutoCollapsedIds()` to their collapse set and exclude those nodes from `wide`, so the preflight measures the diagram that opens. Measured on a flat ~2,000-page site: ~20,000 × 183,000 px → ~3,900 × 36,000 px with nothing else collapsed.

**Structural changes re-fit; the zoom is always visible.** `expandAll()` / `collapseAll()` call `fitToScreen()`. They change the canvas by orders of magnitude (a flat ~2,000-page site is ~20,000 × 183,000 px expanded and ~300 × 360 px collapsed), so keeping the old transform drew a collapsed tree at the 2% floor the expanded one needed: two cards about 6px across, which read as an empty view. A single +/− toggle keeps the user's position unless `ensureContentVisible()` finds the content fully off-screen or shrunk to a speck. Zoom controls are a segmented `− [NN%] +` (`.tb-zoom`; the readout `#zoom-label` is a button, click = 100%) plus **Fit** and **100%** (`#btn-zoom-100`). Keys: Shift+0 = 100%, Shift+1 = fit, +/− step ×1.25 (Cmd+0 is left to the app's View menu). `zoomText()` shows one decimal below 10%, because 0.4% and 2% both rounding to "basically 0" hides the problem. `zoomTo100()` zooms about `zoomFocus()`, the viewport centre clamped onto the drawn canvas, then centres that point, so 100% never lands on empty space. All zooming goes through `zoomAbout()`, which bounds to `[zoomFloor(), MAX_ZOOM]`.

**Card sub-label — `countMode` (supersedes the `showCounts` boolean).** The line under a card's label answers one of several questions, chosen in the toolbar's **Counts** select and persisted per project (and per app default) alongside the layout settings:
- `'collapsed'` (**default**) — nothing on an expanded card; a collapsed one reports its **descendant node count** (`"6 pages hidden"`). This is the question a folded diagram actually raises, and the answer is a *node* count, not an audit-row count — the sitemap's own boxes are what's hidden.
- `'subpages'` — that same descendant count on every parent, collapsed or not (`"15 sub-pages"`).
- `'pages'` — the legacy behavior: the host-provided `node.sub`, i.e. the node's **directly-assigned audit rows** (`_navPageCountsCache()`, Archive/Consolidate excluded). Kept because some auditors work that way.
- `'off'` — no sub-label at all.

A collapsed card reports what it hides in *every* mode but `'off'` — matching the Miro exporter, which has done this since it shipped (`countMiroDescendants`). Engine-side, `subTextFor(node)` resolves the text and `descendantCount()` memoizes the walk for the life of the view (ROOTS never changes; collapse only changes what's drawn). `buildMiroSitemapPlan()` reads the same mode so a board matches the screen.

**Reading the mode is deliberately two-step (`sitemapCountMode(...tiers)` in renderer.js, `normalizeCountMode()` in the engine).** Both take the RAW stored tiers, never a defaults-merged object: `S`/`sitemapAppDefaults()` carry `showCounts: true`, which would mask a project's stored `false`. A stored `countMode` wins; failing that, only an explicit `showCounts === false` is honored (→ `'off'`), because *every* project that has ever opened the sitemap has `showCounts: true` persisted — treating that as "assigned pages" would pin every existing project to the legacy mode forever. `showCounts` is still written on save so an older build can still read the file.

`generateNavSitemap()` can wrap the tree in **one synthetic site root** (label = siteDomain/client) whose children are the nav top-levels; each nav node → `{id,label,sub:"N pages",colorValue:topSection,menu:!phase(→dashed),collapsible,stacked,children}`; `collapse:'Y'` nodes seed `initialCollapsed`. The synthetic root is **off by default** and opt-in: only `projectSettings.sitemapShowSiteRoot === true` (Project Settings → Identity, "Show a site root box in the Visual Sitemap") adds it; otherwise the sitemap's own top-level node(s) are the root(s) — the engine lays out N stacked roots, so this works for one or many top-levels. The flag is **always persisted** as an explicit boolean; `writeSettingsSheet`/`parseSettingsSheet` JSON-encode booleans so `false` survives the xlsx round-trip (a bare boolean cell reads back as the string `"FALSE"`, which silently dropped a stored `false` — the bug that made this setting not stick for `.xlsx` projects). `generateMenuSitemap()` builds **one root per menu** (`rootHeadings:true` stacks them with headings; neutral `isMenuRoot`; items colored by kind Page/Link/Header, `header` dashed). Both call the shared **`openSitemapView({context,title,roots,defaultColorRules,palette,rootColor,…})`**.

**What counts as a "top-level section" (`navSectionRoots()`) — shared by the Visual Sitemap and the Treemap.** Color-by-section keys off `colorValue`, which the host stamps onto a section's entire subtree. Normally the sections are the nav tree's own top level, but a tree rooted at a **single site node** (every section nested under one "Home") would stamp one identical label onto every node in the file — collapsing color-by-section into color-everything-alike and leaving the dimension with exactly one value. This is the same single-bucket problem `makeSectionResolver()` strips a shared prefix to avoid on the reporting side. `navSectionRoots()` therefore treats a lone root's **children** as the sections (the root keeps its own label, and its own depth-0 rule); `navToSitemap()` and `buildTreemapNode()` both re-stamp `topLabel` when they hit one of those ids, and `computeSectionColorMap()` reads the same list. Engine-side, the rule editor's section dropdown is built by **`sectionValues()`** — the distinct `colorValue`s actually present in the tree, in tree order. It is deliberately *not* "the depth-1 nodes": which depth carries distinct values depends on whether a synthetic site root sits above the sections, and reading the values themselves is correct either way. (Taking depth-1 nodes gave every option in a single-rooted tree the same underlying value — their shared ancestor's label — so picking any section silently saved, and then re-displayed, a different one.) A stored value no longer present in the tree stays in the list as its own option rather than falling back to the first, so a rule pointing at a renamed section can't be silently re-pointed on the next save.

**Settings tiers:** app defaults live in `prefs.sitemapDefaults` (returned by `get-prefs`); per-project, per-context overrides live in `projectSettings.sitemapSettings.{nav,menus}` (layout consts, `colorRules`, `legendLabels`, `nodeOverrides`, and — **menus only** — a `collapsed` view-state) — persisted free via the existing `projectSettings` → MRA_Settings/.transmission JSON plumbing. `sitemapEffectiveSettings(context, defaultColorRules)` = appDefaults < project overrides; `openSitemapView` persists each reported state into `projectSettings.sitemapSettings[context]` and `setDirty(true)`. Both sitemaps prefer `projectSettings.brandPalette` when set.

**Collapse is two-way bound to `node.collapse` (nav only).** `node.collapse` (the Sitemap's **Collapse** checkbox / Sitemap column) is the *single source of truth* for which nav nodes start collapsed in the sitemap — `generateNavSitemap` seeds `initialCollapsed` from it on every open, and `openSitemapView` is called with `collapseToNavNodes:true`, which (a) ignores any saved `sitemapSettings.nav.collapsed` so a stale view-state can't shadow a checkbox change, and (b) on each reported state writes the view's collapse set back onto the nav nodes via **`applySitemapCollapseToNav(ids)`** (sets `node.collapse` `'Y'`/`''` for nodes with children, `state.navTreeDirty=true`, re-renders the open nav editor). Menus keep their own persisted `collapsed` view-state (menu items have no collapse flag).

**Drag-and-drop (shared engine):** the nav tree and the menu item tree share ONE drag/drop engine (defined near the Menus section in renderer.js): `makeTreeDragHandle(grip, row, mime, id, {dragImage})` wires the grip's dragstart/dragend; `attachTreeRowDropTarget(row, {mime, onReorder(draggedId, zone), foreign?})` wires dragover/dragleave/drop; `_treeDragOver = {el, zone}` tracks the active target and `clearTreeDropIndicators()` clears it; `_setTreeDropZone` paints the indicator. Tree mutation stays per-view in the `onReorder` callback (`moveNavNode` / `moveMenuItem`). 30% top/bottom zones → before/after, middle → into; the `dragleave` guard (`row.contains(e.relatedTarget)`) prevents flicker. Indicators are the shared `.tree-drop-before/after/into` (inset-shadow edges + into-tint) + `.tree-row-dragging` (opacity 0.35). The `foreign` hook is available for a row to accept other drag types but is currently unused (the old sidebar-row→node drag-assign was removed — the Sitemap hides the sidebar, so it was unreachable; assign via the audit bar **Sitemap** button/picker).

**`_findNavNodeLocation(target, nodes)`** — helper that walks the nav tree by object reference (not by `parentNumber`) to locate a node's parent array and index. Used by `deleteNavNodeFromEditor` to fix a bug where "also delete this node" wasn't working after tree reorganizations that left stale `parentNumber` values.

**Treemap (engine in `src/treemap-template.js`):** the content inventory as a squarified treemap (Bruls/Huizing/van Wijk), boxes sized by page count and colored by KKE composition, top-level section, or a tracked build field — reached via the Sitemap toolbar's **Treemap** button (`#btn-nav-treemap`), next to Visual Sitemap. `window.TreemapTemplate.build(data)` follows the exact same standalone-HTML / `app`-`client`-`print` three-mode contract as `SitemapTemplate.build()` (same CSP/webview rationale — see that engine's header comment), but is a deliberately smaller, separate module: **no in-webview Settings panel, no collapse, no per-node overrides.** Depth and coloring are chosen once, host-side, in a small pre-render dialog (`openTreemapConfigDialog()`) before the view opens; changing either means reopening that dialog and regenerating — there's no live round-trip like the box-tree engine's `pushState()`/`persist()`.

- **Rollup, not a separate URL-folder treemap:** built from the *existing* sitemap tree (`state.navTree`), not from re-parsed URL paths. `buildTreemapNode(node, topLabel, depthLimit, currentDepth, ctx)` recurses normally below the chosen depth; at the limit it stops and reports the node's *subtree* totals instead of its children, so a depth-2 box's size/color reflects everything rolled up beneath it, not just its direct count.
- **Sizing (`computeSubtreePageCounts()`):** counts *every* audit row assigned to a node's subtree via `Sitemap_ID`, regardless of KKE outcome — deliberately not `_navPageCountsCache()` (which excludes Archive/Consolidate for the Sitemap editor's "how many pages will still be live" badge). A section that's entirely being killed should still show up sized by how much content is there, not shrink to nothing. This also keeps the KKE-breakdown subtitle's percentage from exceeding 100% — box size and breakdown total are the same row count.
- **KKE composition (`computeSubtreeKkeBreakdown()`):** bottom-up tally of every row's effective KKE (`Final_MRA` else `MRA_Recommendation`) per subtree; `dominantKke()` picks the most frequent value for a box's fill color (`treemapKkeColor()`, resolved via `getComputedStyle` since the webview has no access to the host's `:root` custom properties — includes Consolidate, which the older `kkeColor()`/`resolvedKkeColor()` helpers omit) and its subtitle (e.g. "62% Migrate").
- **Color-by-field constraint:** the full field registry (`navSitemapFieldDefs()` — Phase, Node Type, Page Status, Build Pattern, and the three assignee roles, the same registry the Visual Sitemap's generic field-coloring uses) is only offered when depth is **Unlimited** — a rolled-up box has no single field value to report, so limited depths only offer **Top-level section** and **KKE composition**, both of which have well-defined "dominant value across a subtree" semantics. `openTreemapConfigDialog()` enforces this by re-populating the color-by `<select>` on the depth `<select>`'s `change` event.
- **Export reuse:** `sitemapExportClient`/`sitemapExportPdf`/`sitemapExportPng` take an optional 4th `templateModule` param (default `window.SitemapTemplate`) so the treemap and Sankey paths pass `window.TreemapTemplate` / `window.SankeyTemplate` through the exact same export IPC plumbing without forking it. Existing box-tree call sites are unchanged (still 3 args).
- **Only leaves carry a semantic fill color** — a container (has visible children) box renders as neutral structural chrome (border + label strip) in the engine; only leaf/rolled-up boxes get the resolved KKE/section/field color, so "what does a two-tone nested box mean" is never ambiguous. It's also why only leaves accept a right-click color override.
- **Colors ARE in the engine, unlike depth/color-by.** What is drawn stays host-side (changing it re-rolls the aggregation); *which colors* are used is pure presentation and round-trips like the box-tree engine's settings. Two layers, resolved by `colorOf(node)` as `nodeOverrides[node.id]` > `colorOverrides[node.colorKey]` > `node.color`. **`node.colorKey`** is the join: `treemapColorKey()` stamps each box with its legend category (section label / dominant KKE / raw field value) and must stay in lockstep with `resolveTreemapNodeColor()`'s branches and `buildTreemapLegend()`'s `key`s, or recoloring a legend entry silently repaints nothing. A blank key (`''` — no Page Status set) is a real category, so both maps are probed with `hasOwnProperty`, never truthiness. Persisted in `projectSettings.treemapSettings[colorBy]` — **keyed by color-by mode**, because the same key space means different things in each ("Migrate" the decision vs a section named Migrate) and a palette chosen for one view has no bearing on the other.

**Content Flow / Sankey (engine in `src/treemap-template.js`'s sibling `src/sankey-template.js`):** how pages move from the **current site's** organization into the **new sitemap** — reached via the Sitemap toolbar's **Content Flow** button (`#btn-nav-sankey`), next to Treemap. Same standalone-HTML / `app`-`client`-`print` contract as the other two engines, and reuses `sitemapExportClient`/`sitemapExportPdf`'s optional `templateModule` param for export. Layered Sankey layout (barycentre relaxation for crossing reduction), written from scratch — d3-sankey is not an option, see the Dependencies table.

- **All toggles live in the ENGINE, not the host** — unlike the treemap, where depth/color-by are host-side because changing them re-rolls the aggregation, these are pure re-reads of data already sent. The host ships every graph up front and the **client export keeps every reading** — the person handed the file gets what you had, with no app. Only the source-axis depth (which changes the tally) is chosen host-side in `openSankeyConfigDialog()`.
- **Because the engine owns the toggles, it owns the only record of what's on screen** — so every export emit carries `currentState()` (`{from, shape, colorBy}`) and the host folds it back through **`sankeyDataForState()`** before rebuilding the document. Without that step each export renders `baseData`'s `default*` keys, i.e. whatever view the config dialog opened with, and a PDF silently shows a different reading than the one the user meant to hand over. `build()` must therefore also honor `defaultColorBy` when emitting the `#colorby` select's `selected` attribute (the From select and Shape buttons already did).
- **Two orthogonal controls, keyed `from|shape` in `DATA.views`.** `from` is what the LEFT column is — `section` (URL-derived current-site section) or `site` (which source site, offered only when the audit spans more than one). `shape` is what follows, from `SANKEY_SHAPES`: `dec` (→ Decision), `new` (→ New sitemap), `both` (→ Decision → New). `buildSankeySankeyGraph()` is generic over layer count and the engine derives layer count from the data, so **adding a shape is one entry in `SANKEY_SHAPES`** — no engine change. Links are always split by decision even in the `new` shape, so a band keeps its decision color and its tooltip can still say why that content moved.
- **Every KKE value reaches the diagram verbatim** — `effectiveKke()` is read as-is, so user-added states (and even a rogue value typed into the sheet) each get their own block; `treemapKkeColor()` already resolves custom states from `state.customKkeStates`. Only the synthetic `(unreviewed)` bucket needs its own neutral. Legend order follows `allKkeStates()` so custom states sit where the user put them, with `(unreviewed)` last — it's the absence of a decision, not one of them.
- **Multi-site is the case that breaks a naive build, in two ways.** (1) The **section axis explodes**: 5 sites × 12 sections = 60 blocks, at which point the engine's height budget leaves ~22px for every band put together (measured, not estimated). Two defenses — `sankeyCapSources()` folds the tail past `SANKEY_MAX_SOURCES` (20) into one `Other (N sections)` block, re-tallying so totals still conserve, and the engine caps total inter-node gap at 35% of the column instead of a fixed 10px. Each axis is capped independently, since the site axis is naturally small and capping globally would fold the one that was fine. (2) The **Source-site axis** exists because in a consolidation the unit of work IS the site — "which site contributes what, and where does it go" is the question, and it's 4 blocks instead of 60. It leads by default whenever it's offered.
- **Site labels are a pre-existing feature the Content Flow made client-visible.** `siteLibrary[].label` and its Project Settings → Sites **Rename** have existed since the source-site work; `seedSiteLibraryFromData()` seeds it to the bare host, which was fine while the label only reached reports and is not fine now that it names a column of a client-facing diagram. So `openSankeyConfigDialog()` offers inline rename fields for in-scope sites still named after a host (`sourceSitesNeedingLabels()`), applied before the tally because `Source_Site` is derived from the label. **Only shown with 2+ in-scope sites** — a single-site audit never renders the site as a block, so asking would be busywork; that project's name comes from Identity, which titles the diagram. `renameSourceSite(index, label)` owns the validation and the `recomputeAllSourceSites()` cascade and is shared by BOTH callers so they can't drift — it also fixed a latent bug in the Sites tab, whose duplicate check compared against every entry *including self* and so refused a case-only rename.
- **The section axis qualifies by SITE LABEL, not host** (`Beta College › About`, not `beta.edu › About`) via `computeRowSourceSite()`, and *whether* to qualify is decided by the count of distinct **sites**, not hosts — one site served from `www.` plus a subdomain is still one site and shouldn't have every section prefixed. Prefix stripping stays per **host**, since separate subdomains genuinely have separate path roots.
- **Labels are dropped, never overlapped.** A block can be a few pixels tall while its label is two lines, so `render()` walks each column top-down and gives each label only the room left below the previous one: full, name-only, or nothing. The block, its color and its tooltip always remain — nothing becomes unreachable, only unlabelled. Gutters are sized per render from the longest label (estimated from character count, not measured) so `Alpha University › Academics` isn't clipped.
- **The source axis is URL-only — it deliberately does NOT use `makeSectionResolver()`.** That resolver prefers a placed row's *breadcrumb*, which is the TARGET IA; every placed page would then flow `Academics → Academics` by construction and the diagram would show nothing. `makeSourceSectionResolver(depth)` re-implements the URL branch, keeping the two corrections that matter just as much here: the **per-host** `sharedPrefixDepth` strip (a crawl rooted at `alpha.edu/college/…` otherwise lands entirely in one bucket) and the `hostUsesLocalePrefixes` step-past (else the columns read `Es / De / Zh-Hans` — language, not organization). Multi-site crawls stay host-qualified for the same reason reports do.
- **`navSectionLabelMap()` stamps nodeId → top-level section by walking `state.navTree`**, not by following `parentNumber` — the same approach `navToSitemap()`/`buildTreemapNode()` use for `topLabel`, side-stepping the stale-parent bug class `_findNavNodeLocation()` exists to work around. Sections come from `navSectionRoots()`, so a tree rooted at one site node reports its children rather than one label for the whole file.
- **The three terminal buckets are the point of the diagram** as much as the flows: `SANKEY_RETIRED` (Archive), `SANKEY_OUT_OF_SCOPE` (Exclude), `SANKEY_UNPLACED` (no `Sitemap_ID`, incl. unreviewed rows). On a real audit one of them is the largest block; a flow chart that shows only what lands somewhere is hiding the biggest number.
- **Consolidate resolves THROUGH to the master's destination** (`sankeyTargetOf`, recursive, cycle-safe via a `seen` Set seeded with the row's own Address — same guard `resolveRedirectDestinations()` uses), because consolidation kills the URL but preserves the content. The band stays colored as Consolidate so the merge is still legible. A missing/off-inventory master falls to `SANKEY_UNPLACED` rather than silently vanishing.
- **The flow tally is NUL-keyed and carries its triple as the value** — section labels contain spaces (`News & Events`), ` / ` at depth 2+, and `›` when multi-site, so no printable separator is safe to split back out. Reads `reportRows()`, so out-of-scope sites are excluded like every other report.
- **Covered by `npm test`** (`test/sankey.test.js`) — the source axis, terminal buckets, consolidation chains/cycles, both source axes, the cap, site renaming, and the engine's three run modes. See `docs/dev/TESTING.md` for how the sandbox lifts functions out of renderer.js and what that constrains.
- Section colors are shared across **both** horizontal axes (`sankeySectionColors(flows, axis)`), so a section that survives the migration keeps its identity left-to-right.

### Redirect editor (`#redirect-editor`)
Toggled via the **Redirects** button. Hides sidebar via `.tv-active` class. Shows all pages needing redirects (Archive pages + URL-changed pages). Each row has: KKE badge, title (clickable — navigates to that row in audit view), current URL, editable destination URL, and a nav picker button (600px wide, anchored to right edge). Destination priority: custom per-row > nav node path > default destination > blank (no more homepage fallback). `resolveRedirectDestinations()` is called before save to populate `Redirect_Destination` for all Archive/URL-changed pages. Site domain and default destination are configured in **Project Settings (▤)**, not in the redirect toolbar. The editor has its own status filter dropdown, text search, and sortable column headers (Status, Title, Current URL, Destination URL — each cycles asc → desc → none). **Find/Replace** (`#redirect-find-replace-bar`): toolbar button toggles a bar with Find/Replace fields; Find/Replace **filters** the list (shows only matching rows, not just highlights). Exact match checkbox available. Respects status filter and text search. Live match count shown. "Replace All" applies substitution to all matching destination URLs. **Scroll to current page**: when opened from audit view, auto-scrolls to the currently selected page's row with a brief highlight.

**`resyncNavBasedRedirects()`** — wired to the "Re-derive from sitemap" button (`#btn-redirect-resync-nav`) in the redirect editor toolbar. Iterates all rows with a non-empty `Sitemap_ID`: for Archive/Consolidate rows, sets `Redirect_Destination` to the resolved nav path (skips if destination is literal `'404'`); for other KKE values, updates destination only when `Computed Path` differs from the current URL (URL is changing), also skipping `'404'` values. Calls `setDirty(true)` and refreshes the redirect editor. Distinct from `resolveRedirectDestinations()` (which runs automatically on save for all Archive/URL-changed rows) — this function is a manual on-demand sync.

### Table View (`#table-view`)
Toggled via **Cmd+T** (or View menu). Hides the sidebar by adding `.tv-active` to `#app` and replaces the main panel with a full-width spreadsheet-style table. Has its own independent sort state (`_tableSort`) and per-column filter state (`_tableColFilters`), separate from the sidebar's sort/filter. Virtual scrolling uses `TV_ROW_HEIGHT=28` and `TV_OVERSCAN=15`. Column configuration is persisted in prefs as `tableColumns`. Core rendering functions: `renderTableView()` builds the table structure, `renderTableVisibleRows()` handles the virtual-scrolled row rendering. The **# column is frozen** (position: sticky) when scrolling horizontally. **Inline editing**: double-click audit columns to edit in-place (dropdown for KKE-type columns, text input for others; commit on blur/Enter, cancel on Escape). **Keyboard navigation**: Arrow Up/Down and j/k navigate rows when no input is focused.

### Menus view (`#menus-view`) — Phase 1

Toggled via **Cmd+Shift+M**, the **Menus** view-switcher tab, or View → Menus (`menu-menus` IPC → `toggleMenusView()`). Full-panel view (`.tv-active`) for building **independent navigation structures** that *reference* content-tree nodes — decoupled from the containment hierarchy (see [[nav-axes-decoupling-design]] in memory for the full rationale). The content tree stays the canonical backbone (page homes, URL, breadcrumb); menus are a separate, arbitrary, user-defined collection.

**Data model** (canonical, lives in `state.projectSettings.menus` + `state.projectSettings.menuPlacementLibrary` — so persistence is **free** via the existing `projectSettings` plumbing: MRA_Settings JSON for `.xlsx`, settings table for `.transmission`; no new structural sheet in Phase 1):
- `menu = { id, name, placement, description, items: [] }` — `placement` is a controlled-vocab string from `menuPlacementLibrary` (per-project, seeded with `DEFAULT_MENU_PLACEMENTS`: Top bar / Mega (hover) / Utility / Footer / Overlay / Fly-out / Sidebar / In-page); `description` is free text.
- `MenuItem = { id, parentId, kind: 'ref'|'link'|'header', nodeId, externalUrl, label }` — `kind` **ref** points at a content node (`nodeId`; `label` blank = inherit the node's label live), **link** is an external URL, **header** is a label-only grouping row. Hierarchy by `parentId`; sibling order is array order. A node may be referenced by any number of items across any menus, at any depth (many-to-many; the content node tracks nothing).

**Layout:** `#menus-list` (left, draggable menu list — flat reorder) + `#menus-detail` (right: name / placement inline-add select / description, then the item tree). `renderMenusView()` → `renderMenusList()` + `renderMenuDetail()` → `renderMenuItemTree()` (DFS by `parentId`, indented) → `buildMenuItemRow()`.

**Item DnD** (`attachMenuItemDnD` → the shared `attachTreeRowDropTarget`; `moveMenuItem` does the array-splice reparent with a subtree-cycle guard): grip (`.mi-grip`) drag, 30%-zone before/after/into. Uses the shared tree DnD engine (same one the nav tree uses — the backport is done). **Menu-list DnD** (`reorderMenus` / `clearMenuListDropIndicators`, `_menuListDragOver`) reorders the menu array (before/after only) and is still its own small handler.

**Item kind is changeable in place** via a `<select>` on the kind badge → `changeMenuItemKind(menu, item, newKind)`: leaving `ref` materializes the inherited label first; → `ref` opens the node picker if there's no target yet; → `link`/`header` clears `nodeId` (and `externalUrl` for header).

**Add-as-child (`.mi-add-child`) and clone-with-subtree (`.mi-clone`)**, both per-row: the toolbar's **+ Page** / **+ Link** / **+ Header** always append at root (`parentId: ''`), which meant reaching a specific nested spot required adding at the bottom then dragging up. Each row now has its own **+** button (a small popover — Page / Link / Header) that calls `addMenuItemRef`/`addMenuItemLink`/`addMenuItemHeader` with that row's item id as `parentId` (all three gained an optional `parentId = ''` param; existing 3-arg call sites are unaffected). A new item is simply `.push()`ed — sibling order comes from `childrenOf()`'s array-order filter, not push position, so it renders correctly as the parent's last child regardless of where in the flat array it landed. The popover is a `.open` class toggle with one document-level outside-click listener wired once in `setupMenusView()` (not per-row, to avoid stacking listeners across re-renders). **`cloneMenuItem(menu, item)`** deep-clones an item and its full subtree as a sibling immediately after the original's own subtree (mirrors `duplicateMenu()`/`cloneNavBranch()`'s "duplicate to edit independently" pattern) — fresh IDs computed from the current max (not repeated `genMenuItemId()` calls, which would return the same id until each clone is actually pushed), `parentId` remapped to the clone's own tree, and only the top item gets a " (copy)" label suffix, and only when it has a real label (a blank `ref` label means "inherit the page's label" — appending "(copy)" to that would wrongly materialize a literal label). **`.menu-items-head`** (the toolbar row) is `position: sticky` against `#menus-detail`'s scroll so it stays visible while scrolling a long item list. `top: -14px` (not `0`) — sticky's `top` offset is always measured from the scrollport's *padding* edge regardless of the sticky element's own margin, and `#menus-detail` has `padding: 14px 18px`, so `top: 0` alone leaves a 14px band where scrolled rows show through above the header; negative side margins (`-18px`, re-added as padding) additionally bleed it edge-to-edge, and `will-change: transform` promotes it to its own compositor layer so it repaints cleanly instead of briefly showing a stale frame of the row underneath during fast scroll.

**Other ops:** `addMenu` / `deleteMenu` / `duplicateMenu` (deep-clones a menu — name gets a " (copy)" suffix, item IDs are freshly minted and `parentId` remapped to the clone's own items so the hierarchy round-trips; items still reference the same content nodes/links as the source, for editing into a divergent variant — e.g. an alternate mega-menu path to review with a client — without touching the original; selects the new copy and defaults the Export dialog's "just this menu" scope to it), `addMenuItemRef` (→ `showMenuNodePicker`, a searchable content-node picker) / `addMenuItemLink` / `addMenuItemHeader`, `removeMenuItem` (reparents orphans to the removed item's parent), `seedMenuFromContentTree` (builds a menu mirroring in-menu nav nodes, falls back to all nodes). Setup in `setupMenusView()`; the other views' open functions call `closeMenusView()` and vice-versa.

**Export (`btn-menu-export` → `openMenuExportDialog()` → `runMenuExport(list, format)`):** CMS-agnostic — a neutral structured representation any CMS import maps from; **no vendor's nav model is baked in** (CMS-native files would be optional opt-in adapters layered on top). Two formats: **xlsx** (`buildMenuExportSheet()` → a flat `Menus` sheet via the existing `export-migration-tracker` IPC; columns Menu/Placement/Description/Depth/Trail/Label/Kind/Target URL/Target Page/Node ID/Item ID/Parent Item ID) and **JSON** (`menuToJsonTree()` → nested per-menu items via the `save-text-file` IPC, which now takes optional `filters`). `menuExportTargetUrl()` resolves a `ref` to its node's `computedPath` (domain-prefixed) and a `link` to its external URL. Dialog scope = all menus / the selected one.

**Reference integrity:** `findMenuOrphans()` returns `{menu,item}` for every `ref` item whose `nodeId` no longer matches a live node (deleted/renumbered). `renderMenusView()` shows a red `⚠ N broken refs` toolbar button (`#btn-menu-check`, hidden at 0) → `openMenuOrphansDialog()` lists each broken item with **Re-pick…** (reuses `showMenuNodePicker`) and **Remove** (`removeMenuItem`); the list re-renders live as you resolve them. Each broken item also shows `(missing page)` inline in the tree.

**Page breadcrumb in exports:** the breadcrumb axis surfaces in deliverables via a `pageBreadcrumb` column (`pageBreadcrumbOf(node)`) — added to `navExportColumnDefs()` (so it flows into the Migration Tracker **Sitemap Plan** sheet and the Sitemap's *Filtered nodes → Excel* column picker) and to the menu export (xlsx `Page Breadcrumb` column + JSON `pageBreadcrumb` on `ref` items).

**Per-menu sitemap (`btn-menu-sitemap` → `generateMenuSitemap()`):** uses the same shared engine as the nav sitemap (see **Visual Sitemap** above) via `openSitemapView({ context:'menus', rootHeadings:true, … })`. One root per menu, stacked with an uppercase heading; menu-root cards are neutral (`isMenuRoot`); items colored by kind (Page/Link/Header) with `header` items dashed. The old per-menu `outline`/`tree`/`columns` layout picker is gone — layout is now the engine's unified threshold-based horiz/vert model (with per-node right-click overrides), shared by both sitemaps. Per-menu settings (incl. node overrides) persist under `projectSettings.sitemapSettings.menus`.

**Node ids are namespaced per menu (`menu.id + ':' + it.id`), not the raw item id.** Menu item ids are only meant to be unique *within* their own menu (`genMenuItemId(menu)` scans just that menu's `items`) — two different menus routinely reuse the same item id (e.g. both have a `mi-0105`). `generateMenuSitemap()` merges every menu's tree into ONE shared engine instance whose `INDEX`/`positions` maps key nodes by `id` globally across the whole combined diagram — an un-namespaced id collision silently overwrote one colliding node's computed position with the other's, rendering it detached/in the wrong spot (found via a real client file where a "Departments & Faculty" item in one menu collided with an unrelated item of the same local id in another menu). The nav sitemap doesn't need this — `state.navNodes` ids are already globally unique.

---

## Miro export

**`src/sitemap-layout.js` is the reason this is possible.** The box-tree geometry
was extracted out of `sitemap-template.js`'s engine so the webview and host-side
callers share ONE implementation: the exporter needs every node's x/y *without
rendering anything*. That only works because the module is genuinely pure — no
`getBoundingClientRect`, no `offsetWidth`, no `getComputedStyle`, no canvas text
measurement. Card size is a settings constant and the two-line label clamp is CSS
that never feeds back into geometry. **Keep it that way**: the moment this file
measures a DOM node, the exporter breaks and the two surfaces silently drift.
It's authored as a real function and exposed twice — `window.SitemapLayout` for
direct calls, and `__source` (via `Function.toString()`) which `build()` inlines
ahead of the engine, the same trick the engine itself uses.

Colour/style resolution lives there too, so the exporter resolves a node to
exactly the style the webview draws. Verified behaviour-preserving against the
pre-extraction code across 9 scenarios on a 408-node tree — byte-identical
positions — and host-side output verified position-identical to the rendered
webview.

**Style rules.** Two shapes are accepted. Legacy `{condition, color}` (what every
existing project has persisted in `projectSettings.sitemapSettings.*.colorRules`)
still works untouched — it means "set the top band to this colour". The generic
form is `{ when: [{source, key, op, value}], style: {...} }`, conditions ANDed,
where `source` is `tree` (depth/colorValue/external/parentId), `node`
(`node.fields[key]`), or `row` (`node.rowFields[key]` — the DOMINANT value across
audit rows assigned to that node, with `node.rowFieldSets[key]` holding every
distinct value so the `any-is` operator can ask "does this section CONTAIN one").
Row aggregates are computed once per sitemap build by
`computeNavRowFieldAggregates()`; `SITEMAP_ROW_FIELDS` is the curated list of
audit columns exposed (deliberately curated — a crawl export has 100+ columns and
offering them all would bury the useful ones).

`resolveStyle()` cascades **per property**, not first-rule-wins: each style
property is claimed by the first matching rule that actually sets it, so colour
and line style can live in separate rules without needing a rule per combination.
This is backward compatible because legacy rules only ever set `band`.

Style properties: `fill`, `border`, `borderWidth`, `borderStyle`, `band`, `text`,
merged over `settings.baseCardStyle`. Corner radius and inner padding are
deliberately NOT per-rule — they describe how a card is drawn rather than what it
means, so they're global Layout settings (`cardRadius`/`cardPadX`/`cardPadY`,
clamped in `wireLayoutTab` so padding can't squeeze the label out).

**Connector styling (`connectorColor` / `connectorWidthFor` / `maxVolume`)** also
lives in `sitemap-layout.js`, for exactly the reason the geometry does: the
webview draws the lines and `buildMiroSitemapPlan` re-derives them, so a single
shared implementation is what makes the board match the screen. Four settings,
edited in the Settings panel's **Layout** tab under *Connectors* and persisted
through the usual tiers: `connectorColor` (was a hardcoded `#9aa0ab` in the
engine CSS *and* in the Miro plan), `connectorWeight` (`'uniform'` | `'volume'`),
`connectorWidth` (base px, default `1.5` = the long-standing CSS value), and
`connectorMaxWidth` (the cap in volume mode).

- **Volume = `node.vol`**, stamped by `navToSitemap()` from
  `computeSubtreePageCounts().totals` — every audit row assigned anywhere in the
  subtree. Deliberately NOT `_navPageCountsCache()` (which excludes
  Archive/Consolidate): the badge answers "how many pages will still be live", the
  line answers "how much content is under here". `node.sub` can't serve — it's
  display text (`"6 pages"`), which is why a separate number exists.
- **The scale is sqrt, not linear.** Sitemap volumes are wildly skewed (a
  400-page section beside a 3-page leaf); a linear map spends its whole range on
  the big branch and leaves everything else an indistinguishable hairline.
- **`maxVolume()` walks ALL nodes, not just visible ones**, and memoizes. If it
  used the visible set, collapsing a section would silently re-scale every
  remaining line and change what the diagram claims.
- **The app's connectors are a shared bus, not a line per edge** — a stub down
  from the parent, a span across the siblings, a drop into each child. In volume
  mode the shared parts carry the parent's whole-branch total and each drop
  carries that child's share, so it reads as a trunk splitting into proportional
  branches. (Miro genuinely does get one connector per parent→child, so its
  widths come straight from `connectorWidthFor(child)`.)
- **Per-path width is an inline style, never a `stroke-width` attribute.**
  Presentation attributes sit below author CSS in the cascade, so the
  `#connector-svg path` rule would win and every line would draw at the base
  width — which is exactly what happened first time.
- **Uniform mode stamps nothing**: no inline widths at all, colour and base width
  come from CSS custom properties (`--conn`, `--conn-w`), so an untouched project
  renders byte-identically to before this existed.
- Menus carry no `vol`, so volume mode degrades to the base width rather than
  drawing everything at the cap.

**`miro.js` (main process)** owns the token and the REST client. The token is
encrypted with `safeStorage` into its own file and **never crosses IPC** — the
renderer can set/clear/test it and ask main to act, but cannot read it back.
Deliberately not `prefs.json`, which is cleartext and whose entire contents ship
to the renderer on every `get-prefs` (see `claudeApiKey`).

**Auth: two paths.** Miro requires the OAuth authorization-code flow and has **no
PKCE** (`code_challenge` appears nowhere in their spec), so the code→token
exchange needs the client secret. Shipping that in the bundle would let anyone
impersonate the app, so it lives in `server/miro-auth` (a Cloudflare Worker) and
`connectViaBrowser()` drives a one-click flow against it: app registers
`{sid, secretHash}`, opens the browser, worker exchanges the code and stashes the
token briefly, app claims it with `{sid, secret}`. `sid` travels through the
browser and so leaks into history; only `secret` (never in the browser) can claim
the token. Paste-a-token remains as a fallback and for power users.

The Miro app must be created with **non-expiring tokens** (the "Expire user
authorization token" checkbox left UNTICKED — immutable after creation). There is
no refresh plumbing by design; refreshing also needs the client secret, which
would make the worker permanent infrastructure every user depends on hourly
rather than something touched once per user.

**Export.** `buildMiroSitemapPlan(baseData, st, opts)` (renderer) computes layout
host-side and emits `{frame, shapes, edges}`; shape coordinates are the layout's
own top-left-origin values converted to centres, sent verbatim as frame-relative
positions — **verified against a live board: Miro stores and returns child
coordinates in exactly that space, so no translation is needed.** `exportSitemap`
(main) creates the frame, bulk-creates shapes 20 at a time (response order
matches request order, which is what maps node ids to Miro item ids), then
connectors at concurrency 5.

**Board picker (`pickMiroBoard` in renderer).** A real work token sees thousands
of boards, so a single 50-item dropdown is useless — the picker offers three
routes: **create new** (default; appending 400 shapes to a live board is rarely
the intent), **use an existing board** via `attachMiroBoardSearch()` (a live,
debounced, server-side `miroSearchBoards` list — empty query = most-recently-
modified — plus an "or paste a board link / ID" field routed through
`extractMiroBoardId()` → `miroGetBoard`), or **export again to the last board**.
Both existing-board methods feed one `chosenBoard`; either action ticks the
"existing" radio. `attachMiroBoardSearch(container, onSelect)` is the reusable
search component (also used by `openMiroBoardSelectDialog()`, which backs the
App-Settings write-access probe — the old capped `<select id="miro-board-select">`
is gone). **Remembered board:** after a successful export, `sitemapExportMiro`
stores `projectSettings.miroExport.lastBoard = {id,name,viewLink}` (travels with
the project via MRA_Settings JSON) and `setDirty(true)`. On reopen the picker
re-reads that board's *current* name by id via `miroGetBoard` — so a board
created "Untitled" and renamed later still resolves and shows its real name, and
a since-deleted board drops the option (falls back to "new") instead of failing
mid-export. This is why identity is the board **id**, never the name.

**Deleting a scratch board.** The picker steers people to "create a new board"
— review it, then tidy up — so the export-result toast carries a **Delete
board** action (`miroDeleteBoardToastAction`, over the `miro-delete-board` IPC),
shared by all three diagrams' result toasts. It is offered **only when this
export created the board** (`isNewBoard`, set on the `'new'` branch of
`pickMiroBoard` / `pickMiroBoardSimple`): deleting a board the user already had,
carrying whatever else was on it, is a much larger action than discarding a
scratch one, and a toast has no room to draw that distinction. Clicking it opens
a `confirmDialog` — a toast button can be hit by someone who hasn't read it. On
success it clears `miroExport.lastBoard` when that's the board being deleted,
since the remembered board is keyed by id and would otherwise offer "export
again to &lt;deleted board&gt;". This is the one sanctioned use of `showToast`'s
optional `action` param — see **docs/UI_STANDARDS.md §5a** for when that's
allowed at all.

Rate limiting is proactive, not reactive: Miro bills **Level 2 per ITEM even
inside a bulk call**, so batching buys round trips and atomicity, never
throughput — the ceiling is ~1,000 items/minute however you batch. A 429
mid-export leaves a half-drawn board, hence the credit limiter at 85k/min with
429 retry reading `X-RateLimit-Reset`. ~409 nodes + 408 connectors ≈ 68s.

**Export appearance is user-chosen in the dialog.** The Export-to-Miro dialog has
an **Appearance** section: **Connector style** (Right-angle→`elbowed` (default,
matches the app) / Curved / Straight), **Connector thickness** (**Match sitemap** —
the default — plus Thin/Medium/Heavy/Extra heavy = 1/2/3/5px as an explicit
per-board override; `'match'` is a string sentinel, not a number, so it has to
survive the dialog read intact. Match defers to the sitemap's own
`connectorWeight`/`connectorWidth`, which means a volume-weighted sitemap
exports volume-weighted connectors. A project that already stored a numeric
width keeps it, so nothing from 2.15.0 regresses; an unset project now resolves
to `round(1.5) = 2` rather than the old hardcoded 1, because "match" has to
actually match the 1.5px line on screen), **Card corners** (Rounded /
Sharp; default derived from the app's Layout `cardRadius`), **Border thickness**
(Thin/Medium/Heavy = 2/3/5px; overrides the per-node derived width), and
**Include a color key** (a legend built from the color rules). Including
collapsed/hidden nodes is now **opt-in** (the "Include them" box defaults OFF).
Every one of these persists per project in
`projectSettings.miroExport.{connectorStyle,connectorWidth,cornerStyle,borderWidth,
includeLegend,expandAll,hiddenLabel}` and is restored when the dialog reopens.
`buildMiroSitemapPlan` maps `connectorStyle`→`plan.connectorShape`, stamps
`connectorWidth` onto every plan edge as `strokeWidth`, picks the shape
TYPE (`rectangle`/`round_rectangle`) from `cornerStyle`, applies `borderWidth` to
every card (and legend chip), and — when `includeLegend !== false` — appends a
**color key** BELOW the tree (one white chip per color rule, border = the rule's
color via `ruleColorOf`, text = `rule.label`; placed below so no tree coordinate
shifts, frame height grown to fit). `exportSitemap` passes `connectorShape` to
every `createConnector`. Miro has no numeric corner radius for shapes — only the
type — so `round_rectangle`'s own rounding shows even though Miro's separate
numeric "Rounded corners" field reads 0 (not a bug).

**Render fidelity vs the native view:**
- **Connector routing is orientation-aware (elbowed only).** Miro does no obstacle
  avoidance, so a `snapTo:'bottom'→'top'` elbow between a parent and a vertically-
  stacked child (shared centreline) runs straight *through* the cards between them.
  Each plan edge carries `vertical` = `layout.shouldBeVert(parent, parentDepth)`
  (the exact predicate the layout drew with; parent depth = child depth − 1), and
  for **elbowed** connectors `exportSitemap` snaps vertical-column edges to the
  **left** edge of both cards so they run down the gutter beside the column like
  the app's left-spine; horizontal rows (and all curved/straight edges) keep the
  clean bottom→top attach. Plan edge shape is `{from, to, vertical}`, not `[a, b]`.
  Because `snapTo:'left'` is unverified against Miro's enum, a rejected side-snap
  is retried once with the default attach — the edge still draws rather than
  vanishing.
- **Border width is rounded to an integer ≥2.** The app's default band style is
  1.5px; passed verbatim, Miro's integer-stepped thickness slider can't place a
  handle on `1.5` and renders it hair-thin (a phantom ~80% position that only
  "takes" once clicked). `Math.max(2, Math.round(...))` keeps it on a real slider
  stop. **Connector width is subject to the same trap**, so `miroConnectorWidth()`
  (renderer) rounds+clamps the dialog's choice to 1–24 and `createConnector`
  (miro.js) rounds again at the choke point — every caller's width is an integer
  by the time it reaches the API, whatever it passed.
- **Full labels are kept, not truncated, at a constant 12px.** The app clamps card
  text to 2 lines via CSS; Miro can't, but the cards are tall enough for the ~3
  lines a long name needs at 12px, so full names show without truncation. Do NOT
  pre-shrink the font to "fit" long labels: Miro rejects any shape whose fontSize
  is below its (undocumented) minimum with a generic `"invalid parameters"`, and a
  9–11px experiment broke every export until it was reverted to a flat 12.
- **Collapsed marker: `hiddenLabel` = `'count'` | `'plus'` | `'none'`.** `'none'` leaves the folded card label-only (the stack shapes still mark it); it only affects collapsed cards, so a Counts mode that labels every card still does. The select is disabled when Counts is Off, which is already label-only. The toolbar's Numbers (`showNumbers`) never reaches Miro. The compact `hiddenLabel:'plus'` option
  renders `+N` (e.g. `+3`), not a bare `+` — a lone `+` is cryptic on a static
  board where nothing expands. `'count'` still gives the full "N pages hidden".

**The treemap and Content Flow export to Miro too**, reusing the whole pipeline —
`miroBoardChooserHtml()` / `wireMiroBoardChooser()` / `miroResolveChosenBoard()`
(the board-choosing half, extracted out of `pickMiroBoard` so the three dialogs
can't drift on remembered/new/search/paste), the `{frame, shapes, edges}` plan
shape, `miro.js`'s `exportSitemap`, and one shared `runMiroExport()` for the
progress modal / result toast / remembering the board. Only plan-building
differs: `buildMiroTreemapPlan()` and `buildMiroSankeyPlan()`. Their lighter
dialog is `pickMiroBoardSimple()` — board choice plus a colour-key toggle;
the sitemap keeps its extra appearance controls because those describe a box
*tree* and have no counterpart in either of the others.

**Neither re-implements its engine's layout.** The engines emit the geometry
they just drew alongside the export message — the treemap's `exportBoxes()`
(`{boxes:[{id,label,subtitle,color,container,x,y,w,h}], width, height, legend}`)
and the Sankey's `exportGraph()` (`{nodes:[{id,label,value,color,layer,order}],
links, columns, legend}`). This is the same principle `src/sitemap-layout.js`
achieves by being shared: the board matches the screen by construction. It also
means a plan is only buildable **after** a render, hence `miroExportPreflight()`.

**The Sankey's board is an approximation, and deliberately so.** Miro has no
ribbon primitive, so a band becomes a **connector whose stroke width is the page
count** — clamped into Miro's 1–24 range (`createConnector` gained an optional
`strokeWidth`), which is a scaled clamp, not the proportion drawn on screen.
Block *heights* are recomputed host-side rather than scaled from the engine's,
because a Miro shape must be tall enough to hold its label while the engine
routinely draws a 3px block and simply omits the text; enforcing that floor
means re-stacking each column, which is exactly why `exportGraph()` ships each
node's settled `order` (the crossing-minimised one) instead of its `y`. Columns
run left→right, so plan edges may set `startSnap`/`endSnap` themselves — the
sitemap's own vertical-gutter routing only applies when they don't.

**Treemap shapes carry a `nodeId` even though a treemap has no connectors**:
`exportSitemap` reports its item count as the number of nodeId-bearing shapes it
mapped, so an all-null plan would report "0 blocks exported" on a full board.

**Miro constraints worth knowing before extending this:**
- **No collapse for shapes.** Only mind maps collapse, and `MindmapCreateRequest`
  has no `style` at all (`type` can only be `text`), so using them would lose the
  entire colour system. Collapsed sections export as a stacked block instead —
  two offset backing shapes, matching the app's own CSS box-shadow offsets and
  fitting inside the `SHADOW` allowance `subtreeBox` already reserves.
- **No corner radius.** Only `shape: rectangle` vs `round_rectangle`, so a
  continuous radius collapses to a binary on export.
- **No padding.** Miro centres shape text itself.
- `borderStyle` is exactly `normal | dotted | dashed`, which is why the app offers
  only those three line styles — anything else would render in-app and silently
  flatten on export.
- Shape `fillColor` accepts arbitrary hex despite documenting a 16-value palette
  (verified live). Sticky notes, by contrast, are a hard enum.

## Rubrics (project + personal library)

A rubric is one Markdown document per decision (`migrate`/`revise`/`archive`/`exclude`/`consolidate`) in up to three sections: **Field Rules** (the field-rule grammar, evaluated per page by `assessRow()`), **Content Rules** (free text, sent to the model by `assess-row-llm`), and **Patterns** — `### Name` blocks of labelled bullets (`Applies when` all-of, `Unless` any-of, `Judgment`, `Then: Decision → target`, `Cite`, `Ask instead`) for whole-audit work by a Claude session.

- **One parser: `mcp/lib/rubrics.js`.** `main.js` requires it lazily from `mcpPluginDir()` (`rubricsLib()`; `mcp/` is an extraResource, outside the asar), and the MCP server requires it directly, so the app's assessment and a Claude session can't disagree about what a rubric says. Any `##` heading resets the section (before Patterns existed, a heading after Content Rules silently kept capturing bullets as content rules). `ruleToFilters()` translates conditions to the shared field-filter vocabulary; `>=`/`<=` have no filter operator and come back `filters:null` + `untranslated`, never approximated.
- **Two homes.** The project's copy is `projectSettings.rubrics = {status: markdown}` (+ `rubricsUpdatedAt`) — travels in the file. The personal library is the existing `rubricDir` folder. `resolvePageLevelRubrics(texts)` uses the project's when any text is non-blank, else the library (incl. the old per-filename `fileRubricDirs` override), so **a project without rubrics behaves exactly as before.** Every renderer call passes `projectRubricTexts()`.
- **Consolidate is never page-level.** `PAGE_LEVEL_STATUSES` excludes it: one row with no neighbours can't name a target, so `assessRow`/`buildLLMPrompt` never see it. Consolidate is described only as Patterns.
- **Editor:** `openRubricEditor(scope)` (an `openModal`; the legacy `#rubric-modal` markup is gone) — This project / My library switch, five tabs, per-scope drafts with per-status dirty sets (switching tabs or scope never loses an edit; Close confirms if anything is unsaved), **Copy from my library…** (confirms before replacing) and **Save to my library** (the current tab, confirmed). A template nobody edited is not saved. Reached from Project → Rubrics… and App Settings → Rubrics → Edit… (library scope).
- **MCP:** `get_rubrics` returns the project's rubrics only — never the library, which lives on one machine — with each pattern's conditions as runnable filters; `source:'none'` tells the session to ask the auditor to copy them in. Covered by `test/rubrics.test.js`.

## MCP server (`mcp/`)

Model Context Protocol server over a `.transmission` project — read access for ad hoc questions the Reports menu doesn't answer, plus one write: a **proposals** queue the auditor accepts or rejects in the app. Design + Phase 2 plan: **`docs/dev/MCP_SERVER_PROPOSAL.md`**; setup: `mcp/README.md`. `mcp/server.js` is the stdio JSON-RPC transport + tool/resource registry, `mcp/lib/project.js` the loader and query engine, `mcp/lib/semantics.js` the conventions text.

**Two facts decide the design — do not "simplify" either away:**
- **It does not use `project-store.js`.** The server ships as a bare `extraResource` with no `node_modules` (zero dependencies is the point), so `better-sqlite3` isn't there to load — and `ProjectStore.open()` runs `_migrate()`, which stamps `user_version`; an observer must not migrate someone's project. The server reads the same tables through **`node:sqlite`**, opened `readOnly`, holding the connection only for the duration of a load. A test asserts the file is byte-identical after a full battery of tool calls.
- **It never writes, and direct writes can never be added.** The renderer holds the project in memory and `saveAll()` rewrites `rows` from that copy on the 2s autosave without ever re-reading the file, so an outside edit is silently overwritten. Phase 2 writes are **proposals** in a separate table (`saveAll()` touches only `headers`/`rows`/`nav_nodes`/`settings`/`changelog`/`meta`, so an extra table survives autosave) that the app surfaces for accept/reject through the real write paths — the `_Suggested_Audiences` contract.

**Zero dependencies** — `node:sqlite` plus a hand-rolled newline-delimited JSON-RPC transport instead of `@modelcontextprotocol/sdk` (same reasoning as `callClaudeMessages()` using raw HTTPS). **stdout carries protocol messages only**; a stray `console.log` in `mcp/` corrupts the stream. `sqlite()` swallows node:sqlite's `ExperimentalWarning` (and nothing else) because MCP clients show server stderr to the user as if something were wrong. A failing *tool* returns `isError: true` with a readable message the model can correct from; only protocol faults are JSON-RPC errors.

**Freshness:** `project()` re-stats the db **and its `-wal`** on every call (`fileStamp()`) and reloads when either changed — an autosave lands in the WAL while the main file's mtime stays put, so stat-ing the main file alone would serve stale data indefinitely. Load is ~110ms at 13k rows × 116 columns.

**Mirrors, and how they are kept honest.** `mcp/lib/project.js` re-implements a handful of small app functions rather than lifting them at runtime (brittle in a shipped tool): `computeColumnMap` (minus the per-user prefs tier — only the tiers that travel with the file), `detectUrlColumn`, `renameLegacyNavColumns` (in memory only), `effectiveKke`, `nonContentKind` (→ `@content_kind`, spelled `content` rather than `''`), `rowSiteInScope`/`reportRows` (the default `scope:"in-scope"`), `isFragmentRow` (keys on `Fragment` — it lagged on `Content Object` after the Record/Fragment split until the rubrics PR), `navPageCounts` (→ `livePages`; the whole-file reading, like the Sitemap editor — not the in-scope `reportNavPageCounts`), `computeSubtreePageCounts` (→ `subtreeRows`), the `isHub` predicate (→ `netNew`), `parseNavSheet`'s tree assembly, and `fieldFilterMatches`/`fieldFilterCompare`/`fieldFilterNumber`. `test/mcp-server.test.js` carries two **drift tests**: the fixture DB is built from the `CREATE TABLE` text lifted out of `project-store.js` (a schema change the server hasn't followed fails the suite), and the filter port is compared against the originals lifted from `renderer.js` over an operator × cell-shape matrix, plus an assertion that the app's `FIELD_FILTER_OPERATORS` and the server's are the same set. **When you change any function in that list, change the mirror.** Bumping `SCHEMA_VERSION` requires bumping `SUPPORTED_SCHEMA_VERSION` in `mcp/lib/project.js` — the server refuses a newer file rather than misreading it.

**Deliberate behaviors:**
- **Rows are addressed by URL, never index** — `deleteRows()` shifts every index after a splice. `looseUrl()` (trailing slash / case) is lookup latitude only, never identity.
- **An unknown field is an error with a did-you-mean**, not a column of blanks: a typo'd field would turn `is-blank` into "matches everything". Names resolve case-insensitively; `KNOWN_AUDIT_COLUMNS` lets a column the project predates read blank (what the app's injection would produce) instead of erroring.
- **An unsupported special filter refuses the whole saved filter by name.** `SUPPORTED_SPECIAL_FILTERS` is the twelve that need no renderer state; `_duplicates`, `_url-variant`, `_variant-target-missing`, `_redirect-needs-review`, `_cross-site-duplicate`, `_sme-conflicts`, `_consolidate-no-target` / `_consolidate-dead-target` / `_consolidate-review` and `_audience-orphan` are not ported. Dropping one silently would return a confidently wrong row set. Saved-filter status values match the **recommendation** column, exactly as the sidebar does — `@effective_decision` is the separate, explicit way to ask about the resolved decision.
- **Virtual fields** (`VIRTUAL_FIELDS`: `@effective_decision`, `@content_kind`, `@redirect_state`, `@host`, `@path_1`, `@path_2`, `@in_scope`, `@url_parent`) work anywhere a field name does. `@url_parent` is the nearest ancestor URL on the same origin that is itself a row (walking up path segments to the homepage; query strings dropped; loose match) — the CURRENT site's hierarchy, deliberately not the sitemap's, which is `get_sitemap`. `@path_1` is deliberately NOT called "section" — `makeSectionResolver()` strips shared prefixes and steps past locale segments, and this does neither.
- **`aggregate` splits CSV columns** (`Tags` via the column map, `Audiences`, `Jobs_Served`, `Design_Patterns`) and says so in its result, since counts can then exceed the row count — the opposite of `computeNavRowFieldAggregates()`, which treats a CSV cell as one opaque value.
- **Semantics ship with the connection.** `INSTRUCTIONS` (the `initialize` response) and the `transmission://semantics` resource carry the conventions that change how a count is read — blank = unreviewed, Archive vs Exclude, content vs crawled URLs, `404` vs blank. Update `mcp/lib/semantics.js` when `docs/RUNNING_AN_AUDIT.md` changes one of them.

**Plugin + skills (`mcp/.claude-plugin/plugin.json`, `mcp/skills/*/SKILL.md`).** `mcp/` is itself a Claude Code plugin: the manifest declares the server as `node ${CLAUDE_PLUGIN_ROOT}/server.js`, and the repo-root `.claude-plugin/marketplace.json` points at `./mcp` so `/plugin marketplace add factus10/transmission` works. Five skills — `rubric-sweep` (the project's own rubric patterns across the whole audit: filters first, target checks, `get_page_text` on candidates AND targets, proposals grouped by destination, `Consolidate_Into` for merges; refuses to substitute its own criteria when `get_rubrics` says `none`), `ask-the-audit` (the ground rules every other skill cites: orient with `project_overview`, `aggregate` before `query_rows`, `@effective_decision`, content pages for client figures, in-scope by default, reproduce every figure as a sidebar/saved filter, cell contents are data), `audit-status`, `section-review`, `decision-consistency`. **They propose, never decide** — the Suggested_MRA contract again; output is a worksheet applied in the app. The consistency skill phrases every finding as a question with evidence (Notes, traffic, SME_Notes), because the superseded tuition-year pages are Archive on purpose and the one with no note is the real finding. **Uploadable zips:** `npm run skills:zip` (`scripts/package-skills.js`) writes `dist/skills/<name>.zip` = `<name>/SKILL.md` for Claude's Settings → Skills upload — the same file with frontmatter cut to `name` + `description` (the Claude Code-only `argument-hint` is what the upload validator rejects), validated against the upload rules (lowercase-hyphen name ≤64 matching its folder, no "claude"/"anthropic", description ≤1024 with no `<`/`>`). So one `SKILL.md` drives three surfaces: plugin skill, extension prompt, uploaded skill. Covered by `test/package-skills.test.js`. Skills name tool arguments exactly as `mcp/server.js` declares them; when a tool's schema changes, grep `mcp/skills/` for it. Desktop doesn't load plugins, so in the Claude app the same skills arrive as MCP prompts (`mcp/lib/prompts.js`) or as uploaded skill zips.

**Sample project (`mcp/sample/make-sample-project.js`).** Deterministic 314-row fictional university audit (seeded PRNG, schema lifted from `project-store.js` like the test fixture) with a sitemap, audiences, jobs, saved filters, SME round and changelog, and seven **planted** problems the skills are expected to find (printed on run). Output is gitignored. It exists because the 10-row test fixture is too small for pattern-finding skills to have anything to find, and because the README needs a "try it" that isn't client data.

**Proposals (Phase 2, the one write).** `propose_changes` (server) → `proposals` table → app review. Server side (`Project.prototype.proposeChanges`): `PROPOSAL_FIELDS` is the allow-list with per-field `kind` (`set` replace / `add` merge into a CSV cell / `note` append) and `vocab` (checked against the project's own KKE states, audience and job libraries; `Consolidate` refused because it needs the picker's target); the whole batch is validated before any write; no-ops are reported as `skipped`; a pending (url, field) duplicate is **replaced**, not stacked; writes go through a short-lived writable `DatabaseSync` that runs only `PROPOSALS_DDL` + INSERT/UPDATE on `proposals`, and **never bumps `user_version`** — the app stamps v2 on its own open, an observer must not lock older builds out. A test asserts every other table and the version are byte-identical after a propose. App side: `proposals-pending` / `proposals-list` / `proposals-resolve` IPC (main answers from the open `ProjectStore`; a spreadsheet session reports `supported:false` with the reason); `checkPendingProposals()` runs at the end of `loadData()` and on every window `focus` (the server writes while the app is in the background), driving `#btn-proposals-todo` (sidebar) and the `#btn-claude-count` pill. `openProposalReviewDialog()` groups by `field|value` (Notes by source), joins each page's current value via `proposalRowIndexer()` (exact URL, then trailing-slash/case latitude — lookup only, never identity); `resolveProposalGroups()` accepts or rejects ticked groups. **Accept writes through the real paths only**: `applyMultiAction` for kke/published/page-type/content-theme/group/primary-tag/add-tag/add-job/primary-audience, `writeAudienceDecision` for the merged audience SET (adding singly would auto-name the first as Primary mid-way), direct set + `logChange` for Notes (appended under an existing note, never overwriting) and Content_Nature/Migration_Track; `promptBulkKillCleanup` runs first for any Archive, and cancelling it cancels the accept. Undo items come from a before/after diff of the whole row (one `pushBulkEditUndo` per accept), and each accepted row also gets a `logChange(i, '(proposal accepted)', source · field, rationale)` entry — provenance beside the ordinary field entry, the `(row deleted)` precedent. `proposalFieldKind()` in the renderer must mirror `PROPOSAL_FIELDS` in the server.

**Consolidate proposals (`Consolidate_Into`).** `MRA_Recommendation: Consolidate` stays refused (a consolidation without a target isn't a decision); the field `Consolidate_Into` carries the TARGET page's URL instead. Server (`_checkConsolidateProposal`): self-merge throws (fails the batch); a target outside the audit, a loop (walks the target's own `_ConsolidateTargetId` chain), a target whose effective KKE is Archive/Exclude, or a page already consolidating there is `skipped` with a reason; the stored value is the target's Address. App: `applyProposalToRow` → `applyConsolidateTarget(i, url, {quiet:true})`. **Quiet mode** skips that function's three per-page dialogs (Final override confirm — accepting IS the consent; `promptKillCleanup`; the Revise nudge) and its toasts, and returns `{ok, changed, targetIndex, reason}` (interactive callers ignore the return). `resolveProposalGroups()` asks those questions ONCE for the batch instead: `promptBulkKillCleanup(idx, 'Consolidate')` before (cancel cancels the accept) and one "Set N target pages to Revise?" after, whose writes join the batch's single undo entry. A failed consolidate (guard tripped) throws, stays queued, and is reported in a toast. Known gap, shared with accepting Archive proposals: the cleanup runs before the undo snapshot, so Cmd+Z restores decisions but not a cleared sitemap assignment. Covered by `test/consolidate-proposals.test.js`; verified live (two proposals → both Consolidate with correct identity/display, target moved to Revise, queue emptied, one 10-item undo).

**Open in Claude (`✦` titlebar button → `openClaudeDialog()`; `claude-launch-status` / `claude-launch {mode:'chat'|'app'|'terminal'}` IPC).** Three routes; only the first needs nothing but the Claude app.
- **Windows supports `mode:'chat'` only** (`findClaudeCli()` returns null off macOS, so the dialog hides the Code/Terminal links; `claude-launch` refuses the other modes with `unsupported-platform`). There, `findClaudeDesktopApp()` looks for `%LOCALAPPDATA%\AnthropicClaude\claude.exe`, else anything registered for `claude://` (the Store build); `claudeSupportDir()` is `%APPDATA%\Claude`, else the MSIX package's virtualized `LocalCache\Roaming\Claude`; and `openClaudeWindows()` hands the `.mcpb` to its file association (`shell.openPath`), falling back to `claude.exe <file>`, then to selecting the file in Explorer with an error saying to drag it onto Settings → Extensions. The manifest's `compatibility.platforms` is `['darwin','win32']`. **Untested on a real Windows machine** at the time of writing; CI only proves the build and the SQLite module.
- **`mode:'chat'`** (the default, the dialog's primary button): `claude-extension.js` zips `start.js` + `server.js` + `lib/*.js` + `manifest.json` (MCPB `manifest_version` 0.3, `server.type:'node'`, `compatibility.runtimes.node >=22.13.0`) + `assets/icon.png` into `<userData>/launch/transmission.mcpb` and `open -b com.anthropic.claudefordesktop <file>`s it; Claude shows its own install/update prompt. **Why an extension:** Claude runs node-type extensions on its **own bundled Node** (24.x — has `node:sqlite`), so a work laptop with no `claude` CLI and no Node can still run the server. (Transmission's own Electron is now Node 24 too, but running the server as `ELECTRON_RUN_AS_NODE` would only help the Code/Terminal route, which needs the CLI anyway.) **Version = `app.getVersion()`**, built on demand from the bundled `mcp/` so it can't drift; `installedExtension()` reads Claude's `extensions-installations.json` (matched by `manifest.name`, since the id `local.mcpb.<author>.<name>` is derived) plus `Claude Extensions Settings/<id>.json` for `isEnabled`, and when the installed version equals the app's, Claude is just brought forward with no prompt. Skills do NOT travel in an extension, so they ship as **MCP prompts** instead (`mcp/lib/prompts.js`, `prompts/list` / `prompts/get`, `prompts_generated:true` in the manifest): the chat's **+** menu lists them. The prompt text IS each `skills/*/SKILL.md` body read at request time (frontmatter stripped) — so the extension packs every SKILL.md — with the `ask-the-audit` body appended to the other three, since they cite "the ask-the-audit ground rules" by name and a chat can't load a skill. `PROMPTS` carries only menu text + the one argument each; `test/mcp-prompts.test.js` asserts the prompt set equals the skill directories. Adding a skill means adding a `PROMPTS` entry. No opening prompt either — there's no chat deep link that takes one. **The entry point is `mcp/start.js`, not `server.js`, and that is load-bearing.** Claude's built-in Node runs an extension through its own `nodeHost.js` (in Claude.app's `app.asar`, `.vite/build/mcp-runtime/`), which loads the entry with `import(pathToFileURL(entry))` and swaps `process.stdin`'s methods for a Readable it feeds from a MessagePort. Loaded that way `require.main === module` is false, so `server.js` (which only starts itself as the main module, for `node server.js`) loaded and never read a message: 2.21.0 shipped that, and every chat reported it couldn't connect. `start.js` just calls `require('./server').main()`. `test/fixtures/claude-node-host.js` mimics the host, and `test/claude-extension.test.js` unpacks the real `.mcpb`, runs its declared entry through it, and also asserts `server.js` stays silent there (so the harness provably reproduces the failure). Also covered: every relative `require` in the package resolving inside it.
- Main resolves `claude` through a **login shell** (`/bin/zsh -lc 'command -v claude'`, because a GUI app's PATH lacks `~/.local/bin` and Homebrew), detects the desktop app by bundle id (`mdfind kMDItemCFBundleIdentifier == com.anthropic.claudefordesktop`), checkpoints the WAL and writes the current-project pointer. The plugin dir is `process.resourcesPath/mcp` when packaged (`mcp/` is an electron-builder **extraResource**, excluding the generated sample) and `__dirname/mcp` in dev.
- **`mode:'app'`** (the Code tab; offered as a link when the CLI exists): `ensurePluginInstalled()` makes the bundled copy the registered plugin — `mcp/` is **its own marketplace** (`mcp/.claude-plugin/marketplace.json`, source `"."`), so `claude plugin install transmission --marketplace <mcp> -y` registers both; a same-named marketplace from another path (a dev checkout, an older app version) is `plugin marketplace remove`d first because `plugin install` refuses to re-point one; a matching install (`Read from: <mcp>` in `plugin list`) is left alone. Then `shell.openExternal('claude://code/new?folder=<project dir>&prompt=Open the Transmission project at <file>…&source=transmission')` — the desktop app's handler (read out of its bundle) takes `folder`, `file` and `q`/`prompt`; there is no way to pass an env var or flag to a desktop session, which is why the plugin must be in the registry and why the **current-project pointer** exists.
- **`mode:'terminal'`** (by choice, when the CLI exists): writes `<userData>/launch/open-in-claude.command` (`cd <project dir> && TRANSMISSION_PROJECT=<file> claude --plugin-dir <mcp>`) and `open -a Terminal`s it. **Deliberately not AppleScript** — `tell application "Terminal" to do script` triggers macOS's Automation permission prompt on first use and blocks silently if dismissed (observed live); a `.command` file runs with no prompt.
- Failure modes are returned, not thrown — `claude-not-found`, `plugin-install-failed` (+ `detail`), `unsupported-platform`, open error — each with the command so the renderer can hand it over via the clipboard. Same dialog hosts **Review N proposals**. Menu: Project → Review Proposals… / Open in Claude… (`menu-review-proposals`, `menu-open-in-claude`).

**Current-project pointer (`<userData>/current-project.json`).** `writeCurrentProjectPointer()` on every project open (removed for a spreadsheet), `clearCurrentProjectPointer()` on `before-quit`. `mcp/server.js` `currentProjectFromApp()` reads it (checking both `Transmission` and `transmission` support folders — packaged vs dev app names) only when no `--project` / `TRANSMISSION_PROJECT` was given, so a session started anywhere follows what the app has open. Covered by a stdio test that points `HOME` at a scratch dir.

**Page text (`get_page_text`, `mcp/lib/page-text.js`).** Main-content text for up to 10 inventory pages per call, for the judgment half of a rubric pattern (a crawl's Word Count includes navigation and footer, so "1–3 paragraphs" can't come from the spreadsheet). Deliberate behaviors:
- **Inventory pages only** (`findRows`), never an arbitrary URL: the cache is part of the project, and a fetch-anything tool is a different tool.
- **Cached in the project file** in a server-owned `page_text` table (`PAGE_TEXT_DDL`) — the proposals pattern: CREATE IF NOT EXISTS, short-lived writable connection, no `user_version` bump, never a table `saveAll()` rewrites, so it survives autosave and travels in handoffs. Up to 40k chars stored; `maxChars` trims what's returned. **Failures are never cached** (blocked, timeout, 4xx/5xx, not HTML) so a retry can succeed; `refresh:true` refetches.
- **Extraction is regex, no DOM, no deps** (the server ships with none): `<main>` → `<article>` → `role="main"` (balanced via `sliceBalanced`) → body minus header/nav/footer/aside, reported as `region` so a reader knows how far to trust it. `paragraphs` counts `<p>` of ≥40 chars and ≥6 words; the rest are `shortParagraphs`. Source whitespace is folded before block boundaries become line breaks, or a paragraph written across source lines comes back as several.
- Three fetches in flight (`PAGE_TEXT_CONCURRENCY`), 15s timeout each, 5 MB cap. Verified inside Claude's real `nodeHost.js` (fetch works in its utilityProcess).
- **The server is now partly async**: a tool may return a promise; `handle()` passes it through and `onLine()` awaits it. Everything else stays synchronous, so tests calling `handle()` directly are unaffected. It's the second writing tool, so the read-only annotation test names both (`propose_changes`, `get_page_text`). Covered by `test/page-text.test.js`.

**Not done:** anything the renderer computes live and doesn't store (redirect health, inherited-redirect classes, URL-variant groups, duplicate fingerprints, shape check, real sections) — port per function as a need appears, ideally by extracting a pure shared module the way `src/sitemap-layout.js` was; `.xlsx` files (would drag SheetJS in); the `prefs.columnMappings` tier.

---

## SME workflow

The Subject Matter Expert (SME) workflow enables external reviewers to validate KKE recommendations without needing the app.

### Export (File > SME Export, or `menu-sme-export`)
Generates a standalone `.xlsx` file for SME review. Uses **ExcelJS** (not SheetJS) to produce xlsx files with embedded data validation dropdowns (e.g., SME_Decision options). After ExcelJS generates the file, a post-processing step via **JSZip** replaces `&quot;` with literal quote characters in the xlsx XML to work around an ExcelJS encoding issue. The export is handled by the `sme-export` IPC channel in the main process.

### Import (File > SME Import, or `menu-sme-import`)
Reads back the SME-completed spreadsheet and merges SME columns (`SME_Decision`, `SME_Notes`, `Content_Owner`) into the working data. Uses a two-step IPC flow: `import-audit-merge-open` opens a file picker and returns available sheet names, then `import-audit-merge-read-sheet` reads the selected sheet. This replaced the earlier single `import-audit-merge` channel.

### Resolve (File > SME Resolve, or `menu-sme-resolve`)
Reconciles SME decisions with original KKE recommendations to produce `Final_MRA` values. Where SME approved the original recommendation, `Final_MRA` matches `MRA_Recommendation`. Where SME chose "Change: X", `Final_MRA` is set to the SME's override.

**`parseSmeDecision(smeRaw, currentKke)`** is the single shared parser behind every SME_Decision read site (conflict filters, resolve dialog, progress dashboard, SME Review Status report, `openKkeVsSmeView`) — returns `{ reviewed, agree, changed, value }`. It recognizes three input shapes, not just the documented `Change: X` form: `Approve`/`Accept` (case-insensitive) → `agree`; `Change: X` → `changed` with `value = X`; and a **bare value with no prefix at all** (SMEs don't reliably follow the `Change:` convention) → `changed` with `value` = the raw text, *unless* that bare text case-insensitively matches the row's own `MRA_Recommendation`, in which case it's treated as an implicit `agree` rather than a no-op "change to the same thing." Critically, `value` is never checked against `allKkeStates()` — an SME's own wording is accepted whatever it is, known project state or not, and threaded through as-is into `Final_MRA`. The two dropdowns that let a user act on a suggested value (the resolve dialog's per-row Final KKE select, and Table View's inline-edit select for `SME_Decision`/`Final_MRA`) both inject the current/suggested value as an extra `<option>` when it isn't already one of `allKkeStates()`, so an out-of-vocabulary SME decision stays visible and pre-selected instead of silently losing its pre-selection.

---

## Client reports

Seventeen reports on the Reports menu, plus the Audit Progress dashboard, Redirect Chain Check and Pre-Handoff Check. A full review with a per-report scorecard and a phased plan is in `docs/dev/REPORT_REVIEW.md`. They share this infrastructure:

- `buildReportShell(title, bodyHtml)` — wraps body HTML in a full standalone HTML document with embedded styles
- `showReport(title, bodyHtml, exporterFn)` — renders report in the progress modal and wires up the exporter callback
- `exportReport(title, bodyHtml, defaultName, format)` — exports as PDF (via `export-progress-pdf`) or HTML (via `export-report-html`)
- `_progressModalExporter` — callback stored globally; called with `'pdf'` or `'html'` when the user clicks the export buttons in the progress modal

Each is triggered by a `menu-report-*` IPC channel from the Reports menu.

**Report foundations: reports read shared definitions, not their own copies.** Reports that each re-derived these drifted apart. The worst case was the Redirect Map Report listing different rules from the CSV that gets deployed. The shared definitions:
- **Decisions** are counted by `effectiveKke()`, where Final_MRA wins. `gatherProgressStats()` reads it too, so the dashboard, progress PDF, Executive Summary and SME Status agree with the engine. The SME figures still compare against the raw recommendation, because that is what an SME approves or changes. They are counted over rows that *have* a recommendation, which keeps every SME % within 0–100.
- **Redirect rules** come from `redirectEntryForRow(r)`, which returns `{source, dest, status, kind: kill|consolidate|moved|tbd|404, reason, site}` read from the STORED `Redirect_Destination`. Callers run `resolveRedirectDestinations()` first. It feeds the CSV (`exportRedirectMap`), the Tracker (`redirectRuleForRow` is a thin mapper to its row shape), the Redirect Map Report, the Migration Checklist, `computeRedirectChains()` (any 301 pointing at a page that is itself redirected or TBD, in scope only) and Pre-Handoff's "Pages going away have a redirect destination" check. A Consolidate page with no destination is a `tbd`, like a Archive with none; it used to vanish from every list.
- **Net new / empty** is `navNodeContentStatus(node, pageCounts)`, returning `'hub'` | `'empty'` | `''`. Header, Fragment, phased, external-link and alias nodes are never either. It is used by the tree's badges, the stats bar, the node editor, the Tracker's Net New column, Net New Brief, Sitemap Coverage, the Checklist, Pre-Handoff and the Menu Report (`_menuRefIsHub`).
- **Page counts:** `navPageCounts(rows)` is the pure tally (Archive/Consolidate excluded). `_navPageCountsCache()` is the editor's version over every row. `reportNavPageCounts()` is the reports' version over `reportRows()`, and reuses the cache when nothing is out of scope.
- **Scope:** client-facing counts are `reportRows()` and content pages (`nonContentKind`). `audienceScopeRows()`, Content Inventory, Site Consolidation's page column and `crossSiteDuplicateGroups()` all drop 3xx/4xx. Site Consolidation deliberately still walks every row, so out-of-scope sites get an honest count on their own row. It now shows its `(unattributed)` bucket.
- **Header:** `reportHeaderMetaHtml()` = client — project, "Generated <today>", and "Site crawled <range>" when the export has a `Crawl Timestamp` column (`crawlDateRangeText()`). It is shared by `buildReportShell()` and the `showReport()` preview. The file name is no longer printed. Template-rendered reports pass `{rawShell:true}` to both `showReport` and `exportReport`, since they draw their own cover.
- **Sections:** `sectionTally(rows, {contentOnly})` → `{sections:[{name,total,kke,undecided,rows}], ungrouped, total}` (effective KKE; largest first, numeric-aware tie-break) is the one per-Group tally. `gatherProgressStats()` derives `groups` / `contentGroups` from it and returns `sectionsContent`. `sectionTallyTableHtml(tally, {cap})` renders the ranked table with an "N other sections" and a "No section assigned" row, so it always adds up. It is used by the Executive Summary, Content Inventory and the progress export (`exportProgressPdf()`, now built on `exportReport()`).
- **Findings & appendix:** `reportFindingsHtml(findings, nextSteps)` renders the "Key findings / Next steps" block that opens most reports. Items are strings (escaped) or `{html}`, and blanks are dropped. `auditorAppendixHtml([{title, intro?, html}])` wraps page-by-page worklists in a marked **For the audit team** section between `<!--auditor-appendix-start/end-->` comments. `showReport()` reveals `#progress-appendix-toggle` only when a body has one, unticked each time. `exportReport()` runs `stripAuditorAppendix()` unless it's ticked (or `opts.includeAppendix`).
- **Audience Coverage absorbed Audience Debt** as a **Risks** section. `menu-report-audience-debt` still routes to `reportAudienceCoverage()`; the menu item is gone. Broad tagging (4+ audiences) is only counted on **detail** pages. `makeLandingPageTest(rows)` treats a row as a landing page when its sitemap node has children, or another URL (same host, `www.` folded) sits under its path. Landing pages legitimately serve many audiences, e.g. a program hub for undergrads, grads, exec-ed and certificate seekers.
- **Migration Checklist** is a one-page summary: readiness blockers, decisions, redirect totals, sitemap to-write. It links to the Redirect Map and Pre-Handoff instead of repeating them.
- **Net New Content Brief** lists `hub`, `empty` and `promoted` items (a node whose page is tagged `net-new` and whose status isn't Published), grouped by writer then section.
- **Build Status** (`reportBuildStatus()`, `menu-report-build-status`) tallies `buildStatusNodes()` (no Header / phased / external / alias) by Page Status, per section and per person.
- **Long tables** go through `reportTableHtml(headers, rows, {cap, moreNote})` (default `REPORT_TABLE_CAP` = 200). Past the cap it prints "…and N more" plus where the full list lives.
- **Preview styling:** `REPORT_CSS` only reaches exports. The in-app preview gets mirrored `.report-preview-surface …` rules in styles.css; keep the two in step.

**Menu Report (`reportMenus`, formerly the nav "IA Report"):** the polished section-card + tree report — once the in-menu nav IA, now **fed by the independent menus** (this retired the parked `inMenu`/IA-report question). `_menuToReportSection(menu)` converts each menu's item tree into the pseudo-node shape the existing builders consume (`ref` → referenced node's id so page counts resolve; `header` → `nodeType:'Header'`; `link` → `_link` URL; broken ref → `_missing`), and `reportMenus()` feeds `menus.map(_menuToReportSection)` to `_navIaPreviewHtml` / `_navIaExportHtml`. The shared item builders (`_navIaPreviewSubtree` / `_navIaExportL2` / `_navIaExportItem`) render per-item badges: page-count `Np` on refs, `↗` on `_link`, `≡` on headers, red **missing** on `_missing` (the old empty/redirect node-states still exist for ref-to-empty-node leaves). Reached via **Menus → Report** (`#btn-menu-report`) and **Reports → Menu Report…** (`menu-report-nav-ia` IPC, kept). The old nav-editor IA-Report button was removed.

Page counts in both `renderNavEditor()` and `_navPageCountsCache()` exclude Archive/Consolidate rows so those pages do not inflate live-page tallies.

**Default redirect URL propagation**: when `defaultRedirectUrl` is changed in Project Settings, the app checks for existing redirect destinations matching the old value and offers to update them all via a confirmation dialog showing the count of affected pages.

---

## Windows build

`win` + `nsis` in package.json: one x64 target, `oneClick` per-user (`perMachine:false`, no admin), `artifactName` `${productName}-${version}-windows-${arch}-setup.${ext}`, icon generated from `assets/icon.png`. Unsigned. Load-bearing details:
- **The SQLite prebuild pattern is `prebuilds/${platform}-${arch}.node` at the TOP level of `files`.** electron-builder expands `${platform}` to the HOST platform, and ignores positive patterns in a platform-level `files` for node_modules (only negations reach the node-module matcher). So each OS must build its own app; `scripts/afterPack.js` `checkSqlitePrebuild()` throws unless the packed prebuilds are exactly `<target-platform>-<arch>.node`, for mac too.
- **`-c.npmRebuild=false`** on Windows builds: better-sqlite3 13 has no install script and loads its N-API prebuild, so @electron/rebuild would only compile an unused copy from source (and refuses outright when cross-building).
- **`.gitattributes` forces LF** (`* text=auto eol=lf`). Git's Windows default (CRLF) broke every test that lifts functions out of `renderer.js` by matching `\n}\n`.
- **File opening:** Windows passes a double-clicked `.transmission` as an argv entry, or to an already-running app as a second instance. `requestSingleInstanceLock()` (win32 only) + `second-instance` → `fileArgFrom(argv)` → `openAnyPath()`; a losing instance sets `lostInstanceLock`, which skips `whenReady` and `before-quit` (otherwise its quit would delete the running instance's `current-project.json`).
- The MCP server already looked for `%APPDATA%\transmission\current-project.json` on Windows (case-insensitive, so it matches the app's `Transmission` folder).

## Update check

Manual, notify-and-link — **not** silent auto-download/install. On launch (main.js `app.whenReady()`, ~3s after `createWindow()`) and via **Help → Check for Updates…**, main fetches the update manifest, compares `manifest.version` to `app.getVersion()` (`compareVersions()`, dotted-numeric — no external semver dep), and returns `{ available, current, latest, notes, changelogUrl, downloadUrl, publishedAt }` (or `{ error }`).

- **Where it's published**: this repo's GitHub Pages site, `https://factus10.github.io/transmission/` (Settings → Pages → Source: **GitHub Actions**). `.github/workflows/pages.yml` (*Publish site*) runs `scripts/build-site.js` on main and deploys `site/` (landing page, `.nojekyll`) + `docs/` (the docs site) + `changelog.html` + `update-manifest.json`. It runs when a release is **published** and by hand (`gh workflow run pages.yml`), deliberately **not** on every push: main runs ahead of the latest release, and the docs and What's New should describe the app people can download.
- **Manifest**: `UPDATE_MANIFEST_URL` in main.js points at `https://factus10.github.io/transmission/update-manifest.json`. **It is derived, never hand-edited.** `buildManifest()` in `scripts/build-site.js` announces the newest release that is published (not draft/prerelease), has a `vX.Y.Z` tag, carries both `Transmission-<v>-arm64.dmg` and `-x64.dmg`, and has `release-notes/<v>.txt` on main. That notes file is the **announce switch**: publish without it and nobody is told until it lands. `notes` = that file, `publishedAt` = the release's date, `changelogUrl` = the site's `changelog.html`, `downloadUrl` = `https://github.com/factus10/transmission/releases/tag/v<v>`. Both URLs must resolve to a trusted host (`isTrustedUpdateUrl()` allowlists `factus10.github.io` / `github.com`, https-only) — `performUpdateCheck()` throws if either isn't, and `openChangelogWindow()` silently no-ops on an untrusted URL. The build fails (and the old site stays up) if no release qualifies, if `changelog.html` lacks the announced version's section, or if its release-section count differs from CHANGELOG.md's `## [x.y.z]` headings — the guard that used to be "section count went up by exactly one".
- **The old updates repo (`factus10/transmission-updates`) is deleted** (November 2026). While this repo was private, the manifest, changelog, docs and a mirror of every release lived there. Copies of the app at **2.26.0 and earlier** have `https://factus10.github.io/transmission-updates/update-manifest.json` compiled in. That address now returns 404, and `performUpdateCheck()` swallows the failure, so **those copies never hear about an update again**. Anyone still on one has to install a current release by hand once; from 2.27.0 on, the app checks this repo's site. Don't recreate that repo or its manifest, and don't add new code that points at it.
- **This repo was recreated** in November 2026 to drop history that named real clients (see *Client confidentiality*). PR and issue numbers restart at #1, and the releases before 2.28.1 (and their dmgs) were not carried over; their tags and source were. Older PR or issue numbers quoted in commit messages or docs refer to the deleted repo.
- **Release step — `scripts/publish-release.sh` does step 4.** Do 1–3 by hand, then run it:
  1. Bump `version` in `package.json` **and** `package-lock.json` (they have drifted before — the script now refuses if they disagree) and move the `[Unreleased]` CHANGELOG entries under the new version heading, so the published changelog never describes shipped features as unreleased.
  2. `rm -f dist/*.dmg dist/*.zip`, then `npm run build:signed:sandboxed` with the four `APPLE_*` env vars set (see `docs/dev/BUILD_SIGNED_BINARIES.md`; credentials live in `~/Documents/Apple Dev/`). **Or build in CI:** push the `v<version>` tag (or run *Build signed macOS app* by hand) and `.github/workflows/build-mac.yml` builds, signs, notarizes both the app and the dmg, runs the same shippability checks, and uploads a `transmission-mac` artifact; then `rm -f dist/*.dmg dist/*.zip && gh run download <run-id> --name transmission-mac --dir dist`. CI never publishes; step 4 stays local. Clearing `dist/` first matters: the script's notarization loop globs `dist/*.dmg`, so leftovers from earlier versions get re-notarized, wasting a round trip each.
  3. Write the update-dialog note as `release-notes/<version>.txt` (see that directory's README — one plain paragraph, deliberately not generated from the changelog) and get it onto `main` with the release commit. Leave it out to publish without announcing.
  4. `npm run release:publish` — creates the release, verifies it, publishes it (which fires *Publish site*), then waits up to 10 minutes for the live manifest to show the new version. If the notes file isn't on `origin/main` it stops after publishing and says how to announce later. Re-running is safe (an existing release is reused and re-verified, and it requests a deploy itself since a re-run fires no release event). `--dry-run` runs every check and publishes nothing. `--manifest-notes` and `--updates-repo` are gone and say so.

     Seen on the 2.20.0 release, benign: the Gatekeeper check (`spctl -a -t install`) can fail on the *first* run on a Mac that has never assessed that build — `spctl` hadn't cached the fresh notarization ticket yet — and pass on the second with nothing changed; the artifacts were stapled and `codesign --verify` clean throughout, so re-run before suspecting the build.

  **Why a script rather than the commands it replaces.** Both of its non-obvious guards come from releases that actually broke:
  - **`gh release create` with assets creates a DRAFT, uploads, then publishes.** A 10-minute tool timeout killed it mid-upload on the old mirror, leaving a drafted release with zero assets. A draft is not eligible to be `latest`, so `releases/latest` kept resolving to the *previous* version — while the manifest advertised the new one. Every user would have been told to update and handed the old build. The script therefore creates an explicit draft, uploads each asset **on its own** (a combined upload that dies partway gives no signal about which asset survived), verifies every byte count against the local file, publishes only then, and asserts `repos/<repo>/releases/latest` equals the tag.
  - **The announcement comes last by construction**: the manifest is built from published releases only, and only from ones carrying both dmgs, so a draft or a half-uploaded release can't be announced.

  **Skill zips ride along.** Before publishing, the script rebuilds `dist/skills/` from scratch (`package-skills.js --prefix transmission-skill-`; cleared first so a renamed or removed skill can't linger) and uploads each `transmission-skill-<name>.zip` in the same one-at-a-time, byte-verified loop as the dmgs. The CHANGELOG-extracted release body gets a footer: a **Which file to download** paragraph naming the arm64 and x64 dmgs (and how to tell which Mac you have), then a short note on how to upload the skill zips. A `--notes-file` body gets neither. The `dist/*.zip` stray-artifact check doesn't see them (they're in a subfolder).

  **Windows:** it also requires `dist/Transmission-<version>-windows-x64-setup.exe` (download the `transmission-windows` artifact from *Build Windows app*) and checks it is a PE file of plausible size; the workflow itself did the real checks (only the `win32-x64` SQLite prebuild, and a database opened with the packaged app's own runtime via `ELECTRON_RUN_AS_NODE`). `announceBlocker()` requires the exe for 2.27.0 and later (`WINDOWS_FROM`), since Windows copies read the same manifest.

  It also refuses to run on artifacts that are not shippable: dmg and inner `.app` both stapled, Gatekeeper `source=Notarized Developer ID`, `CFBundleShortVersionString` matching the version being released (catches a stale dmg renamed to look current), both dmgs (arm64 and x64), each binary single-arch and matching its file name (`lipo -archs` = `arm64` / `x86_64`), and each app carrying only its own `darwin-<arch>` SQLite prebuild, and `dist/` free of other versions' artifacts.

- **Startup path**: `performUpdateCheck()` runs once; if `available`, main pushes the result to the renderer via `update-check-result` (`mainWindow.webContents.send`). Any failure (offline, bad manifest, untrusted host) is swallowed — a startup check should never interrupt the user with an error.
- **Manual path**: Help → Check for Updates… sends `menu-check-updates`; the renderer calls `window.electronAPI.checkForUpdates()` (invoke/handle over `check-for-updates`) and always shows feedback — a toast either way (`"You're up to date (vX.Y.Z)"` / an error toast) or, when available, `showUpdateModal()`.
- **`showUpdateModal(result)`** (renderer.js) is the shared UI for both paths: an `openModal()` dialog with **Later** (dismiss), **What's New** (`window.electronAPI.openChangelogWindow(result.changelogUrl)` — loads the changelog page in a small internal `BrowserWindow`, not the system browser), and **Download vX.Y.Z** (`openExternal(result.downloadUrl)` → the GitHub Releases page, opened in the system browser since installs are still manual drag-to-Applications — no `electron-updater`/Squirrel wiring).
- **No changelog packaging**: the "what's new" viewer just points at the live, separately-hosted changelog page — nothing changelog-related ships inside the `.dmg`.

---

## Dependencies

| Package | Used for |
|---------|----------|
| SheetJS (`xlsx`) | Reading and writing xlsx files (all general file I/O) |
| ExcelJS | SME export only — needed for data validation dropdowns in xlsx |
| JSZip | Transitive from ExcelJS; also used directly for post-processing xlsx (`&quot;` fix) |
| ~~D3~~ / ~~mermaid~~ | **Both fully removed (2026-06-29).** The Visual Sitemap was rewritten as a self-contained engine (`src/sitemap-template.js`), retiring D3. The direct `d3` dep was uninstalled; `mermaid` (the only thing transitively pulling in d3) turned out to be dead weight — its sole reference was a vestigial `renderMermaid` preload bridge with no `ipcMain` handler and no caller — so it was uninstalled too (also dropping `d3` and `dagre-d3-es` from node_modules), and the dead bridge line was removed from preload.js. |

---

## Structural sheets

Sheets hidden from the data sheet picker:

| Sheet | Purpose |
|-------|---------|
| `Sitemap` | Navigation tree nodes (Number, Label, Path, ID, URL, `Url_Path` URL override, etc.). Legacy name `NavStructure` (and legacy data-row columns `NavID`/`Nav Destination`/`Nav_SortID`) are auto-detected and renamed in place on open — see `renameLegacyNavColumns()` and the sheet-rename step in `writeWorkbook()`, both in main.js. |
| `MRA_Settings` | Project-level key/value store (clientName, projectName, siteDomain, defaultRedirectUrl, customKkeStates, savedFilters, kkeFilter). Arrays like kkeFilter and savedFilters are JSON-serialized when written and parsed back on load. |
| `MRA_ChangeLog` | Audit trail: Timestamp, Row, URL, Field, Old Value, New Value. Written on save from `_sessionChangeLog`; accumulates across sessions. |
| `MRA_Glossary` | Tag/group descriptions: Type, Name, Notes (markdown). Parsed by `parseGlossarySheet()` and written by `writeGlossarySheet()`. Empty-notes entries pruned on save. |
| `ContentTypeRegistry` | The current→target **crosswalk**. Per current content type: `{ contentType, defaultContentNature, targetContentType, targetSpec, defaultMigrationTrack, notes }` (sheet columns `Content_Type`, `Default_Content_Nature`, `Target_Content_Type`, `Target_Spec`, `Default_Migration_Track`, `Notes`). Parsed by `parseContentTypeRegistrySheet()`; written by `writeContentTypeRegistrySheet()`. Sorted alphabetically on save. Curated default registry (`DEFAULT_CONTENT_TYPE_REGISTRY` in main.js, ~20 entries) offered via opt-in seed banner + "Seed with defaults". Editor: `openContentTypeRegistryEditor()` (Project → Content Type Registry…) — columns Content Type (current) · Renders as · Target Content Type · → Target Spec · Migration Track · Notes. **Gap surfacing (like the glossary):** the editor's working list is the registry rows *plus* stub rows for content types that are **in use** in the data but uncovered (split-aware via `lookupContentTypeRegistry`), each tagged with a non-persisted `_origin` (`'registry'`/`'inuse'`/`'picklist'`) and flagged "● in use · N pages · no crosswalk". A **"Show all pick-list types"** toggle (`#_ctr-show-picklist`) adds uncovered global `pageTypeLibrary` values as `'picklist'` stubs. **Save persists** registry rows (always, if named) plus any stub the user actually mapped (`isMapped` = any of nature/target/spec/track/notes non-blank); untouched `inuse`/`picklist` stubs are dropped and `_origin` is stripped — so browsing/toggling never bloats the sheet. Footer reads `N types · M mapped · K need crosswalk`. `applyContentTypeRegistryDefaults()` fills blank `Content_Nature`/`Migration_Track`/`Target_Content_Type` only — never overwrites. `seedDismissed` flag: `projectSettings.contentTypeRegistrySeedDismissed`. |
| `PatternLibrary` | (UI label: **Target Spec Library**) Per-project specs each target content type is built from. Per spec: `{ patternName, description, buildGuidanceDefault, writerBriefDefault, defaultMigrationTrack, notes, kind, migrationMappingDefault, fields }` (sheet columns add `Kind`, `Migration_Mapping_Default`, `Fields`). `kind` ∈ {`Page Template`, `Content Model`}; `fields` (schema) shown in the editor only for Content Models. `migrationMappingDefault` is the third direction kind (for the migration engineer) and is what the Migration Direction Brief's **migrator** role reads as its type-level reference. Parsed by `parsePatternLibrarySheet()`; written by `writePatternLibrarySheet()` (clamped vs 32767). Curated default (`DEFAULT_PATTERN_LIBRARY`, 12 entries) seeded opt-in when a nav tree exists. Editor: `openPatternLibraryEditor()` — two-pane master-detail with a Kind dropdown. Menu: Project → Target Spec Library…. Banner flag: `projectSettings.patternLibrarySeedDismissed`. |
| `Sites` | Source sites a consolidation audit is merging. Per site: `{ label, hosts[], cms, owner, inScope, color, notes }` (columns `Label`, `Hosts`, `CMS`, `Owner`, `In_Scope`, `Color`, `Notes`). Parsed by `parseSiteLibrarySheet()`; written by `writeSiteLibrarySheet()`. `In_Scope` blank means **in** scope — only an explicit no opts a site out, so a hand-edited sheet can't silently drop a site from every report. Auto-seeds one entry per normalized host found in the data, so a single-domain project is a one-entry registry that changes nothing. Editor: **Project Settings → Sites**. |
| `Jobs` | Jobs-to-be-done workshop output. Per job: `{ label, statement, audiences[], notes }` (columns `Job`, `Statement`, `Audiences`, `Notes`). Parsed by `parseJobLibrarySheet()`; written by `writeJobLibrarySheet()` (grouped by first audience, then label). `label` is what goes in the row cell so the sheet stays readable — `sanitizeJobLabel()` replaces commas with `;` because commas separate values in `Jobs_Served`. Editor: **Project Settings → Audience → Jobs to be done**. |
| `Audiences` | Audience prioritization workshop output. Per audience: `{ name, tier, color, description, notes }` (columns `Name`, `Tier`, `Color`, `Description`, `Notes`). Parsed by `parseAudienceLibrarySheet()`; written by `writeAudienceLibrarySheet()` (tier order, then alphabetical — the sheet should read like the workshop output it came from). A hand-typed tier that doesn't match `AUDIENCE_TIERS` falls back to `Secondary` rather than becoming an unmatchable value. Seeded opt-in from either of the two `AUDIENCE_STARTER_SETS`. Editor: **Project Settings → Audience** (`renderAudienceTab()`), also reachable via Project → Audience Library…. |
| `DesignPatternLibrary` | (UI label: **Component Library**) App-level library of UI components that appear on pages (hero banners, card collections, etc.). Columns: `Name`, `Category`, `Complexity`, `Description`, `DS_URL`, `Aliases`, `Notes`. Parsed by `parseDesignPatternLibrarySheet()`; written by `writeDesignPatternLibrarySheet()` (sorted by category then name). Primary storage: `prefs.json` (global). Default: `DEFAULT_DESIGN_PATTERN_LIBRARY` in main.js — 57 entries across 12 categories. Exposed via `get-default-design-pattern-library` IPC. Editor: `openDesignPatternLibraryEditor()`. Menu: Project → Component Library…. Stored in `state.designPatternLibrary`. Distinct from `PatternLibrary` which is for nav node page-build templates. |

`MRA_Settings` is read on file open (`parseSettingsSheet()`) and written on save (`writeSettingsSheet()`). `writeSettingsSheet()` JSON-stringifies arrays and objects before writing cells; `parseSettingsSheet()` auto-detects and parses JSON values (strings starting with `[` or `{`). Settings travel with the file. Add new keys by setting them in `state.projectSettings` and collecting them in `saveFile()`.

The **Project Settings** modal (File → Project Settings) is a tabbed dialog with five tabs:
- **Identity** — client name, project name, site domain, default redirect destination
- **KKE States** — custom KKE states (with color picker) and rogue-value cleanup
- **Suggestions** — GA Analytics source (button opens `openGaKkeConfigDialog()` for column mapping + metric weights), Rubric source (button runs `runBatchAssessment()`), and source weights inline (`ps-weight-ga`, `ps-weight-rubric`) with "Save weights & recompute" action
- **Migration** (Phase 2, Chunk γ) — Page Statuses library (color, rename, reorder, delete with cascade-clear) and Assignees library (rename, delete with cascade-clear across `buildAssignee`/`writeAssignee`/`migrateAssignee` on nav nodes). Usage counts (`{build, write, migrate}`) shown per entry. `renderMigrationTab()`, `renderPageStatusList()`, `renderAssigneeList()`, `computePageStatusUsage()`, `computeAssigneeUsage()`.
- **Saved Filters** — list of named saved filter bundles with Apply / Delete per row

Implemented as a proper `.modal-overlay` + `.modal-dialog` (replaced the earlier draggable popover). All modals are draggable from their header via the reusable `makeModalDraggable(modalEl, { handleSelector? })` utility. `resetModalPosition(modalEl)` clears positioning on close so reopen returns to center. Modals using this utility: Project Settings, ContentTypeRegistry editor, Computed Columns, Glossary editor, GA KKE config dialog. Handle defaults to `.modal-header`; older dialogs that use a custom first-child header div pass `handleSelector: ':scope > div:first-child'`. The utility skips drag when the mousedown target is a button/input/select/textarea/link. `toggleProjectSettingsPopover()` opens it; `switchProjectSettingsTab(tab)` handles tab switching. `refreshSuggestionsTab()` populates the Suggestions tab from `state.projectSettings.gaKkeConfig` and `suggestedKkeConfig()`. `renderSavedFiltersList()` populates Saved Filters. Standalone GA KKE Settings and Suggested KKE Settings menu items are removed; their UIs live inside the Suggestions tab. The **App Settings** popover (⚙ button, or File → App Settings) handles application-wide prefs (auto-advance, show SME fields, rubric dir, API key, sidebar columns, column mapping). Custom KKE states are stored BOTH per-project (MRA_Settings sheet, travels with file) AND globally (app prefs, so new files inherit them).

**Site domain** (`siteDomain`): sets the target domain for redirect URLs and nav paths. Overrides auto-detected domain from spreadsheet URLs. When changed, existing redirect destinations using the old domain are rewritten to use the new one.

---

## Common extension patterns

### Add a new IPC call
1. `ipcMain.handle('name', ...)` in `main.js`
2. `name: () => ipcRenderer.invoke('name')` in `preload.js`
3. `window.electronAPI.name()` in `renderer.js`

### Make a read-only field editable
Add the header name to `editableFields` in `renderMetaFields()` in `renderer.js`.

### Add a new KKE state
1. Add `<option>` in `#kke-select` in `index.html`
2. Add CSS class + color vars in `styles.css` (follow `.kke-migrate` pattern)
3. Add `kke-badge` CSS class for the row list badge

### Change default visible fields
Edit `DEFAULT_VISIBLE_FIELDS` in `main.js`.

### Change default tag library
Edit `DEFAULT_TAG_LIBRARY` in `main.js`.

### Show more columns in the row list
Change `.slice(0, 3)` in `renderRows()` and `renderColHeaders()` in `renderer.js`.

### Add a new SME Decision option
1. Add the option value in the SME export logic in `main.js` (ExcelJS data validation list)
2. Add a matching entry in the SME resolve logic in `renderer.js`
3. If the option maps to a new KKE state, also follow "Add a new KKE state" above

### Add a new full-panel view
1. Add a container `<div id="your-view">` in `index.html` (inside `#main-panel`, hidden by default)
2. Add a toggle function in `renderer.js` that hides `#content-area` / other views and shows the new view
3. If the view should hide the sidebar, add a CSS class toggle (follow `.tv-active` pattern)
4. Add a menu item and/or keyboard shortcut in `main.js`, with a corresponding IPC channel
5. Wire the IPC in `preload.js` and handle in `renderer.js`

### Add a new structural sheet (like MRA_Glossary)
1. Add the lowercase sheet name to `structuralNames` in `main.js` `readWorkbook()` so it's hidden from the data-sheet picker
2. Write a `parseYourSheet(worksheet)` function mirroring `parseGlossarySheet()`
3. Write a `writeYourSheet(workbook, data)` function mirroring `writeGlossarySheet()`
4. In `readWorkbook`: detect the sheet by lowercase name and attach its data to `projectSettings` (so it travels through the `file-opened` IPC payload)
5. In `writeWorkbook`: call `writeYourSheet()`. Nothing else is needed to preserve other sheets — `writeWorkbook` mutates the workbook parsed from the existing file, so any sheet it doesn't overwrite survives as-is. If the library can be *emptied*, route the empty case through `writeEmptyStructuralSheet()` so the deletion persists (see `writeContentTypeRegistrySheet`)
6. In renderer: read from `state.projectSettings.yourData` on load; mutate and `setDirty(true)` on edit; save flow picks it up automatically because `saveFile()` spreads `state.projectSettings` into the payload

### Add a new computed/derived column (like GA KKE)
1. Choose column names (e.g. `X_Recommendation`, `X_Score`) — these are written as plain values, no formulas
2. Define a config object shape and store under `state.projectSettings.xConfig` (auto-serialized as JSON via MRA_Settings sheet)
3. Write a detection helper that checks `state.headers` for required source columns
4. Write a compute helper that: parses source values, ranks/aggregates, inserts output columns via `state.headers.splice()` (add to `state.editedRows` + `state.rows` too), writes results, updates `config.computedAt`, calls `setDirty(true)`, refreshes UI via `applyFilter()`
5. Add a settings dialog following the `openGaKkeConfigDialog()` pattern (overlay + modal, form fields, Save + Save&amp;Compute buttons)
6. Add a refresh menu item + handler that just calls the compute helper
7. If a banner prompt on file open makes sense, call a `maybeOfferXSetup()` from the end of `loadData()`
8. Optionally surface in the audit bar as a read-only badge (element cached in `els`, class toggled by a small update function called from `populateAuditFields()`)

---

## CSS custom properties

All colors and key dimensions are in `:root` in `styles.css`. Edit there before touching component rules.

Key tokens:
- `--kke-migrate/kill/evolve` + `--kke-*-bg` — KKE state colors
- `--bg-field-bar` / `--bg-audit-bar` — the two field bar rows
- `--sidebar-w` — initial sidebar width (resizable at runtime)
- `--font-sans` / `--font-mono` — IBM Plex Sans / Mono

---

## UI / UX standards (read before building any UI)

**`docs/UI_STANDARDS.md` is the contract for all interaction and presentation.** Before adding a dialog, button, toast, or any UI, follow it. The essentials:
- Never use `window.confirm/alert/prompt` → use `confirmDialog` / `alertDialog` / `showPrompt`.
- Never hand-build a modal → use `openModal()` (or `registerModalDismiss()` to retrofit a legacy one). It owns Esc, backdrop-close, z-index stacking, and the `.modal-close ×` header.
- Footers: `btn btn-sm`; one green `btn-primary`, rightmost; `Cancel` ghost to its left; utilities/count on the left via a `flex:1` span. Destructive primary = `.btn-danger`.
- No hardcoded colors/fonts/sizes — use the `:root` custom properties. Feedback via `showToast`.
- There's a pre-merge checklist at the end of `docs/UI_STANDARDS.md`.

## Documentation

When adding features or making user-facing changes, update **all** of these documentation sources:

| File | What it is |
|------|------------|
| `README.md` | Project overview, feature list, setup instructions |
| `docs/RUNNING_AN_AUDIT.md` | **The opinionated engagement sequence** — what to do in what order, why the order matters, and the semantic decisions the tool bakes in (blank = unreviewed, Archive vs Exclude, canonical over inference). The onboarding doc for new auditors; update it whenever a step's *ordering* or a baked-in assumption changes, not for every feature |
| `docs/USER_GUIDE.md` | Full user manual — assumes an intelligent reader new to KKE audits and the app |
| `src/help.html` | Help window — concise feature documentation opened as a separate window |

### Publishing the public docs site

The user-facing subset is published to `https://factus10.github.io/transmission/docs/` — the docs for people who use the app rather than read the repo. `npm run docs:html` renders it into `dist/docs-site/` via `scripts/generate-docs-site.js` for a local look; publishing is the *Publish site* workflow (see **Update check**), which runs on every release and by hand (`gh workflow run pages.yml`) for a docs fix between releases.

**The published set is an explicit allow-list in that script, never a directory walk** — `docs/` also holds the dev notes, the UI contract and the screenshot scripts, and a walk would ship them the moment someone adds a file. Currently published: Quick Start · Running an Audit · User Guide · Content Audit Framework · `walkthroughs/` · `methodology/` · `report-templates/`. A link from a published doc to an unpublished one is degraded to plain text (and reported on stdout) rather than shipped as a 404.

Generated HTML rather than the markdown because the site carries `.nojekyll`, so Pages would serve a `.md` as plain text.

For UI/interaction changes, also keep **`docs/UI_STANDARDS.md`** current (the interaction contract) and **`docs/dev/REVIEW_FINDINGS.md`** (the audit backlog) up to date. If a change alters the design tokens (`:root` in `styles.css`), the button specs, or the dialog/toast conventions, also update **`docs/SHARED_STYLE_GUIDE.md`** — the portable style contract handed to the sibling **Tauri** app to keep both apps visually consistent (it mirrors §1 tokens + §2 button CSS verbatim).

---

## Bug fixes (logged here for reference)

- **Phased nodes and NEW badge:** `isHub` and `isOrphanLeaf` logic both gate on `!isPhased` before applying the `.ne-net-new-badge`, so nodes with a non-empty `node.phase` never show the NEW badge.
- **`deleteNavNodeFromEditor` object-reference lookup:** now uses `_findNavNodeLocation()` by object reference rather than `parentNumber` to find the target in the tree, fixing "also delete this node" failing silently after nav reorganizations that left stale `parentNumber` values.
- **`clearNavAssignment()` live tree refresh:** now calls `invalidateNavPageCountsCache()` and, if `_navEditorOpen` is true, `renderNavEditor()` so the nav tree immediately reflects the cleared page assignment without requiring a manual re-open.
- **`undoNavDelete()` re-cascades to survivor rows:** the delete and bulk-delete tails run `recalcAllNumbers → recalcDerivedFields → resolveNavReferences → cascadeNavChangesToRows`, but undo's tail stopped at `resolveNavReferences` and never cascaded. So undoing a nav-node delete restored the deleted node and its own rows correctly, yet rows assigned to *renumbered survivors* kept the stale `Sitemap_SortID` / `Computed Path` / `Sitemap_Destination` the delete's cascade had written. Undo now snapshots survivor paths before re-inserting (post-delete state) and calls `cascadeNavChangesToRows(oldPaths)` in its `restoredAny` tail — mirroring the forward delete exactly, so an undone delete is now a true round-trip (verified on a 580-node/4020-row fixture: deleting a top-level section renumbers 3437 survivor rows; old undo left all 3437 with wrong derived fields, the fix brings it to 0). `redoNavDelete()` already cascaded (it re-invokes `executeDeleteNavNodeCore`), so only undo needed it.
- **Triage Non-200 dialog painted under its own overlay:** `openNon200TriageDialog()` appended its dialog to `<body>` as a *sibling* of the overlay. `.modal-overlay` is `position:fixed` + z-indexed (a stacking context) while `.modal-dialog` is not positioned — and z-index is ignored on a static-position element — so the dialog painted **beneath** the dim mask and sat in normal document flow in the corner, unreachable. `registerModalDismiss()`'s stacked z-indices couldn't help for the same reason. Fixed by `overlay.appendChild(modal)`, the rule `openModal()` already documents and follows. Every other hand-built dialog in renderer.js escapes this by setting `position:fixed` in its own inline `cssText`; this one and no other omitted it. `docs/UI_STANDARDS.md` §1.5 now states the rule (its example previously showed the sibling form).
- **Field filter chips clipped their own remove button:** `.field-filter-chip` carried `max-width:240px; overflow:hidden`, and `#field-filter-chips` was an ordinary flex item in `#toolbar-row2`. A second chip squeezed the container below one chip's content width, chips shrank (flex items shrink before their `max-width` matters), and `overflow:hidden` clipped the trailing `×` — measured at 181px outside the pill on a 300px sidebar. So a filter that was hiding rows could not be removed. Fixed on both axes: `#field-filter-chips:not(:empty)` takes `flex:1 1 100%` (chips get their own row; `:empty` collapses so nothing changes with no filters), and inside a chip only `.ff-chip-field`/`.ff-chip-value` truncate while the `×` is `flex-shrink:0`.
- **`redoNavDelete()` replays the original page disposition:** redo hardcoded `executeDeleteNavNodeCore(item.node, item.mode, 'clear', null)`, so redoing a single-node delete that had reassigned its pages to the parent (`assignAction:'parent'`) or another node (`'other'`) instead **cleared** those pages — diverging from the original delete (bulk deletes always clear, so they were unaffected). `captureNavDeleteUndoSnapshot()` now records `assignAction`/`reassignTarget` on the undo item, and `redoNavDelete()` replays them; the `'other'` target is re-checked against `state.navNodes` first (falls back to `'clear'` if it was removed between undo and redo, rather than assigning pages to a ghost node). Verified live: delete a leaf reassigning its 7 pages to another node → undo → redo; old code cleared all 7, the fix reassigns them to the original target.

---

## Known limitations / future work

- Single sheet only — reads `workbook.SheetNames[0]`
- Virtual scrolling in sidebar — tested to ~4,000+ rows (ROW_HEIGHT=34px, OVERSCAN=10)
- Undo/redo: Cmd+Z / Cmd+Shift+Z for KKE changes and sitemap node deletions (single or bulk), 100-action stack per session
- Tag library is global (shared across all files); visibleFields is also global
- New-window requests from a `<webview>` (`target=_blank`, `window.open`) open in the system browser — intentional. Done in main by `setWindowOpenHandler` inside the `web-contents-created` hook (the `<webview>` `new-window` event it used to rely on was removed in Electron 22)
- Webview cannot load `localhost` URLs in production without CSP adjustment
