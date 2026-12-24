import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { Response } from 'express';
import { AuthenticatedRequest } from '../api-keys/authenticated-request';
import { RateLimitService } from './rate-limit.service';

@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(private readonly rateLimit: RateLimitService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const http = context.switchToHttp();
    const result = await this.rateLimit.consume(http.getRequest<AuthenticatedRequest>().apiKey);
    if (!result) {
      return true;
    }

    const response = http.getResponse<Response>();
    response.setHeader('x-ratelimit-limit', result.limit);
    response.setHeader('x-ratelimit-remaining', result.remaining);
    response.setHeader('x-ratelimit-reset', result.resetSeconds);
    if (!result.allowed) {
      response.setHeader('retry-after', result.resetSeconds);
      throw new HttpException('rate limit exceeded', HttpStatus.TOO_MANY_REQUESTS);
    }

    return true;
  }
}
