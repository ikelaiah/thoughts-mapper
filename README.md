# Thoughts Mapper

![Version](https://img.shields.io/badge/version-0.10.0-4c7fb8)
![Status](https://img.shields.io/badge/status-MVP-2f8f83)
![Storage](https://img.shields.io/badge/storage-local--first-206b62)
![Stack](https://img.shields.io/badge/stack-TypeScript%20%2B%20Vite-d49436)
![Build](https://img.shields.io/badge/build-vite-8067b3)

**Version:** `0.10.0`

**A calm, visual second brain for people who want connections without complexity.**

Thoughts Mapper is a private, local-first thinking inbox that helps you place ideas deliberately, review loose thoughts, and trace connections between notes.

## 🚀 Quick Start

Install dependencies and start the Vite dev server:

```sh
npm install
npm run dev
```

Then open the local URL printed by Vite. Your data is saved in this browser using IndexedDB, with a localStorage fallback.

## 🧭 First 5 Minutes

1. Explore the sample Japan trip in **My first map**, or choose **Manage projects** beside the project selector to create a new project.
2. Choose **New note**, type a title and press Enter to write. The new note links to the selected one by default. Choose **Inbox** to keep it separate, or use Ctrl/Cmd+K for quick capture.
3. Click a title to rename it. Press Enter to move into the note. Click the tags to edit them, or use the **Notes** menu for Details, Links and Sources.
4. Choose **Manage** next to Linked notes and use **Connect to...** to search for another thought, then choose whether it sits above, below, or beside the selected thought.
5. Select a map card to highlight its connections. When the editor is closed, select the same card again or choose **Open** to read the note.

The map keeps connected notes in place while you follow a path. Parent notes sit above their children, with related notes beside them.

## First Map Guide

**Capture first.** Use the quick capture field for loose thoughts. If a thought is not connected yet, it waits in the inbox until you place it.

**Follow a path.** Select a note to highlight its immediate links. The rest of the connected group stays visible. Use **Back** and **Forward** to retrace your steps with the pan and zoom you left on each note. The arrows stay available on the map when the editor is closed.

**Connect by position.** In the right panel, use **Connect to...** and search by title. Choose:

- **Place above** when the other thought frames or contains this one.
- **Add below** when the other thought follows from this one.
- **Connect beside** when the thoughts are associated without a clear up/down direction.

**Write notes where they belong.** Write directly in the note. Use Markdown for structure and `[[Thought title]]` mentions to surface possible connections.

**Keep your data portable.** Use the **Data** menu for JSON backup, JSON import, and notes export.

## 🧠 Core Ideas

**Thoughts** are the main items in your map. Each thought has a title, type, tags, notes, and visual position.

**Connections** show how thoughts sit together. A connection can place one thought above another, below another, or beside another.

**Types** are lightweight thought categories. The default type is **Thought** with a blue dot. You can create, rename, recolor, reorder, delete, and choose the default type in **Settings → Types**.

**Inbox thoughts** are captured ideas that are not connected yet. They stay out of the main graph until you place them.

## ✨ What You Can Do

- Create and edit visual thought nodes
- Connect thoughts above, below, or beside each other
- Reconnect or remove links without rearranging the connected map
- Drag cards into open space and save the layout with the project
- Right-click a thought to create a connected thought
- Right-click a connection to name, reverse, remove, or reconnect it
- Search titles, notes, tags, and types
- Filter by tag
- Use `[[mentions]]` inside notes to discover mention suggestions
- Write Markdown notes, including checklists
- Use undo and redo for map edits
- Pan, zoom, fit, center, and reset the graph view
- Collapse the left library when you want more space
- Present a guided full-screen walk through your map
- Switch between multiple projects
- Start from focused templates for project tracking, meetings, personal CRM, learning, software architecture, and helpdesk knowledge bases

## Walk and Presentation Order

Walk and Presentation use the same traversal order:

1. If you start with a placed thought selected, that thought becomes the starting point.
2. The app walks through that thought's children depth-first.
3. Children at the same level are sorted alphabetically by title.
4. After the starting subtree, the walk continues through the map's root thoughts.
5. Root thoughts are also sorted alphabetically by title.
6. Any remaining placed thoughts that were not reached are appended alphabetically.
7. Inbox thoughts are only used when there are no placed graph thoughts.

In short:

`selected start, then its children recursively, then map roots recursively, then leftovers`

Related or beside links do not define the main traversal order. They appear as context controls in Walk mode.

Custom presentation sequences are not currently supported. A future presentation-order list could allow thoughts to be pinned and reordered manually for a talk.

## 🎨 Calm Visual Controls

Calm mode starts in **Connected** view. Follow a troubleshooting path through any number of links. The selected note and its direct connections stand out. Solid lines show hierarchy and dashed lines show related thoughts.

- **Add a finding.** Create a linked note to place a card near the current one. Existing cards stay put. The view pans just enough to show the new card.
- **Arrange the map.** Drag a card to empty space to move it. Drag it onto another card to connect them. Choose **More → Auto-arrange** to restore automatic placement for the visible group. Undo restores the previous layout. Saved positions travel with JSON backups and Markdown exports.
- **Navigate.** Use **Fit map** for an overview or **Center thought** to center the selection at the current zoom. Drag either panel divider or focus it and press the arrow keys to resize it.
- **Focus on one step.** Click **Connected** beside the zoom controls to switch to **Direct**. This view automatically arranges immediate neighbors. Switch back to **Connected** to return to your saved layout. Turn off Calm mode in Settings to see separate groups together.

Use **Settings** to adjust the following options.

- Line thickness
- Straight or curved connections
- Floating or touching line endpoints
- Light/dark color schemes
- Background presets
- Type names, colors, order, deletion, and default type

## 📝 Notes

Click in the note or choose **Format** to reveal the writing tools. The note panel and focus mode share one CodeMirror editor. Expand a note with the corner icon above its title. Your selection and undo history travel with you. Changes save locally as Markdown.

- Select text and use **Bold** or **Italic** (Ctrl/Cmd+B or Ctrl/Cmd+I). The toolbar also creates headings, bullet lists and checklists.
- Press Enter to continue a list. Click a checkbox to toggle it.
- Type `[[` and choose a thought with the arrow keys and Enter. Click the formatted mention to visit it. Choose **Create linked note** to start a new note without leaving the editor. Selecting a suggestion connects the notes on the map. Manually typed mentions create automatic backlinks and appear in Links for optional map connections.
- Use the **•••** menu for numbered lists, quotes, strikethrough, web links, images, tables, code, undo and redo.
- Click a table to edit its Markdown. Remote images load only when you choose **Load image**.
- Use **Markdown source** (`</>`) to show every marker or edit a link destination. Switch back to resume live formatting.

## Finding and connecting notes

- Search across projects by title, text, type, tag or project name. Press Ctrl/Cmd+F outside the editor, then use the arrow keys and Enter. Empty search returns to the active project.
- Click the star above a title to add a favorite. Favorites travel with the project. Recent shows up to 50 visits in this browser. The arrows beside the star navigate this session, including across projects.
- Hover over a card to reveal its plus handles. Drag one card onto another to connect them. Drag from a plus handle to choose the relationship by direction. Click a plus to start a linked note. On a phone, tap the large **+**. On a keyboard, press Ctrl/Cmd+Enter outside text fields. When the title matches an existing note in the project, Enter links and opens it. Choose **Create a separate note** for an intentional duplicate. Adding draft text also creates a separate note so both versions survive.
- Open Settings for the violet light theme, dark theme, high contrast and other palettes.

## 💾 Data Menu

Use the **Data** menu in the left panel:

- **Backup JSON** exports all projects and settings.
- **Import JSON** restores a full backup or replaces the current map with a single exported map.
- **Export notes** creates a Markdown document of your thoughts, notes, tags, and connections.

- **Markdown folder** exports separate notes with YAML front matter. **Markdown bundle** combines them into one reimportable file. Use **Import Markdown files** or **Import Markdown folder** to create a new project. Import reads simple title and tag fields, wiki mentions and relative Markdown links. Keep the generated metadata for named connections, sources, types and favorites.
- **Backups & recovery** holds manual project snapshots and up to five automatic copies of all projects. The first edit in a five-minute window preserves the preceding state. Deleting a note, replacing data or restoring a backup also saves a copy.

Production builds cache the app after the first successful load on HTTPS or localhost. Once cached, reopen the same address offline. Clearing site data removes notes and local recovery copies. Keep regular JSON downloads somewhere safe. Remote images need a network connection.

## 🔒 Privacy

Thoughts Mapper runs locally in your browser. There is no sync backend, account system, or remote storage in this implementation.

## 🛠 Project Structure

- `index.html` — app markup and controls
- `styles.css` — visual design, layout, themes, and animations
- `src/main.ts` — application orchestration, state changes, and feature workflows
- `src/note-editor.ts` and `src/note-format.ts` — live Markdown editing and formatting commands
- `src/ui-elements.ts` — the typed selector registry shared by UI features
- `src/ui-events.ts` — event binding separated from feature behavior
- `src/graph-queries.ts` — read-only relationship traversal and inbox/graph queries
- `src/graph-layout.ts` and `src/graph-render.ts` — graph geometry and SVG rendering
- `src/app-data.ts` — persisted-data validation, defaults, and migration-safe cleanup
- `src/interoperability.ts` — Markdown, OPML, and JSON Canvas conversion
- `tests/` — unit tests for data, graph, rendering, Markdown, and import/export behavior
- `package.json`, `tsconfig.json`, `vite.config.ts` — TypeScript and Vite tooling

### Working on the code

- Keep `main.ts` focused on coordinating state changes and UI workflows. Put reusable, read-only calculations in a small module with unit tests.
- Treat hierarchical links as `parent -> child`. Related links are undirected even though storage still uses `from` and `to`.
- Inbox membership is derived from having no links; do not add a second persisted inbox flag.
- Add or rename required controls in `index.html`, `AppElements` in `src/types.ts`, and the selector registry in `src/ui-elements.ts` together.
- Run `npm run typecheck`, `npm test`, and `npm run build` before merging.

## 🧩 Good Next Features

- File and URL attachments
- Optional sync backend
- AI-assisted search and summarization
- More import/export formats
