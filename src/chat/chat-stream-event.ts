import { ChatCompletionResponseDto } from './dto/chat-completion-response.dto';

export type ChatStreamEvent =
  | {
      event: 'start';
      data: Pick<
        ChatCompletionResponseDto,
        'id' | 'provider' | 'fallbackFrom' | 'cached' | 'prompt'
      >;
    }
  | { event: 'delta'; data: { text: string } }
  | { event: 'done'; data: Pick<ChatCompletionResponseDto, 'model' | 'finishReason' | 'usage'> }
  | { event: 'error'; data: { message: string } };
