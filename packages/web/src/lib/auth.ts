import { auth, currentUser } from "@clerk/nextjs/server";

/**
 * Returns the current Clerk user, or null if not authenticated.
 * Safe to call from Server Components and Server Actions.
 */
export async function getAuthUser() {
  const { userId } = await auth();
  if (!userId) return null;
  return currentUser();
}

/**
 * Asserts that the caller is authenticated and returns the userId.
 * Throws an Unauthorized error when used in unprotected contexts.
 * Prefer using Clerk middleware route protection where possible.
 */
export async function requireAuth() {
  const { userId } = await auth();
  if (!userId) throw new Error("Unauthorized");
  return userId;
}
