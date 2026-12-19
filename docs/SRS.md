# Software Requirements Specification — Family Tree PWA

**Document version:** 1.0
**Date:** 2026-12-19
**Status:** Reflects the implemented system at commit `6a625d6` (master)
**Companion document:** [`DESIGN.md`](./DESIGN.md)

---

## 1. Introduction

### 1.1 Purpose

This document specifies the functional and non-functional requirements of the
**Family Tree PWA**, an offline-first, installable web application for building,
preserving, and selectively sharing family histories. It is written
retrospectively against the shipped implementation and serves as the
authoritative requirements baseline for future changes.

### 1.2 Scope

The system is a single-page React application that:

- stores all family data locally in the browser (IndexedDB), with no backend of its own;
- derives human-readable kinship labels automatically from a normalized
  parent-child / spouse graph;
- renders an interactive, zoomable/pannable tree visualization with eight view modes;
- provides birthday and death-anniversary reminders via browser notifications;
- exports trees as PNG/PDF and full-data JSON backups;
- optionally integrates Google Sign-In, Google Drive backup, and role-based
  tree sharing through published Drive snapshots.

Out of scope (Section 9): server-side storage, real-time collaborative editing,
GEDCOM import, push notifications delivered while the app is closed, and
end-to-end automated tests (deliberately excluded by product decision).

### 1.3 Definitions, acronyms, abbreviations

| Term | Meaning |
|---|---|
| PWA | Progressive Web App; installable via Chrome "Add to Home Screen" / WebAPK |
| Anchor ("Me") | The person a tree designates as the reference point; all derived relationship labels are computed relative to the anchor |
| GIS | Google Identity Services (`accounts.google.com/gsi/client`), used for OAuth token issuance |
| IndexedDB | Browser database holding all app data; database name `family-tree-db` |
| Share bundle | A versioned JSON snapshot of one tree published to Drive for collaboration |
| Owner / Editor / Viewer | Tree roles governing capability (Section 3.13) |
| appDataFolder | Private per-application Drive space used for backups |

### 1.4 References

- README.md (repository root) — feature summary, build/run/deploy instructions
- `src/types/index.ts` — authoritative data model
- `src/services/__tests__/` — unit tests covering the three engines
- Google Identity Services and Google Drive API v3 REST documentation

---

## 2. Overall Description

### 2.1 Product perspective

The system is a fully static SPA. All persistence is client-side; cloud
capabilities are opt-in integrations over Google APIs. Deployment is any static
host; installation is via browser PWA mechanisms over HTTPS.

```mermaid
flowchart LR
  U[User] --> B[Browser / WebAPK]
  subgraph APP[Family Tree PWA]
    UI[React UI] --> CTX[Contexts] --> SVC[Service layer]
    SVC --> IDB[(IndexedDB)]
    SVC -. optional .-> GA[Google APIs]
  end
  B --> APP
  APP --> SW[Service worker / precache]
  GA --> OIDC[Sign-In] & DRV[Drive: backup + share files]
```

### 2.2 User classes

| Class | Description | Capabilities |
|---|---|---|
| Local user (default) | Uses the app offline with no account | Full owner access to all trees stored on the device |
| Signed-in owner | Authenticated creator/owner of a tree | Editor capabilities plus inviting members, changing roles, deleting the tree, publishing Drive snapshots |
| Editor | Invitee with edit role | May add/edit/remove people and relationships within the shared tree |
| Viewer | Invitee with read-only role | May browse and search the shared tree; all mutating controls hidden |
| Invitee (link recipient) | Opens `#/shared/<fileId>` | Must sign in with the granted Google account to import the snapshot locally |

### 2.3 Operating environment

- Modern Chromium-based browsers (Chrome/Edge on desktop and Android) — primary target.
- Node.js 18+ and npm 9+ for development/build.
- Production must be served over HTTPS for PWA installation; app base path is `/FamilyTree/`.

### 2.4 Design and implementation constraints

- React 19 + TypeScript (strict), Vite build, Tailwind CSS v4, HashRouter.
- Storage limited to browser quota (IndexedDB); photos stored as base64 data URIs.
- Cloud features compiled out unless `VITE_GOOGLE_CLIENT_ID` is set at build time.
- OAuth is browser-only (implicit flow via GIS token client); no refresh tokens or server sessions.

### 2.5 Assumptions and dependencies

- Users consent to browser notification permission when reminders are desired.
- Sharing requires the invitee to have a Google account and the owner's OAuth client to have the Drive API enabled with permitted origins.
- Reminder notifications fire only while the app is open in the foreground (no background push).

