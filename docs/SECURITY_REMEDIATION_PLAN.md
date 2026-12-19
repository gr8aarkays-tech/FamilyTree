# Security Remediation Plan — Family Tree Application

**Target:** FamilyTree PWA / Android Application  
**Version:** 1.0  
**Status:** Ready for Implementation Approval  

---

## 1. Remediation Phases & Prioritization

The remediation plan is structured across three execution phases prioritized by risk impact:

```
┌────────────────────────────────────────────────────────┐
│  Phase 1: Immediate Critical Fixes (Days 1 - 2)        │
│  • JSON Backup Schema Validation (Zod)                 │
│  • Content Security Policy (CSP) & Security Headers    │
│  • Cloud Firestore Rules Hardening                     │
└──────────────────────────┬─────────────────────────────┘
                           │
┌──────────────────────────▼─────────────────────────────┐
│  Phase 2: High & Medium Severity Mitigations (Days 3-5) │
│  • Client-Side Image Resizing & Quota Management       │
│  • Conflict-Free Timestamped Sync Engine               │
│  • Local Storage Field-Level Cryptography (Web Crypto) │
└──────────────────────────┬─────────────────────────────┘
                           │
┌──────────────────────────▼─────────────────────────────┐
│  Phase 3: Defense-in-Depth & Hardening (Days 6 - 8)    │
│  • Firebase App Check Integration (Play Integrity)     │
│  • Session Auto-Lock & App PIN Lock                    │
│  • Subresource Integrity & Production Environment Audit│
└────────────────────────────────────────────────────────┘
```

---

## 2. Actionable Remediation Work Items

### Work Item 1: Implement Strict Deserialization Schema with Zod (Fix for VULN-001)
* **Target Files:** [`app/src/services/db.ts`](app/src/services/db.ts:278), [`app/src/pages/SettingsPage.tsx`](app/src/pages/SettingsPage.tsx:59)
* **Action:** Install `zod` (`npm i zod`) and wrap `importBackup` in runtime schema validation.
* **Validation Criteria:** Ensure importing corrupted, prototype-polluting, or type-mismatched JSON files throws a clear user error without mutating IndexedDB.

### Work Item 2: Configure Content Security Policy & Secure Headers (Fix for VULN-002)
* **Target Files:** [`app/index.html`](app/index.html:1), [`app/firebase.json`](app/firebase.json:1)
* **Action:**
  1. Add `<meta http-equiv="Content-Security-Policy">` to [`app/index.html`](app/index.html:1).
  2. Add `headers` configuration to [`app/firebase.json`](app/firebase.json:1) for `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Permissions-Policy: geolocation=(), camera=(), microphone=()`.

### Work Item 3: Enforce Schema & Size Constraints in Firestore Rules (Fix for VULN-003)
* **Target Files:** [`app/firestore.rules`](app/firestore.rules:1)
* **Action:** Replace wildcard rule with explicit collection rules for `trees`, `persons`, `relationships`, `reminders`, and `meta`.
* **Validation Criteria:** Deploy rules and run automated Firestore security tests with Firebase Emulator to ensure unauthorized write shapes are rejected (`PERMISSION_DENIED`).

### Work Item 4: Image Compression & Size Boundaries (Fix for VULN-006)
* **Target Files:** [`app/src/components/PersonForm.tsx`](app/src/components/PersonForm.tsx:53)
* **Action:** Implement an offscreen canvas resize utility that compresses incoming photos to max 400x400 JPEG (<= 150KB) before saving to state.

### Work Item 5: Conflict-Safe Cloud Synchronization (Fix for VULN-005)
* **Target Files:** [`app/src/services/syncService.ts`](app/src/services/syncService.ts:29)
* **Action:** Refactor `uploadToCloud` to merge documents based on `updatedAt` timestamps and prevent accidental deletion of existing cloud records when local database is empty.

### Work Item 6: Web Crypto Field Encryption for Personal Notes & Contacts (Fix for VULN-004)
* **Target Files:** [`app/src/services/db.ts`](app/src/services/db.ts:132)
* **Action:** Provide optional encryption for sensitive personal fields (`notes`, `phone`, `email`) using AES-GCM-256 derived from user credentials or local master PIN.

### Work Item 7: Firebase App Check with Play Integrity (Fix for VULN-012)
* **Target Files:** [`app/src/services/firebase.ts`](app/src/services/firebase.ts:1)
* **Action:** Initialize `initializeAppCheck` using `ReCaptchaEnterpriseProvider` for Web and Play Integrity for Android TWA/wrapper.

---

## 3. Rollout & Verification Checklist

- [ ] Execute automated unit & integration tests after schema validation is applied.
- [ ] Run Firebase security rules emulator test suite.
- [ ] Verify PWA Lighthouse / Security audit score is 100/100.
- [ ] Confirm no regression in offline-first IndexedDB CRUD operations.
