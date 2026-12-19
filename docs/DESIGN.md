# Design Document — Family Tree PWA

**Document version:** 1.0
**Date:** 2026-12-19
**Status:** Describes the implemented system at commit `6a625d6` (master)
**Companion document:** [`SRS.md`](./SRS.md) (requirement IDs are referenced here as FR-*)

---

## 1. Overview and Goals

The design optimizes for three properties, in order:

1. **Offline-first correctness** — every feature except Google integrations
   reads and writes only IndexedDB, so the app behaves identically with no
   network.
2. **Derived, normalized data** — users record only two edge types
   (`parent-child`, `spouse`); every kinship label, sibling, aunt/uncle, and
   cousin relation is computed, never stored. This eliminates redundant and
   contradictory relationship rows.
3. **Opt-in cloud** — Google Sign-In, Drive backup, and sharing compile to
   inert code paths unless `VITE_GOOGLE_CLIENT_ID` exists at build time.

## 2. Architecture

### 2.1 Layered structure

```mermaid
flowchart TB
  subgraph Presentation
    P[pages/* lazy routes] --> C[components/*]
    C --> LX[contexts: Settings, Auth, Tree]
  end
  subgraph DomainServices
    REL[relationshipEngine] & REM[reminderEngine] & LAY[treeLayout] & EXP[treeExport]
    SH[sharing] & PERM[permissions] & AUTH[auth] & GIS[gis] & DRV[googleDrive]
  end
  subgraph Persistence
    DB[(db.ts — IndexedDB via idb)]
  end
  LX --> REL & REM & PERM
  C --> LAY & EXP & SH & AUTH & DRV
  LX --> DB
  DRV --> GIS
  AUTH --> GIS
```

- **Presentation** — HashRouter routes render lazily imported pages inside a
  shared layout. Tree view replaces app chrome entirely for an immersive canvas.
- **Domain services** — pure, dependency-free modules (engines take arrays in,
  return derived values) which makes them directly unit-testable without
  browser mocks.
- **Integration services** — `gis`/`auth`/`googleDrive` own all Google surface
  area; `db` owns all IndexedDB surface area.
- **Contexts** — the only stateful layer; they call services and hold the
  current snapshot for re-render.

### 2.2 Module map (source of truth)

| Path | Responsibility |
|---|---|
| `src/types/index.ts` | Data model, roles, settings defaults, enums |
| `src/services/db.ts` | IndexedDB schema/migrations + CRUD + backup import/export |
| `src/services/relationshipEngine.ts` | Adjacency graph, BFS derivation, label metadata |
| `src/services/reminderEngine.ts` | Upcoming-occurrence math, notification helpers |
| `src/services/treeLayout.ts` | Position computation for the 8 view modes |
| `src/services/treeExport.ts` | SVG → PNG → PDF pipeline and downloads |
| `src/services/gis.ts` | Lazy GIS script loader + token client wrapper |
| `src/services/auth.ts` | Sign-in session (profile persistence, listeners) |
| `src/services/permissions.ts` | Role resolution and capability predicates |
| `src/services/sharing.ts` | Share-bundle build/parse + share-link format |
| `src/services/googleDrive.ts` | Token cache, appDataFolder backup, publish/grant/revoke |
| `src/contexts/SettingsContext.tsx` | Settings state, theme application |
| `src/contexts/AuthContext.tsx` | Auth session subscription bridge |
| `src/contexts/TreeContext.tsx` | Tree/person/relationship/reminder/member state and CRUD |
| `src/components/*` | AppLayout, TreeVisualization, PersonCard/Panel/Form, AddRelativeWizard, ShareDialog, InstallBanner |
| `src/pages/*` | Onboarding, Home, TreesList, TreeForm, TreeView, SharedTree, Reminders, Settings |

## 3. Data Design

### 3.1 IndexedDB schema (`family-tree-db`, version 2)

| Store | Key | Indexes | Record |
|---|---|---|---|
| `familyTrees` | `id` | `by-owner: ownerId` | `FamilyTree` |
| `persons` | `id` | `by-tree: familyTreeId` | `Person` |
| `relationships` | `id` | `by-tree: familyTreeId` | `Relationship` |
| `reminders` | `id` | `by-tree`, `by-person: personId` | `Reminder` |
| `members` | `id` | `by-tree` (added in v2) | `TreeMember` |
| `settings` | `id` (single row `'app'`) | — | `AppSettings & { id }` |

