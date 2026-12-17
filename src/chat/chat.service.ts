import { BadGatewayException, BadRequestException, Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { ProviderError } from '../providers/provider.error';
import { ProviderRegistry } from '../providers/provider-registry';
import { ChatCompletionRequestDto } from './dto/chat-completion-request.dto';
import { ChatCompletionResponseDto } from './dto/chat-completion-response.dto';
import { parseModelId } from './model-id';

const CLIENT_ERROR_STATUSES = new Set([400, 404, 422]);

@Injectable()
export class ChatService {
  private readonly logger = new Logger(ChatService.name);

  constructor(private readonly providers: ProviderRegistry) {}

  async complete(dto: ChatCompletionRequestDto): Promise<ChatCompletionResponseDto> {
    const { provider: name, model } = parseModelId(dto.model);
    const provider = this.providers.get(name);
    if (!provider) {
      throw new BadRequestException(
        `unknown provider "${name}", use one of: ${this.providers.names().join(', ')}`
      );
    }
    if (!provider.enabled) {
      throw new BadRequestException(`provider "${name}" is not configured`);
    }

    try {
      const result = await provider.complete({
        model,
        messages: dto.messages,
        maxTokens: dto.maxTokens,
        temperature: dto.temperature,
      });

      return { id: randomUUID(), provider: name, ...result };
    } catch (error) {
      if (!(error instanceof ProviderError)) {
        throw error;
      }
      if (error.status !== undefined && CLIENT_ERROR_STATUSES.has(error.status)) {
        throw new BadRequestException(`${name} rejected the request: ${error.message}`);
      }

      this.logger.warn(`${name} request failed: ${error.message}`);
      throw new BadGatewayException(`${name} request failed`);
    }
  }
}
