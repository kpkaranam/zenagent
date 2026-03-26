# ZenAgent Security & Compliance

Security is fundamental to ZenAgent. This guide covers authentication, encryption, data protection, and compliance.

## Table of Contents

1. [Authentication](#authentication)
2. [Data Encryption](#data-encryption)
3. [Tenant Isolation](#tenant-isolation)
4. [API Security](#api-security)
5. [Compliance & Standards](#compliance--standards)
6. [Security Best Practices](#security-best-practices)
7. [Incident Response](#incident-response)

---

## Authentication

### User Authentication

ZenAgent uses **Clerk** for user authentication:

- **Sign-up/Sign-in**: Email/password or social login
- **MFA**: Multi-factor authentication available
- **Session Management**: Secure JWT tokens
- **Automatic logoff**: Sessions expire after inactivity

#### Enabling MFA

1. Go to **Account Settings**
2. Click **Security**
3. Enable **Two-Factor Authentication**
4. Use authenticator app or SMS

### API Authentication

Two methods for programmatic access:

#### API Keys

For server-to-server communication:

```bash
curl https://api.zenagent.ai/v1/agents \
  -H "Authorization: Bearer zen_sk_prod_xxxx"
```

API keys are:
- **Scoped**: Limited to specific permissions
- **Revocable**: Can be deleted anytime
- **Rotatable**: Generate new keys without downtime
- **Audited**: All API key usage is logged

**Best Practices:**
- Create separate keys per environment (dev, staging, prod)
- Rotate keys every 90 days
- Delete unused keys
- Never commit keys to version control
- Store in environment variables or secrets manager

#### JWT Tokens

For user-initiated requests from web dashboard:

- **Issued by Clerk**: ZenAgent doesn't generate tokens
- **Short-lived**: Tokens expire in 1 hour
- **Refresh tokens**: Automatically renewed
- **Revoked on logout**: Immediately invalidated

### Workspace API Keys

Workspace-level API keys allow:

```bash
curl -X POST https://api.zenagent.ai/v1/agents \
  -H "Authorization: Bearer zen_sk_prod_workspace_xxxx" \
  -H "Content-Type: application/json" \
  -d '{"name":"Support Bot",...}'
```

#### Create API Key

1. Go to **Workspace Settings** → **API Keys**
2. Click **+ New Key**
3. Set:
   - **Name**: Descriptive name
   - **Scope**: Permissions (deploy, read, admin)
   - **Expiration**: Optional (never expires by default)

4. Copy the key (only shown once!)

#### Scopes

- **deploy**: Deploy and manage agents
- **read**: Read-only access to agents/conversations
- **admin**: Full workspace admin access
- **billing**: Manage billing and subscriptions

#### Rotate Keys

1. Generate a new key
2. Update your application with the new key
3. Delete the old key
4. No downtime

---

## Data Encryption

### Encryption at Rest

All sensitive data is encrypted using **AES-256-GCM**:

**What's encrypted:**
- API keys (workspace and LLM provider)
- Webhook secrets
- User passwords (via Clerk)
- Customer conversations
- Knowledge base documents
- User metadata

**Key management:**
- Master keys stored in AWS KMS
- Automatic key rotation
- Separate encryption keys per region

**Example:**
```
Stored: enc_v1:xxx[base64-encrypted-data]xxx
Decrypted at runtime: sk-proj-xxxx (LLM key)
```

### Encryption in Transit

All data in transit uses **TLS 1.3**:

```
https://api.zenagent.ai/v1/agents
                ^^^^
           Enforced HTTPS
```

**Requirements:**
- No unencrypted HTTP connections
- Valid SSL certificates
- Certificate pinning (optional)

### Webhook Signatures

Verify webhook authenticity using **HMAC-SHA256**:

```typescript
import crypto from 'crypto';

const signature = req.headers['x-webhook-signature'];
const timestamp = req.headers['x-webhook-timestamp'];
const body = req.rawBody;

const computed = crypto
  .createHmac('sha256', process.env.WEBHOOK_SECRET)
  .update(`${timestamp}.${body}`)
  .digest('hex');

if (computed !== signature) {
  res.status(401).send('Invalid signature');
}
```

### End-to-End Encryption (E2EE)

Sensitive conversations can use end-to-end encryption:

1. Enable in **Agent Settings** → **Security**
2. Conversations are encrypted client-side
3. Server can't read message content
4. Only agent and user can decrypt

---

## Tenant Isolation

ZenAgent is a multi-tenant SaaS platform. Each workspace is completely isolated:

### Data Isolation

**Database Level:**
- Separate database schemas per workspace
- Row-level security (RLS) enforced
- Queries automatically filtered by workspace

```sql
-- Query: SELECT * FROM conversations
-- Result: Only conversations for authenticated user's workspace
SELECT * FROM conversations
WHERE workspace_id = $1  -- Automatically added
```

**Application Level:**
- Every API request includes workspace context
- Authorization checks on every endpoint
- Cross-workspace queries forbidden

### Authentication Per Workspace

```typescript
// Only returns agents in user's workspace
GET /v1/agents
Authorization: Bearer [user-jwt]
// Workspace extracted from JWT claims

Response:
{
  "data": [agents in user's workspace only]
}
```

### Storage Isolation

**File Storage:**
- Documents stored in workspace-specific S3 paths
- Bucket policies prevent cross-workspace access
- Signed URLs expire after 1 hour

### Network Isolation

- No shared resources between workspaces
- Separate API gateway instances (optional)
- DDoS protection per workspace

### Cross-Workspace Prevention

Any attempt to access another workspace fails:

```bash
# User is in workspace A
curl https://api.zenagent.ai/v1/agents/agent_xyz \
  -H "Authorization: Bearer [jwt for workspace A]"

# agent_xyz belongs to workspace B
# Result: 403 Forbidden - "Not authorized to access this agent"
```

---

## API Security

### Rate Limiting

Prevents abuse and DoS attacks:

**Default Limits:**
- **Authenticated users**: 1,000 requests/hour
- **API keys**: 5,000 requests/hour
- **Per endpoint**: Some endpoints have stricter limits

**Response Headers:**
```http
X-RateLimit-Limit: 1000
X-RateLimit-Remaining: 950
X-RateLimit-Reset: 1648296000
```

**Exceeding limit:**
```http
HTTP 429 Too Many Requests
Retry-After: 60
```

### Input Validation

All inputs are validated server-side:

```typescript
POST /v1/agents
{
  "name": "<script>alert('xss')</script>"  // REJECTED
  // Error: name contains invalid characters
}
```

**Validation includes:**
- Type checking
- Length limits
- Pattern matching
- XSS/SQL injection prevention
- File type validation

### CORS Security

Cross-Origin Resource Sharing (CORS) is restricted:

**Allowed Origins:**
- Your configured domains
- ZenAgent dashboard
- Approved partners

**Blocked:**
- Arbitrary domains
- Data exfiltration
- Browser-based attacks

### CSRF Protection

Prevents Cross-Site Request Forgery:

- State tokens on all form submissions
- SameSite cookie policy
- Origin validation on all mutations

---

## Compliance & Standards

### GDPR (EU General Data Protection Regulation)

ZenAgent complies with GDPR requirements:

#### User Data Rights

Users can:
1. **Access** their personal data
2. **Correct** inaccurate data
3. **Delete** their data (right to be forgotten)
4. **Export** their data
5. **Restrict processing** of their data
6. **Withdraw consent** at any time

**Exercise Rights:**
1. Go to **Account Settings**
2. Click **Privacy & Data**
3. Select option:
   - Download My Data
   - Delete My Account
   - Restrict Processing

#### Data Processing

- **Legitimate interest**: Service improvement
- **Consent**: Email marketing (opt-in)
- **Legal requirement**: Billing and compliance
- **Data retention**: Deleted after 30 days (encrypted backups 1 year)

#### Data Processing Agreement (DPA)

Available for enterprise customers:
- Covers data processing obligations
- Includes standard contractual clauses
- Addresses data processor requirements

### CCPA (California Consumer Privacy Act)

ZenAgent complies with CCPA:

- California residents can request data deletion
- Right to know what data we collect
- Right to opt-out of sale (we don't sell data)
- Non-discrimination for exercising rights

**Process:**
1. Submit request via privacy@zenagent.ai
2. Verify identity
3. Fulfill within 45 days

### HIPAA (Health Insurance Portability & Accountability Act)

For healthcare organizations:

- **Business Associate Agreement (BAA)** available
- Encryption at rest and in transit
- Access audit logs
- Secure deletion procedures

Contact: compliance@zenagent.ai

### SOC 2 Type II

ZenAgent is working toward SOC 2 Type II certification:

**Controls:**
- Security: Intrusion detection, vulnerability scanning
- Availability: 99.95% uptime SLA
- Processing integrity: Data accuracy and completeness
- Confidentiality: Encryption and access controls
- Privacy: Data handling practices

Audit reports available under NDA.

### Data Retention

Data is retained according to:

**Active Data:**
- Conversations: 90 days (configurable)
- Knowledge base documents: Until deleted
- User accounts: Until account deletion
- API keys: Until revoked

**Backup:**
- Encrypted backups: 1 year
- Disaster recovery copies: 30 days
- Audit logs: 2 years

**Deleted Data:**
- Soft deleted: 30 days recovery window
- Hard deleted: Cryptographically shredded
- Backups: Removed after retention expires

---

## Security Best Practices

### For Users

#### Account Security

1. **Use strong passwords**
   - 16+ characters
   - Mix of upper, lower, numbers, symbols
   - Unique for each service

2. **Enable MFA**
   - Go to **Account Settings** → **Security**
   - Enable two-factor authentication
   - Use authenticator app (more secure than SMS)

3. **Review login activity**
   - Check **Security** → **Login History**
   - Log out of unknown devices
   - Report suspicious activity

#### API Key Security

1. **Create scoped keys**
   ```bash
   # Good: Limited to deploy
   Key 1: deploy API key (production deployment)
   Key 2: read API key (CI/CD logging)
   Key 3: admin key (local development only)

   # Bad: Single all-access key used everywhere
   ```

2. **Store securely**
   ```bash
   # Use secrets manager
   export ZENAGENT_API_KEY=$(aws secretsmanager get-secret-value --secret-id zenagent/api-key --query SecretString --output text)

   # Use environment variables (local development)
   export ZENAGENT_API_KEY="zen_sk_prod_..."

   # Use .env (development only, never commit)
   ZENAGENT_API_KEY=zen_sk_prod_...
   ```

3. **Rotate regularly**
   - Generate new key
   - Update applications
   - Delete old key
   - Do every 90 days

#### LLM API Key Security

1. **Encrypt keys in ZenAgent**
   - Keys are AES-256-GCM encrypted
   - Never visible after initial entry
   - Never logged or transmitted in clear text

2. **Never paste keys into system prompts**
   ```typescript
   // WRONG: Key exposed in logs and history
   systemPrompt: "Use API key sk-proj-xxxx to call the API"

   // RIGHT: Pass key separately
   const apiKey = process.env.EXTERNAL_API_KEY;
   // Use in tool handler
   ```

3. **Rotate external API keys periodically**

### For Organizations

#### Workspace Security

1. **Use SAML/SSO for teams**
   - Centralized authentication
   - Automatic provisioning/deprovisioning
   - Compliance reporting

2. **Implement role-based access**
   - Owner: Full access
   - Editor: Create/edit agents
   - Viewer: Read-only access

3. **Audit API usage**
   - Monitor API key usage
   - Alert on suspicious patterns
   - Review access logs

#### Data Security

1. **Enable E2E encryption** for sensitive conversations
2. **Restrict knowledge base documents** to specific team members
3. **Audit tool access** (which tools can access which systems)
4. **Implement IP whitelisting** (enterprise)

#### Incident Response

1. Detect unusual activity
2. Revoke compromised API keys immediately
3. Notify affected users
4. Review audit logs
5. Implement preventive measures

---

## Incident Response

### Report Security Issues

**Responsible Disclosure:**

Found a vulnerability? Report to: security@zenagent.ai

**Include:**
- Vulnerability description
- Steps to reproduce
- Potential impact
- Your contact information (optional)

**We will:**
- Acknowledge receipt within 24 hours
- Provide estimated timeline for fix
- Keep you updated on progress
- Credit you in the security advisory (if desired)

**Do not:**
- Publicly disclose the vulnerability
- Access data beyond what's needed to verify
- Cause service disruption
- Demand payment for disclosure

### Security Advisories

Critical vulnerabilities are announced via:
1. Security mailing list: security@zenagent.ai
2. Status page: https://status.zenagent.ai
3. GitHub releases: https://github.com/zenagent/zenagent

### Breach Notification

If a breach occurs:

**Users will be notified within 72 hours with:**
- What data was affected
- When the breach occurred
- What we're doing about it
- Recommended user actions

---

## Compliance Checklist

- [x] Encryption at rest (AES-256)
- [x] Encryption in transit (TLS 1.3)
- [x] Multi-factor authentication
- [x] Role-based access control
- [x] Audit logging (2 year retention)
- [x] Data retention policies
- [x] Vendor security assessments
- [x] Penetration testing (annual)
- [x] GDPR compliance
- [x] CCPA compliance
- [x] SOC 2 Type II (in progress)
- [ ] ISO 27001 (planned)
- [ ] HIPAA compliance (on request)

---

## Questions?

- **Security**: security@zenagent.ai
- **Compliance**: compliance@zenagent.ai
- **Privacy**: privacy@zenagent.ai
- **Support**: support@zenagent.ai

For critical security issues, call: +1-855-ZENAGENT (available 24/7)
