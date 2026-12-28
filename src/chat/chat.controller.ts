import { Body, Controller, HttpCode, Post, Req, UseGuards } from '@nestjs/common';
import { ApiKeyGuard } from '../api-keys/api-key.guard';
import { AuthenticatedRequest } from '../api-keys/authenticated-request';
import { RateLimitGuard } from '../limits/rate-limit.guard';
import { TokenBudgetGuard } from '../limits/token-budget.guard';
import { TokenBudgetService } from '../limits/token-budget.service';
import { ChatService } from './chat.service';
import { ChatCompletionRequestDto } from './dto/chat-completion-request.dto';
import { ChatCompletionResponseDto } from './dto/chat-completion-response.dto';

@Controller('v1/chat')
@UseGuards(ApiKeyGuard, RateLimitGuard, TokenBudgetGuard)
export class ChatController {
  constructor(
    private readonly chatService: ChatService,
    private readonly tokenBudget: TokenBudgetService
  ) {}

  @Post('completions')
  @HttpCode(200)
  async complete(
    @Req() { apiKey }: AuthenticatedRequest,
    @Body() dto: ChatCompletionRequestDto
  ): Promise<ChatCompletionResponseDto> {
    const completion = await this.chatService.complete(dto, apiKey.id);
    if (!completion.cached) {
      await this.tokenBudget.record(apiKey.id, completion.usage);
    }

    return completion;
  }
}