Field-level models (`src/types/index.ts`):

- **Person** — `id, familyTreeId, firstName*, lastName*, gender('male'|'female'|'other'), dob?, dod?, isDeceased, phone?, email?, photo? (data URI), notes?, createdAt, updatedAt`.
- **Relationship** — `id, familyTreeId, personAId, personBId, type('parent-child' | 'spouse'), createdAt, updatedAt`. `parent-child`: A is parent of B; `spouse`: bidirectional.
- **FamilyTree** — `id, ownerId ('local' or account id), name, description?, anchorPersonId?, createdAt, updatedAt`.
- **Reminder** — `id, familyTreeId, personId, type('birthday'|'death-anniversary'), timing('same-day'|'1-day'|'3-days'|'7-days'), enabled, createdAt`.
- **TreeMember** — `id, familyTreeId, userId, email, name?, picture?, role('owner'|'editor'|'viewer'), invitedBy?, invitedAt`.
- **AppSettings** — themes, view mode, gender colors, deceased opacity, reminder toggles, `defaultReminderTiming`, `googleDriveSyncEnabled`, `lastSyncedAt?`, `onboardingComplete`.

### 3.2 Migration strategy

`openDB(DB_NAME, 2, upgrade)` applies incremental cases: `oldVersion < 1`
creates the base five stores/indexes; `oldVersion < 2` adds `members`.
Future changes increment `DB_VERSION` and append a case — existing user data is
never rewritten. Writes are `put`-based upserts keyed by UUID, which also makes
backup import idempotent.

### 3.3 Cascades and consistency

- `deleteTree` runs one readwrite transaction across all five data stores,
  deleting by `by-tree` index keys.
- `deletePerson(id, treeId)` removes the person, its relationships in that tree
  (filtered by endpoint membership), and its reminders (`by-person` index).
- `addPerson` bumps the parent tree's `updatedAt` so recency sorting holds.
- Contexts mirror the same cascades optimistically in state so the UI stays
  consistent without a refetch.

### 3.4 Backup format (version 2)

`exportBackup()` serializes all stores plus settings into
`BackupData { version: 2, exportedAt, trees, persons, relationships, reminders,
members, settings }`. `importBackup` upserts every record in one transaction and
tolerates v1 payloads lacking `members`. Restores trigger a full reload so all
providers rehydrate from the DB (avoids partial-context state).

### 3.5 Share bundle format (version 1)

`SharedTreeBundle { bundleVersion: 1, sharedAt, tree, persons, relationships,
reminders, members }`. Before publishing, `TreeViewPage` stamps
`tree.ownerId = inviter.id` and ensures an owner member row exists (injecting
one if absent) and includes the invited member row — so a recipient's role
resolution (`roleFor`) yields their granted role rather than local ownership.
`parseShareBundle` validates `tree.id` and the persons array before use and
defaults optional collections.

## 4. Relationship Engine Design

### 4.1 Graph construction

`buildAdjacency(relationships)` folds the edge list into
`Map<personId, { parents[], children[], spouses[] }>` in one pass. Spouse edges
are inserted symmetrically; parent edges populate `children` on A and `parents`
on B. Unknown endpoints are materialized lazily via `ensure`.

### 4.2 Derivation algorithm

`getRelationMeta(anchorId, targetId, persons, relationships)`:

1. Trivial cases: no anchor or self → "Self (Me)" metadata; unknown target →
   generic "Relative".
2. BFS from the anchor over spouse/parent/child edges, carrying the edge-kind
   path; expansion is capped at path length 5. The first path reaching the
   target wins (visited-set prevents cycles).
3. `categorizePath` maps the exact comma-joined kind sequence to metadata:

| Path kinds | Label family | Category |
|---|---|---|
| `spouse` | Husband/Wife/Spouse | spouse |
| `child` | Son/Daughter/Child | child |
| `parent` | Father/Mother/Parent (gender of the parent node) | parent |
| `parent,child` | Brother/Sister/Sibling | sibling |
| `parent,parent` | Maternal/Paternal Grandfather/Grandmother | grandparents |
| `parent,parent,child` | Maternal/Paternal Uncle/Aunt | uncle/aunt |
| `parent,parent,child,child` | Maternal/Paternal Cousin | cousin |
| `spouse,parent*` / `parent,spouse` | Father/Mother-in-law | in-law |
| `child,spouse` | Son/Daughter-in-law | in-law |
| `child,child` | Grandson/Granddaughter | grandchild |
| `parent,child,child` | Nephew/Niece | other |

