import { Module } from '@nestjs/common';
import { RateLimitService } from './rate-limit.service';
import { TokenBudgetService } from './token-budget.service';

@Module({
  providers: [RateLimitService, TokenBudgetService],
  exports: [RateLimitService, TokenBudgetService],
})
export class LimitsModule {}
