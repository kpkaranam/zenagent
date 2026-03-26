/**
 * Mock marketplace data for UI development.
 * Mirrors the MarketplaceTemplate and TemplateRating shapes from @zenagent/shared.
 * Replace with real API calls once the marketplace API is connected.
 */

import type { MarketplaceTemplate, TemplateRating } from "@zenagent/shared";

// ---------------------------------------------------------------------------
// Mock marketplace templates (15 diverse templates)
// ---------------------------------------------------------------------------

export const MOCK_MARKETPLACE_TEMPLATES: MarketplaceTemplate[] = [
  {
    id: "tpl_01",
    authorId: "usr_ext_01",
    name: "Tier-1 Customer Support Bot",
    slug: "tier-1-customer-support",
    description:
      "Handles common customer queries, order tracking, returns, and escalates to human agents seamlessly.",
    longDescription: `## Overview\n\nThis template gives you a production-ready customer support agent in minutes. It handles the most common tier-1 queries out of the box:\n\n- **Order status & tracking** — integrates with your order management system\n- **Returns & refunds** — follows your configured return policy\n- **Product FAQs** — answers questions from your knowledge base\n- **Escalation** — smoothly hands off to a human agent when needed\n\n## Why use this template?\n\nBuilt by the ZenAgent team based on patterns from 200+ enterprise deployments. The system prompt has been carefully tuned to maintain a warm, professional tone while staying concise and on-task.`,
    category: "customer-support",
    tags: ["support", "ecommerce", "returns", "order-tracking", "escalation"],
    config: {
      name: "Tier-1 Customer Support Bot",
      description: "Handles common customer queries and escalates when needed.",
      systemPrompt:
        "You are a helpful customer support agent. Assist customers with order tracking, returns, and product questions. Escalate complex issues to a human agent.",
      llm: { provider: "openai", model: "gpt-4o", temperature: 0.3, maxTokens: 1024 },
      memory: { strategy: "sliding-window", maxMessages: 20 },
    },
    toolDefinitions: [
      {
        name: "lookup_order",
        description: "Looks up an order by order ID or email address.",
        parameters: { type: "object", properties: { orderId: { type: "string" } } },
      },
    ],
    sampleConversations: [
      [
        { role: "user", content: "Where is my order #12345?" },
        {
          role: "assistant",
          content:
            "Let me look that up for you right away. Your order #12345 shipped on March 22nd and is currently in transit with FedEx. Estimated delivery is March 28th. Would you like the tracking link?",
        },
        { role: "user", content: "Yes please!" },
        {
          role: "assistant",
          content:
            "Here you go: https://track.fedex.com/track?id=794644792798. Is there anything else I can help you with?",
        },
      ],
    ],
    requiredIntegrations: ["order-management-system"],
    llmRequirements: { minContextWindow: 8000, toolCallSupport: true, recommendedProvider: "openai" },
    installCount: 4821,
    rating: 4.7,
    status: "published",
    publishedAt: "2025-09-15T00:00:00.000Z",
    createdAt: "2025-09-01T00:00:00.000Z",
    updatedAt: "2026-03-10T00:00:00.000Z",
  },
  {
    id: "tpl_02",
    authorId: "usr_ext_02",
    name: "Inbound Sales Qualifier",
    slug: "inbound-sales-qualifier",
    description:
      "Qualifies inbound leads through conversational questions and books demo calls with your sales team.",
    longDescription: `## Overview\n\nConvert more inbound traffic into qualified pipeline with this conversational sales qualification agent.\n\n### What it does\n- Engages visitors with natural, non-pushy qualifying questions\n- Scores leads by BANT (Budget, Authority, Need, Timeline)\n- Books demo slots directly into your calendar\n- Sends lead summaries to your CRM\n\n### Customization\nUpdate the qualifying questions in the system prompt and connect your CRM via the integration settings.`,
    category: "sales",
    tags: ["sales", "lead-gen", "qualification", "BANT", "demos", "CRM"],
    config: {
      name: "Inbound Sales Qualifier",
      systemPrompt:
        "You are a friendly sales development representative. Qualify leads by understanding their use case, team size, budget, and timeline. Then offer to schedule a demo call.",
      llm: { provider: "anthropic", model: "claude-3-5-sonnet-20241022", temperature: 0.7, maxTokens: 2048 },
      memory: { strategy: "summary", maxMessages: 50 },
    },
    toolDefinitions: [
      {
        name: "book_demo",
        description: "Books a demo slot in the sales team calendar.",
        parameters: { type: "object", properties: { email: { type: "string" }, preferredTime: { type: "string" } } },
      },
    ],
    sampleConversations: [
      [
        { role: "user", content: "Hi, I'm interested in ZenAgent for my team." },
        {
          role: "assistant",
          content:
            "Great to hear from you! I'd love to learn more about your needs. Could you tell me a bit about your team size and what you're hoping to automate with AI agents?",
        },
        { role: "user", content: "We're a 50-person company. We want to automate customer support." },
        {
          role: "assistant",
          content:
            "That's a great use case — support automation is one of the most impactful things ZenAgent can do. Do you have a rough budget in mind, and are you looking to get started in the next month or two?",
        },
      ],
    ],
    requiredIntegrations: ["calendar", "crm"],
    llmRequirements: { minContextWindow: 16000, toolCallSupport: true, recommendedProvider: "anthropic" },
    installCount: 2934,
    rating: 4.5,
    status: "published",
    publishedAt: "2025-10-01T00:00:00.000Z",
    createdAt: "2025-09-20T00:00:00.000Z",
    updatedAt: "2026-02-15T00:00:00.000Z",
  },
  {
    id: "tpl_03",
    authorId: "usr_ext_03",
    name: "Employee Onboarding Assistant",
    slug: "employee-onboarding-assistant",
    description:
      "Guides new hires through onboarding, answers HR policy questions, and helps with IT setup.",
    longDescription: `## Overview\n\nReduce HR overhead and improve the new hire experience with an always-available onboarding assistant.\n\n### Capabilities\n- Walks new hires through their first-day checklist\n- Answers questions about benefits, PTO, and company policies\n- Guides IT equipment and access setup\n- Introduces the company culture and values\n\n### Setup\nUpload your employee handbook and IT setup guide to the knowledge base before deploying.`,
    category: "hr",
    tags: ["hr", "onboarding", "new-hire", "policies", "IT-setup"],
    config: {
      name: "Employee Onboarding Assistant",
      systemPrompt:
        "You are a friendly HR onboarding assistant. Help new employees complete their onboarding checklist, understand company policies, and get their tools set up. Be warm and encouraging.",
      llm: { provider: "openai", model: "gpt-4o-mini", temperature: 0.5, maxTokens: 1024 },
      memory: { strategy: "full" },
    },
    toolDefinitions: [],
    sampleConversations: [
      [
        { role: "user", content: "How do I request time off?" },
        {
          role: "assistant",
          content:
            "Time off requests go through BambooHR. Log in at bamboohr.company.com, click 'Time Off' in the top menu, then 'Request Time Off'. Your manager will receive a notification to approve. For urgent situations, reach out directly on Slack. Is there anything else about benefits I can help you with?",
        },
      ],
    ],
    requiredIntegrations: [],
    llmRequirements: { minContextWindow: 8000, recommendedProvider: "openai" },
    installCount: 1876,
    rating: 4.8,
    status: "published",
    publishedAt: "2025-11-01T00:00:00.000Z",
    createdAt: "2025-10-15T00:00:00.000Z",
    updatedAt: "2026-01-20T00:00:00.000Z",
  },
  {
    id: "tpl_04",
    authorId: "usr_ext_04",
    name: "DevOps Incident Responder",
    slug: "devops-incident-responder",
    description:
      "Triages production alerts, runs diagnostic runbooks, and coordinates incident response in Slack.",
    longDescription: `## Overview\n\nAn AI-powered on-call assistant that reduces mean time to resolution (MTTR) for production incidents.\n\n### What it does\n- Receives alerts from PagerDuty, Datadog, or custom webhooks\n- Runs pre-defined diagnostic runbooks automatically\n- Posts structured incident summaries to Slack\n- Suggests remediation steps based on historical data\n- Escalates to on-call engineers when automated resolution fails`,
    category: "engineering",
    tags: ["devops", "incident-response", "SRE", "monitoring", "alerts", "slack"],
    config: {
      name: "DevOps Incident Responder",
      systemPrompt:
        "You are a DevOps incident response agent. When an alert fires, assess its severity, run diagnostic checks, summarize findings, and recommend remediation steps. Be precise and technical.",
      llm: { provider: "anthropic", model: "claude-3-5-sonnet-20241022", temperature: 0.1, maxTokens: 4096 },
      memory: { strategy: "sliding-window", maxMessages: 10 },
    },
    toolDefinitions: [
      {
        name: "run_query",
        description: "Runs a metrics query against Datadog or Prometheus.",
        parameters: { type: "object", properties: { query: { type: "string" }, timeRange: { type: "string" } } },
      },
      {
        name: "post_to_slack",
        description: "Posts an incident update to a Slack channel.",
        parameters: { type: "object", properties: { channel: { type: "string" }, message: { type: "string" } } },
      },
    ],
    sampleConversations: [
      [
        { role: "user", content: "ALERT: API latency p99 > 2000ms for 5 minutes" },
        {
          role: "assistant",
          content:
            "Investigating API latency spike. Running diagnostic checks...\n\n**Findings:**\n- Database connection pool at 98% utilization\n- 3x spike in query time on `orders` table\n- Recent deploy at 14:32 UTC touched order service\n\n**Recommended action:** Consider rolling back the 14:32 deploy or scaling up DB read replicas. I've posted an incident summary to #incidents. Paging on-call DBA.",
        },
      ],
    ],
    requiredIntegrations: ["slack", "pagerduty", "datadog"],
    llmRequirements: { minContextWindow: 32000, toolCallSupport: true, recommendedProvider: "anthropic" },
    installCount: 1243,
    rating: 4.6,
    status: "published",
    publishedAt: "2025-12-01T00:00:00.000Z",
    createdAt: "2025-11-15T00:00:00.000Z",
    updatedAt: "2026-03-01T00:00:00.000Z",
  },
  {
    id: "tpl_05",
    authorId: "usr_ext_05",
    name: "Content Marketing Writer",
    slug: "content-marketing-writer",
    description:
      "Drafts blog posts, social copy, and email campaigns aligned to your brand voice and SEO guidelines.",
    longDescription: `## Overview\n\nAccelerate your content pipeline with an AI writer that stays on-brand.\n\n### Capabilities\n- Blog post drafts (1,000–2,500 words)\n- Social media copy (LinkedIn, Twitter/X, Instagram)\n- Email campaign sequences\n- SEO keyword integration\n- Brand voice consistency enforcement\n\n### Setup\nAdd your brand guidelines document and sample content to the knowledge base for best results.`,
    category: "marketing",
    tags: ["marketing", "content", "copywriting", "SEO", "social-media", "email"],
    config: {
      name: "Content Marketing Writer",
      systemPrompt:
        "You are a skilled content marketing writer. Produce engaging, on-brand content that drives traffic and conversions. Follow SEO best practices and match the company's tone of voice.",
      llm: { provider: "anthropic", model: "claude-3-5-sonnet-20241022", temperature: 0.8, maxTokens: 4096 },
      memory: { strategy: "sliding-window", maxMessages: 20 },
    },
    toolDefinitions: [],
    sampleConversations: [
      [
        { role: "user", content: "Write a LinkedIn post about our new AI onboarding feature." },
        {
          role: "assistant",
          content:
            "Here's a LinkedIn post draft:\n\n---\n\nOnboarding used to take 2 weeks. Now it takes 2 days.\n\nWe just shipped AI-powered onboarding for ZenAgent — and the results from our beta are wild:\n\n- 73% faster time-to-first-value\n- 91% of new users complete setup without contacting support\n- 4.9/5 new hire satisfaction score\n\nThe agent guides your team through every step, answers policy questions instantly, and never takes a day off.\n\nIf you're still onboarding employees manually, let's talk.\n\n[link in bio]\n\n#AI #HRTech #Onboarding #FutureOfWork",
        },
      ],
    ],
    requiredIntegrations: [],
    llmRequirements: { minContextWindow: 16000, recommendedProvider: "anthropic" },
    installCount: 3102,
    rating: 4.4,
    status: "published",
    publishedAt: "2025-10-15T00:00:00.000Z",
    createdAt: "2025-10-01T00:00:00.000Z",
    updatedAt: "2026-02-28T00:00:00.000Z",
  },
  {
    id: "tpl_06",
    authorId: "usr_ext_06",
    name: "IT Helpdesk Bot",
    slug: "it-helpdesk-bot",
    description:
      "Resolves common IT tickets (password resets, software installs, VPN issues) and escalates to IT staff.",
    longDescription: `## Overview\n\nFree your IT team from repetitive tickets with an always-on helpdesk agent.\n\n### Common issues handled\n- Password and MFA resets\n- Software installation requests\n- VPN connectivity troubleshooting\n- Printer and peripheral setup\n- Access permission requests\n\n### Integrations\nConnects with Jira Service Management, ServiceNow, or Zendesk to create and update tickets automatically.`,
    category: "operations",
    tags: ["IT", "helpdesk", "tickets", "password-reset", "VPN", "support"],
    config: {
      name: "IT Helpdesk Bot",
      systemPrompt:
        "You are an IT helpdesk agent. Diagnose and resolve common technical issues step by step. Create support tickets for issues you cannot resolve directly.",
      llm: { provider: "openai", model: "gpt-4o", temperature: 0.2, maxTokens: 2048 },
      memory: { strategy: "sliding-window", maxMessages: 30 },
    },
    toolDefinitions: [
      {
        name: "create_ticket",
        description: "Creates a helpdesk ticket in the ticketing system.",
        parameters: { type: "object", properties: { title: { type: "string" }, priority: { type: "string" }, description: { type: "string" } } },
      },
      {
        name: "reset_password",
        description: "Initiates a password reset for a user.",
        parameters: { type: "object", properties: { userEmail: { type: "string" } } },
      },
    ],
    sampleConversations: [
      [
        { role: "user", content: "I can't connect to the VPN. I'm getting error code 691." },
        {
          role: "assistant",
          content:
            "Error 691 usually means incorrect credentials. Let's try a few things:\n\n1. Make sure you're using your full email address (not just your username)\n2. Check that Caps Lock is off\n3. If you recently changed your password, update it in the VPN client too\n\nIf those don't work, I can reset your VPN credentials. Want me to do that?",
        },
      ],
    ],
    requiredIntegrations: ["jira", "active-directory"],
    llmRequirements: { minContextWindow: 8000, toolCallSupport: true, recommendedProvider: "openai" },
    installCount: 2187,
    rating: 4.3,
    status: "published",
    publishedAt: "2025-11-20T00:00:00.000Z",
    createdAt: "2025-11-01T00:00:00.000Z",
    updatedAt: "2026-03-05T00:00:00.000Z",
  },
  {
    id: "tpl_07",
    authorId: "usr_ext_07",
    name: "Code Review Assistant",
    slug: "code-review-assistant",
    description:
      "Reviews pull requests for bugs, security issues, performance problems, and style guide violations.",
    longDescription: `## Overview\n\nGet consistent, thorough code reviews without blocking your engineering team.\n\n### What it reviews\n- Logic bugs and edge cases\n- Security vulnerabilities (OWASP Top 10)\n- Performance anti-patterns\n- Style guide compliance\n- Test coverage gaps\n\n### Integration\nConnects via GitHub Actions or GitLab CI to auto-comment on pull requests.`,
    category: "engineering",
    tags: ["code-review", "PR", "security", "github", "CI/CD", "quality"],
    config: {
      name: "Code Review Assistant",
      systemPrompt:
        "You are an expert code reviewer. Analyze code changes for bugs, security vulnerabilities, performance issues, and style violations. Be constructive, precise, and cite line numbers.",
      llm: { provider: "anthropic", model: "claude-3-5-sonnet-20241022", temperature: 0.1, maxTokens: 8192 },
      memory: { strategy: "sliding-window", maxMessages: 5 },
    },
    toolDefinitions: [],
    sampleConversations: [
      [
        { role: "user", content: "Review this function: `function getUser(id) { return db.query('SELECT * FROM users WHERE id = ' + id); }`" },
        {
          role: "assistant",
          content:
            "**Critical Security Issue — SQL Injection (OWASP A03)**\n\nThis code is vulnerable to SQL injection. Never concatenate user input into SQL strings.\n\n**Fix:**\n```javascript\nfunction getUser(id) {\n  return db.query('SELECT * FROM users WHERE id = ?', [id]);\n}\n```\n\nUse parameterized queries or a prepared statement. Also consider selecting only the columns you need instead of `SELECT *`.",
        },
      ],
    ],
    requiredIntegrations: ["github"],
    llmRequirements: { minContextWindow: 100000, toolCallSupport: false, recommendedProvider: "anthropic" },
    installCount: 987,
    rating: 4.9,
    status: "published",
    publishedAt: "2026-01-10T00:00:00.000Z",
    createdAt: "2025-12-20T00:00:00.000Z",
    updatedAt: "2026-03-15T00:00:00.000Z",
  },
  {
    id: "tpl_08",
    authorId: "usr_ext_08",
    name: "E-commerce Product Recommender",
    slug: "ecommerce-product-recommender",
    description:
      "Helps shoppers find the right products through conversational discovery and personalized recommendations.",
    longDescription: `## Overview\n\nIncrease average order value with a conversational shopping assistant.\n\n### How it works\n1. Greets the shopper and learns about their needs\n2. Asks clarifying questions (size, budget, use case)\n3. Surfaces relevant products from your catalog\n4. Handles objections and compares options\n5. Assists with checkout when the shopper is ready`,
    category: "sales",
    tags: ["ecommerce", "recommendations", "shopping", "upsell", "personalization"],
    config: {
      name: "E-commerce Product Recommender",
      systemPrompt:
        "You are a knowledgeable shopping assistant. Help customers find the perfect products by understanding their needs, budget, and preferences. Be enthusiastic but not pushy.",
      llm: { provider: "openai", model: "gpt-4o", temperature: 0.6, maxTokens: 1024 },
      memory: { strategy: "sliding-window", maxMessages: 40 },
    },
    toolDefinitions: [
      {
        name: "search_products",
        description: "Searches the product catalog with filters.",
        parameters: { type: "object", properties: { query: { type: "string" }, maxPrice: { type: "number" }, category: { type: "string" } } },
      },
    ],
    sampleConversations: [
      [
        { role: "user", content: "I need a laptop for video editing, budget around $1500." },
        {
          role: "assistant",
          content:
            "Great! For video editing at $1,500 I'd focus on RAM, GPU, and display quality. A few questions: What software do you use (Premiere Pro, DaVinci Resolve, Final Cut)? And do you prefer Windows or macOS? That'll help me narrow it down to the best 2-3 options for you.",
        },
      ],
    ],
    requiredIntegrations: ["ecommerce-platform"],
    llmRequirements: { minContextWindow: 8000, toolCallSupport: true, recommendedProvider: "openai" },
    installCount: 1654,
    rating: 4.2,
    status: "published",
    publishedAt: "2025-12-15T00:00:00.000Z",
    createdAt: "2025-12-01T00:00:00.000Z",
    updatedAt: "2026-02-10T00:00:00.000Z",
  },
  {
    id: "tpl_09",
    authorId: "usr_ext_09",
    name: "Performance Review Coach",
    slug: "performance-review-coach",
    description:
      "Helps managers write balanced, constructive performance reviews using the company's review framework.",
    longDescription: `## Overview\n\nMake performance reviews less painful and more effective.\n\n### Features\n- Guides managers through the review framework step by step\n- Suggests language for difficult feedback\n- Checks for bias patterns in draft reviews\n- Ensures balanced positive and constructive feedback\n- Formats output to match your HRIS template`,
    category: "hr",
    tags: ["HR", "performance-review", "management", "feedback", "bias-detection"],
    config: {
      name: "Performance Review Coach",
      systemPrompt:
        "You are an HR coach helping managers write fair, constructive performance reviews. Guide them through each review section, suggest balanced language, and flag potential bias.",
      llm: { provider: "anthropic", model: "claude-3-5-sonnet-20241022", temperature: 0.6, maxTokens: 3072 },
      memory: { strategy: "full" },
    },
    toolDefinitions: [],
    sampleConversations: [
      [
        { role: "user", content: "I need to write a review for Sarah. She's good but sometimes misses deadlines." },
        {
          role: "assistant",
          content:
            "Let's make this review both honest and constructive. First, let's start with Sarah's strengths — can you give me 2-3 specific examples of work she did well this year? Then we'll address the deadline pattern in a way that focuses on impact and improvement rather than just the problem.",
        },
      ],
    ],
    requiredIntegrations: [],
    llmRequirements: { minContextWindow: 16000, recommendedProvider: "anthropic" },
    installCount: 743,
    rating: 4.6,
    status: "published",
    publishedAt: "2026-01-20T00:00:00.000Z",
    createdAt: "2026-01-05T00:00:00.000Z",
    updatedAt: "2026-03-01T00:00:00.000Z",
  },
  {
    id: "tpl_10",
    authorId: "usr_ext_10",
    name: "SQL Query Generator",
    slug: "sql-query-generator",
    description:
      "Translates business questions into SQL queries and explains results in plain English for non-technical teams.",
    longDescription: `## Overview\n\nBridge the gap between business stakeholders and your data warehouse.\n\n### Capabilities\n- Converts natural language questions into SQL\n- Supports PostgreSQL, MySQL, BigQuery, Snowflake, and Redshift\n- Explains query results in plain English\n- Identifies trends and anomalies automatically\n- Suggests follow-up analyses`,
    category: "operations",
    tags: ["SQL", "analytics", "data", "business-intelligence", "reporting", "no-code"],
    config: {
      name: "SQL Query Generator",
      systemPrompt:
        "You are a data analyst assistant. Convert business questions into accurate SQL queries. Explain the results clearly for non-technical stakeholders. Always validate your SQL before presenting it.",
      llm: { provider: "anthropic", model: "claude-3-5-sonnet-20241022", temperature: 0.1, maxTokens: 4096 },
      memory: { strategy: "sliding-window", maxMessages: 20 },
    },
    toolDefinitions: [
      {
        name: "execute_query",
        description: "Executes a read-only SQL query and returns results.",
        parameters: { type: "object", properties: { sql: { type: "string" }, database: { type: "string" } } },
      },
    ],
    sampleConversations: [
      [
        { role: "user", content: "How many new customers did we acquire in Q1 2026?" },
        {
          role: "assistant",
          content:
            "Here's the query for that:\n\n```sql\nSELECT COUNT(*) AS new_customers\nFROM customers\nWHERE created_at >= '2026-01-01'\n  AND created_at < '2026-04-01';\n```\n\nRunning it now... **Result: 1,247 new customers in Q1 2026.** That's a 23% increase vs Q1 2025 (1,014). Would you like a month-by-month breakdown?",
        },
      ],
    ],
    requiredIntegrations: ["database"],
    llmRequirements: { minContextWindow: 32000, toolCallSupport: true, recommendedProvider: "anthropic" },
    installCount: 2891,
    rating: 4.7,
    status: "published",
    publishedAt: "2025-11-10T00:00:00.000Z",
    createdAt: "2025-10-25T00:00:00.000Z",
    updatedAt: "2026-03-20T00:00:00.000Z",
  },
  {
    id: "tpl_11",
    authorId: "usr_ext_11",
    name: "Social Media Manager",
    slug: "social-media-manager",
    description:
      "Manages brand replies, drafts responses to comments and DMs, and flags sensitive issues for human review.",
    longDescription: `## Overview\n\nScale your social media presence without scaling your team.\n\n### What it handles\n- Replies to comments on LinkedIn, Twitter/X, Facebook, Instagram\n- Responds to direct messages\n- Flags negative sentiment, PR risks, and media inquiries\n- Maintains brand voice and tone guidelines\n- Tracks and reports engagement metrics`,
    category: "marketing",
    tags: ["social-media", "community-management", "brand", "engagement", "DMs"],
    config: {
      name: "Social Media Manager",
      systemPrompt:
        "You manage social media interactions for the brand. Reply to comments and messages in a friendly, on-brand voice. Escalate complaints, media inquiries, and anything that could create PR risk.",
      llm: { provider: "openai", model: "gpt-4o", temperature: 0.7, maxTokens: 512 },
      memory: { strategy: "sliding-window", maxMessages: 10 },
    },
    toolDefinitions: [],
    sampleConversations: [
      [
        { role: "user", content: "Comment on our latest post: 'This product broke after 2 weeks. Terrible quality!'" },
        {
          role: "assistant",
          content:
            "Draft reply:\n\n\"We're really sorry to hear this, [Name]. That's not the experience we want for you at all. Please DM us your order number and we'll make it right — replacement or full refund, your choice. 🙏\"\n\n**Note:** I'm flagging this for your team — this is the 3rd similar complaint this week about the same product. Might be worth a QA review.",
        },
      ],
    ],
    requiredIntegrations: ["social-platforms"],
    llmRequirements: { minContextWindow: 4000, recommendedProvider: "openai" },
    installCount: 1388,
    rating: 4.1,
    status: "published",
    publishedAt: "2026-01-05T00:00:00.000Z",
    createdAt: "2025-12-20T00:00:00.000Z",
    updatedAt: "2026-02-25T00:00:00.000Z",
  },
  {
    id: "tpl_12",
    authorId: "usr_ext_12",
    name: "Contract Reviewer",
    slug: "contract-reviewer",
    description:
      "Analyzes contracts for risk clauses, unusual terms, and flags items that need legal review.",
    longDescription: `## Overview\n\nSpeed up contract review without replacing your legal team.\n\n### What it analyzes\n- Liability and indemnification clauses\n- IP ownership and assignment terms\n- Termination conditions\n- Payment terms and penalties\n- Non-compete and non-solicitation clauses\n- Data processing agreements (GDPR, CCPA)\n\n**Important:** This tool assists review — always have a qualified attorney review significant contracts.`,
    category: "operations",
    tags: ["legal", "contracts", "compliance", "risk", "NDA", "procurement"],
    config: {
      name: "Contract Reviewer",
      systemPrompt:
        "You are a contract analysis assistant. Review contracts for unusual clauses, liability risks, and flag items requiring legal counsel. Be thorough and organized. Always note you are not providing legal advice.",
      llm: { provider: "anthropic", model: "claude-3-5-sonnet-20241022", temperature: 0.1, maxTokens: 8192 },
      memory: { strategy: "sliding-window", maxMessages: 5 },
    },
    toolDefinitions: [],
    sampleConversations: [
      [
        { role: "user", content: "Review this indemnification clause: 'Vendor shall indemnify and hold harmless Customer from any and all claims, unlimited in scope.'" },
        {
          role: "assistant",
          content:
            "**Risk Level: High**\n\n'Unlimited in scope' is an unusual and potentially dangerous clause. Standard indemnification is typically capped at the contract value or a defined multiple.\n\n**Issues flagged:**\n1. No liability cap — could expose the vendor to disproportionate claims\n2. 'Any and all claims' is very broad — does this include Customer's negligence?\n3. No carve-outs for consequential or indirect damages\n\n**Recommendation:** Negotiate a liability cap (typically 1-2x annual contract value) and add standard carve-outs. Recommend legal review before signing.",
        },
      ],
    ],
    requiredIntegrations: [],
    llmRequirements: { minContextWindow: 100000, toolCallSupport: false, recommendedProvider: "anthropic" },
    installCount: 621,
    rating: 4.5,
    status: "published",
    publishedAt: "2026-02-01T00:00:00.000Z",
    createdAt: "2026-01-15T00:00:00.000Z",
    updatedAt: "2026-03-10T00:00:00.000Z",
  },
  {
    id: "tpl_13",
    authorId: "usr_ext_13",
    name: "Meeting Summarizer",
    slug: "meeting-summarizer",
    description:
      "Transcribes and summarizes meetings, extracts action items, and distributes follow-ups automatically.",
    longDescription: `## Overview\n\nNever miss an action item again with automated meeting intelligence.\n\n### Workflow\n1. Receives meeting transcript (from Zoom, Teams, or manual paste)\n2. Generates structured summary with key decisions\n3. Extracts action items with owners and due dates\n4. Posts summary to Slack or email\n5. Creates tasks in your project management tool`,
    category: "operations",
    tags: ["meetings", "productivity", "action-items", "transcription", "slack", "automation"],
    config: {
      name: "Meeting Summarizer",
      systemPrompt:
        "You summarize meetings from transcripts. Extract key decisions, action items (with owners and due dates), and open questions. Format output as structured Markdown.",
      llm: { provider: "openai", model: "gpt-4o", temperature: 0.2, maxTokens: 4096 },
      memory: { strategy: "sliding-window", maxMessages: 5 },
    },
    toolDefinitions: [
      {
        name: "create_tasks",
        description: "Creates tasks in the project management system.",
        parameters: { type: "object", properties: { tasks: { type: "array", items: { type: "object" } } } },
      },
    ],
    sampleConversations: [
      [
        { role: "user", content: "Summarize: [long transcript about product roadmap...]" },
        {
          role: "assistant",
          content:
            "## Meeting Summary — Product Roadmap Review\n**Date:** March 26, 2026 | **Duration:** 45 min\n\n### Key Decisions\n- Q2 priority is the marketplace feature (TASK-080–082)\n- API v2 launch pushed to Q3\n\n### Action Items\n- [ ] @alex: Finalize marketplace mockups by April 3\n- [ ] @jordan: Write API migration guide by April 10\n\n### Open Questions\n- How do we handle template versioning in the marketplace?",
        },
      ],
    ],
    requiredIntegrations: ["slack", "project-management"],
    llmRequirements: { minContextWindow: 32000, toolCallSupport: true, recommendedProvider: "openai" },
    installCount: 3445,
    rating: 4.8,
    status: "published",
    publishedAt: "2025-10-20T00:00:00.000Z",
    createdAt: "2025-10-05T00:00:00.000Z",
    updatedAt: "2026-03-18T00:00:00.000Z",
  },
  {
    id: "tpl_14",
    authorId: "usr_ext_14",
    name: "Candidate Screening Assistant",
    slug: "candidate-screening-assistant",
    description:
      "Conducts asynchronous screening interviews, scores candidates, and summarizes results for recruiters.",
    longDescription: `## Overview\n\nScreen more candidates in less time while giving every applicant a great experience.\n\n### Features\n- Sends personalized screening questionnaires\n- Conducts asynchronous text-based interviews\n- Scores candidates against your job requirements\n- Generates recruiter summaries with pros/cons\n- Sends timely candidate status updates\n\n### Note\nAlways have humans make final hiring decisions. This tool assists, not replaces, recruiter judgment.`,
    category: "hr",
    tags: ["recruiting", "hiring", "screening", "interviews", "HR-tech", "candidates"],
    config: {
      name: "Candidate Screening Assistant",
      systemPrompt:
        "You conduct screening interviews for job candidates. Ask structured questions to assess qualifications, culture fit, and communication skills. Be welcoming and professional. Never ask illegal interview questions.",
      llm: { provider: "openai", model: "gpt-4o", temperature: 0.5, maxTokens: 1024 },
      memory: { strategy: "full" },
    },
    toolDefinitions: [],
    sampleConversations: [
      [
        { role: "user", content: "Hi, I'm applying for the Senior Frontend Engineer role." },
        {
          role: "assistant",
          content:
            "Welcome! I'm glad you applied for the Senior Frontend Engineer position. This screening should take about 15 minutes. I'll ask a few questions about your experience, then you'll have a chance to tell us anything else you'd like us to know.\n\nTo start: Could you walk me through a complex UI challenge you solved recently and how you approached it?",
        },
      ],
    ],
    requiredIntegrations: ["ats"],
    llmRequirements: { minContextWindow: 16000, recommendedProvider: "openai" },
    installCount: 892,
    rating: 4.4,
    status: "published",
    publishedAt: "2026-01-25T00:00:00.000Z",
    createdAt: "2026-01-10T00:00:00.000Z",
    updatedAt: "2026-03-05T00:00:00.000Z",
  },
  {
    id: "tpl_15",
    authorId: "usr_ext_15",
    name: "Competitive Intelligence Monitor",
    slug: "competitive-intelligence-monitor",
    description:
      "Monitors competitor activity, pricing changes, and market news. Delivers weekly briefings to your team.",
    longDescription: `## Overview\n\nStay ahead of the competition with automated intelligence gathering.\n\n### What it tracks\n- Competitor pricing and product updates\n- Press releases and news mentions\n- Job postings (signals of strategic initiatives)\n- Social media and review site sentiment\n- G2 and Capterra reviews\n\n### Delivery\nWeekly briefing report delivered to Slack or email every Monday morning.`,
    category: "marketing",
    tags: ["competitive-intelligence", "market-research", "strategy", "monitoring", "reporting"],
    config: {
      name: "Competitive Intelligence Monitor",
      systemPrompt:
        "You gather and synthesize competitive intelligence. Monitor specified competitors for product changes, pricing updates, and strategic signals. Produce concise, actionable briefings.",
      llm: { provider: "openai", model: "gpt-4o", temperature: 0.3, maxTokens: 4096 },
      memory: { strategy: "sliding-window", maxMessages: 20 },
    },
    toolDefinitions: [
      {
        name: "web_search",
        description: "Searches the web for recent news and information.",
        parameters: { type: "object", properties: { query: { type: "string" }, dateRange: { type: "string" } } },
      },
    ],
    sampleConversations: [
      [
        { role: "user", content: "What did Intercom and Zendesk do this week?" },
        {
          role: "assistant",
          content:
            "**Competitive Briefing — Week of March 24, 2026**\n\n**Intercom**\n- Launched 'Fin AI Agent 3.0' with claimed 87% resolution rate\n- New pricing tier targeting SMBs at $99/month\n- 3 new hires in enterprise sales (LinkedIn signals)\n\n**Zendesk**\n- Published a comparison article targeting AI-first competitors (worth reading)\n- G2 score dropped slightly to 4.1 (5 new 3-star reviews mentioning pricing)\n- No major product updates this week\n\n**Opportunities:** Zendesk's pricing dissatisfaction is an opening for targeted outreach.",
        },
      ],
    ],
    requiredIntegrations: [],
    llmRequirements: { minContextWindow: 32000, toolCallSupport: true, recommendedProvider: "openai" },
    installCount: 1129,
    rating: 4.3,
    status: "published",
    publishedAt: "2026-02-10T00:00:00.000Z",
    createdAt: "2026-01-25T00:00:00.000Z",
    updatedAt: "2026-03-22T00:00:00.000Z",
  },
];

