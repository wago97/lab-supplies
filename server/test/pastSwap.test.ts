import { describe, expect, it } from 'vitest';
import { convertPastOrders, isUnitLike, looksLikeCat } from '../src/domain/pastImport';

describe('예전 주문 엑셀: Cat#와 용량이 바뀐 줄', () => {
  it('Cat# 칸에 단위, 용량 칸에 Cat#가 있으면 서로 바꾼다', () => {
    const c = convertPastOrders([{ name: 'S', rows: [
      ['Order date', 'Product name', 'Cat#', 'Size', 'Brand'],
      [20260205, 'serological pipet 25ml', 'pk', 'GSP0025', 'GMB'],
      [20261218, 'DMEM', 'LM001-05', '500 mL', 'Welgene'],
    ] }] as any, 'x.xlsx');
    expect(c.items.find((x) => /serolog/.test(x.product_name))).toMatchObject({ cat_no: 'GSP0025', size: 'pk' });
    expect(c.items.find((x) => x.product_name === 'DMEM')).toMatchObject({ cat_no: 'LM001-05', size: '500 mL' });
    expect([isUnitLike('pk'), isUnitLike('500 mL'), isUnitLike('GSP0025'), looksLikeCat('GSP0025'), looksLikeCat('box')]).toEqual([true, true, false, true, false]);
  });
});
