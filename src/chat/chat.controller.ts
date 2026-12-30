import { Body, Controller, HttpCode, Post, Req, UseGuards } from '@nestjs/common';
import { ApiKeyGuard } from '../api-keys/api-key.guard';
import { AuthenticatedRequest } from '../api-keys/authenticated-request';
import { RateLimitGuard } from '../limits/rate-limit.guard';
import { TokenBudgetGuard } from '../limits/token-budget.guard';
import { UsageService } from '../usage/usage.service';
import { ChatService } from './chat.service';
import { ChatCompletionRequestDto } from './dto/chat-completion-request.dto';
import { ChatCompletionResponseDto } from './dto/chat-completion-response.dto';

@Controller('v1/chat')
@UseGuards(ApiKeyGuard, RateLimitGuard, TokenBudgetGuard)
export class ChatController {
  constructor(
    private readonly chatService: ChatService,
    private readonly usage: UsageService
  ) {}

  @Post('completions')
  @HttpCode(200)
  async complete(
    @Req() { apiKey }: AuthenticatedRequest,
    @Body() dto: ChatCompletionRequestDto
  ): Promise<ChatCompletionResponseDto> {
    const startedAt = performance.now();
    const completion = await this.chatService.complete(dto, apiKey.id);
    await this.usage.record(apiKey.id, {
      id: completion.id,
      requestedModel: dto.model,
      // Models are tried in order, so the one after the failed ones answered.
      pricedModel: [dto.model, ...(dto.fallbacks ?? [])][completion.fallbackFrom.length],
      provider: completion.provider,
      model: completion.model,
      usage: completion.usage,
      cached: completion.cached,
      prompt: completion.prompt,
      latencyMs: Math.round(performance.now() - startedAt),
    });

    return completion;
  }
}
