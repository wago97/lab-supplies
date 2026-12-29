import { describe, expect, it } from 'vitest';
import { matchSlip, slipDate, qtyFromLine } from '../src/domain/slipMatch';

const C = [
  { id: 'a', product_name: 'Lipofectamine™ 3000', cat_no: 'L3000015', size: '1.5 mL', vendor_name: '셀라티스', quantity: 2, received_qty: 0 },
  { id: 'b', product_name: 'DMEM high glucose', cat_no: 'LM001-05', size: '500 mL', vendor_name: '셀라티스', quantity: 10, received_qty: 0 },
  { id: 'c', product_name: '15ml conical tube', cat_no: '50015', size: 'box', vendor_name: '셀라티스', quantity: 3, received_qty: 0 },
  { id: 'd', product_name: 'FBS', cat_no: 'A5256701', size: '500 mL', vendor_name: '드림셀', quantity: 1, received_qty: 0 },
];
const SLIP = `거 래 명 세 서
(주)셀라티스  사업자번호 123-45-67890  TEL 02-123-4567
작성일자 2026.12.30
품명 규격 수량 단가 공급가액
Lipofectamine 3000 Reagent L3000015 1.5mL 2 EA 970,600 1,941,200
DMEM (high glucose) LM 001-05 500ml 10 11,700 117,000
Conical tube 15ml 50015 box 3 59,500 178,500
Pipette tip 1000ul NEW-999 1 18,000 18,000
합계 2,254,700`;

describe('거래명세서 글자 → 주문 품목 맞추기', () => {
  it('Cat#로 맞추고 수량 · 날짜 · 업체를 읽는다', () => {
    const r = matchSlip(SLIP, C);
    expect(r.vendor).toBe('셀라티스');
    expect(r.date).toBe('2026-12-30');
    const by = Object.fromEntries(r.matches.map((m) => [m.itemId, m.qty]));
    expect(by).toEqual({ a: 2, b: 10, c: 3 });
    expect(r.unmatched.some((l) => /NEW-999/.test(l))).toBe(true);
    expect(r.unmatched.some((l) => /합계/.test(l))).toBe(false);
  });
  it('Cat#가 없어도 품목명 단어로 맞춘다', () => {
    const r = matchSlip('DMEM high glucose 500mL 4', [{ ...C[1], cat_no: '' }]);
    expect(r.matches[0]).toMatchObject({ itemId: 'b', qty: 4 });
  });
  it('날짜 · 수량 읽기', () => {
    expect(slipDate('납품일: 26.1.5')).toBe('2026-01-05');
    expect(slipDate('2027년 1월 9일')).toBe('2027-01-09');
    expect(qtyFromLine('FBS A5256701 500ml 1 463,500', C[3])).toBe(1);
  });
});