---

## 3. Functional Requirements

Requirement IDs are referenced from the traceability matrix in Section 8 and
from `DESIGN.md`. Each requirement carries its acceptance basis: existing unit
tests (`UT-…`) or manual verification criteria (`MV-…`).

### 3.1 Onboarding wizard (FR-ONB-1…4)

1. **FR-ONB-1** — On first launch, before any tree exists, the app shows a
   welcome screen offering "Create My Family Tree" or "Import Existing Tree".
2. **FR-ONB-2** — Tree creation requires a non-empty tree name; continuation is
   disabled until provided. The identity step requires a first name; last name
   is optional. The user may skip the identity step entirely.
3. **FR-ONB-3** — Completing onboarding creates the tree, optionally the anchor
   person (gender "other", living), sets that person as the tree anchor, marks
   `onboardingComplete`, and navigates to the new tree view.
4. **FR-ONB-4** — Onboarding runs exactly once; subsequent launches land on the
   dashboard (MV: reload after onboarding shows dashboard).

### 3.2 Tree management (FR-TRE-1…6)

1. **FR-TRE-1** — Users can create multiple independent trees with name and
   optional description.
2. **FR-TRE-2** — Tree name is mandatory; validation error text is shown inline
   when empty on submit.
3. **FR-TRE-3** — Trees can be edited (name, description) and deleted; deletion
   is confirmed inline and cascades to the tree's persons, relationships,
   reminders, and member records.
4. **FR-TRE-4** — Tree lists (dashboard and Trees page) show name, description,
   last-updated date, sharing state ("Shared with N people"), and the signed-in
   user's role badge (Viewer/Editor) when not owner.
5. **FR-TRE-5** — A tree records exactly one anchor person ("Me"); the anchor
   can be reassigned from any person's details panel.
6. **FR-TRE-6** — Dashboard edit and delete affordances are hidden unless the
   user's resolved role permits them (edit: Owner/Editor; delete: Owner).

### 3.3 Person records (FR-PER-1…7)

1. **FR-PER-1** — A person captures: first name*, last name*, gender
   (male/female/other), date of birth, deceased flag, date of death, phone,
   email, photo (image file, stored as data URI), and notes. Starred fields are
   mandatory.
2. **FR-PER-2** — Form validation shall reject: missing first or last name; DOB
   in the future; DOD earlier than DOB; malformed phone (7–15 chars of digits
   and `+ - ( ) space`); malformed email. Errors render inline per field.
3. **FR-PER-3** — Persons can be created standalone from the tree view's add
   action, edited, and deleted; deleting a person also deletes that person's
   relationships and reminders within the tree.
4. **FR-PER-4** — The details panel shows profile (initials avatar or photo,
   gender color coding), anchor/deceased badges, DOB/DOD, computed age or
   lifespan, contact fields, notes, immediate family with kinship labels,
   attached reminders, and relationship-to-anchor metadata.
5. **FR-PER-5** — Photos are read client-side via FileReader as data URIs; no
   upload occurs.
6. **FR-PER-6** — Adding a person bumps the tree's `updatedAt` so dashboard
   recency ordering stays correct.
7. **FR-PER-7** — Viewer-role users see a read-only details panel with mutation
   actions omitted.

### 3.4 Relationships and derived kinship (FR-REL-1…7)

1. **FR-REL-1** — The persisted graph is normalized to exactly two edge types:
   `parent-child` (personA is parent of personB) and `spouse` (bidirectional).
2. **FR-REL-2** — An add-relative wizard lets the user add, for the selected
   person: Father, Mother, Son, Daughter, Spouse/Partner, Brother/Sister —
   either as a newly created person or by linking an existing person.
3. **FR-REL-3** — Sibling relationships are not stored; they are derived by
   shared parent. Consequently the sibling option is disabled until the person
   has at least one recorded parent (wizard shows a guidance hint).
4. **FR-REL-4** — The relationship engine derives, from the anchor's
   perspective, labels including: Self, Husband/Wife/Spouse, Son/Daughter/Child,
   Father/Mother/Parent, Brother/Sister/Sibling, Maternal/Paternal
   Grandfather/Grandmother, Maternal/Paternal Uncle/Aunt, Maternal/Paternal
   Cousin, Father/Mother-in-law, Son/Daughter-in-law, Grandson/Granddaughter,
   Nephew/Niece — each with gender-appropriate wording, an icon, and badge
   colors (UT: relationshipEngine tests, 19 cases).
