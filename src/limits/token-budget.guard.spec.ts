import { ExecutionContext, HttpException } from '@nestjs/common';
import { TokenBudgetGuard } from './token-budget.guard';
import { TokenBudgetService } from './token-budget.service';

describe('TokenBudgetGuard', () => {
  const tokensUsed = jest.fn();
  const setHeader = jest.fn();
  const guard = new TokenBudgetGuard({ tokensUsed } as unknown as TokenBudgetService);
  const context = (monthlyTokenBudget: number | null) =>
    ({
      switchToHttp: () => ({
        getRequest: () => ({ apiKey: { id: 'a', monthlyTokenBudget } }),
        getResponse: () => ({ setHeader }),
      }),
    }) as unknown as ExecutionContext;

  beforeEach(() => jest.resetAllMocks());

  it('skips redis for a key without a budget', async () => {
    await expect(guard.canActivate(context(null))).resolves.toBe(true);
    expect(tokensUsed).not.toHaveBeenCalled();
  });

  it('allows a key below its budget and refuses one that reached it', async () => {
    tokensUsed.mockResolvedValue(99);
    await expect(guard.canActivate(context(100))).resolves.toBe(true);

    tokensUsed.mockResolvedValue(100);
    await expect(guard.canActivate(context(100))).rejects.toThrow(HttpException);
    expect(setHeader).toHaveBeenCalledWith('retry-after', expect.any(Number));
  });

  it('does not let a request through when the usage cannot be read', async () => {
    tokensUsed.mockRejectedValue(new Error('redis is down'));

    await expect(guard.canActivate(context(100))).rejects.toThrow('redis is down');
  });
});
