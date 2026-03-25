import {
  CallHandler,
  ExecutionContext,
  Injectable,
  Logger,
  NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';

/**
 * Global interceptor that logs incoming requests and outgoing responses.
 * Captures method, URL, status code, and response time.
 */
@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger(LoggingInterceptor.name);

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<{
      method: string;
      url: string;
    }>();
    const { method, url } = request;
    const startTime = Date.now();

    this.logger.log(`--> ${method} ${url}`);

    return next.handle().pipe(
      tap({
        next: () => {
          const response = context.switchToHttp().getResponse<{ statusCode: number }>();
          const elapsed = Date.now() - startTime;
          this.logger.log(`<-- ${method} ${url} ${response.statusCode} ${elapsed}ms`);
        },
        error: (err: { status?: number; message?: string }) => {
          const elapsed = Date.now() - startTime;
          this.logger.error(
            `<-- ${method} ${url} ${err.status ?? 500} ${elapsed}ms - ${err.message ?? 'Unknown error'}`,
          );
        },
      }),
    );
  }
}
