import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import { ApiKeyGuard } from '../api-keys/api-key.guard';
import { RateLimitGuard } from '../limits/rate-limit.guard';
import { ChatService } from './chat.service';
import { ChatCompletionRequestDto } from './dto/chat-completion-request.dto';
import { ChatCompletionResponseDto } from './dto/chat-completion-response.dto';

@Controller('v1/chat')
@UseGuards(ApiKeyGuard, RateLimitGuard)
export class ChatController {
  constructor(private readonly chatService: ChatService) {}

  @Post('completions')
  @HttpCode(200)
  async complete(@Body() dto: ChatCompletionRequestDto): Promise<ChatCompletionResponseDto> {
    return await this.chatService.complete(dto);
  }
}
