import {
  CanActivate,
  ExecutionContext,
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { Request } from 'express';
import { errorReason } from '../common/error-reason';
import { ApiKey } from '../generated/prisma/client';
import { readBearerToken } from './api-key-token';
import { ApiKeyService } from './api-key.service';

@Injectable()
export class ApiKeyGuard implements CanActivate {
  private readonly logger = new Logger(ApiKeyGuard.name);

  constructor(private readonly apiKeyService: ApiKeyService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();
    const token = readBearerToken(request.header('authorization'));
    if (!token || !(await this.authenticate(token))) {
      throw new UnauthorizedException('missing or invalid api key');
    }

    return true;
  }

  private async authenticate(token: string): Promise<ApiKey | null> {
    try {
      return await this.apiKeyService.authenticate(token);
    } catch (error) {
      this.logger.warn(`api key lookup failed: ${errorReason(error)}`);
      throw new ServiceUnavailableException('could not check the api key');
    }
  }
}
