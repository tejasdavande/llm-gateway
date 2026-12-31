import { createServer, IncomingMessage, Server, ServerResponse } from 'node:http';
import { AddressInfo } from 'node:net';

export interface FakeMessagesRequest {
  model: string;
  max_tokens: number;
  system?: string;
  messages: { role: string; content: string }[];
  stream?: boolean;
}

export const DEFAULT_FAKE_CLAUDE_ANSWER = 'Hello from the fake Claude.';

const countWords = (text: string) => text.split(/\s+/).filter(Boolean).length;

export class FakeAnthropic {
  readonly requests: FakeMessagesRequest[] = [];
  private failures: number[] = [];
  private overloadedStreams = 0;
  private server?: Server;

  get baseUrl(): string {
    const { port } = this.server!.address() as AddressInfo;
    return `http://127.0.0.1:${port}`;
  }

  failNext(...statuses: number[]) {
    this.failures.push(...statuses);
  }

  /** Accepts the next stream, then reports an overload in it before any text. */
  overloadNextStream() {
    this.overloadedStreams++;
  }

  async start(): Promise<void> {
    this.server = createServer((req, res) => void this.handle(req, res));
    await new Promise<void>((resolve) => this.server!.listen(0, '127.0.0.1', resolve));
  }

  async stop(): Promise<void> {
    setImmediate(() => this.server?.closeAllConnections());
    await new Promise<void>((resolve) => this.server?.close(() => resolve()) ?? resolve());
  }

  private async handle(req: IncomingMessage, res: ServerResponse) {
    const chunks: Buffer[] = [];
    for await (const chunk of req) {
      chunks.push(chunk as Buffer);
    }

    if (req.method !== 'POST' || req.url !== '/v1/messages') {
      return send(res, 404, {
        type: 'error',
        error: { type: 'not_found_error', message: 'no route' },
      });
    }

    const body = JSON.parse(Buffer.concat(chunks).toString()) as FakeMessagesRequest;
    this.requests.push(body);

    const status = this.failures.shift();
    if (status) {
      return send(res, status, {
        type: 'error',
        error: { type: 'api_error', message: `fake failure ${status}` },
      });
    }

    const inputTokens =
      countWords(body.system ?? '') +
      body.messages.reduce((sum, m) => sum + countWords(m.content), 0);

    const message = {
      id: `msg_${this.requests.length}`,
      type: 'message',
      role: 'assistant',
      model: `${body.model}-fake`,
      content: [{ type: 'text', text: DEFAULT_FAKE_CLAUDE_ANSWER, citations: null }],
      stop_reason: 'end_turn',
      stop_sequence: null,
      usage: {
        input_tokens: inputTokens,
        output_tokens: countWords(DEFAULT_FAKE_CLAUDE_ANSWER),
        cache_creation_input_tokens: 0,
        cache_read_input_tokens: 0,
      },
    };
    if (body.stream) {
      return this.stream(res, message);
    }
    send(res, 200, message);
  }

  private stream(res: ServerResponse, message: { usage: { output_tokens: number } }) {
    const event = (type: string, fields: object = {}) =>
      res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...fields })}\n\n`);

    res.writeHead(200, { 'content-type': 'text/event-stream' });
    event('message_start', {
      message: {
        ...message,
        content: [],
        stop_reason: null,
        usage: { ...message.usage, output_tokens: 1 },
      },
    });
    if (this.overloadedStreams > 0) {
      this.overloadedStreams--;
      event('error', { error: { type: 'overloaded_error', message: 'Overloaded' } });
      res.end();
      return;
    }

    event('content_block_start', { index: 0, content_block: { type: 'text', text: '' } });
    event('ping');
    for (const text of DEFAULT_FAKE_CLAUDE_ANSWER.split(/(?<= )/)) {
      event('content_block_delta', { index: 0, delta: { type: 'text_delta', text } });
    }
    event('content_block_stop', { index: 0 });
    event('message_delta', {
      delta: { stop_reason: 'end_turn', stop_sequence: null },
      usage: { output_tokens: message.usage.output_tokens },
    });
    event('message_stop');
    res.end();
  }
}

function send(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
}
