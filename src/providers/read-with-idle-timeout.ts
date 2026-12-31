interface AbortableStream<T> extends AsyncIterable<T> {
  controller: AbortController;
}

// The SDK timeout only covers the wait for response headers, so a stream that goes quiet after
// them would hang. Time the consumer takes between events doesn't count.
export async function* readWithIdleTimeout<T>(
  stream: AbortableStream<T>,
  timeoutMs: number
): AsyncGenerator<T> {
  let timedOut = false;
  const start = () =>
    setTimeout(() => {
      timedOut = true;
      stream.controller.abort();
    }, timeoutMs);

  let timer = start();
  try {
    for await (const event of stream) {
      clearTimeout(timer);
      yield event;
      timer = start();
    }
  } catch (error) {
    if (!timedOut) {
      throw error;
    }
  } finally {
    clearTimeout(timer);
  }

  if (timedOut) {
    throw new Error(`stream sent nothing for ${timeoutMs}ms`);
  }
}
