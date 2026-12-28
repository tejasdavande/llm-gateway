import { Module } from '@nestjs/common';
import { ApiKeysModule } from '../api-keys/api-keys.module';
import { LimitsModule } from '../limits/limits.module';
import { CompletionRecordRepository } from './completion-record.repository';
import { UsageController } from './usage.controller';
import { UsageService } from './usage.service';

@Module({
  imports: [ApiKeysModule, LimitsModule],
  controllers: [UsageController],
  providers: [UsageService, CompletionRecordRepository],
  exports: [UsageService],
})
export class UsageModule {}
