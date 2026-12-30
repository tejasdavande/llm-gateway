import { Module } from '@nestjs/common';
import { ApiKeysModule } from '../api-keys/api-keys.module';
import { LimitsModule } from '../limits/limits.module';
import { PromptsModule } from '../prompts/prompts.module';
import { ProvidersModule } from '../providers/providers.module';
import { UsageModule } from '../usage/usage.module';
import { ChatController } from './chat.controller';
import { ChatService } from './chat.service';
import { CompletionCacheService } from './completion-cache.service';

@Module({
  imports: [ProvidersModule, ApiKeysModule, LimitsModule, UsageModule, PromptsModule],
  controllers: [ChatController],
  providers: [ChatService, CompletionCacheService],
})
export class ChatModule {}
