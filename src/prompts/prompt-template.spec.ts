import { fillTemplate, templateVariables } from './prompt-template';

describe('templateVariables', () => {
  it('lists each placeholder once, in the order they appear', () => {
    expect(templateVariables('{{b}} {{ a }} {{b}}')).toEqual(['b', 'a']);
  });

  it('ignores braces that are not a placeholder', () => {
    expect(templateVariables('{a} {{}} {{two words}} {{1st}} {"json": {"b": 1}}')).toEqual([]);
  });
});

describe('fillTemplate', () => {
  it('puts values in as they are, without filling placeholders inside them', () => {
    expect(fillTemplate('{{a}}, {{ b }}, {{a}}', { a: '{{b}}', b: "$& $1 $'" })).toBe(
      "{{b}}, $& $1 $', {{b}}"
    );
  });
});
