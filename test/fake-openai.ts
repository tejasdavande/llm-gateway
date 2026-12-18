import { createServer, IncomingMessage, Server, ServerResponse } from 'node:http';
import { AddressInfo } from 'node:net';

export interface FakeChatRequest {
  model: string;
  messages: { role: string; content: string }[];
  max_completion_tokens?: number;
  temperature?: number;
}

export const DEFAULT_FAKE_ANSWER = 'Hello from the fake model.';

const countWords = (text: string) => text.split(/\s+/).filter(Boolean).length;

export class FakeOpenAi {
  readonly chatRequests: FakeChatRequest[] = [];
  private failures: number[] = [];
  private answers: string[] = [];
  private server?: Server;

  get baseUrl(): string {
    const { port } = this.server!.address() as AddressInfo;
    return `http://127.0.0.1:${port}/v1`;
  }

  failNext(...statuses: number[]) {
    this.failures.push(...statuses);
  }

  answerNext(...answers: string[]) {
    this.answers.push(...answers);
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

    if (req.method !== 'POST' || req.url !== '/v1/chat/completions') {
      return send(res, 404, { error: { message: `no route ${req.method} ${req.url}` } });
    }

    const body = JSON.parse(Buffer.concat(chunks).toString()) as FakeChatRequest;
    this.chatRequests.push(body);

    const status = this.failures.shift();
    if (status) {
      return send(res, status, { error: { message: `fake failure ${status}` } });
    }

    const answer = this.answers.shift() ?? DEFAULT_FAKE_ANSWER;
    const promptTokens = body.messages.reduce((sum, m) => sum + countWords(m.content), 0);
    const completionTokens = countWords(answer);

    send(res, 200, {
      id: `chatcmpl-${this.chatRequests.length}`,
      object: 'chat.completion',
      created: Math.floor(Date.now() / 1000),
      model: `${body.model}-fake`,
      choices: [
        { index: 0, finish_reason: 'stop', message: { role: 'assistant', content: answer } },
      ],
      usage: {
        prompt_tokens: promptTokens,
        completion_tokens: completionTokens,
        total_tokens: promptTokens + completionTokens,
      },
    });
  }
}

function send(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
}