5. **FR-REL-5** — Maternal vs. paternal variants are determined by the gender of
   the first parent on the derivation path.
6. **FR-REL-6** — Derivation searches paths up to five hops; unreachable or
   too-distant persons fall back to a neutral "Relative" label with no error.
7. **FR-REL-7** — Immediate family lists (parents, spouses, children) are
   available for any person independent of the anchor.

### 3.5 Visualization and layouts (FR-VIS-1…5)

1. **FR-VIS-1** — The tree renders as an SVG canvas with person cards (photo or
   initials, gender-color-coded border/avatar, DOB, deceased indicator) and
   edges for stored relationships.
2. **FR-VIS-2** — Users can zoom (buttons and pinch), pan, and fit-to-screen.
3. **FR-VIS-3** — Eight selectable view modes: Classic, Horizontal, Radial,
   Ancestors, Descendants, Compact, Timeline, Family focus; selection persists
   in settings.
4. **FR-VIS-4** — Timeline mode orders persons by birth date; ancestor/
   descendant modes restrict rendering to the respective lineage of the anchor;
   family-focus mode restricts to the anchor's immediate family.
5. **FR-VIS-5** — Selecting a card opens the details panel; the selected card
   is visually distinguished.

### 3.6 Search (FR-SRC-1)

1. **FR-SRC-1** — Within a tree, real-time search matches persons by first/last
   name substring (case-insensitive), email substring, or phone substring;
   matches are selectable and non-matching state shows an explicit empty result.

### 3.7 Reminders and notifications (FR-REM-1…6)

1. **FR-REM-1** — A reminder attaches to a person with type birthday or
   death-anniversary and timing: same-day, 1, 3, or 7 days before.
2. **FR-REM-2** — The engine computes the next annual occurrence (this year or
   next), subtracts the timing window, and surfaces the reminder when the
   notify-date falls within the queried window; each reminder appears at most
   once per computation (UT: reminderEngine tests, 17 cases).
3. **FR-REM-3** — Reminder labels include ordinal age/count phrasing, e.g.
   "Today is Ravi's 45th birthday", or "in N day(s)" countdowns.
4. **FR-REM-4** — Reminders require the person's DOB (birthdays) or DOD
   (anniversaries); reminders missing the source date are skipped, not failed.
5. **FR-REM-5** — The dashboard shows the nearest three upcoming reminders
   across all trees (7-day window); the Reminders page lists all upcoming
   (30-day window) and all configured reminders with enable/disable toggles
   and delete.
6. **FR-REM-6** — When browser notification permission is granted and the
   respective reminder settings are enabled, the app fires a Web Notification
   for each due reminder at most once per calendar day; users can request
   notification permission from Settings.

### 3.8 Settings and appearance (FR-SET-1…6)

1. **FR-SET-1** — Settings cover: base theme (light/dark/system/high-contrast),
   visual theme (classic, elegant, modern, nature, heritage, minimal), gender
   card colors, deceased-card opacity, reminder toggles and default timing,
   account, data management, Drive backup, privacy statement, and app version.
2. **FR-SET-2** — Base theme resolves `system` against the OS preference;
   high-contrast renders dark; theme application is immediate and persisted.
3. **FR-SET-3** — Settings persist in IndexedDB under a single settings record
   and merge over defaults, so new settings remain valid across upgrades.
4. **FR-SET-4** — Gender colors and deceased opacity immediately affect card
   rendering.
5. **FR-SET-5** — A persistent online/offline indicator announces offline state.
6. **FR-SET-6** — Unconfigured cloud sections explain how to enable them
   (client-id setup) instead of failing silently.

### 3.9 Local backup, restore, export (FR-BKP-1…6)

1. **FR-BKP-1** — Users can export a complete JSON backup containing all
   trees, persons, relationships, reminders, members, and settings, with a
   backup format version and timestamp; the download filename embeds the date.
2. **FR-BKP-2** — Users can import a backup from Settings or onboarding;
   invalid files produce an explicit error message and no partial writes of
   settings beyond the transaction boundary.
3. **FR-BKP-3** — Import merges by record key (idempotent upsert), tolerating
   older backups that lack the members collection.
4. **FR-BKP-4** — Import triggers an app reload so all contexts rehydrate.
5. **FR-BKP-5** — Users can export the visible tree as a PNG raster (2× scale,
   white background, full tree bounds regardless of pan/zoom) and as a
   single-page A4 PDF with orientation inferred from aspect ratio and centered
   fit with margins.
