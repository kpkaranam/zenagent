/**
 * Mock data for UI development.
 * Mirrors the seed data shapes defined in the shared types.
 * Replace with real API calls when the backend is connected.
 */

import type { Agent, AgentVersion, AgentConfig } from "@zenagent/shared";
import type { ApiKey } from "@zenagent/shared";

// ---------------------------------------------------------------------------
// Workspace
// ---------------------------------------------------------------------------

export const MOCK_WORKSPACE = {
  id: "ws_01hx9k2m3n4p5q6r7s8t9u0v",
  name: "Acme Corp",
  slug: "acme-corp",
  plan: "pro" as const,
  createdAt: "2025-11-01T09:00:00.000Z",
  updatedAt: "2026-01-15T14:22:00.000Z",
};

// ---------------------------------------------------------------------------
// Team members
// ---------------------------------------------------------------------------

export interface MockMember {
  id: string;
  userId: string;
  workspaceId: string;
  role: "owner" | "editor" | "viewer";
  createdAt: string;
  user: {
    id: string;
    name: string;
    email: string;
    avatarUrl?: string;
  };
}

export const MOCK_MEMBERS: MockMember[] = [
  {
    id: "mem_01",
    userId: "usr_01",
    workspaceId: "ws_01hx9k2m3n4p5q6r7s8t9u0v",
    role: "owner",
    createdAt: "2025-11-01T09:00:00.000Z",
    user: {
      id: "usr_01",
      name: "Alex Rivera",
      email: "alex@acme.com",
      avatarUrl: undefined,
    },
  },
  {
    id: "mem_02",
    userId: "usr_02",
    workspaceId: "ws_01hx9k2m3n4p5q6r7s8t9u0v",
    role: "editor",
    createdAt: "2025-11-15T11:30:00.000Z",
    user: {
      id: "usr_02",
      name: "Jordan Chen",
      email: "jordan@acme.com",
      avatarUrl: undefined,
    },
  },
  {
    id: "mem_03",
    userId: "usr_03",
    workspaceId: "ws_01hx9k2m3n4p5q6r7s8t9u0v",
    role: "viewer",
    createdAt: "2025-12-03T08:15:00.000Z",
    user: {
      id: "usr_03",
      name: "Sam Patel",
      email: "sam@acme.com",
      avatarUrl: undefined,
    },
  },
  {
    id: "mem_04",
    userId: "usr_04",
    workspaceId: "ws_01hx9k2m3n4p5q6r7s8t9u0v",
    role: "editor",
    createdAt: "2026-01-10T16:45:00.000Z",
    user: {
      id: "usr_04",
      name: "Morgan Lee",
      email: "morgan@acme.com",
      avatarUrl: undefined,
    },
  },
];

// The current user ID for "(you)" labelling
export const CURRENT_USER_ID = "usr_01";

// ---------------------------------------------------------------------------
// API keys
// ---------------------------------------------------------------------------

export const MOCK_API_KEYS: ApiKey[] = [
  {
    id: "key_01",
    workspaceId: "ws_01hx9k2m3n4p5q6r7s8t9u0v",
    createdBy: "usr_01",
    name: "Production Deploy",
    keyPrefix: "za_live_",
    scope: "deploy",
    lastUsedAt: "2026-03-20T10:00:00.000Z",
    createdAt: "2025-12-01T12:00:00.000Z",
  },
  {
    id: "key_02",
    workspaceId: "ws_01hx9k2m3n4p5q6r7s8t9u0v",
    createdBy: "usr_01",
    name: "CI / CD Pipeline",
    keyPrefix: "za_live_",
    scope: "readonly",
    lastUsedAt: "2026-03-24T06:30:00.000Z",
    createdAt: "2026-01-05T09:00:00.000Z",
  },
  {
    id: "key_03",
    workspaceId: "ws_01hx9k2m3n4p5q6r7s8t9u0v",
    createdBy: "usr_02",
    name: "Local Dev",
    keyPrefix: "za_test_",
    scope: "admin",
    lastUsedAt: undefined,
    createdAt: "2026-02-14T17:00:00.000Z",
  },
];

// ---------------------------------------------------------------------------
// LLM provider keys (frontend-only shape — backend stores these differently)
// ---------------------------------------------------------------------------

export interface MockLlmProviderKey {
  id: string;
  provider: "openai" | "anthropic" | "google";
  label: string;
  maskedKey: string;
  isDefault: boolean;
  addedAt: string;
}

export const MOCK_LLM_KEYS: MockLlmProviderKey[] = [
  {
    id: "llmkey_01",
    provider: "openai",
    label: "OpenAI",
    maskedKey: "sk-...4f9a",
    isDefault: true,
    addedAt: "2025-11-02T10:00:00.000Z",
  },
  {
    id: "llmkey_02",
    provider: "anthropic",
    label: "Anthropic",
    maskedKey: "sk-ant-...b2c1",
    isDefault: false,
    addedAt: "2025-12-10T14:30:00.000Z",
  },
];

