# Android & PWA Security Checklist — Family Tree Application

**Reference:** OWASP MASVS v2.0 (Mobile Application Security Verification Standard)  
**Target:** [`FamilyTree/app`](app/)  

---

## OWASP MASVS Security Verification Matrix

### 1. MASVS-STORAGE: Data Storage and Privacy

| Check ID | Verification Item | Status | Finding / Notes |
| :--- | :--- | :---: | :--- |
| **MASVS-STORAGE-1** | Sensitive data stored securely in encrypted local storage | ⚠️ **FAIL** | IndexedDB stores PII in plaintext. Needs Web Crypto field-level encryption. |
| **MASVS-STORAGE-2** | Untrusted data from external sources/files is validated before writing | ⚠️ **FAIL** | `importBackup()` lacks schema checks (VULN-001). Needs Zod validation. |
| **MASVS-STORAGE-3** | Sensitive data not exposed via system logs | ✅ **PASS** | No credentials or private tokens written to `console.log`. |
| **MASVS-STORAGE-4** | Local caches cleaned up upon logout or data wipe | ✅ **PASS** | IndexedDB transaction cleanly clears stores when user requests delete. |
| **MASVS-STORAGE-5** | Backup files do not expose secrets | ✅ **PASS** | Exported JSON contains user tree data without auth tokens or keys. |

---

### 2. MASVS-CRYPTO: Cryptography Verification

| Check ID | Verification Item | Status | Finding / Notes |
| :--- | :--- | :---: | :--- |
| **MASVS-CRYPTO-1** | App does not rely on hardcoded cryptographic keys or secrets | ✅ **PASS** | API keys in `.env` are standard public client identifiers; no private secrets embedded. |
| **MASVS-CRYPTO-2** | Strong algorithms and parameters used for cryptographic operations | ✅ **PASS** | Uses standard Firebase OAuth / HTTPS TLS 1.3 / AES-GCM standards. |
| **MASVS-CRYPTO-3** | Secure generation and storage of symmetric/asymmetric keys | ℹ️ **INFO** | Recommends Web Crypto PBKDF2/AES-GCM for optional local vault encryption. |

---

### 3. MASVS-AUTH: Authentication and Session Management

| Check ID | Verification Item | Status | Finding / Notes |
| :--- | :--- | :---: | :--- |
| **MASVS-AUTH-1** | Security-critical authorization enforced by backend (Firestore Rules) | ⚠️ **PARTIAL** | User namespace enforced (`auth.uid == uid`), but schema validation is missing (VULN-003). |
| **MASVS-AUTH-2** | Re-authentication or session revocation supported | ✅ **PASS** | Firebase `signOut()` cleanly resets auth state across tabs and clients. |
| **MASVS-AUTH-3** | Client enforces idle session timeout / lock | ⚠️ **FAIL** | No biometric or PIN re-lock after inactivity period (VULN-011). |
| **MASVS-AUTH-4** | OTP verification protected against replay and brute-force | ✅ **PASS** | Firebase Phone Auth backed by Google reCAPTCHA Enterprise. |

---

### 4. MASVS-NETWORK: Network Communication

| Check ID | Verification Item | Status | Finding / Notes |
| :--- | :--- | :---: | :--- |
| **MASVS-NETWORK-1** | Encrypted communication (TLS) enforced across all endpoints | ✅ **PASS** | All API and Firebase network traffic strictly requires HTTPS. |
| **MASVS-NETWORK-2** | TLS certificates validated and protected against tampering | ℹ️ **INFO** | Standard browser TLS root validation used; Certificate Pinning recommended for native TWA wrappers. |
| **MASVS-NETWORK-3** | No sensitive data transmitted via query strings or unencrypted channels | ✅ **PASS** | All payloads transported via HTTPS POST / WebSocket Secure. |

---

### 5. MASVS-PLATFORM: Platform Interaction & Integration

| Check ID | Verification Item | Status | Finding / Notes |
| :--- | :--- | :---: | :--- |
| **MASVS-PLATFORM-1** | WebViews and Web contexts configured securely | ⚠️ **PARTIAL** | Missing Content Security Policy (CSP) in `index.html` (VULN-002). |
| **MASVS-PLATFORM-2** | Deep links and URL scheme handlers validate parameters | ✅ **PASS** | `HashRouter` handles internal routes safely without evaluating external script URLs. |
| **MASVS-PLATFORM-3** | Permissions requested only when necessary | ✅ **PASS** | Only Notification permission is requested dynamically upon user toggle. |

---

### 6. MASVS-CODE: Code Quality & Dependency Security

| Check ID | Verification Item | Status | Finding / Notes |
| :--- | :--- | :---: | :--- |
| **MASVS-CODE-1** | Production builds free of debug logs and test flags | ✅ **PASS** | Vite production builds strip sourcemaps and debug harnesses. |
| **MASVS-CODE-2** | Third-party dependencies scanned for known CVEs | ✅ **PASS** | OSV.dev vulnerability audit confirmed 0 known vulnerabilities in core dependencies. |
| **MASVS-CODE-3** | Strict input validation and sanitization applied | ⚠️ **PARTIAL** | Person photo size and backup import schemas require hardening (VULN-001, VULN-006). |

---

### 7. MASVS-RESILIENCE: Reverse Engineering & Tamper Resistance

| Check ID | Verification Item | Status | Finding / Notes |
| :--- | :--- | :---: | :--- |
| **MASVS-RESILIENCE-1** | Application attestation and integrity validation | ℹ️ **INFO** | Recommends Firebase App Check with Google Play Integrity / reCAPTCHA. |
| **MASVS-RESILIENCE-2** | Anti-tamper / obfuscation mechanisms | ℹ️ **INFO** | JavaScript minified by Rollup/Vite; ProGuard/R8 applies to Android wrapper if compiled into native APK. |
