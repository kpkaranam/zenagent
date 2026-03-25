import { Injectable } from '@nestjs/common';

/**
 * Stub record type for an API key response.
 */
export interface ApiKeyRecord {
  id: string;
  name: string;
  keyPrefix: string;
  scope: string;
  workspaceId: string;
  createdAt: string;
  lastUsedAt?: string;
  expiresAt?: string;
}

/**
 * Auth service.
 * Handles API key creation, listing, and revocation.
 *
 * TODO: Inject the Drizzle database client and implement real persistence.
 * TODO: Hash keys with SHA-256 before storing; return plain key only at creation.
 * TODO: Integrate @clerk/backend for JWT verification.
 */
@Injectable()
export class AuthService {
  /**
   * Create a new API key for the given workspace.
   * Returns the plain-text key — it will not be recoverable after this call.
   */
  async createApiKey(
    _workspaceId: string,
    _createdBy: string,
    _name: string,
    _scope: string,
    _expiresAt?: Date,
  ): Promise<{ record: ApiKeyRecord; plainKey: string }> {
    // TODO: implement
    return {
      record: {
        id: 'stub-id',
        name: _name,
        keyPrefix: 'za_live_',
        scope: _scope,
        workspaceId: _workspaceId,
        createdAt: new Date().toISOString(),
      },
      plainKey: 'za_live_stub_key',
    };
  }

  /**
   * List all active (non-revoked) API keys for a workspace.
   */
  async listApiKeys(_workspaceId: string): Promise<ApiKeyRecord[]> {
    // TODO: implement
    return [];
  }

  /**
   * Revoke an API key by setting its revokedAt timestamp.
   */
  async revokeApiKey(_id: string, _workspaceId: string): Promise<void> {
    // TODO: implement
  }

  /**
   * Validate an API key from an incoming request header.
   * Returns the associated workspace ID on success, throws on failure.
   */
  async validateApiKey(_rawKey: string): Promise<{ workspaceId: string; scope: string }> {
    // TODO: implement — hash the key, look it up, check expiry and revocation
    return { workspaceId: 'stub-workspace-id', scope: 'deploy' };
  }
}
