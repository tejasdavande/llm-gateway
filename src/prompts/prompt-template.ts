const PLACEHOLDER = /\{\{\s*([a-zA-Z_][a-zA-Z0-9_]{0,63})\s*\}\}/g;

export function templateVariables(template: string): string[] {
  return [...new Set([...template.matchAll(PLACEHOLDER)].map(([, name]) => name))];
}

export function fillTemplate(template: string, variables: Record<string, string>): string {
  return template.replace(PLACEHOLDER, (_, name: string) => variables[name]);
}
