import { Module } from '@nestjs/common';
import { AppConfigModule } from './config/index.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { AgentsModule } from './modules/agents/agents.module.js';
import { ConversationsModule } from './modules/conversations/conversations.module.js';
import { KnowledgeBaseModule } from './modules/knowledge-base/knowledge-base.module.js';
import { ChannelsModule } from './modules/channels/channels.module.js';
import { WebhooksModule } from './modules/webhooks/webhooks.module.js';
import { MarketplaceModule } from './modules/marketplace/marketplace.module.js';
import { AnalyticsModule } from './modules/analytics/analytics.module.js';
import { WorkspacesModule } from './modules/workspaces/workspaces.module.js';
import { LlmGatewayModule } from './modules/llm-gateway/llm-gateway.module.js';
import { HealthModule } from './modules/health/health.module.js';

/**
 * Root application module.
 * Imports all feature modules that compose the ZenAgent platform API.
 */
@Module({
  imports: [
    AppConfigModule,
    AuthModule,
    AgentsModule,
    ConversationsModule,
    KnowledgeBaseModule,
    ChannelsModule,
    WebhooksModule,
    MarketplaceModule,
    AnalyticsModule,
    WorkspacesModule,
    LlmGatewayModule,
    HealthModule,
  ],
})
export class AppModule {}
