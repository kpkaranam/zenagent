import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthController } from './auth.controller.js';
import { ApiKeysController } from './api-keys.controller.js';
import { AuthService } from './auth.service.js';
import { AuthGuard } from '../../common/guards/auth.guard.js';

/**
 * Auth module.
 * Registers AuthGuard globally so every route requires a valid Clerk JWT
 * unless decorated with @Public().
 * API key guard (ApiKeyGuard) is applied per-route where programmatic access
 * is needed.
 */
@Module({
  controllers: [AuthController, ApiKeysController],
  providers: [
    AuthService,
    {
      provide: APP_GUARD,
      useClass: AuthGuard,
    },
  ],
  exports: [AuthService],
})
export class AuthModule {}
