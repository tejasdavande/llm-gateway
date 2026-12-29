import { Module } from '@nestjs/common';
import { ApiKeysModule } from '../api-keys/api-keys.module';
import { LimitsModule } from '../limits/limits.module';
import { PricingModule } from '../pricing/pricing.module';
import { CompletionRecordRepository } from './completion-record.repository';
import { UsageController } from './usage.controller';
import { UsageService } from './usage.service';

@Module({
  imports: [ApiKeysModule, LimitsModule, PricingModule],
  controllers: [UsageController],
  providers: [UsageService, CompletionRecordRepository],
  exports: [UsageService],
})
export class UsageModule {}
