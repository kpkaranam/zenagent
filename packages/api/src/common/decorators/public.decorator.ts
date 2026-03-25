import { SetMetadata } from '@nestjs/common';

/**
 * Mark a route or controller as publicly accessible (no auth required).
 *
 * Usage:
 *   @Public()
 *   @Get('health')
 *   check() { ... }
 */
export const IS_PUBLIC_KEY = 'isPublic';
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
