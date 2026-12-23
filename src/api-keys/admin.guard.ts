import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Request } from 'express';
import { timingSafeEqual } from 'node:crypto';
import { hashToken, readBearerToken } from './api-key-token';

@Injectable()
export class AdminGuard implements CanActivate {
  private readonly expected: Buffer;

  constructor(config: ConfigService) {
    this.expected = Buffer.from(hashToken(config.getOrThrow<string>('ADMIN_API_KEY')));
  }

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const token = readBearerToken(request.header('authorization'));
    if (!token || !timingSafeEqual(Buffer.from(hashToken(token)), this.expected)) {
      throw new UnauthorizedException('invalid admin key');
    }

    return true;
  }
}
