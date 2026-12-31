import { setTimeout as sleep } from 'node:timers/promises';
import { readWithIdleTimeout } from './read-with-idle-timeout';

describe('readWithIdleTimeout', () => {
  it('does not count the time the reader takes', async () => {
    async function* numbers() {
      yield 1;
      yield 2;
    }
    const controller = new AbortController();
    const stream = Object.assign(numbers(), { controller });
    const seen: number[] = [];

    for await (const value of readWithIdleTimeout(stream, 20)) {
      seen.push(value);
      await sleep(50);
    }

    expect(seen).toEqual([1, 2]);
    expect(controller.signal.aborted).toBe(false);
  });
});
