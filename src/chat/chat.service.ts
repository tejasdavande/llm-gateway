import { BadGatewayException, BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { errorReason } from '../common/error-reason';
import { CompletionRequest, CompletionResult, LlmProvider } from '../providers/llm-provider';
import { ProviderError } from '../providers/provider.error';
import { ProviderRegistry } from '../providers/provider-registry';
import { ChatCompletionRequestDto } from './dto/chat-completion-request.dto';
import { backoffDelayMs } from './backoff';
import { ChatCompletionResponseDto } from './dto/chat-completion-response.dto';
import { parseModelId } from './model-id';

const CLIENT_ERROR_STATUSES = new Set([400, 404, 422]);

@Injectable()
export class ChatService {
  private readonly logger = new Logger(ChatService.name);

  private readonly maxRetries: number;
  private readonly retryBaseMs: number;

  constructor(
    private readonly providers: ProviderRegistry,
    config: ConfigService
  ) {
    this.maxRetries = config.getOrThrow<number>('PROVIDER_MAX_RETRIES');
    this.retryBaseMs = config.getOrThrow<number>('PROVIDER_RETRY_BASE_MS');
  }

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
      const result = await this.completeWithRetries(provider, {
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

  private async completeWithRetries(
    provider: LlmProvider,
    request: CompletionRequest
  ): Promise<CompletionResult> {
    for (let retry = 0; ; retry++) {
      try {
        return await provider.complete(request);
      } catch (error) {
        if (!(error instanceof ProviderError) || !error.retryable || retry >= this.maxRetries) {
          throw error;
        }

        const delay = backoffDelayMs(retry, this.retryBaseMs);
        this.logger.warn(
          `${provider.name} failed (attempt ${retry + 1} of ${this.maxRetries + 1}), retrying in ${delay}ms: ${errorReason(error)}`
        );
        await sleep(delay);
      }
    }
  }
}
