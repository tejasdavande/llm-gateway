import { PromptRepository } from './prompt.repository';
import { PromptService } from './prompt.service';

describe('PromptService.render', () => {
  const prompts = { findActiveVersion: jest.fn(), findVersion: jest.fn() };
  const service = new PromptService(prompts as unknown as PromptRepository);

  beforeEach(() => {
    prompts.findActiveVersion.mockResolvedValue(2);
    prompts.findVersion.mockImplementation((_: string, version: number) =>
      Promise.resolve({ version, template: 'v{{constructor}} {{b}}' })
    );
  });

  it('uses the active version unless one is pinned', async () => {
    const variables = { constructor: '1', b: '2' };

    await expect(service.render({ name: 'p', variables })).resolves.toEqual({
      name: 'p',
      version: 2,
      text: 'v1 2',
    });
    await expect(service.render({ name: 'p', version: 7, variables })).resolves.toMatchObject({
      version: 7,
    });
  });

  it.each([
    ['missing prompt variables: constructor, b', {}],
    ['unknown prompt variables: c', { constructor: '1', b: '2', c: '3' }],
    ['prompt variables must be strings: b', { constructor: '1', b: 2 }],
  ])('refuses with "%s"', async (message, variables) => {
    await expect(service.render({ name: 'p', variables })).rejects.toThrow(message);
  });

  it('tells an unknown prompt from an unknown version', async () => {
    prompts.findActiveVersion.mockResolvedValue(null);
    prompts.findVersion.mockResolvedValue(null);

    await expect(service.render({ name: 'p' })).rejects.toThrow('unknown prompt "p"');
    await expect(service.render({ name: 'p', version: 3 })).rejects.toThrow(
      'prompt "p" has no version 3'
    );
  });
});
