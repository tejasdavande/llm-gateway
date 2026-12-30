import { Module } from '@nestjs/common';
import { PromptController } from './prompt.controller';
import { PromptRepository } from './prompt.repository';
import { PromptService } from './prompt.service';

@Module({
  controllers: [PromptController],
  providers: [PromptService, PromptRepository],
  exports: [PromptService],
})
export class PromptsModule {}
