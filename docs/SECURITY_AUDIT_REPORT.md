# Security Audit Report — Family Tree Application

**Audit Date:** December 19, 2026  
**Auditor:** Senior Android Application Security Engineer & OWASP MASVS Security Auditor  
**Target Application:** FamilyTree (React / Vite Progressive Web Application & Android Web Hybrid)  
**Codebase Location:** [`FamilyTree/app/`](app/)  
**Assessment Framework:** OWASP MASVS v2.0 (Mobile Application Security Verification Standard) / OWASP Top 10 Web & Mobile

---

## 1. Executive Summary

A comprehensive security assessment of the **FamilyTree** Android / PWA application was conducted. The assessment covered source code review, authentication and session management, local storage encryption, input and deserialization validation, Firestore security rules, API security, network transport, and reverse engineering resilience.

The application implements a local-first architecture utilizing IndexedDB (`idb`) with optional cloud synchronization backed by Google Firebase (Authentication & Cloud Firestore). While the baseline architecture adheres to user-level namespace isolation in Firestore (`users/{uid}/{document=**}`), several critical and high-severity security weaknesses were identified across data deserialization, missing Content Security Policy (CSP), unvalidated client-side data persistence, lack of database schema enforcement, and plaintext local storage of sensitive Personally Identifiable Information (PII).

### Overall Security Assessment
* **Overall Security Rating:** **C+** (Moderate Security Posture with Critical Storage & Input Weaknesses)
* **Critical Vulnerabilities:** 1
* **High Vulnerabilities:** 3
* **Medium Vulnerabilities:** 4
* **Low Vulnerabilities:** 3
* **Informational Findings:** 2

---

## 2. Vulnerability Summary Matrix

| ID | Vulnerability Title | Severity | Affected Component | OWASP MASVS / CWE |
| :--- | :--- | :--- | :--- | :--- |
| **VULN-001** | Unvalidated JSON Backup Deserialization & Injection | **CRITICAL** | [`app/src/services/db.ts:278`](app/src/services/db.ts:278), [`app/src/pages/SettingsPage.tsx:59`](app/src/pages/SettingsPage.tsx:59) | CWE-502 / MASVS-STORAGE-2 |
| **VULN-002** | Missing Content Security Policy (CSP) & Script Protection | **HIGH** | [`app/index.html:1`](app/index.html:1), [`app/vite.config.ts:6`](app/vite.config.ts:6) | CWE-1021 / MASVS-PLATFORM-2 |
| **VULN-003** | Lack of Schema Validation in Cloud Firestore Security Rules | **HIGH** | [`app/firestore.rules:7`](app/firestore.rules:7) | CWE-20 / MASVS-AUTH-1 |
| **VULN-004** | Plaintext Storage of Sensitive PII in Local IndexedDB | **HIGH** | [`app/src/services/db.ts:45`](app/src/services/db.ts:45) | CWE-312 / MASVS-STORAGE-1 |
| **VULN-005** | Destructive Cloud Sync Race Condition & Full Overwrite Risk | **MEDIUM** | [`app/src/services/syncService.ts:39`](app/src/services/syncService.ts:39) | CWE-362 / MASVS-RESILIENCE-1 |
| **VULN-006** | Unrestricted Data URL / Base64 Photo Ingestion DOS Risk | **MEDIUM** | [`app/src/components/PersonForm.tsx:53`](app/src/components/PersonForm.tsx:53) | CWE-400 / MASVS-CODE-4 |
| **VULN-007** | Committed Active Firebase Client Credentials in `.env.local` | **MEDIUM** | [`app/.env.local:1`](app/.env.local:1) | CWE-798 / MASVS-CRYPTO-1 |
| **VULN-008** | Client-Only Form & Relationship Consistency Validation | **MEDIUM** | [`app/src/components/PersonForm.tsx:24`](app/src/components/PersonForm.tsx:24) | CWE-602 / MASVS-CODE-2 |
| **VULN-009** | Missing Subresource Integrity (SRI) and PWA Cache Integrity | **LOW** | [`app/vite.config.ts:42`](app/vite.config.ts:42) | CWE-353 / MASVS-NETWORK-1 |
| **VULN-010** | Unrestricted Window/Tab Opening and Navigation Targets | **LOW** | [`app/src/components/AppLayout.tsx:1`](app/src/components/AppLayout.tsx:1) | CWE-1022 / MASVS-PLATFORM-1 |
| **VULN-011** | Lack of Session Inactivity Timeout and Biometric Lock | **LOW** | [`app/src/contexts/AuthContext.tsx:46`](app/src/contexts/AuthContext.tsx:46) | CWE-613 / MASVS-AUTH-3 |
| **VULN-012** | Absence of Firebase App Check Attestation | **INFORMATIONAL** | [`app/src/services/firebase.ts:21`](app/src/services/firebase.ts:21) | MASVS-RESILIENCE-2 |
| **VULN-013** | Lack of Root/Jailbreak Detection and Integrity Shielding | **INFORMATIONAL** | [`app/src/main.tsx:1`](app/src/main.tsx:1) | MASVS-RESILIENCE-1 |