// ---------------------------------------------------------------------------
// Agents
// ---------------------------------------------------------------------------

const SUPPORT_CONFIG: AgentConfig = {
  name: "Customer Support Agent",
  description:
    "Handles tier-1 customer queries, order tracking, and returns processing with warm, professional tone.",
  systemPrompt:
    "You are a helpful customer support agent for Acme Corp. Your job is to assist customers with their queries about orders, products, and returns. Always be polite, concise, and escalate to a human when you cannot resolve the issue.",
  llm: {
    provider: "openai",
    model: "gpt-4o",
    temperature: 0.3,
    maxTokens: 1024,
  },
  memory: { strategy: "sliding-window", maxMessages: 20 },
  channels: {
    web: { enabled: true, theme: { primaryColor: "#6366f1", backgroundColor: "#ffffff", textColor: "#111827", position: "bottom-right" } },
    slack: { enabled: false },
  },
};

const SALES_CONFIG: AgentConfig = {
  name: "Sales Qualifier",
  description:
    "Qualifies inbound leads through conversational questions and books demos with the sales team.",
  systemPrompt:
    "You are a sales development representative for Acme Corp. Your goal is to qualify inbound leads by asking about their use case, team size, and budget, then schedule a demo call with the appropriate account executive.",
  llm: {
    provider: "anthropic",
    model: "claude-3-5-sonnet-20241022",
    temperature: 0.7,
    maxTokens: 2048,
  },
  memory: { strategy: "summary", maxMessages: 50 },
  channels: {
    web: { enabled: true },
    slack: { enabled: true },
  },
};

const ONBOARDING_CONFIG: AgentConfig = {
  name: "Onboarding Assistant",
  description:
    "Guides new users through product setup, answers how-to questions, and surfaces relevant documentation.",
  systemPrompt:
    "You are an onboarding assistant helping new Acme Corp customers get started. Walk them through setup step by step, answer questions about features, and link to relevant help articles. Keep responses brief and action-oriented.",
  llm: {
    provider: "openai",
    model: "gpt-4o-mini",
    temperature: 0.5,
    maxTokens: 512,
  },
  memory: { strategy: "full" },
  channels: {
    web: { enabled: true },
  },
};

const ANALYTICS_CONFIG: AgentConfig = {
  name: "Analytics Reporter",
  description: "Generates natural-language summaries of dashboard metrics on a scheduled cadence.",
  systemPrompt:
    "You are an analytics assistant. Given structured metric data, produce clear, concise business summaries suitable for executive stakeholders. Highlight trends, anomalies, and actionable insights.",
  llm: {
    provider: "google",
    model: "gemini-1.5-pro",
    temperature: 0.2,
    maxTokens: 4096,
  },
  memory: { strategy: "sliding-window", maxMessages: 5 },
};

export const MOCK_AGENTS: Agent[] = [
  {
    id: "agent_01",
    workspaceId: "ws_01hx9k2m3n4p5q6r7s8t9u0v",
    name: "Customer Support Agent",
    slug: "customer-support",
    description: SUPPORT_CONFIG.description,
    status: "active",
    activeVersionId: "ver_01_v3",
    createdAt: "2025-11-05T09:00:00.000Z",
    updatedAt: "2026-03-10T14:00:00.000Z",
  },
  {
    id: "agent_02",
    workspaceId: "ws_01hx9k2m3n4p5q6r7s8t9u0v",
    name: "Sales Qualifier",
    slug: "sales-qualifier",
    description: SALES_CONFIG.description,
    status: "active",
    activeVersionId: "ver_02_v2",
    createdAt: "2025-12-01T10:30:00.000Z",
    updatedAt: "2026-02-20T11:00:00.000Z",
  },
  {
    id: "agent_03",
    workspaceId: "ws_01hx9k2m3n4p5q6r7s8t9u0v",
    name: "Onboarding Assistant",
    slug: "onboarding-assistant",
    description: ONBOARDING_CONFIG.description,
    status: "inactive",
    activeVersionId: undefined,
    createdAt: "2026-01-10T08:00:00.000Z",
    updatedAt: "2026-01-15T09:30:00.000Z",
  },
  {
    id: "agent_04",
    workspaceId: "ws_01hx9k2m3n4p5q6r7s8t9u0v",
    name: "Analytics Reporter",
    slug: "analytics-reporter",
    description: ANALYTICS_CONFIG.description,
    status: "draft",
    activeVersionId: undefined,
    createdAt: "2026-02-28T16:00:00.000Z",
    updatedAt: "2026-03-01T10:00:00.000Z",
  },
  {
    id: "agent_05",
    workspaceId: "ws_01hx9k2m3n4p5q6r7s8t9u0v",
    name: "Legacy FAQ Bot",
    slug: "legacy-faq",
    description: "Original FAQ bot from 2024. Replaced by Customer Support Agent.",
    status: "archived",
    activeVersionId: undefined,
    createdAt: "2024-06-01T00:00:00.000Z",
    updatedAt: "2025-10-31T23:59:00.000Z",
  },
];

