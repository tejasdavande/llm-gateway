export interface ModelId {
  provider: string;
  model: string;
}

export const MODEL_ID_PATTERN = /^[a-z0-9-]{1,32}\/[^\s/][^\s]{0,199}$/;

export function parseModelId(value: string): ModelId {
  const slash = value.indexOf('/');
  return { provider: value.slice(0, slash), model: value.slice(slash + 1) };
}
