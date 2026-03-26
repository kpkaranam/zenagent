/**
 * Auth helpers for E2E tests.
 *
 * Generates a fake auth context that is injected directly into the request
 * by overriding the AuthGuard in the test module.  No real Clerk JWT is needed.
 */

import { randomUUID } from 'crypto';

// ---------------------------------------------------------------------------
// Fixed test IDs (stable across test runs for determinism)
// ---------------------------------------------------------------------------

export const TEST_WORKSPACE_ID = '00000000-e2e0-0000-0000-000000000001';
export const TEST_USER_ID = '00000000-e2e0-0000-0000-000000000002';
export const TEST_AUTHOR_ID = '00000000-e2e0-0000-0000-000000000003';

export interface TestAuthContext {
  userId: string;
  workspaceId: string;
  sessionId?: string;
}

/**
 * Default test auth context — most tests use this.
 */
export const defaultAuth: TestAuthContext = {
  userId: TEST_USER_ID,
  workspaceId: TEST_WORKSPACE_ID,
  sessionId: 'sess-e2e-test',
};

/**
 * Create a fresh auth context with unique IDs for isolation tests.
 */
export function makeTestAuth(overrides: Partial<TestAuthContext> = {}): TestAuthContext {
  return {
    userId: `user-${randomUUID()}`,
    workspaceId: `ws-${randomUUID()}`,
    sessionId: `sess-${randomUUID()}`,
    ...overrides,
  };
}

/**
 * Build an Authorization header value.
 * The value is a fake Bearer token — the AuthGuard is mocked in test modules
 * so it never reaches Clerk verification.
 */
export function authHeader(auth: TestAuthContext = defaultAuth): string {
  // Encode auth context as a simple base64 payload so the guard mock can
  // decode it.  In tests the guard is replaced entirely, so the exact value
  // does not matter as long as the header is present.
  const payload = Buffer.from(JSON.stringify(auth)).toString('base64');
  return `Bearer e2e.${payload}`;
}
