# Thoughts Mapper

![Version](https://img.shields.io/badge/version-0.23.0-4c7fb8)
![Status](https://img.shields.io/badge/status-MVP-2f8f83)
![Storage](https://img.shields.io/badge/storage-local--first-206b62)
![Stack](https://img.shields.io/badge/stack-TypeScript%20%2B%20Vite-d49436)
![Build](https://img.shields.io/badge/build-vite-8067b3)

**Version:** `0.23.0`

**A calm, visual second brain for people who want connections without complexity.**

Thoughts Mapper is a private, local-first thinking inbox that helps you place ideas deliberately, review loose thoughts, and trace connections between notes.

## Link existing thoughts

Select a card and press **L** on the map, or use the chain button on the map or in the writing workspace. Search the current project by title, tag or note text. Pick several results across searches. Choose **Above** for parents, **Beside** for related thoughts or **Below** for children. Existing cards keep their places on the map.

Use the arrow keys and **Enter** to toggle results. **Ctrl/⌘ + Enter** links the selection. **Escape** cancels. One map undo removes the whole batch. Existing links keep their names and direction. Use **Manage** to edit them.

## 🚀 Quick Start

Install dependencies and start the Vite dev server:

```sh
npm install
npm run dev
```

Then open the local URL printed by Vite. Your data is saved in this browser using IndexedDB, with a localStorage fallback.

## 🧭 First 5 Minutes

1. Start with the sample Japan trip. Use the top-left library button to switch projects or create one. Pin the library to keep it open on desktop.
2. Double-click empty space or choose **New thought**. Enter a title and press Enter. You can write the note later.
3. Click a card and press **Tab** to add a child. On a phone, tap the card and use a directional **+**. The large **+** starts a related thought.
4. Choose **Write** to open the full editor. Use **Open** under the map or tap a selected card again on mobile to edit alongside the map.
5. Click **1**, **2**, **3** or **All** to set the number of visible levels from the selected thought. Use **More → Map shortcuts** for keyboard help.

## Workspaces

- **Think** keeps the map in front. Create a thought with just a title and add its note later. **Outline** and **Walk** remain available in the toolbar or under **More** on narrower maps.
- **Write** opens the selected thought in full screen. Edit the title directly and press Enter to continue into the body. Open **Notes** with Ctrl/Cmd+K to find another thought across projects, capture a new one in Inbox, or link a new note to this one. **Done** returns to the previous view.
- **Investigate** pins the selected thought. Follow other cards or use search. The path bar shows a shortest route through map links, including named relationships. Arrows preserve parent-to-child direction and ↔ marks related thoughts. Select a step to revisit it. **Compare** opens a read-only reference above the current editor. **Pin here** replaces the starting point.

**Try another path.** In Investigate, select a destination and choose **Paths**. Skip a connection to preview the shortest remaining route. Skip more links, restore individual connections or reset all skips. Choose **Show on map** to highlight the result. The number next to Paths counts skipped links. Escape cancels the preview. Skips apply only to this pair of thoughts and clear when you change destination, repin, leave the investigation or restore a saved view. They never delete links or change your saved views.

**Read and export path notes.** In **Investigate → Paths**, choose **Notes** to read every thought from the pin to the destination, including any detour you are previewing. Return to **Connections** to change the route or show it on the map. **Copy Markdown** and **Download .md** include the current path’s titles, relationships and full note bodies. Review the notes before sharing. These exports are for reading and do not replace a JSON backup.

**Find in path.** In the path reader, type a phrase or press **Ctrl/Cmd+F** to focus search. Use the arrows or **Enter** and **Shift+Enter** to move through matches. **Escape** clears the search and restores your reading position. Try a different route to run the same search on its notes. Copy and download always include the full previewed path.

For example, start at *API timeout*, choose **Investigate**, then follow *Database* to *Slow query*. Compare the symptoms with the query notes while the route stays highlighted. In a connected map the path can reveal intermediate cards temporarily. **Think** clears the pin. Switching projects or reloading also clears it.

### Saved views

To pick up an investigation later, pin a starting thought, follow a few connections and open the branches you need. Choose the **Saved views** bookmark on the left (under **More** on smaller screens), name the view and press **Save**. You can also save an ordinary Think map.

- Press **V** with the map focused to open your views. Choose one to restore the selected thought, depth, open and closed branches, zoom, pan and investigation pin. **Back** returns to where you were. You can also search for a view by name in the command palette with Ctrl/Cmd+P.
- Views use the latest notes, connections and card positions. For example, if you add evidence to *Slow query*, reopening a saved *Checkout timeout* investigation shows that evidence. The route is recalculated from the current links.
- Choose **Edit** to rename a view, replace it with your current map or remove it. A view whose card was deleted stays in the list so you can replace it. Removing a view leaves all thoughts and links intact.
- Each project has its own views. Full JSON backups and project snapshots include them. To recover an older version of the notes themselves, use **Data → Backups & recovery**.

## First Map Guide

**Follow a path.** Click to select without refocusing. Double-click a card or choose **More → Focus on selection** to explore from there. Use **Back** and **Forward** to retrace your steps with the pan and zoom you left on each thought.

**Capture first.** Independent thoughts created on the canvas stay on the map. Use the Inbox button beside **New note** in the library for loose thoughts that should stay off the canvas.

**On a phone or tablet.** Pinch to zoom around the point between your fingers. Drag empty space to pan. Tap the selected card to open its note, then tap the top handle or swipe up on it to expand the panel. Swipe down on the handle to shrink it, then again to return to the map.

### Canvas shortcuts

Click a thought to focus the map. Text fields and the note editor keep their own typing controls.

| Key | Action |
| --- | --- |
| Arrow keys | Select the next visible card in that direction |
| V | Save or reopen a map view |
| B | Expand or collapse the selected branch in the connected map |
| + / − / 0 | Zoom in, zoom out or fit the map |
| Tab / Shift+Tab | Add a child / parent |
| Enter | Add a sibling under the first parent, or a related thought when there is no parent |
| F2 | Rename the selected card |
| Space / E | Preview / edit its note in the panel |
| W / I | Write in full screen / investigate connections |
| Esc | Cancel a title or return from editing |
| Ctrl/Cmd+K or / | Find or switch notes |
| Ctrl/Cmd+F | Search in the library |
| Alt+Left / Alt+Right | Go back / forward outside text fields |
| Ctrl/Cmd+Shift+K | Quick capture to Inbox |
| Ctrl/Cmd+N | Create an independent thought where the browser allows it |
| Ctrl/Cmd+Enter | Open the full linked note form |
| ? | Show map shortcuts |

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

**Inbox thoughts** are unplaced ideas saved through quick capture or the Inbox option. They stay out of the main graph until you place them.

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

New projects start at **2** levels in Calm mode. Existing projects keep their previous view. Connected maps to **All**, and Direct remains available through **More → Follow direct links**. The selected note and its direct connections stand out. Solid lines show hierarchy and dashed lines show related thoughts.

- **Add a finding.** Create a linked note to place a card near the current one. Existing cards stay put. The view pans just enough to show the new card.
- **Arrange the map.** Drag a card to empty space to move it. Drag it onto another card to connect them. Choose **More → Auto-arrange** to restore automatic placement for the visible group. Undo restores the previous layout. Saved positions travel with JSON backups and Markdown exports.
- **Navigate.** Use **Fit map** for an overview or **Center thought** to center the selection at the current zoom. Drag either panel divider or focus it and press the arrow keys to resize it.
- **Explore a branch.** Click a numbered badge to reveal its hidden neighbors. Use **−** to collapse it. A shared thought stays visible through another open branch. **↗** keeps a shared path open even if you close the other one.
- **Change scope.** Each project remembers the focus, depth and branch choices. Selecting a depth starts a fresh view around the current card. **All** reveals the entire connected group. Turn off Calm mode in Settings to see separate groups together.

Use **Settings** to adjust the following options.

- Line thickness
- Straight or curved connections
- Floating or touching line endpoints
- Light/dark color schemes
- Choose Paper, Sage, Midnight or High Contrast in **Settings → Colour scheme**. Paper is the default for new maps. Existing projects keep their saved palette, including Iris and the animated backgrounds.
- Type names, colors, order, deletion, and default type

## 📝 Notes

Click in the note or choose **Format** to reveal the writing tools. The note panel and focus mode share one CodeMirror editor. Expand a note with the corner icon above its title. Your selection and undo history travel with you. Changes save locally as Markdown.

- Use **Aa** to set a serif, sans serif or monospace font, adjust the text size from 16 to 26 px, or set the full editor’s reading width. These choices stay in this browser and apply across projects.
- Hover over a thought link or press and hold it on a touch screen to preview a note. With the cursor in a link, press Alt+Enter to preview it. Press Escape to dismiss the preview.
- Use **Back** and **Forward** in either view to retrace your steps. The editor remembers your selection and reading position for up to 100 notes in the current session.
- The formatting bar highlights styles at the cursor. Select text and use **Bold** or **Italic** (Ctrl/Cmd+B or Ctrl/Cmd+I). The toolbar also creates headings, bullet lists and checklists.
- Press Enter to continue a list. Click a checkbox to toggle it.
- Type `[[` and choose a thought with the arrow keys and Enter. Click the formatted mention to visit it. Choose **Create linked note** to start a new note without leaving the editor. Selecting a suggestion connects the notes on the map. Manually typed mentions create automatic backlinks and appear in Links for optional map connections.
- Use the **•••** menu for numbered lists, quotes, strikethrough, web links, images, tables, code, undo and redo.
- Click a table to edit its Markdown. Remote images load only when you choose **Load image**.
- Use **Markdown source** (`</>`) to show every marker or edit a link destination. Switch back to resume live formatting.

## Finding and connecting notes

Press **Ctrl/Cmd+K** anywhere or **/** on the map. The finder starts with recently visited notes so you can press **Enter** to return to your previous thought. Use the arrow keys to choose a result. On narrow phones, open **More → Search notes**.

- **Enter** visits the thought in the current workspace. From the map, **Shift+Enter** opens Write. Choose **Read** on a body match to jump straight to the highlighted passage. The highlight clears when you move the cursor or edit.
- Choose **Connected** to look only at immediate neighbors of the selected thought, including parent, child and related links. You can also narrow results to this project, favorites, recent notes or Inbox.
- Search ignores case and Latin accents. Quotation marks keep a phrase together. If a single unquoted word of at least four letters has no matches, the finder suggests titles within one edit.
- Combine filters with ordinary words. Try `project:"Field notes" "slow query"`, `title:Kyoto tag:travel` or `type:idea is:empty`. Other filters include `is:favorite`, `is:inbox` and `is:linked`.
- Press **Ctrl/Cmd+F** outside the editor to search in the library. Clear the search to browse the current project. **Jump to thought** in the command palette also searches note bodies across projects.
- Click the star above a title to add a favorite. Favorites travel with the project. Recent shows up to 50 visits in this browser. The arrows beside the star navigate this session, including across projects.
- Hover over a card to reveal its plus handles. Drag one card onto another to connect them. Drag from a plus handle to choose the relationship by direction. Click a plus to enter a linked title directly. Choose **Add text or change connection** for the full form. On a phone, tap the large **+**. On a keyboard, press Ctrl/Cmd+Enter outside text fields. When the title matches an existing note in the project, Enter links and opens it. Choose **Create a separate note** for an intentional duplicate. Adding draft text also creates a separate note so both versions survive.
- Open Settings to choose a colour scheme.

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
- `src/saved-views.ts` and `src/view-picker.ts` — saved map navigation and view management
- `src/graph-queries.ts` — read-only relationship traversal and inbox/graph queries
- `src/graph-layout.ts` and `src/graph-render.ts` — graph geometry and SVG rendering
- `src/app-data.ts` — persisted-data validation, defaults, and migration-safe cleanup
- `src/interoperability.ts` — Markdown, OPML, and JSON Canvas conversion
- `tests/` — unit tests for data, graph, rendering, Markdown, and import/export behavior
- `package.json`, `tsconfig.json`, `vite.config.ts` — TypeScript and Vite tooling

### Working on the code

- Keep `main.ts` focused on coordinating state changes and UI workflows. Put reusable, read-only calculations in a small module with unit tests.
- Treat hierarchical links as `parent -> child`. Related links are undirected even though storage still uses `from` and `to`.
- Inbox membership is derived from the absence of links and explicit canvas placement. Only independent cards created on the map have a standalone flag.
- Add or rename required controls in `index.html`, `AppElements` in `src/types.ts`, and the selector registry in `src/ui-elements.ts` together.
- Run `npm run typecheck`, `npm test`, and `npm run build` before merging.

## 🧩 Good Next Features

- File and URL attachments
- Optional sync backend
- AI-assisted search and summarization
- More import/export formats
