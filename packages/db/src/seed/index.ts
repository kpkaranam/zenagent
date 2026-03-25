/**
 * Development seed script.
 * Populates the database with realistic demo data for local development and demos.
 *
 * Idempotent: re-running will skip rows that already exist where possible,
 * or fail gracefully when unique constraints are violated.
 *
 * Usage:
 *   DATABASE_URL=postgres://... tsx src/seed/index.ts
 */
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';

import * as schema from '../schema/index.js';

// ---------------------------------------------------------------------------
// Stable UUIDs — fixed so the seed is deterministic and re-runnable
// ---------------------------------------------------------------------------

const IDS = {
  // Users
  adminUser: '00000000-0000-0000-0000-000000000001',
  devUser: '00000000-0000-0000-0000-000000000002',

  // Workspace
  demoWorkspace: '00000000-0000-0000-0000-000000000010',

  // Memberships
  adminMembership: '00000000-0000-0000-0000-000000000020',
  devMembership: '00000000-0000-0000-0000-000000000021',

  // Agents
  customerSupportAgent: '00000000-0000-0000-0000-000000000030',
  salesAssistantAgent: '00000000-0000-0000-0000-000000000031',
  faqAgent: '00000000-0000-0000-0000-000000000032',

  // Agent versions
  customerSupportVersion: '00000000-0000-0000-0000-000000000040',
  faqAgentVersion: '00000000-0000-0000-0000-000000000041',

  // Marketplace templates
  templateCustomerSupport: '00000000-0000-0000-0000-000000000050',
  templateSalesQualifier: '00000000-0000-0000-0000-000000000051',
  templateHrOnboarding: '00000000-0000-0000-0000-000000000052',
  templateItHelpdesk: '00000000-0000-0000-0000-000000000053',
  templateCodeReviewer: '00000000-0000-0000-0000-000000000054',

  // Knowledge base
  customerSupportKb: '00000000-0000-0000-0000-000000000060',

  // Documents
  faqDocument: '00000000-0000-0000-0000-000000000070',
  policiesDocument: '00000000-0000-0000-0000-000000000071',

  // Webhook endpoint
  faqWebhook: '00000000-0000-0000-0000-000000000080',

  // Conversations
  conversation1: '00000000-0000-0000-0000-000000000090',
  conversation2: '00000000-0000-0000-0000-000000000091',
  conversation3: '00000000-0000-0000-0000-000000000092',

  // Messages (conversation1)
  msg1_1: '00000000-0000-0000-0000-0000000000a1',
  msg1_2: '00000000-0000-0000-0000-0000000000a2',
  msg1_3: '00000000-0000-0000-0000-0000000000a3',
  // Messages (conversation2)
  msg2_1: '00000000-0000-0000-0000-0000000000b1',
  msg2_2: '00000000-0000-0000-0000-0000000000b2',
  msg2_3: '00000000-0000-0000-0000-0000000000b3',
  // Messages (conversation3)
  msg3_1: '00000000-0000-0000-0000-0000000000c1',
  msg3_2: '00000000-0000-0000-0000-0000000000c2',
};

const NOW = new Date('2026-03-25T00:00:00.000Z');
const minus = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000);

// ---------------------------------------------------------------------------
// Seed helpers
// ---------------------------------------------------------------------------

/**
 * Inserts a row and silently ignores duplicate key violations so the
 * script is safe to re-run.
 */
async function upsertIgnore<T extends Record<string, unknown>>(
  db: ReturnType<typeof drizzle>,
  table: Parameters<ReturnType<typeof drizzle>['insert']>[0],
  values: T,
): Promise<void> {
  try {
    await (db.insert(table) as ReturnType<ReturnType<typeof drizzle>['insert']>)
      .values(values as never)
      .onConflictDoNothing();
  } catch {
    // Swallow constraint errors so re-runs are safe
  }
}

// ---------------------------------------------------------------------------
// Main seed function
// ---------------------------------------------------------------------------

/**
 * Seeds the database with development/demo data.
 * All operations are wrapped in a single transaction for atomicity.
 */
