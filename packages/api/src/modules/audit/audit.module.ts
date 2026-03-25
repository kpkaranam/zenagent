import { Global, Module } from '@nestjs/common';
import { AuditController } from './audit.controller.js';
import { AuditService } from './audit.service.js';
import { AuditInterceptor } from './audit.interceptor.js';

/**
 * Audit module.
 *
 * Marked `@Global` so that `AuditService` can be injected into any other
 * module without an explicit import.  This is intentional: audit logging
 * is a cross-cutting concern used platform-wide.
 *
 * Exports:
 *  - AuditService    — for manual log() calls in other services
 *  - AuditInterceptor — for use with @UseInterceptors() in controllers
 */
@Global()
@Module({
  controllers: [AuditController],
  providers: [AuditService, AuditInterceptor],
  exports: [AuditService, AuditInterceptor],
})
export class AuditModule {}
