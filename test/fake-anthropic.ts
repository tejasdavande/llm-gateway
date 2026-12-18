import { createServer, IncomingMessage, Server, ServerResponse } from 'node:http';
import { AddressInfo } from 'node:net';

export interface FakeMessagesRequest {
  model: string;
  max_tokens: number;
  system?: string;
  messages: { role: string; content: string }[];
}

export const DEFAULT_FAKE_CLAUDE_ANSWER = 'Hello from the fake Claude.';

const countWords = (text: string) => text.split(/\s+/).filter(Boolean).length;

export class FakeAnthropic {
  readonly requests: FakeMessagesRequest[] = [];
  private failures: number[] = [];
  private server?: Server;

  get baseUrl(): string {
    const { port } = this.server!.address() as AddressInfo;
    return `http://127.0.0.1:${port}`;
  }

  failNext(...statuses: number[]) {
    this.failures.push(...statuses);
  }

  async start(): Promise<void> {
    this.server = createServer((req, res) => void this.handle(req, res));
    await new Promise<void>((resolve) => this.server!.listen(0, '127.0.0.1', resolve));
  }

  async stop(): Promise<void> {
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

    send(res, 200, {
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
    });
  }
}

function send(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
}