Maternal/paternal disambiguation reads the gender of the first person on the
path (the anchor's direct parent). Every metadata entry also carries icon and
badge color triplets used directly by card/panel rendering. Unmatched paths
fall back to a neutral "Relative" badge — never an error.

4. Support queries: `getImmediateRelatives` (parents/spouses/children with
   labels), `getSiblings` (children of shared parents, excluding self),
   `getRelationshipLabel` (string-only convenience over `getRelationMeta`).

Design consequence: adding a kinship concept means adding one path mapping and
a unit case; storage and UI stay untouched.

## 5. Layout Engine Design (`treeLayout.ts`)

Public entry: `computeTreeLayout(persons, relationships, mode, anchorPersonId?)
→ LayoutResult { nodes, couples, width, height }` where nodes carry `x, y` and
couple boxes allow edges to render spousal unions compactly.

Mode implementations:

- **Classic (layoutVertical)** — generational levels via `assignLevels`
  (longest path depth from roots), per-level grouping (`groupLevels`) with
  horizontal spacing gaps; couples share a `CoupleBox`.
- **Horizontal** — the same level assignment transposed (levels become columns).
- **Radial** — angular partition around the anchor; polar→cartesian conversion
  via `degToRad`, ring radius per level.
- **Timeline** — ordering purely by `birthTime(person)` (fallback to record
  creation for undated persons), one lane per person, time axis.
- **Ancestor / Descendant** — graph subsetting: `collectLineage` walks
  `parents` (or `children`) transitively from the anchor; layout then runs on
  the subset graph.
- **Compact** — classic with tightened `Gaps` (reduced sibling/subtree
  spacing).
- **Family focus (`relationship`)** — `collectImmediateFamily` subset
  (parents, spouses, children, siblings by shared parent) laid out vertically.

Sub-graph helpers (`subset`, adjacency reuse) keep every mode on the same
`LayoutResult` contract, so `TreeVisualization` renders any mode without
mode-specific branches beyond gaps.

## 6. Visualization and Export Design

- `TreeVisualization.tsx` owns the interactive SVG: wheel/pinch zoom, drag pan,
  fit-to-screen, view-mode select (persisted through Settings), person cards
  as `<g role="button" aria-label="First Last">` groups — accessible and
  click-testable — with gender colors, photos, deceased opacity, and
  anchor-relative badges sourced from the relationship engine.
- **PNG export** — clones the live SVG, replaces the pan/zoom transform on the
  `[data-tree-root]` group with a full-bounds transform, serializes with
  `XMLSerializer`, encodes as a UTF-8-safe base64 SVG data URL (TextEncoder →
  binary string → `btoa`, preserving emoji/non-ASCII), rasterizes via `Image`
  onto a 2× canvas with white background, and downloads via anchor.
- **PDF export** — dynamically imports `jspdf` (keeping it out of the tree-view
  chunk), chooses A4 orientation from the raster's aspect ratio, and centers
  the image within 24 pt margins. `html2canvas`/`jspdf` therefore load only on
  first export.

## 7. Reminder Engine Design

`getUpcomingReminders(reminders, persons, windowDays)`:

1. Skips disabled reminders and persons missing the source date (`dob` for
   birthdays, `dod` for anniversaries); invalid dates are skipped.
2. For each reminder, probes the occurrence in the current year, then the next;
   computes `notifyDate = occurrence − timingDays`, midnight-normalized, and
   includes the reminder when `0 ≤ daysUntilNotify ≤ windowDays`, emitting the
   first hit only.
3. Labels carry ordinalized counts (`ordinal()`), "Today is …" phrasing at day
   zero and "in N day(s)" otherwise; results sort by `daysUntil`.

Delivery: `App.tsx` recomputes with `windowDays = 0` whenever reminder/person
data or settings change; granted-permission notifications fire once per
reminder per local day using `localStorage` key
`notif-fired-<reminderId>-<YYYY-MM-DD>`. `requestNotificationPermission`
wraps the permission prompt; `fireNotification` posts the Web Notification with
the app icon. Windows/pages gate firing on the birthday/anniversary settings
toggles.

## 8. State Management Design

- **SettingsContext** — loads the single settings record asynchronously over
  `DEFAULT_SETTINGS`; applies dark class + `data-theme` attribute as effects;
  persists on every partial update (functional upsert).
- **AuthContext** — subscribes to `auth.ts` listener set; exposes
  `user / signIn / signOut / configured`.
- **TreeContext** — the aggregate store: tree list (sorted by `updatedAt`
  desc), current tree slice (persons/relationships/reminders/members), and
  cross-tree collections (`allPersons/allReminders/allMembers`) for the
  dashboard, reminders page, and role badges. Mutators write through `db.ts`,
  patch local state optimistically, and refresh the global collections where a
  list view depends on them (`inviteMember` also appends the member row with
  `userId = email` until the account is known). `createTree` assigns
  `ownerId = signed-in id` and writes an owner member row when authenticated;
  offline creation keeps `ownerId = 'local'`, which `roleFor` treats as
  owner-of-everything for the anonymous device user.

Deliberate trade-off: no server cache or normalization library — data volumes
(family-scale thousands of records) fit comfortably in React state refreshed
per tree load.

## 9. Identity, Permissions, and Sharing Design

### 9.1 Google Identity Services (`gis.ts`)

The GIS script is injected lazily exactly once (promise memoization; reuses an
existing tag if present). `requestToken(clientId, scope, interactive)`
initializes a token client; interactive requests prompt, non-interactive pass
`{ prompt: '' }` for silent refresh. Errors reject with surfaced messages.

### 9.2 Sign-in (`auth.ts`)

Scope `openid email profile`; after token acquisition the profile is fetched
from the OIDC userinfo endpoint and reduced to `AuthUser { id (sub), email,
name?, picture? }`. Persistence: profile JSON in localStorage under
`familytree.auth.user`; access tokens never leave memory. A listener set gives
`AuthContext` synchronous updates; malformed stored profiles are discarded.

### 9.3 Drive client (`googleDrive.ts`)

- Token cache: access token + expiry (server expiry minus 60 s margin);
  `ensureToken` attempts silent refresh, letting callers fall back to an
  interactive "Connect".
- Scopes: `drive.appdata` (backup) + `drive.file` (app-created share files).
- Backup: find/create `familytree-backup.json` in `appDataFolder`; overwrite
  via media PATCH; download via `alt=media`.
- Sharing: `familytree-<treeId>.json` in My Drive, publish via PATCH/POST
  multipart; `grantAccess` posts a user permission (`reader`/`writer`,
  notification emails on); `revokeAccess` lists permissions, matches email
  case-insensitively, and deletes; `downloadSharedTree` fetches by file id for
  share-link import. All failures throw typed errors with truncated status
  context for Settings/dialog display.

### 9.4 Role model (`permissions.ts`)

```mermaid
flowchart TD
  A[roleFor tree, members, user] --> B{user signed in?}
  B -- no --> O[owner — offline-first]
  B -- yes --> C{tree.ownerId local or user.id?}
  C -- yes --> O
  C -- no --> D[member row matching userId or email ci]
  D -- found --> E[owner / editor / viewer]
  D -- missing --> N[null — no access]
```

Capabilities: `canView = role !== null`; `canEdit = owner|editor`;
`canManageSharing = owner`. Consumers: `TreeViewPage` (settings gear, share
button, add-person FAB, panel actions, "No access" screen), `HomePage` and
`TreesListPage` (edit/delete visibility + role badges), `ShareDialog`
(`canManage` gates role selects/remove/invite form).

### 9.5 Invite sequence

```mermaid
sequenceDiagram
  participant U as Owner (TreeViewPage)
  participant TC as TreeContext
  participant S as ShareDialog
  participant D as googleDrive
  U->>S: Share tree (👥)
  S->>S: validate email, reject duplicates
  S->>TC: inviteMember(email, role)
  TC->>D: (local member row saved)
  Note over TC: returns member
  U->>U: stamp bundle ownerId + owner row, include invitee
  U->>D: publishTree(snapshot json)
  U->>D: grantAccess(fileId, email, reader|writer)
  U-->>S: share link (#/shared/<fileId>)
```

Recipient flow (`SharedTreePage`): sign-in required; download by file id →
`parseShareBundle` validation → upsert tree/persons/relationships/reminders/
members → refresh contexts → route into the imported tree. Removal flow
re-deletes the member row and best-effort revokes the matching Drive
permission (ignores already-gone permissions).

## 10. PWA and Offline Design

- `vite-plugin-pwa` in `generateSW` mode with `registerType: 'autoUpdate'`;
  base path `/FamilyTree/` aligns `start_url`, `scope`, and asset URLs.
- Precache globs `**/*.{js,css,html,ico,png,svg,woff2}`; runtime cache-first
  rule for `fonts.googleapis.com`.
- Manifest: standalone portrait app, theme `#3b82f6`, masked SVG icon set
  (72–512), lifestyle/utilities categories, and a `New Tree` shortcut to
  `/trees/new`.
- `InstallBanner` listens for the browser install prompt and surfaces the
  "Install Family Tree" affordance; installation requires HTTPS in production
  (deployment notes in README cover Netlify/Vercel/Nginx + `_redirects`/SPA
  fallback).

## 11. Validation and Error Handling

- **Person form** — synchronous rule set (names required; DOB not future; DOD
  ≥ DOB; phone regex `^[+\d\s\-().]{7,15}$`; email regex) rendering per-field
  messages; `noValidate` keeps browser-native UI out of the way.
- **Tree form** — required-name inline error.
- **Backup import** — JSON parse failures yield "Invalid backup file" alerts
  (Settings and Onboarding paths); import runs as a single transaction.
- **Share bundle parse** — structural validation of `tree.id` + persons array
  with safe defaults for optional collections.
- **Drive/OAuth** — every failure throws an Error whose message is rendered by
  the owning dialog/page (invite form, Settings drive rows, SharedTreePage);
  unconfigured builds render explanatory copy instead of actions.
- **Details panel degradation** — viewer role sees read-only panel copy.

## 12. Security and Privacy Considerations

- No backend: family data exists only in the browser's IndexedDB for the
  device, unless the user exports a backup or publishes a share snapshot.
- OAuth: browser-only token client; tokens memory-resident with expiry margin;
  only public profile persisted; scopes limited (`openid email profile`,
  `drive.appdata`, `drive.file`) — no full-Drive access.
- Backups land in Drive's private `appDataFolder`; share files are created
  only per explicit invite and revoked on member removal.
- Photos are client-side data URIs rendered into `<img>` sources; JSON import
  paths validate structure before writes.
- Build-time secret handling: client id is the only credential and enters via
  `.env.local` (`VITE_GOOGLE_CLIENT_ID`), never committed.

## 13. Testing Strategy

| Suite | Scope | Notable cases |
|---|---|---|
| `relationshipEngine.test.ts` (19) | adjacency, path derivation, label categories, fallbacks | covers FR-REL-4/5/6 |
| `reminderEngine.test.ts` (17) | window math, timing offsets, ordinals, leap of year boundary, skip rules | covers FR-REM-2/3/4 |
| `permissions.test.ts` (9) | role resolution for local/signed-in/member rows and capability gating | covers FR-SHR-7/8 |

Engines are pure functions, so suites run in the `node` Vitest environment with
no DOM mocking. End-to-end browser automation was evaluated and intentionally
excluded; regression safety therefore rests on the engine suites plus strict
`npm run build` typing (SRS §9).

## 14. Deployment Design

Static output in `dist/` (hashed assets, `sw.js`, manifest). Hosts must serve
SPA fallback to `index.html` for arbitrary hash routes and TLS for PWA install.
Environment: `VITE_GOOGLE_CLIENT_ID` enables cloud features; absence keeps the
build fully local. CI lint gates run oxlint with react/typescript rule sets.

## 15. Design Traceability

| Design section | Requirements |
|---|---|
| §3 Data design | FR-TRE-3, FR-PER-1, FR-REM-1, FR-BKP-1/3, FR-SHR-4 |
| §4 Relationship engine | FR-REL-1…7 |
| §5 Layout engine | FR-VIS-3/4 |
| §6 Visualization/export | FR-VIS-1/2/5, FR-BKP-5 |
| §7 Reminder engine | FR-REM-1…6 |
| §8 Contexts | FR-ONB-3, FR-TRE-4/5, FR-PER-6 |
| §9 Identity/sharing | FR-AUT-1…5, FR-SHR-1…9 |
| §10 PWA | FR-PWA-1…4 |
| §11 Validation | FR-PER-2, FR-TRE-2, FR-BKP-2, FR-SHR-2/6 |
| §12 Security/privacy | NFR-1/5/6 |
| §13 Testing | NFR-2/3/4 |
