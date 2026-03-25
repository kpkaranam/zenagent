import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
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
import { AuditModule } from './modules/audit/audit.module.js';
import { RateLimitGuard } from './common/guards/rate-limit.guard.js';
import { RuntimeModule } from './runtime/runtime.module.js';

/**
 * Root application module.
 * Imports all feature modules that compose the ZenAgent platform API.
 *
 * RateLimitGuard is registered globally via APP_GUARD so it applies to every
 * HTTP route by default.  Individual routes can opt-out with @SkipRateLimit()
 * or override limits with @RateLimit({ limit, window }).
 */
@Module({
  imports: [
    AppConfigModule,
    AuditModule,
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
    RuntimeModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: RateLimitGuard,
    },
  ],
})
export class AppModule {}
