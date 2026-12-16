const RETRYABLE_STATUSES = new Set([408, 409, 429]);

export class ProviderError extends Error {
  readonly retryable: boolean;

  constructor(
    readonly provider: string,
    message: string,
    readonly status?: number
  ) {
    super(message);
    this.name = 'ProviderError';
    this.retryable = status === undefined || RETRYABLE_STATUSES.has(status) || status >= 500;
  }
}
