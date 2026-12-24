import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { Response } from 'express';
import { AuthenticatedRequest } from '../api-keys/authenticated-request';
import { secondsUntilNextMonth, TokenBudgetService } from './token-budget.service';

@Injectable()
export class TokenBudgetGuard implements CanActivate {
  constructor(private readonly tokenBudget: TokenBudgetService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const http = context.switchToHttp();
    const { id, monthlyTokenBudget } = http.getRequest<AuthenticatedRequest>().apiKey;
    if (monthlyTokenBudget === null) {
      return true;
    }

    if ((await this.tokenBudget.tokensUsed(id)) >= monthlyTokenBudget) {
      http.getResponse<Response>().setHeader('retry-after', secondsUntilNextMonth());
      throw new HttpException('monthly token budget used up', HttpStatus.TOO_MANY_REQUESTS);
    }

    return true;
  }
}
