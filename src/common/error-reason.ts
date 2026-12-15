// a refused connect to localhost is an AggregateError (::1 and 127.0.0.1) with an empty message,
// so the code has to go in the log line too
export function errorReason(error: unknown): string {
  if (!(error instanceof Error)) {
    return String(error);
  }

  const message = error.message.replace(/\s+/g, ' ').trim();
  const code = (error as { code?: unknown }).code;
  if (code === undefined || message.includes(String(code))) {
    return message || error.name;
  }

  return message ? `${message} (${code})` : String(code);
}