// ---------------------------------------------------------------------------
// Agent versions
// ---------------------------------------------------------------------------

export const MOCK_AGENT_VERSIONS: Record<string, AgentVersion[]> = {
  agent_01: [
    {
      id: "ver_01_v3",
      agentId: "agent_01",
      version: 3,
      config: SUPPORT_CONFIG,
      status: "active",
      deployedBy: "usr_01",
      commitMessage: "Tighten escalation rules; add return-policy knowledge",
      createdAt: "2026-03-10T14:00:00.000Z",
    },
    {
      id: "ver_01_v2",
      agentId: "agent_01",
      version: 2,
      config: { ...SUPPORT_CONFIG, name: "Customer Support Agent v2" },
      status: "inactive",
      deployedBy: "usr_02",
      commitMessage: "Improve tone for refund queries",
      createdAt: "2026-01-22T11:00:00.000Z",
    },
    {
      id: "ver_01_v1",
      agentId: "agent_01",
      version: 1,
      config: { ...SUPPORT_CONFIG, name: "Customer Support Agent v1" },
      status: "inactive",
      deployedBy: "usr_01",
      commitMessage: "Initial deployment",
      createdAt: "2025-11-10T09:30:00.000Z",
    },
  ],
  agent_02: [
    {
      id: "ver_02_v2",
      agentId: "agent_02",
      version: 2,
      config: SALES_CONFIG,
      status: "active",
      deployedBy: "usr_01",
      commitMessage: "Add budget qualifying questions",
      createdAt: "2026-02-20T11:00:00.000Z",
    },
    {
      id: "ver_02_v1",
      agentId: "agent_02",
      version: 1,
      config: { ...SALES_CONFIG, name: "Sales Qualifier v1" },
      status: "inactive",
      deployedBy: "usr_02",
      commitMessage: "Initial deployment",
      createdAt: "2025-12-05T14:00:00.000Z",
    },
  ],
  agent_03: [
    {
      id: "ver_03_v1",
      agentId: "agent_03",
      version: 1,
      config: ONBOARDING_CONFIG,
      status: "inactive",
      deployedBy: "usr_01",
      commitMessage: "Initial draft",
      createdAt: "2026-01-15T09:30:00.000Z",
    },
  ],
  agent_04: [],
  agent_05: [],
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Returns the channels a given agent config has enabled. */
export function getEnabledChannels(config: AgentConfig | undefined): string[] {
  if (!config?.channels) return [];
  const channels: string[] = [];
  if (config.channels.web?.enabled) channels.push("Web");
  if (config.channels.slack?.enabled) channels.push("Slack");
  return channels;
}

/** Returns the active version config for an agent, if any. */
export function getActiveVersionConfig(agentId: string): AgentConfig | undefined {
  const versions = MOCK_AGENT_VERSIONS[agentId] ?? [];
  return versions.find((v) => v.status === "active")?.config;
}

/** Format an ISO date string to a human-readable short form. */
export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

// ---------------------------------------------------------------------------
// Knowledge Base
// ---------------------------------------------------------------------------

export type KbDocumentStatus = "pending" | "processing" | "indexed" | "failed";
export type KbDocumentType = "pdf" | "txt" | "md" | "docx" | "csv" | "json";

export interface KbChunk {
  id: string;
  documentId: string;
  index: number;
  content: string;
  tokenCount: number;
}

export interface KbDocument {
  id: string;
  kbId: string;
  fileName: string;
  fileType: KbDocumentType;
  fileSizeBytes: number;
  status: KbDocumentStatus;
  chunkCount: number;
  uploadedAt: string;
  indexedAt?: string;
  error?: string;
}

export interface KnowledgeBase {
  id: string;
  agentId: string;
  name: string;
  embeddingModel: string;
  chunkSize: number;
  chunkOverlap: number;
  totalDocuments: number;
  totalChunks: number;
  lastUpdatedAt: string;
  createdAt: string;
}

export const MOCK_KNOWLEDGE_BASES: Record<string, KnowledgeBase> = {
  agent_01: {
    id: "kb_01",
    agentId: "agent_01",
    name: "Customer Support Knowledge Base",
    embeddingModel: "text-embedding-3-small",
    chunkSize: 512,
    chunkOverlap: 64,
    totalDocuments: 4,
    totalChunks: 142,
    lastUpdatedAt: "2026-03-18T10:30:00.000Z",
    createdAt: "2025-11-10T09:00:00.000Z",
  },
  agent_02: {
    id: "kb_02",
    agentId: "agent_02",
    name: "Sales Playbook & Pricing",
    embeddingModel: "text-embedding-ada-002",
    chunkSize: 1024,
    chunkOverlap: 128,
    totalDocuments: 2,
    totalChunks: 58,
    lastUpdatedAt: "2026-02-25T14:00:00.000Z",
    createdAt: "2025-12-05T11:00:00.000Z",
  },
};

export const MOCK_KB_DOCUMENTS: Record<string, KbDocument[]> = {
  kb_01: [
    {
      id: "doc_01",
      kbId: "kb_01",
      fileName: "return-policy-2026.pdf",
      fileType: "pdf",
      fileSizeBytes: 245760,
      status: "indexed",
      chunkCount: 38,
      uploadedAt: "2026-03-18T10:15:00.000Z",
      indexedAt: "2026-03-18T10:28:00.000Z",
    },
    {
      id: "doc_02",
      kbId: "kb_01",
      fileName: "faq-shipping-v3.md",
      fileType: "md",
      fileSizeBytes: 18432,
      status: "indexed",
      chunkCount: 29,
      uploadedAt: "2026-03-10T08:00:00.000Z",
      indexedAt: "2026-03-10T08:02:00.000Z",
    },
    {
      id: "doc_03",
      kbId: "kb_01",
      fileName: "product-catalog-q1.csv",
      fileType: "csv",
      fileSizeBytes: 512000,
      status: "processing",
      chunkCount: 0,
      uploadedAt: "2026-03-26T09:45:00.000Z",
    },
    {
      id: "doc_04",
      kbId: "kb_01",
      fileName: "escalation-matrix.docx",
      fileType: "docx",
      fileSizeBytes: 87040,
      status: "failed",
      chunkCount: 0,
      uploadedAt: "2026-03-15T14:20:00.000Z",
      error: "Document parsing failed: unsupported encoding",
    },
    {
      id: "doc_05",
      kbId: "kb_01",
      fileName: "terms-of-service.txt",
      fileType: "txt",
      fileSizeBytes: 32768,
      status: "indexed",
      chunkCount: 75,
      uploadedAt: "2026-01-20T12:00:00.000Z",
      indexedAt: "2026-01-20T12:01:30.000Z",
    },
  ],
  kb_02: [
    {
      id: "doc_06",
      kbId: "kb_02",
      fileName: "sales-playbook-2026.pdf",
      fileType: "pdf",
      fileSizeBytes: 1048576,
      status: "indexed",
      chunkCount: 44,
      uploadedAt: "2026-02-25T13:50:00.000Z",
      indexedAt: "2026-02-25T13:58:00.000Z",
    },
    {
      id: "doc_07",
      kbId: "kb_02",
      fileName: "pricing-tiers.json",
      fileType: "json",
      fileSizeBytes: 4096,
      status: "indexed",
      chunkCount: 14,
      uploadedAt: "2026-02-20T10:00:00.000Z",
      indexedAt: "2026-02-20T10:00:45.000Z",
    },
  ],
};

export const MOCK_KB_CHUNKS: Record<string, KbChunk[]> = {
  doc_01: [
    {
      id: "chunk_01_001",
      documentId: "doc_01",
      index: 0,
      content:
        "Acme Corp accepts returns within 30 days of purchase for most items. Items must be in original condition with all packaging intact. To initiate a return, customers should contact support@acme.com or use the online returns portal at returns.acme.com.",
      tokenCount: 52,
    },
    {
      id: "chunk_01_002",
      documentId: "doc_01",
      index: 1,
      content:
        "Non-returnable items include: digital downloads, personalized products, perishable goods, and items marked as final sale. Gift cards cannot be returned or exchanged for cash value in any jurisdiction.",
      tokenCount: 41,
    },
    {
      id: "chunk_01_003",
      documentId: "doc_01",
      index: 2,
      content:
        "Refunds are processed within 5-7 business days after the returned item is received at our warehouse. The refund will be issued to the original payment method. Shipping costs are non-refundable unless the return is due to our error.",
      tokenCount: 49,
    },
  ],
  doc_02: [
    {
      id: "chunk_02_001",
      documentId: "doc_02",
      index: 0,
      content:
        "Standard shipping takes 3-5 business days within the continental US. Expedited shipping (1-2 business days) is available for an additional fee. Free standard shipping is offered on orders over $50.",
      tokenCount: 44,
    },
    {
      id: "chunk_02_002",
      documentId: "doc_02",
      index: 1,
      content:
        "International shipping is available to 45+ countries. Delivery times vary by destination, typically 7-21 business days. Customers are responsible for any import duties or taxes levied by their country.",
      tokenCount: 43,
    },
  ],
};

/** Format bytes to human-readable file size string. */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
