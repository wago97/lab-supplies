import { describe, expect, it } from 'vitest';
import { matchLabel } from '../src/domain/labelMatch';

const I = [
  { id: 'a', product_name: 'Trypsin-EDTA (0.25%), phenol red', cat_no: '25200056', size: '100 mL', brand: 'Gibco' },
  { id: 'b', product_name: 'Trypsin-EDTA solution', cat_no: 'LS015-10', size: '100 mL', brand: 'Welgene' },
  { id: 'c', product_name: 'DMEM high glucose', cat_no: 'LM001-05', size: '500 mL', brand: 'Welgene' },
];
describe('시약병 라벨 → 재고 찾기', () => {
  it('Cat#가 보이면 그 품목을 맨 위에', () => {
    const r = matchLabel('gibco\nTrypsin-EDTA (0.25%)\nCat. No. 25200-056\n100 mL\nLot 2471234', I);
    expect(r[0]).toMatchObject({ id: 'a' });
    expect(r[0].why).toContain('Cat# 일치');
  });
  it('Cat#가 안 보이면 품목명 · 용량으로 후보', () => {
    const r = matchLabel('WELGENE DMEM high glucose 500ml', I);
    expect(r[0].id).toBe('c');
  });
});
