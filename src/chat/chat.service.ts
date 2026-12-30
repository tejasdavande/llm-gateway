import { BadGatewayException, BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { errorReason } from '../common/error-reason';
import {
  ChatMessage,
  CompletionRequest,
  CompletionResult,
  LlmProvider,
} from '../providers/llm-provider';
import { ProviderError } from '../providers/provider.error';
import { ProviderRegistry } from '../providers/provider-registry';
import { PromptService } from '../prompts/prompt.service';
import { backoffDelayMs } from './backoff';
import { completionCacheKey, CompletionCacheService } from './completion-cache.service';
import { ChatCompletionRequestDto } from './dto/chat-completion-request.dto';
import { ChatCompletionResponseDto } from './dto/chat-completion-response.dto';
import { parseModelId } from './model-id';

const REJECTED_REQUEST_STATUSES = new Set([400, 422]);
const UNKNOWN_MODEL_STATUS = 404;

interface Target {
  id: string;
  provider: LlmProvider;
  model: string;
}

@Injectable()
export class ChatService {
  private readonly logger = new Logger(ChatService.name);

  private readonly maxRetries: number;
  private readonly retryBaseMs: number;

  constructor(
    private readonly providers: ProviderRegistry,
    private readonly cache: CompletionCacheService,
    private readonly prompts: PromptService,
    config: ConfigService
  ) {
    this.maxRetries = config.getOrThrow<number>('PROVIDER_MAX_RETRIES');
    this.retryBaseMs = config.getOrThrow<number>('PROVIDER_RETRY_BASE_MS');
  }

  async complete(
    dto: ChatCompletionRequestDto,
    apiKeyId: string
  ): Promise<ChatCompletionResponseDto> {
    const targets = [dto.model, ...(dto.fallbacks ?? [])].map((id) => this.resolve(id));
    const rendered = dto.prompt ? await this.prompts.render(dto.prompt) : null;
    const prompt = rendered && { name: rendered.name, version: rendered.version };
    const messages: ChatMessage[] = rendered
      ? [{ role: 'system', content: rendered.text }, ...dto.messages]
      : dto.messages;
    const fallbackFrom: string[] = [];

    for (const [index, target] of targets.entries()) {
      const name = target.provider.name;
      const next = targets[index + 1];

      try {
        const result = await this.completeWithCache(target, { ...dto, messages }, apiKeyId);

        return { id: randomUUID(), provider: name, ...result, fallbackFrom, prompt };
      } catch (error) {
        if (!(error instanceof ProviderError)) {
          throw error;
        }
        // A request the provider calls invalid would be invalid anywhere, but an unknown model
        // only means this provider can't serve it.
        if (
          error.status !== undefined &&
          (REJECTED_REQUEST_STATUSES.has(error.status) ||
            (error.status === UNKNOWN_MODEL_STATUS && !next))
        ) {
          throw new BadRequestException(`${name} rejected the request: ${error.message}`);
        }

        fallbackFrom.push(target.id);
        if (next) {
          this.logger.warn(`${target.id} failed, falling back to ${next.id}: ${error.message}`);
          continue;
        }

        this.logger.warn(`${name} request failed: ${error.message}`);
      }
    }

    throw new BadGatewayException(
      targets.length === 1
        ? `${targets[0].provider.name} request failed`
        : `all models failed: ${fallbackFrom.join(', ')}`
    );
  }

  private resolve(id: string): Target {
    const { provider: name, model } = parseModelId(id);
    const provider = this.providers.get(name);
    if (!provider) {
      throw new BadRequestException(
        `unknown provider "${name}", use one of: ${this.providers.names().join(', ')}`
      );
    }
    if (!provider.enabled) {
      throw new BadRequestException(`provider "${name}" is not configured`);
    }

    return { id, provider, model };
  }

  private async completeWithCache(
    { provider, model }: Target,
    { messages, maxTokens, temperature, cacheSeconds }: ChatCompletionRequestDto,
    apiKeyId: string
  ): Promise<CompletionResult & { cached: boolean }> {
    const request: CompletionRequest = { model, messages, maxTokens, temperature };
    if (cacheSeconds === undefined || cacheSeconds === null) {
      return { ...(await this.completeWithRetries(provider, request)), cached: false };
    }

    const key = completionCacheKey(apiKeyId, provider.name, request);
    const hit = await this.cache.get(key, cacheSeconds);
    if (hit) {
      return { ...hit, cached: true };
    }

    const result = await this.completeWithRetries(provider, request);
    await this.cache.set(key, result, cacheSeconds);

    return { ...result, cached: false };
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