6. **FR-BKP-6** — Optional Drive backup writes the same backup JSON to the
   user's private `appDataFolder` (`familytree-backup.json`) on explicit
   action only; restore replaces local data from that file; connection state
   and last-sync time are surfaced in Settings.

### 3.10 Authentication (FR-AUT-1…5)

1. **FR-AUT-1** — When an OAuth client id is configured at build time, users
   may sign in with Google; otherwise account UI is hidden or explanatory.
2. **FR-AUT-2** — Sign-in uses GIS with scope `openid email profile`; only the
   public profile (subject id, email, name, picture) is persisted
   (localStorage); access tokens remain memory-resident for the page lifetime.
3. **FR-AUT-3** — Sign-out clears the persisted profile; the app remains fully
   usable offline afterward.
4. **FR-AUT-4** — The signed-in account is shown in the desktop sidebar and
   Settings with sign-in/out actions and inline error reporting.
5. **FR-AUT-5** — Sign-in state never gates local data access (offline-first).

### 3.11 Sharing and role-based access (FR-SHR-1…9)

1. **FR-SHR-1** — Owners may invite a Google account by email with role Viewer
   (read-only), Editor (content edit), or Owner (full management); role
   descriptions are shown at selection time.
2. **FR-SHR-2** — Duplicate invites (same email, case-insensitive) are rejected
   with an explicit message; blank/invalid emails are rejected before any
   network call.
3. **FR-SHR-3** — When cloud is configured and the inviter is signed in,
   inviting publishes a JSON share bundle of the tree to Drive (file
   `familytree-<treeId>.json`), grants the invitee reader/writer permission,
   and returns a share link `#/shared/<fileId>` presented to the inviter.
4. **FR-SHR-4** — Share bundles are self-contained snapshots (tree, persons,
   relationships, reminders, member roles) with an owner row stamped so
   recipients resolve their role from the member list rather than inheriting
   local ownership.
5. **FR-SHR-5** — Owners may change a member's role or remove a member;
   removal also revokes the corresponding Drive permission best-effort so the
   link stops working.
6. **FR-SHR-6** — The share dialog lists all members with role labels, marks
   the current account as "(you)", and offers role select/remove controls only
   to owners; offline owners see guidance that inviting requires sign-in, and
   the invite control stays disabled until signed in.
7. **FR-SHR-7** — Role resolution: no account → owner of all local trees;
   `ownerId` of `local` or equal to the account id → owner; otherwise the
   matching member row (by account id or case-insensitive email) determines
   the role; no match → no access (UT: permissions tests, 9 cases).
8. **FR-SHR-8** — Capability gating: view iff role exists; content edit iff
   Owner/Editor; sharing management and tree deletion iff Owner. Tree views,
   dashboards, person panels, and FABs respect these gates.
9. **FR-SHR-9** — Recipients opening `#/shared/<fileId>` must be signed in
   with a granted account; the page downloads, validates, and imports the
   bundle locally and then opens the tree; failures show actionable errors.

### 3.12 PWA and offline behavior (FR-PWA-1…4)

1. **FR-PWA-1** — The app registers an auto-updating service worker that
   precaches all build assets, enabling full offline operation after first
   load.
2. **FR-PWA-2** — Google Fonts requests are runtime-cached
   (cache-first) for offline typography.
3. **FR-PWA-3** — The web manifest declares standalone display, portrait
   orientation, theme/background colors, masked-capable SVG icons at the
   required sizes, categories, and a "New Tree" shortcut.
4. **FR-PWA-4** — An install banner is offered when the browser signals
   installability (MV: Chrome install over HTTPS).

---

## 4. External Interface Requirements

1. **UI** — Responsive layout: bottom navigation on mobile, sidebar on
   desktop; tree view is chrome-less full-screen with floating controls.
2. **Google GIS / OAuth token client** — script loaded lazily from
   `accounts.google.com/gsi/client`; interactive and silent token requests.
3. **Google Drive REST v3** — file upload (multipart/media PATCH), listing,
   download (`alt=media`), permission create/delete with notifications; scoped
   to `drive.appdata` and `drive.file`.
4. **OpenID Connect userinfo endpoint** — profile fetch on sign-in.
5. **File system** — JSON backup import/export and PNG/PDF downloads via blob
   and data-URL downloads.
6. **Browser Notification API** — permission request and notification firing.

## 5. Non-Functional Requirements

