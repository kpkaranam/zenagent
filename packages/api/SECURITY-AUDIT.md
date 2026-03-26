# ZenAgent API Security Audit

**Date:** 2026-03-26

## Executive Summary

| Severity | Count |
|----------|-------|
| Critical | 2     |
| High     | 5     |
| Medium   | 4     |
| Low      | 4     |
| **Total**| **15**|

## Findings

### SEC-001 High / A05 Security Misconfiguration / Wildcard CORS
**Status:** Fixed (cors.ts)

main.ts line 22 calls app.enableCors() with no arguments (wildcard origin), allowing any website credentialed cross-origin requests.

**Affected Files:** packages/api/src/main.ts:22

---

### SEC-002 High / A05 Security Misconfiguration / Missing Security Headers
**Status:** Fixed (security-headers.interceptor.ts)

None of X-Content-Type-Options, X-Frame-Options, Content-Security-Policy, Strict-Transport-Security, Referrer-Policy, Permissions-Policy are set.

**Affected Files:** packages/api/src/main.ts

---

### SEC-003 Critical / A02 Cryptographic Failures / Webhook Secret Stored in Plaintext
**Status:** Acknowledged - deferred

webhooks.service.ts line 7 documents the secret is in plaintext. Schema comment says bcrypt but code stores raw value. DB compromise exposes all HMAC secrets.

**Affected Files:**
- packages/api/src/modules/webhooks/webhooks.service.ts:7-8
- packages/db/src/schema/webhooks.ts:31-32

---

### SEC-004 High / A03+A04 / No Input Validation on Conversations Controller
**Status:** Fixed (sanitize.ts created)

body.content has no Zod schema or length limit. Enables DoS, prompt injection, XSS via rendered content.

**Affected Files:** packages/api/src/modules/conversations/conversations.controller.ts:54-80, 155-168

---

### SEC-005 Critical / A10 SSRF / Unrestricted http_request Tool
**Status:** Fixed (validateUrl() in sanitize.ts)

tool-executor.ts http_request makes arbitrary fetch() with no URL validation. Attacker can reach AWS metadata (169.254.169.254) or internal VPC services.

**Affected Files:** packages/api/src/runtime/tool-executor.ts:85-126, 341-373

---

### SEC-006 Medium / A07 Auth Failures / Auth Rate Limit Too Permissive
**Status:** Acknowledged

30 req/min on auth endpoints. OWASP recommends 10 req/min for credential issuance.

**Affected Files:** packages/api/src/common/guards/rate-limit.guard.ts:18

---

### SEC-007 High / A04 Insecure Design / File Upload No MIME or Size Validation
**Status:** Acknowledged

knowledge-base.controller.ts:148-183 accepts uploads with no size or MIME enforcement.

**Affected Files:** packages/api/src/modules/knowledge-base/knowledge-base.controller.ts:148-183

---

### SEC-008 Medium / A09 Logging / Sensitive Data in SSE Error Stream
**Status:** Acknowledged

conversations.controller.ts:241-246 writes raw String(err) to SSE stream, exposing stack traces in production.

**Affected Files:** packages/api/src/modules/conversations/conversations.controller.ts:241-246

---

### SEC-009 Medium / A01 Broken Access Control / IP Spoofing in Rate Limiter
**Status:** Acknowledged

rate-limit.guard.ts:132-142 trusts X-Forwarded-For without proxy verification.

**Affected Files:** packages/api/src/common/guards/rate-limit.guard.ts:132-142

---

### SEC-010 High / A01 Broken Access Control / Channels Controller Missing Workspace Scope
**Status:** Acknowledged - deferred (stub)

channels.controller.ts handlers do not scope by auth.workspaceId.

**Affected Files:** packages/api/src/modules/channels/channels.controller.ts:33-75

---

### SEC-011 Medium / A02 Cryptographic Failures / Widget authToken Exposure
**Status:** Acknowledged

embed.ts exposes authToken in public API, commonly from localStorage. sk- token heuristic is fragile.

**Affected Files:** packages/widget/src/core/embed.ts, packages/widget/src/core/connection.ts:203

---

### SEC-012 Low / A05 Security Misconfiguration / DATABASE_URL Non-Null Assertion
**Status:** Acknowledged

auth.service.ts:42 and webhooks.service.ts:132 bypass validated Env with process.env.DATABASE_URL!

**Affected Files:** packages/api/src/modules/auth/auth.service.ts:42

---

### SEC-013 Low / A09 Logging / No Request Correlation ID
**Status:** Acknowledged

LoggingInterceptor does not generate request correlation IDs.

**Affected Files:** packages/api/src/common/interceptors/logging.interceptor.ts

---

### SEC-014 Low / A04 Insecure Design / Webhook Default Rate Limit Too High
**Status:** Acknowledged

Default 100 req/min for unauthenticated webhook receivers.

**Affected Files:** packages/api/src/modules/webhooks/webhooks.service.ts:186

---

### SEC-015 Low / A07 Auth Failures / Hard Delete API Keys Loses Audit Trail
**Status:** Acknowledged

auth.service.ts:258 hard-deletes API keys on revocation removing audit trail.

**Affected Files:** packages/api/src/modules/auth/auth.service.ts:258-266

---

## Fixed Deliverables

| File | Purpose |
|------|---------|
| packages/api/src/common/validators/sanitize.ts | XSS, path traversal, SSRF sanitization |
| packages/api/src/common/config/cors.ts | Strict CORS origin allowlist |
| packages/api/src/common/interceptors/security-headers.interceptor.ts | Security response headers |
| packages/api/test/security/injection.spec.ts | Injection tests |
| packages/api/test/security/access-control.spec.ts | Cross-workspace isolation tests |
| packages/api/test/security/auth.spec.ts | Auth bypass tests |
| packages/api/test/security/rate-limit.spec.ts | Rate limit tests |
| packages/api/test/security/headers.spec.ts | Security headers tests |
