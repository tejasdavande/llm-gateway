import {
  CanActivate,
  ExecutionContext,
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { errorReason } from '../common/error-reason';
import { ApiKey } from '../generated/prisma/client';
import { readBearerToken } from './api-key-token';
import { ApiKeyService } from './api-key.service';
import { AuthenticatedRequest } from './authenticated-request';

@Injectable()
export class ApiKeyGuard implements CanActivate {
  private readonly logger = new Logger(ApiKeyGuard.name);

  constructor(private readonly apiKeyService: ApiKeyService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = readBearerToken(request.header('authorization'));
    const apiKey = token ? await this.authenticate(token) : null;
    if (!apiKey) {
      throw new UnauthorizedException('missing or invalid api key');
    }

    request.apiKey = apiKey;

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
