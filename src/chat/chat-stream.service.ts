import { Injectable, Logger } from '@nestjs/common';
import { errorReason } from '../common/error-reason';
import { UsageService } from '../usage/usage.service';
import { ChatService, ChatStream } from './chat.service';
import { ChatStreamEvent } from './chat-stream-event';
import { ChatCompletionRequestDto } from './dto/chat-completion-request.dto';

@Injectable()
export class ChatStreamService {
  private readonly logger = new Logger(ChatStreamService.name);

  constructor(
    private readonly chatService: ChatService,
    private readonly usage: UsageService
  ) {}

  async open(
    dto: ChatCompletionRequestDto,
    apiKeyId: string,
    signal: AbortSignal
  ): Promise<AsyncGenerator<ChatStreamEvent>> {
    const startedAt = performance.now();
    const chat = await this.chatService.stream(dto, apiKeyId, signal);

    return this.events(chat, signal, () =>
      this.usage.record(apiKeyId, {
        id: chat.id,
        requestedModel: dto.model,
        pricedModel: chat.pricedModel,
        provider: chat.provider,
        model: chat.answer.model,
        usage: chat.answer.usage,
        cached: chat.cached,
        interrupted: chat.answer.result === null,
        prompt: chat.prompt,
        latencyMs: Math.round(performance.now() - startedAt),
      })
    );
  }

  private async *events(
    { id, provider, fallbackFrom, cached, prompt, answer }: ChatStream,
    signal: AbortSignal,
    record: () => Promise<void>
  ): AsyncGenerator<ChatStreamEvent> {
    try {
      yield { event: 'start', data: { id, provider, fallbackFrom, cached, prompt } };
      for await (const text of answer.text()) {
        yield { event: 'delta', data: { text } };
      }
    } catch (error) {
      if (!signal.aborted) {
        this.logger.warn(`${provider} stream ${id} failed: ${errorReason(error)}`);
      }
    } finally {
      // Also runs when the client is gone, so leaving early doesn't make the tokens free.
      await record();
    }

    if (answer.result) {
      const { model, finishReason, usage } = answer.result;
      yield { event: 'done', data: { model, finishReason, usage } };
    } else {
      yield { event: 'error', data: { message: `${provider} stream failed` } };
    }
  }
}
