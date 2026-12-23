import {
  ExecutionContext,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiKeyGuard } from './api-key.guard';
import { ApiKeyService } from './api-key.service';

describe('ApiKeyGuard', () => {
  const authenticate = jest.fn();
  const guard = new ApiKeyGuard({ authenticate } as unknown as ApiKeyService);
  const context = (authorization?: string) =>
    ({
      switchToHttp: () => ({ getRequest: () => ({ header: () => authorization }) }),
    }) as unknown as ExecutionContext;

  beforeEach(() => authenticate.mockReset());

  it('lets a known key through', async () => {
    authenticate.mockResolvedValue({ id: 'key-1' });

    await expect(guard.canActivate(context('Bearer lgw_abc'))).resolves.toBe(true);
    expect(authenticate).toHaveBeenCalledWith('lgw_abc');
  });

  it('rejects a missing header without a lookup', async () => {
    await expect(guard.canActivate(context())).rejects.toThrow(UnauthorizedException);
    expect(authenticate).not.toHaveBeenCalled();
  });

  it('rejects an unknown key', async () => {
    authenticate.mockResolvedValue(null);

    await expect(guard.canActivate(context('Bearer nope'))).rejects.toThrow(UnauthorizedException);
  });

  it('answers 503, not 401, when the lookup fails', async () => {
    authenticate.mockRejectedValue(new Error('connection refused'));

    await expect(guard.canActivate(context('Bearer lgw_abc'))).rejects.toThrow(
      ServiceUnavailableException
    );
  });
});
