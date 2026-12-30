import { templateVariables } from './prompt-template';

describe('templateVariables', () => {
  it('lists each placeholder once, in the order they appear', () => {
    expect(templateVariables('{{b}} {{ a }} {{b}}')).toEqual(['b', 'a']);
  });

  it('ignores braces that are not a placeholder', () => {
    expect(templateVariables('{a} {{}} {{two words}} {{1st}} {"json": {"b": 1}}')).toEqual([]);
  });
});