---

## 3. Deep Dive Technical Findings

### 3.1 Source Code Security & Cryptography (MASVS-STORAGE / MASVS-CRYPTO)
1. **Unsafe Deserialization in Backup Import (`VULN-001` - CRITICAL):**
   * **Location:** [`app/src/pages/SettingsPage.tsx:59`](app/src/pages/SettingsPage.tsx:59), [`app/src/services/db.ts:278-288`](app/src/services/db.ts:278)
   * **Details:** The backup restore feature executes `JSON.parse()` on untrusted uploaded files and directly writes the resulting objects to all IndexedDB stores (`familyTrees`, `persons`, `relationships`, `reminders`, `settings`). No schema validator (e.g., Zod or Joi) verifies the integrity or types of keys. Malicious payloads could corrupt internal database state, inject arbitrary attributes, or trigger application crashes.
2. **Unencrypted Local Storage (`VULN-004` - HIGH):**
   * **Location:** [`app/src/services/db.ts:45-68`](app/src/services/db.ts:45)
   * **Details:** Sensitive family records including names, emails, phone numbers, birth dates, death dates, private personal notes, and photo binaries are stored in plaintext within IndexedDB database `family-tree-db`. On Android, IndexedDB files located under `/data/data/<package_name>/app_webview/` or browser storage partitions are vulnerable to extraction on rooted devices or via unauthorized backup extractions.

### 3.2 Web / Android Platform Integration (MASVS-PLATFORM)
1. **Missing Content Security Policy (`VULN-002` - HIGH):**
   * **Location:** [`app/index.html:1-21`](app/index.html:1)
   * **Details:** `index.html` has no `Content-Security-Policy` header or `<meta http-equiv="Content-Security-Policy">` directive. In a hybrid Android Web / PWA environment, missing CSP allows execution of injected inline scripts or unauthorized connections to rogue third-party domains if an XSS vulnerability occurs.

### 3.3 Backend & Authorization Security (MASVS-AUTH)
1. **Unrestricted Firestore Rule Schema (`VULN-003` - HIGH):**
   * **Location:** [`app/firestore.rules:7-9`](app/firestore.rules:7)
   * **Details:** The security rule allows any signed-in user to write any document structure, type, or depth under `users/{uid}/**`. While this prevents unauthorized cross-user reading (BOLA/IDOR is avoided for other users' namespaces), an attacker with a valid account can abuse the backend by flooding it with megabytes of arbitrary documents, invalid types, or poisoned records.

### 3.4 Third-Party Dependencies (MASVS-CODE)
1. **Automated Vulnerability Scan Result:**
   * Package dependencies (`html2canvas@1.4.1`, `jspdf@4.2.1`, `firebase@12.19.0`, `idb@8.0.3`, `uuid@14.0.2`, `vite-plugin-pwa@1.3.0`) were evaluated against the OSV.dev vulnerability database.
   * **Result:** 0 known direct CVEs discovered.

---

## 4. Conclusion & Next Steps

The Family Tree application possesses a clean, well-architected codebase with solid fundamental authorization boundaries in Firestore. To achieve production-grade Android and Web security compliance:
1. Implement strict schema validation (using Zod/AJV) on backup imports before writing to storage.
2. Configure a robust Content Security Policy in `index.html` and deployment headers in `firebase.json`.
3. Harden Firestore rules with document-level data validation and size limits.
4. Implement client-side encryption for sensitive PII notes in IndexedDB using Web Crypto API.
5. Integrate Firebase App Check for Play Integrity / reCAPTCHA Enterprise enforcement.