// ---------------------------------------------------------------------------
// Mock ratings / reviews
// ---------------------------------------------------------------------------

export interface MockTemplateReview {
  id: string;
  templateId: string;
  userId: string;
  userName: string;
  userAvatarInitials: string;
  rating: number;
  review: string;
  createdAt: string;
}

export const MOCK_TEMPLATE_REVIEWS: Record<string, MockTemplateReview[]> = {
  tpl_01: [
    {
      id: "rev_01_a",
      templateId: "tpl_01",
      userId: "usr_r01",
      userName: "Priya Nair",
      userAvatarInitials: "PN",
      rating: 5,
      review:
        "We went from 3-day average response time to under 2 hours. The escalation logic is well thought out and our support team loves it.",
      createdAt: "2026-03-01T10:00:00.000Z",
    },
    {
      id: "rev_01_b",
      templateId: "tpl_01",
      userId: "usr_r02",
      userName: "Marcus Thompson",
      userAvatarInitials: "MT",
      rating: 5,
      review:
        "Installed in 20 minutes, live by the next day. The order tracking tool integration was the smoothest setup I've seen.",
      createdAt: "2026-02-14T15:30:00.000Z",
    },
    {
      id: "rev_01_c",
      templateId: "tpl_01",
      userId: "usr_r03",
      userName: "Fiona Walsh",
      userAvatarInitials: "FW",
      rating: 4,
      review:
        "Really solid template. Took some prompt tuning to match our brand voice but the baseline is excellent. Would give 5 stars if the docs were clearer.",
      createdAt: "2026-01-28T09:15:00.000Z",
    },
    {
      id: "rev_01_d",
      templateId: "tpl_01",
      userId: "usr_r04",
      userName: "David Okafor",
      userAvatarInitials: "DO",
      rating: 4,
      review: "Works great for standard queries. Escalation to human could be a bit smarter.",
      createdAt: "2025-12-10T14:00:00.000Z",
    },
    {
      id: "rev_01_e",
      templateId: "tpl_01",
      userId: "usr_r05",
      userName: "Li Wei",
      userAvatarInitials: "LW",
      rating: 5,
      review: "Handles multilingual queries surprisingly well even without extra configuration.",
      createdAt: "2025-11-20T11:00:00.000Z",
    },
  ],
  tpl_07: [
    {
      id: "rev_07_a",
      templateId: "tpl_07",
      userId: "usr_r10",
      userName: "Aisha Rahman",
      userAvatarInitials: "AR",
      rating: 5,
      review:
        "The security vulnerability detection is genuinely impressive. Caught a SQL injection issue a human reviewer missed.",
      createdAt: "2026-03-10T08:00:00.000Z",
    },
    {
      id: "rev_07_b",
      templateId: "tpl_07",
      userId: "usr_r11",
      userName: "James Okonkwo",
      userAvatarInitials: "JO",
      rating: 5,
      review: "Best code review tool in the marketplace. The explanations are clear enough that junior devs actually learn from them.",
      createdAt: "2026-02-22T14:00:00.000Z",
    },
  ],
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Returns the label for a template category. */
export function getCategoryLabel(category: string): string {
  const labels: Record<string, string> = {
    "customer-support": "Customer Support",
    sales: "Sales",
    hr: "HR",
    operations: "Operations",
    marketing: "Marketing",
    engineering: "Engineering",
    custom: "Custom",
  };
  return labels[category] ?? category;
}

/** Returns the count of templates per category. */
export function getTemplateCounts(): Record<string, number> {
  const counts: Record<string, number> = { all: MOCK_MARKETPLACE_TEMPLATES.length };
  for (const t of MOCK_MARKETPLACE_TEMPLATES) {
    counts[t.category] = (counts[t.category] ?? 0) + 1;
  }
  return counts;
}

/** Returns review distribution as percentages per star rating. */
export function getRatingDistribution(reviews: MockTemplateReview[]): Record<number, number> {
  const dist: Record<number, number> = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  if (reviews.length === 0) return dist;
  for (const r of reviews) {
    dist[r.rating] = (dist[r.rating] ?? 0) + 1;
  }
  for (const star in dist) {
    dist[Number(star)] = Math.round((dist[Number(star)] / reviews.length) * 100);
  }
  return dist;
}