| ID | Requirement | Verification |
|---|---|---|
| NFR-1 | All data operations remain local-first; no network activity occurs unless the user invokes a cloud feature | Code review of service layer; MV airplane-mode usage |
| NFR-2 | Build passes TypeScript strict compilation; production bundle splits per-route and defers heavy export libraries (jsPDF, html2canvas) out of the initial tree-view chunk | `npm run build` |
| NFR-3 | Unit tests cover the relationship, reminder, and permission engines (45 tests) and run in CI | `npm test` |
| NFR-4 | Lint passes with oxlint react/typescript rule sets | `npm run lint` |
| NFR-5 | No secret material in the repository; the OAuth client id is injected at build time from `.env.local` | Repo scan; `.env.example` documents usage |
| NFR-6 | Access tokens never persisted; only the public profile is stored locally | Code review of auth/gis modules |
| NFR-7 | Destructive actions (tree delete, person delete, member removal, Drive restore) are confirmed inline or explicitly initiated | MV |
| NFR-8 | Graceful degradation: cloud-disabled builds hide/share-only-local features without errors; unknown share-bundle fields default safely | Code paths for unconfigured builds |
| NFR-9 | Usability: primary actions reachable in ≤2 taps from dashboard; forms validate inline with actionable messages | MV |
| NFR-10 | Performance: tree layout and BFS derivations are computed in-memory per render with path-depth caps (≤5) to bound cost on large trees | Code review |

## 6. Data Requirements

The authoritative schema (stores, keys, indexes, field-level types) is
specified in `DESIGN.md` §3. Requirements-level constraints:

1. Every record carries a client-generated UUID primary key; timestamps use
   ISO-8601 UTC strings.
2. Schema evolution is versioned (`DB_VERSION`); upgrades add stores/indexes
   without destructive migration (v2 added the members store).
3. The settings store holds exactly one record (`id: 'app'`) merged over
   defaults on read.
4. Backups carry their own format version (`version: 2`) and are
   forward-tolerant for missing optional collections.

## 7. Verification and Acceptance

- **Automated:** `npm test` executes the Vitest suites for
  relationshipEngine, reminderEngine, and permissions (45 assertions) — these
  constitute acceptance for FR-REL-4/6/7, FR-REM-2/3/4, and FR-SHR-7/8.
- **Build acceptance:** `npm run build` (type-check + bundle + PWA assets).
- **Manual scenarios (MV):** onboarding → add persons → wizard relatives →
  reminders → export/import → PNG/PDF export → offline reload → (when
  configured) sign-in → invite/remove → shared-link import on a second profile.

## 8. Requirements Traceability

| Requirement group | Implementation modules | Test basis |
|---|---|---|
| FR-ONB | `pages/OnboardingPage.tsx`, `SettingsContext` | MV |
| FR-TRE | `pages/HomePage.tsx`, `TreesListPage.tsx`, `TreeFormPage.tsx`, `contexts/TreeContext.tsx`, `services/db.ts` | MV |
| FR-PER | `components/PersonForm.tsx`, `PersonDetailsPanel.tsx`, `pages/TreeViewPage.tsx`, `db.ts` | MV |
| FR-REL | `services/relationshipEngine.ts`, `components/AddRelativeWizard.tsx` | UT (19 tests) + MV |
| FR-VIS | `components/TreeVisualization.tsx`, `services/treeLayout.ts` | MV |
| FR-SRC | `pages/TreeViewPage.tsx` search bar | MV |
| FR-REM | `services/reminderEngine.ts`, `pages/RemindersPage.tsx`, `App.tsx` | UT (17 tests) + MV |
| FR-SET | `pages/SettingsPage.tsx`, `contexts/SettingsContext.tsx` | MV |
| FR-BKP | `services/db.ts` (export/import), `services/treeExport.ts`, `services/googleDrive.ts`, `SettingsPage` | MV |
| FR-AUT | `services/gis.ts`, `services/auth.ts`, `contexts/AuthContext.tsx` | MV |
| FR-SHR | `services/permissions.ts`, `services/sharing.ts`, `services/googleDrive.ts`, `components/ShareDialog.tsx`, `pages/SharedTreePage.tsx`, `TreeViewPage.tsx` | UT (9 tests) + MV |
| FR-PWA | `vite.config.ts`, `components/InstallBanner.tsx`, `main.tsx` | MV |

## 9. Future Scope (not required)

- End-to-end automated UI tests (Playwright) — evaluated and deliberately
  excluded by product decision.
- GEDCOM import/export.
- Background push for reminders via service-worker periodic sync.
- Conflict-free multi-device sync beyond snapshot sharing.
