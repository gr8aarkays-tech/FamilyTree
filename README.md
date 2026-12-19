# Family Tree PWA

A modern, offline-first **Progressive Web App** for building and preserving your family history.  
Installable directly from Google Chrome as a **PWA / WebAPK** — no Google Play Store required.

---

## Features

| Category | Details |
|---|---|
| **Core** | Create multiple independent family trees, add/edit/delete people and relationships |
| **Visualization** | Zoomable/pannable SVG tree canvas with 8 layouts (classic, horizontal, radial, ancestor, descendant, compact, timeline, family focus) |
| **Relationship Engine** | Normalized parent-child/spouse graph; derives Father, Mother, Uncle, Cousin, etc. automatically |
| **Anchor/Me mode** | Set any person as your reference point; view all relationships relative to them |
| **Person cards** | Gender-color-coded cards with photo, DOB, deceased indicator, initials avatar |
| **Search** | Real-time search by name, email, phone within any tree |
| **Reminders** | Birthday & death-anniversary reminders with configurable timing (same day → 7 days before) |
| **Themes** | Light/Dark/System/High-contrast + 6 visual themes, custom gender colors |
| **Offline first** | IndexedDB local storage — works completely offline after first load |
| **PWA install** | Chrome "Add to Home Screen" / WebAPK install banner |
| **Import/Export** | Full JSON backup/restore for cross-device transfer |
| **Export image** | Download the tree as PNG or PDF |
| **Google Drive** | Optional cloud backup/restore to your private Drive app folder |
| **Sign-in** | Optional Google Sign-In; the app stays fully usable offline without an account |
| **Collaboration** | Share a tree with other Google accounts by email as **Owner / Editor / Viewer** |
| **Settings** | Appearance, notifications, account, data management, privacy info |
| **Onboarding** | First-time guided wizard with optional import |

---

## Tech Stack

- **React 19** + **TypeScript** (strict)
- **Vite** + **@tailwindcss/vite**
- **vite-plugin-pwa** + **Workbox** (service worker / offline)
- **idb** (IndexedDB wrapper)
- **react-router-dom** v6
- **uuid** for UUIDs

---

## Project Structure

```
src/
  types/index.ts              — All data models & interfaces
  services/
    db.ts                     — IndexedDB CRUD layer (incl. export/import backup)
    relationshipEngine.ts     — Relationship graph & label derivation
    reminderEngine.ts         — Upcoming birthday/anniversary calculations
    treeLayout.ts             — Tree layout engine (8 view modes)
    treeExport.ts             — PNG / PDF export helpers
    gis.ts                    — Shared Google Identity Services script loader
    auth.ts                   — Google Sign-In (profile + session)
    permissions.ts            — Role resolution & capability checks
    sharing.ts                — Share bundle format & share-link URL
    googleDrive.ts            — Google Drive auth, backup/restore & sharing
    __tests__/                — Vitest unit tests
  contexts/
    SettingsContext.tsx        — App settings (theme, colors, notifications)
    AuthContext.tsx            — Signed-in Google account
    TreeContext.tsx            — Active tree state & CRUD helpers
  components/
    AppLayout.tsx              — Bottom nav (mobile) + left sidebar (desktop)
    TreeVisualization.tsx      — SVG tree canvas (zoom, pan, pinch)
    PersonCard.tsx             — Person node card
    PersonDetailsPanel.tsx     — Right panel with details & actions
    PersonForm.tsx             — Add/Edit person form
    AddRelativeWizard.tsx      — Step-by-step relative wizard
    ShareDialog.tsx            — Invite collaborators & manage roles
    InstallBanner.tsx          — PWA install prompt
  pages/
    OnboardingPage.tsx         — First-run wizard
    HomePage.tsx               — Dashboard with trees + upcoming reminders
    TreesListPage.tsx          — All trees list
    TreeFormPage.tsx           — Create/Edit tree
    TreeViewPage.tsx           — Full tree view with panels
    SharedTreePage.tsx         — Import a tree from a share link
    RemindersPage.tsx          — Reminders management
    SettingsPage.tsx           — All settings
```

