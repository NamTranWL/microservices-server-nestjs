import { escapeRegex } from './escape-regex';

describe('escapeRegex', () => {
  it('leaves plain text unchanged', () => {
    expect(escapeRegex('ao thun nam')).toBe('ao thun nam');
  });

  it('escapes every regex metacharacter', () => {
    const special = '.*+?^${}()|[]\\';
    const regex = new RegExp(`^${escapeRegex(special)}$`);

    expect(regex.test(special)).toBe(true);
  });

  it('neutralises catastrophic patterns', () => {
    const regex = new RegExp(escapeRegex('(a+)+$'));

    expect(regex.test('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa!')).toBe(false);
    expect(regex.test('x(a+)+$y')).toBe(true);
  });
});
