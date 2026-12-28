import { Module } from '@nestjs/common';
import { ApiKeysModule } from '../api-keys/api-keys.module';
import { LimitsModule } from '../limits/limits.module';
import { ProvidersModule } from '../providers/providers.module';
import { ChatController } from './chat.controller';
import { ChatService } from './chat.service';
import { CompletionCacheService } from './completion-cache.service';

@Module({
  imports: [ProvidersModule, ApiKeysModule, LimitsModule],
  controllers: [ChatController],
  providers: [ChatService, CompletionCacheService],
})
export class ChatModule {}
