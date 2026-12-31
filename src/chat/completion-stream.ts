import {
  CompletionRequest,
  CompletionResult,
  CompletionStreamEvent,
  TokenUsage,
} from '../providers/llm-provider';

// Rough average for English text, used only when the provider never got to report the usage.
const CHARACTERS_PER_TOKEN = 4;

type EndEvent = Extract<CompletionStreamEvent, { type: 'end' }>;

export class CompletionStream {
  private content = '';
  private end: EndEvent | null = null;

  private constructor(
    private readonly start: Extract<CompletionStreamEvent, { type: 'start' }>,
    private readonly firstEvent: CompletionStreamEvent,
    private readonly events: AsyncGenerator<CompletionStreamEvent>,
    private readonly request: CompletionRequest,
    private readonly onFinished?: (result: CompletionResult) => Promise<void>
  ) {}

  /** Resolves once the first text has arrived, so a failure before it can still be retried. */
  static async open(
    events: AsyncGenerator<CompletionStreamEvent>,
    request: CompletionRequest,
    onFinished?: (result: CompletionResult) => Promise<void>
  ): Promise<CompletionStream> {
    const start = await events.next();
    const first = await events.next();
    if (start.done || start.value.type !== 'start' || first.done) {
      throw new Error('completion stream without a start');
    }

    return new CompletionStream(start.value, first.value, events, request, onFinished);
  }

  get model(): string {
    return this.start.model;
  }

  get usage(): TokenUsage {
    return this.end?.usage ?? this.estimateUsage();
  }

  /** null until the provider has finished the answer. */
  get result(): CompletionResult | null {
    return (
      this.end && {
        model: this.model,
        content: this.content,
        finishReason: this.end.finishReason,
        usage: this.usage,
      }
    );
  }

  async *text(): AsyncGenerator<string> {
    try {
      let event = this.firstEvent;
      while (event.type !== 'end') {
        if (event.type === 'text') {
          this.content += event.text;
          yield event.text;
        }
        event = (await this.events.next()).value as CompletionStreamEvent;
      }
      this.end = event;
    } finally {
      await this.events.return(undefined);
    }

    if (this.result) {
      await this.onFinished?.(this.result);
    }
  }

  private estimateUsage(): TokenUsage {
    const promptLength = this.request.messages.reduce(
      (sum, { content }) => sum + content.length,
      0
    );

    return {
      inputTokens: this.start.inputTokens ?? Math.ceil(promptLength / CHARACTERS_PER_TOKEN),
      outputTokens: Math.ceil(this.content.length / CHARACTERS_PER_TOKEN),
    };
  }
}

export async function* replay(result: CompletionResult): AsyncGenerator<CompletionStreamEvent> {
  yield { type: 'start', model: result.model, inputTokens: result.usage.inputTokens };
  yield { type: 'text', text: result.content };
  yield { type: 'end', finishReason: result.finishReason, usage: result.usage };
}