---

## Getting Started

### Prerequisites

- Node.js 18+
- npm 9+

### Install & Run (development)

```bash
cd FamilyTree/app
npm install
npm run dev
```

Open http://localhost:5173 in Chrome.

### Build for production

```bash
npm run build
```

Output goes to `dist/`.

### Preview the production build

```bash
npm run preview
```

### Run the tests

```bash
npm test
```

### Google Sign-In, Drive backup & sharing (optional)

Cloud features are disabled unless a Google OAuth client id is provided at build time:

1. Create an **OAuth 2.0 "Web application"** client in [Google Cloud Console](https://console.cloud.google.com/apis/credentials).
2. Enable the **Google Drive API** for the project.
3. Add the app origins (e.g. `http://localhost:5173` and `https://<user>.github.io`) to the client's **Authorised JavaScript origins**.
4. Copy `.env.example` to `.env.local` and set `VITE_GOOGLE_CLIENT_ID=<your client id>`.

When configured:

- **Settings → Account** (and the desktop sidebar) lets you **Sign in with Google**. Signing in is optional — without it, all local trees remain fully usable and you are treated as the owner.
- **Settings → Google Drive Backup** lets you connect, back up, and restore. Backups are written to the app's private `appDataFolder` and only uploaded after you explicitly confirm.
- **Share a tree** from the 👥 button in the tree view: invite a Google account by email as *Viewer* (read-only), *Editor* (can edit), or *Owner*. The tree is published as a JSON snapshot to your Drive and the invitee receives an email granting access; they open the copied share link (`#/shared/<fileId>`) to import the tree on their device.

---

## PWA Installation (Chrome/Android)

1. Open the app in Google Chrome.
2. A small banner will appear at the bottom: **"Install Family Tree for a better app experience"**.
3. Tap **Install**.
4. Chrome generates a WebAPK and adds the app to your home screen.
5. The app runs in standalone mode — no browser UI, works offline.

> **Manual install:** Chrome menu → *Add to Home Screen*

---

## Deployment

The app is a fully static single-page application. Deploy the `dist/` folder to any static host:

### Netlify

```bash
npm run build
# Drag and drop dist/ to Netlify, or:
npx netlify deploy --prod --dir dist
```

Add a `_redirects` file inside `public/`:
```
/*  /index.html  200
```

### Vercel

```bash
npm run build
npx vercel --prod
```

### Nginx

```nginx
server {
    listen 80;
    root /var/www/family-tree/dist;
    index index.html;
    location / {
        try_files $uri $uri/ /index.html;
    }
    # Required for PWA: serve over HTTPS in production
}
```

> **Important:** PWA installation requires **HTTPS**. Use a valid TLS certificate in production.

---

## Data & Privacy

- All family data is stored **locally on your device** in IndexedDB.
- No data is sent to any server by default.
- Export a full JSON backup from **Settings → Data → Export**.
- Import the backup on a new device via **Settings → Data → Import** or the onboarding screen.

---

## Development Notes

### Adding a new tree view

Extend `TreeViewMode` in [`src/types/index.ts`](src/types/index.ts) and add a layout function in `TreeVisualization.tsx`.

### Adding a new relationship type

Add a mapping in [`src/services/relationshipEngine.ts`](src/services/relationshipEngine.ts) — the `describeFromPath` function covers depth-1 through depth-4 relationships and falls back gracefully for deeper paths.

### Extending the data model

The IndexedDB schema lives in [`src/services/db.ts`](src/services/db.ts). Increment `DB_VERSION` and add an `upgrade` migration case when changing the schema.

---

## Roadmap (Phase 2+)

- [x] PDF export (jsPDF + html2canvas)
- [x] Multiple tree view layouts (radial, horizontal, timeline)
- [x] Google Drive sync
- [x] Collaborative sharing with role-based permissions
- [x] Authentication (Google Sign-In)
- [x] Automated unit tests (Vitest)
- [ ] End-to-end tests (Playwright)
