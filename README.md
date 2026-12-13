# VM Smart Notes

An offline-first, bilingual (Hindi Devanagari + English) rich-text notebook PWA built with React, TypeScript, TipTap/ProseMirror, IndexedDB, and Google Drive (`drive.appdata`) sync.

## Features
- **Local-first IndexedDB storage**: Works completely offline.
- **Notebooks, Categories & Tags**: Hierarchical organization + cross-cutting tags.
- **TipTap Rich Text Editor**: Bold, italic, underline, strikethrough, headings (H1–H3), bullets, numbered lists (nested), dividers (solid/dashed/dotted/thick), text/highlight colours, font families, selection font size, links, undo/redo, slash (`/`) menu, Markdown shortcuts.
- **Code Blocks**: Visually distinct box, 16+ languages + auto-detect, syntax highlighting, line numbers toggle, word wrap toggle, Copy button (copies exact code without line numbers), paste-code detection prompt.
- **Checklists & Tasks View**: Nested checklists with due dates and aggregated Tasks screen (Overdue, Today, Upcoming, No date, Completed).
- **Question / Options Blocks**: Single-choice (radio) & Multiple-choice (checkboxes), Self-check mode with explanation & feedback, Poll mode, optional "Other".
- **Collapsible Sections**: Both Heading-collapse (H1–H3) and Toggle blocks (nestable), persisted per note, auto-expanded on search match, hidden-block count badge, Collapse all / Expand all, Make collapsible / Unwrap.
- **Tables, Images & Attachments**: Responsive horizontal scroll, image compression (up to 1600px), attachments stored in IndexedDB & synced to Drive.
- **Google Drive Sync (`drive.appdata`)**: Narrow hidden app-data folder scope, offline queue, conflict-safe merge (keeps both versions on concurrent edits).
- **Security**: PIN App Lock (PBKDF2 salted hash) + AES-GCM encrypted Locked Notes.
- **Backup, Export & Import**: JSON backup/restore with preview, Markdown/TXT/HTML/Print-PDF export, Notebook ZIP export.

## Running Locally
```bash
npm install
npm run dev
```

## Building
- Standard PWA build: `npm run build` (outputs to `dist/`)
- Single-file HTML build: `npm run build:single` (outputs to `dist-single/index.html`)
- Run tests: `npm test`

## Google Cloud OAuth Setup (`drive.appdata`)
1. Open [Google Cloud Console](https://console.cloud.google.com/) and create a project.
2. Enable **Google Drive API**.
3. Configure **OAuth consent screen** (External), add scope `https://www.googleapis.com/auth/drive.appdata` + `openid email profile`, and add your email as a Test User (or publish).
4. Create **Credentials → OAuth client ID → Web application** and add your hosting origin (e.g., `https://yourusername.github.io` or `http://localhost:5173`) to **Authorized JavaScript origins**.
5. Paste the Client ID into **Settings → Account & Google Drive Sync** inside the app.
