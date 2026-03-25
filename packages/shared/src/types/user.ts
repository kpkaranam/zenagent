/**
 * User, workspace, and membership shared TypeScript types and interfaces.
 * Authentication is handled by Clerk; these types represent the platform's
 * internal records that mirror Clerk user/organisation data.
 */

// ---------------------------------------------------------------------------
// Users
// ---------------------------------------------------------------------------

/** A platform user, mirroring a Clerk user record. */
export interface User {
  /** UUID primary key (internal). */
  id: string;
  /** Clerk user ID (used for auth lookups). */
  clerkId: string;
  /** Primary email address. */
  email: string;
  /** Display name (may be null until set). */
  name?: string;
  /** URL of the user's avatar image. */
  avatarUrl?: string;
  /** ISO-8601 creation timestamp. */
  createdAt: string;
  /** ISO-8601 last-updated timestamp. */
  updatedAt: string;
}

// ---------------------------------------------------------------------------
// Workspaces
// ---------------------------------------------------------------------------

/** Subscription plan tiers available for a workspace. */
export type WorkspacePlan = 'free' | 'pro' | 'team' | 'enterprise';

/** A workspace (tenant), mirroring a Clerk organisation record. */
export interface Workspace {
  /** UUID primary key. */
  id: string;
  /** Display name. */
  name: string;
  /** URL-safe unique slug used in routing and API paths. */
  slug: string;
  /** Clerk organisation ID, if the workspace is backed by a Clerk org. */
  clerkOrgId?: string;
  /** Current subscription plan. */
  plan: WorkspacePlan;
  /** ISO-8601 creation timestamp. */
  createdAt: string;
  /** ISO-8601 last-updated timestamp. */
  updatedAt: string;
}

// ---------------------------------------------------------------------------
// Memberships
// ---------------------------------------------------------------------------

/** Role a member holds within a workspace, controlling their permissions. */
export type MemberRole = 'owner' | 'editor' | 'viewer';

/** A membership record linking a user to a workspace with a given role. */
export interface Membership {
  /** UUID primary key. */
  id: string;
  /** UUID of the member user. */
  userId: string;
  /** UUID of the workspace. */
  workspaceId: string;
  /** The member's role within the workspace. */
  role: MemberRole;
  /** ISO-8601 creation timestamp. */
  createdAt: string;
}

// ---------------------------------------------------------------------------
// API keys
// ---------------------------------------------------------------------------

/** Scope of permissions granted to an API key. */
export type ApiKeyScope = 'readonly' | 'deploy' | 'admin';

/**
 * An API key used for programmatic access to the ZenAgent platform API.
 * The raw key value is only returned once at creation; thereafter only the
 * prefix and hash are stored.
 */
export interface ApiKey {
  /** UUID primary key. */
  id: string;
  /** UUID of the owning workspace. */
  workspaceId: string;
  /** UUID of the user who created the key. */
  createdBy: string;
  /** Human-readable label. */
  name: string;
  /**
   * First 8 characters of the raw key, shown in the UI for identification
   * (e.g. "za_live_").
   */
  keyPrefix: string;
  /** Permission scope. */
  scope: ApiKeyScope;
  /** ISO-8601 timestamp of the most recent use, if any. */
  lastUsedAt?: string;
  /** ISO-8601 timestamp when the key expires, if set. */
  expiresAt?: string;
  /** ISO-8601 timestamp when the key was revoked, if revoked. */
  revokedAt?: string;
  /** ISO-8601 creation timestamp. */
  createdAt: string;
}