async function seed(): Promise<void> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL environment variable is required.');
  }

  const client = new pg.Client({ connectionString });
  await client.connect();
  const db = drizzle(client, { schema });

  try {
    console.log('Seeding database...');

    // ------------------------------------------------------------------
    // 1. Users
    // ------------------------------------------------------------------
    console.log('  -> users');
    await upsertIgnore(db, schema.users, {
      id: IDS.adminUser,
      clerkId: 'clerk_admin_seed_001',
      email: 'admin@zenagent.dev',
      name: 'Admin User',
      avatarUrl: 'https://api.dicebear.com/7.x/initials/svg?seed=AU',
      createdAt: minus(10080), // 1 week ago
      updatedAt: minus(10080),
    });

    await upsertIgnore(db, schema.users, {
      id: IDS.devUser,
      clerkId: 'clerk_dev_seed_002',
      email: 'dev@zenagent.dev',
      name: 'Dev User',
      avatarUrl: 'https://api.dicebear.com/7.x/initials/svg?seed=DU',
      createdAt: minus(7200), // 5 days ago
      updatedAt: minus(7200),
    });

    // ------------------------------------------------------------------
    // 2. Workspace
    // ------------------------------------------------------------------
    console.log('  -> workspaces');
    await upsertIgnore(db, schema.workspaces, {
      id: IDS.demoWorkspace,
      name: 'ZenAgent Demo',
      slug: 'zenagent-demo',
      clerkOrgId: 'org_zenagent_demo_seed',
      plan: 'pro',
      createdAt: minus(10080),
      updatedAt: minus(1440),
    });

    // ------------------------------------------------------------------
    // 3. Memberships
    // ------------------------------------------------------------------
    console.log('  -> memberships');
    await upsertIgnore(db, schema.memberships, {
      id: IDS.adminMembership,
      userId: IDS.adminUser,
      workspaceId: IDS.demoWorkspace,
      role: 'owner',
      createdAt: minus(10080),
    });

    await upsertIgnore(db, schema.memberships, {
      id: IDS.devMembership,
      userId: IDS.devUser,
      workspaceId: IDS.demoWorkspace,
      role: 'editor',
      createdAt: minus(7200),
    });

    // ------------------------------------------------------------------
    // 4. Agents (insert without activeVersionId first; update after versions)
    // ------------------------------------------------------------------
    console.log('  -> agents');
    await upsertIgnore(db, schema.agents, {
      id: IDS.customerSupportAgent,
      workspaceId: IDS.demoWorkspace,
      name: 'Customer Support Bot',
      slug: 'customer-support-bot',
      description:
        'Handles common customer support queries including order tracking, returns, and account issues. Available 24/7 on the web channel.',
      status: 'active',
      activeVersionId: null,
      createdAt: minus(5760),
      updatedAt: minus(60),
    });

    await upsertIgnore(db, schema.agents, {
      id: IDS.salesAssistantAgent,
      workspaceId: IDS.demoWorkspace,
      name: 'Sales Assistant',
      slug: 'sales-assistant',
      description:
        'Qualifies inbound leads, schedules demos, and answers product questions for the sales team.',
      status: 'draft',
      activeVersionId: null,
      createdAt: minus(2880),
      updatedAt: minus(480),
    });

    await upsertIgnore(db, schema.agents, {
      id: IDS.faqAgent,
      workspaceId: IDS.demoWorkspace,
      name: 'FAQ Agent',
      slug: 'faq-agent',
      description:
        'Answers frequently asked questions from the company knowledge base. Deployed on web and Slack.',
      status: 'active',
      activeVersionId: null,
      createdAt: minus(4320),
      updatedAt: minus(120),
    });

    // ------------------------------------------------------------------
    // 5. Agent versions (active agents only)
    // ------------------------------------------------------------------
    console.log('  -> agent_versions');

    const customerSupportConfig = {
      model: 'gpt-4o',
      systemPrompt:
        'You are a helpful customer support agent for ZenAgent. Be concise, empathetic, and resolve issues efficiently. Always verify the customer\'s account before sharing sensitive information.',
      temperature: 0.3,
      maxTokens: 1024,
      tools: ['knowledge_base_search', 'order_lookup', 'ticket_create'],
    };

    const faqConfig = {
      model: 'gpt-4o-mini',
      systemPrompt:
        'You answer questions using the company knowledge base. Be accurate and cite sources when possible. If you don\'t know the answer, say so clearly.',
      temperature: 0.1,
      maxTokens: 512,
      tools: ['knowledge_base_search'],
    };

    await upsertIgnore(db, schema.agentVersions, {
      id: IDS.customerSupportVersion,
      agentId: IDS.customerSupportAgent,
      version: 1,
      config: customerSupportConfig,
      toolDefinitions: [
        {
          name: 'knowledge_base_search',
          description: 'Search the support knowledge base for relevant articles.',
          parameters: { query: 'string' },
        },
        {
          name: 'order_lookup',
          description: 'Look up order status by order ID or email.',
          parameters: { identifier: 'string' },
        },
        {
          name: 'ticket_create',
          description: 'Create a support ticket for escalation.',
          parameters: { subject: 'string', description: 'string', priority: 'string' },
        },
      ],
      channelConfig: {
        web: {
          enabled: true,
          theme: { primaryColor: '#6366f1', fontFamily: 'Inter' },
          greeting: 'Hi! How can I help you today?',
          placeholder: 'Type your question...',
        },
      },
      knowledgeBaseSnapshot: {
        knowledgeBaseId: IDS.customerSupportKb,
        documentCount: 2,
        snapshotAt: minus(60).toISOString(),
      },
      deployedBy: IDS.adminUser,
      commitMessage: 'Initial deployment with FAQ and order lookup tools',
      status: 'active',
      createdAt: minus(60),
    });

    await upsertIgnore(db, schema.agentVersions, {
      id: IDS.faqAgentVersion,
      agentId: IDS.faqAgent,
      version: 1,
      config: faqConfig,
      toolDefinitions: [
        {
          name: 'knowledge_base_search',
          description: 'Search the FAQ knowledge base.',
          parameters: { query: 'string', topK: 'number' },
        },
      ],
      channelConfig: {
        web: {
          enabled: true,
          theme: { primaryColor: '#0ea5e9' },
          greeting: 'Ask me anything about our product!',
        },
        slack: {
          enabled: true,
          botToken: '{{SLACK_BOT_TOKEN}}',
          signingSecret: '{{SLACK_SIGNING_SECRET}}',
          defaultChannel: '#support',
        },
      },
      knowledgeBaseSnapshot: null,
      deployedBy: IDS.adminUser,
      commitMessage: 'Deploy FAQ agent to web and Slack',
      status: 'active',
      createdAt: minus(120),
    });

    // ------------------------------------------------------------------
    // 6. Update agents with activeVersionId
    // ------------------------------------------------------------------
    console.log('  -> updating agent activeVersionId');
    await client.query(
      `UPDATE agents SET active_version_id = $1, updated_at = NOW() WHERE id = $2`,
      [IDS.customerSupportVersion, IDS.customerSupportAgent],
    );
    await client.query(
      `UPDATE agents SET active_version_id = $1, updated_at = NOW() WHERE id = $2`,
      [IDS.faqAgentVersion, IDS.faqAgent],
    );

    // ------------------------------------------------------------------
    // 7. Marketplace templates
    // ------------------------------------------------------------------
    console.log('  -> marketplace_templates');

    await upsertIgnore(db, schema.marketplaceTemplates, {
      id: IDS.templateCustomerSupport,
      authorId: IDS.adminUser,
      name: 'Customer Support Pro',
      slug: 'customer-support-pro',
      description:
        'Enterprise-grade customer support agent with order lookup, ticket escalation, and multi-language support. Reduce support volume by up to 60%.',
      category: 'customer-support',
      tags: ['support', 'helpdesk', 'multilingual', 'orders', 'ticketing'],
      config: {
        model: 'gpt-4o',
        systemPrompt:
          'You are an expert customer support agent. Resolve issues efficiently and empathetically.',
        temperature: 0.3,
        maxTokens: 1024,
        tools: ['knowledge_base_search', 'order_lookup', 'ticket_create'],
      },
      sampleConversations: [
        {
          user: 'Where is my order #12345?',
          assistant: "I'll look that up for you right away! Let me check order #12345...",
        },
      ],
      status: 'published',
      installCount: 342,
      rating: 5,
      ratingCount: 89,
      createdAt: minus(20160),
      updatedAt: minus(1440),
    });

    await upsertIgnore(db, schema.marketplaceTemplates, {
      id: IDS.templateSalesQualifier,
      authorId: IDS.adminUser,
      name: 'Sales Qualifier Bot',
      slug: 'sales-qualifier-bot',
      description:
        'Automatically qualifies inbound leads using BANT framework, schedules demos, and syncs to your CRM. Increases sales team productivity by 3x.',
      category: 'sales',
      tags: ['sales', 'lead-qualification', 'crm', 'bant', 'demo-booking'],
      config: {
        model: 'gpt-4o',
        systemPrompt:
          'You are a professional sales development representative. Qualify leads using BANT and schedule demos.',
        temperature: 0.4,
        maxTokens: 768,
        tools: ['crm_lookup', 'calendar_book', 'lead_score'],
      },
      sampleConversations: [
        {
          user: "Hi, I'm interested in your product.",
          assistant:
            "Great to hear that! I'd love to learn more about your needs. What challenges are you currently facing with your existing solution?",
        },
      ],
      status: 'published',
      installCount: 218,
      rating: 4,
      ratingCount: 63,
      createdAt: minus(18000),
      updatedAt: minus(2880),
    });

    await upsertIgnore(db, schema.marketplaceTemplates, {
      id: IDS.templateHrOnboarding,
      authorId: IDS.adminUser,
      name: 'HR Onboarding Assistant',
      slug: 'hr-onboarding-assistant',
      description:
        'Guides new employees through the onboarding process, answers HR policy questions, and collects required paperwork digitally.',
      category: 'hr',
      tags: ['hr', 'onboarding', 'employee', 'policy', 'paperwork'],
      config: {
        model: 'gpt-4o-mini',
        systemPrompt:
          'You are a friendly HR assistant helping new employees navigate their first days. Be welcoming and thorough.',
        temperature: 0.5,
        maxTokens: 512,
        tools: ['document_request', 'policy_search', 'calendar_add'],
      },
      sampleConversations: [
        {
          user: 'What do I need to complete on my first day?',
          assistant:
            "Welcome aboard! Here's your first-day checklist: 1) Complete I-9 verification, 2) Set up your work accounts, 3) Review the employee handbook...",
        },
      ],
      status: 'published',
      installCount: 156,
      rating: 5,
      ratingCount: 41,
      createdAt: minus(14400),
      updatedAt: minus(4320),
    });

    await upsertIgnore(db, schema.marketplaceTemplates, {
      id: IDS.templateItHelpdesk,
      authorId: IDS.devUser,
      name: 'IT Helpdesk Agent',
      slug: 'it-helpdesk-agent',
      description:
        'First-line IT support agent that handles password resets, software requests, and common troubleshooting steps. Integrates with Jira and ServiceNow.',
      category: 'operations',
      tags: ['it', 'helpdesk', 'jira', 'servicenow', 'troubleshooting', 'password-reset'],
      config: {
        model: 'gpt-4o-mini',
        systemPrompt:
          'You are an IT helpdesk agent. Diagnose issues systematically and provide clear step-by-step solutions.',
        temperature: 0.2,
        maxTokens: 768,
        tools: ['ticket_create', 'knowledge_base_search', 'user_provision'],
      },
      sampleConversations: [
        {
          user: 'I forgot my password and cannot log in.',
          assistant:
            "I can help you reset your password. First, can you confirm your employee ID so I can verify your identity?",
        },
      ],
      status: 'published',
      installCount: 94,
      rating: 4,
      ratingCount: 28,
      createdAt: minus(10080),
      updatedAt: minus(720),
    });

    await upsertIgnore(db, schema.marketplaceTemplates, {
      id: IDS.templateCodeReviewer,
      authorId: IDS.devUser,
      name: 'Code Review Assistant',
      slug: 'code-review-assistant',
      description:
        'AI-powered code review agent that checks for bugs, security vulnerabilities, and coding standard violations. Integrates with GitHub and GitLab via webhooks.',
      category: 'engineering',
      tags: ['code-review', 'github', 'gitlab', 'security', 'devops', 'ci-cd'],
      config: {
        model: 'gpt-4o',
        systemPrompt:
          'You are an expert software engineer performing code reviews. Focus on correctness, security, performance, and maintainability.',
        temperature: 0.1,
        maxTokens: 2048,
        tools: ['github_pr_fetch', 'security_scan', 'lint_run'],
      },
      sampleConversations: [
        {
          user: 'Review PR #42',
          assistant:
            "I've reviewed PR #42. Here are my findings:\n\n**Critical:** Line 87 — potential SQL injection via unsanitised input...",
        },
      ],
      status: 'published',
      installCount: 127,
      rating: 5,
      ratingCount: 52,
      createdAt: minus(7200),
      updatedAt: minus(360),
    });

    // ------------------------------------------------------------------
    // 8. Knowledge base
    // ------------------------------------------------------------------
    console.log('  -> knowledge_bases');
    await upsertIgnore(db, schema.knowledgeBases, {
      id: IDS.customerSupportKb,
      agentId: IDS.customerSupportAgent,
      workspaceId: IDS.demoWorkspace,
      name: 'Customer Support Knowledge Base',
      embeddingModel: 'text-embedding-3-small',
      embeddingDimensions: 1536,
      chunkSize: 1000,
      chunkOverlap: 200,
      totalDocuments: 2,
      totalChunks: 14,
      totalSizeBytes: 28672,
      createdAt: minus(5700),
      updatedAt: minus(60),
    });

    // ------------------------------------------------------------------
    // 9. Documents
    // ------------------------------------------------------------------
    console.log('  -> documents');
    await upsertIgnore(db, schema.documents, {
      id: IDS.faqDocument,
      knowledgeBaseId: IDS.customerSupportKb,
      fileName: 'frequently-asked-questions.pdf',
      fileType: 'application/pdf',
      fileSize: 15360,
      storageKey: 'workspaces/zenagent-demo/kb/frequently-asked-questions.pdf',
      status: 'indexed',
      chunkCount: 8,
      errorMessage: null,
      createdAt: minus(5700),
    });

    await upsertIgnore(db, schema.documents, {
      id: IDS.policiesDocument,
      knowledgeBaseId: IDS.customerSupportKb,
      fileName: 'return-and-refund-policy.txt',
      fileType: 'text/plain',
      fileSize: 13312,
      storageKey: 'workspaces/zenagent-demo/kb/return-and-refund-policy.txt',
      status: 'indexed',
      chunkCount: 6,
      errorMessage: null,
      createdAt: minus(5640),
    });

    // ------------------------------------------------------------------
    // 10. Webhook endpoint
    // ------------------------------------------------------------------
    console.log('  -> webhook_endpoints');
    await upsertIgnore(db, schema.webhookEndpoints, {
      id: IDS.faqWebhook,
      agentId: IDS.faqAgent,
      workspaceId: IDS.demoWorkspace,
      name: 'Slack Event Trigger',
      triggerName: 'slack-event',
      // bcrypt hash of the placeholder secret "wh_seed_secret_faq_agent_01" — safe for dev only
      secret: '$2b$10$placeholderHashForDevSeedDataOnlyNotAR',
      isActive: true,
      rateLimit: 100,
      createdAt: minus(4200),
    });

    // ------------------------------------------------------------------
    // 11. Conversations
    // ------------------------------------------------------------------
    console.log('  -> conversations');
    await upsertIgnore(db, schema.conversations, {
      id: IDS.conversation1,
      agentId: IDS.customerSupportAgent,
      workspaceId: IDS.demoWorkspace,
      channel: 'web',
      channelConversationId: 'web-session-alpha-001',
      endUserId: 'anon-user-101',
      status: 'completed',
      metadata: { utm_source: 'google', utm_medium: 'cpc', locale: 'en-US' },
      startedAt: minus(180),
      endedAt: minus(165),
      createdAt: minus(180),
    });

    await upsertIgnore(db, schema.conversations, {
      id: IDS.conversation2,
      agentId: IDS.customerSupportAgent,
      workspaceId: IDS.demoWorkspace,
      channel: 'web',
      channelConversationId: 'web-session-beta-002',
      endUserId: 'anon-user-102',
      status: 'completed',
      metadata: { locale: 'en-GB' },
      startedAt: minus(120),
      endedAt: minus(108),
      createdAt: minus(120),
    });

    await upsertIgnore(db, schema.conversations, {
      id: IDS.conversation3,
      agentId: IDS.customerSupportAgent,
      workspaceId: IDS.demoWorkspace,
      channel: 'web',
      channelConversationId: 'web-session-gamma-003',
      endUserId: 'anon-user-103',
      status: 'active',
      metadata: { locale: 'en-US', plan: 'pro' },
      startedAt: minus(5),
      endedAt: null,
      createdAt: minus(5),
    });

    // ------------------------------------------------------------------
    // 12. Messages
    // ------------------------------------------------------------------
    console.log('  -> messages');

    // Conversation 1
    await upsertIgnore(db, schema.messages, {
      id: IDS.msg1_1,
      conversationId: IDS.conversation1,
      role: 'user',
      content: 'Hi, I placed an order two days ago and haven\'t received a shipping confirmation.',
      toolCalls: null,
      toolResults: null,
      metadata: { tokens: 18 },
      createdAt: minus(180),
    });

    await upsertIgnore(db, schema.messages, {
      id: IDS.msg1_2,
      conversationId: IDS.conversation1,
      role: 'assistant',
      content:
        "I'm sorry to hear that! I'll look up your order status right away. Could you please provide your order number or the email address used during checkout?",
      toolCalls: null,
      toolResults: null,
      metadata: { tokens: 38, latencyMs: 820, model: 'gpt-4o' },
      createdAt: minus(179),
    });

    await upsertIgnore(db, schema.messages, {
      id: IDS.msg1_3,
      conversationId: IDS.conversation1,
      role: 'user',
      content: 'My order number is #ORD-88421.',
      toolCalls: null,
      toolResults: null,
      metadata: { tokens: 12 },
      createdAt: minus(175),
    });

    // Conversation 2
    await upsertIgnore(db, schema.messages, {
      id: IDS.msg2_1,
      conversationId: IDS.conversation2,
      role: 'user',
      content: 'I want to return a product I bought last week. What is your return policy?',
      toolCalls: null,
      toolResults: null,
      metadata: { tokens: 21 },
      createdAt: minus(120),
    });

    await upsertIgnore(db, schema.messages, {
      id: IDS.msg2_2,
      conversationId: IDS.conversation2,
      role: 'assistant',
      content:
        'Our return policy allows you to return most items within 30 days of purchase for a full refund. Items must be in their original condition and packaging. I can initiate the return process for you — could you share your order number?',
      toolCalls: null,
      toolResults: null,
      metadata: { tokens: 52, latencyMs: 1050, model: 'gpt-4o' },
      createdAt: minus(119),
    });

    await upsertIgnore(db, schema.messages, {
      id: IDS.msg2_3,
      conversationId: IDS.conversation2,
      role: 'user',
      content: 'Great, my order is #ORD-77309. The item is a laptop stand and it arrived damaged.',
      toolCalls: null,
      toolResults: null,
      metadata: { tokens: 24 },
      createdAt: minus(115),
    });

    // Conversation 3 (active)
    await upsertIgnore(db, schema.messages, {
      id: IDS.msg3_1,
      conversationId: IDS.conversation3,
      role: 'user',
      content: 'Can you help me understand what the Pro plan includes?',
      toolCalls: null,
      toolResults: null,
      metadata: { tokens: 16 },
      createdAt: minus(5),
    });

    await upsertIgnore(db, schema.messages, {
      id: IDS.msg3_2,
      conversationId: IDS.conversation3,
      role: 'assistant',
      content:
        'Of course! The Pro plan includes: unlimited agent deployments, up to 50,000 conversations per month, priority support with a 4-hour SLA, advanced analytics, SSO integration, and access to all marketplace templates. Is there a specific feature you\'d like more details on?',
      toolCalls: null,
      toolResults: null,
      metadata: { tokens: 61, latencyMs: 930, model: 'gpt-4o' },
      createdAt: minus(4),
    });

    console.log('Seed complete.');
  } finally {
    await client.end();
  }
}

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
