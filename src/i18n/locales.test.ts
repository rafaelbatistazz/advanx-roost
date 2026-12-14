import { describe, expect, it } from 'vitest';
import en from './locales/en.json';
import ptBR from './locales/pt-BR.json';

type Tree = { [key: string]: string | Tree };

function flatten(tree: Tree, prefix = ''): Record<string, string> {
  return Object.entries(tree).reduce<Record<string, string>>((acc, [key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    return typeof value === 'string' ? { ...acc, [path]: value } : { ...acc, ...flatten(value, path) };
  }, {});
}

const vars = (text: string) => (text.match(/\{\{\w+\}\}/g) ?? []).filter((v, i, all) => all.indexOf(v) === i).sort();

describe('locale files', () => {
  const enFlat = flatten(en as Tree);
  const ptFlat = flatten(ptBR as Tree);

  it('have the same keys', () => {
    expect(Object.keys(ptFlat).sort()).toEqual(Object.keys(enFlat).sort());
  });

  // pt-BR plural rules put 0 in "one" ("0 gravação"); i18next uses <key>_zero first when count is 0.
  it('have a _zero form for every plural', () => {
    const missing = Object.keys(ptFlat).filter((key) => key.endsWith('_other') && !(key.replace(/_other$/, '_zero') in ptFlat));
    expect(missing).toEqual([]);
  });

  it('keep the same interpolation variables', () => {
    const mismatched = Object.keys(enFlat).filter((key) => vars(enFlat[key]).join() !== vars(ptFlat[key] ?? '').join());
    expect(mismatched).toEqual(['pages.admin.Content.searchContenttype']);
  });
});
