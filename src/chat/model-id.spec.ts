import { MODEL_ID_PATTERN, parseModelId } from './model-id';

describe('model ids', () => {
  it('splits on the first slash only', () => {
    expect(parseModelId('ollama/library/llama3.1:8b')).toEqual({
      provider: 'ollama',
      model: 'library/llama3.1:8b',
    });
  });

  it.each(['openai/gpt-4.1-mini', 'ollama/llama3.1:8b', 'together/meta-llama/Llama-3.3-70B'])(
    'accepts %s',
    (id) => {
      expect(MODEL_ID_PATTERN.test(id)).toBe(true);
    }
  );

  it.each(['gpt-4.1-mini', 'openai/', '/gpt', 'OpenAI/gpt', 'openai//gpt', 'openai/gpt 4'])(
    'rejects %s',
    (id) => {
      expect(MODEL_ID_PATTERN.test(id)).toBe(false);
    }
  );
});
