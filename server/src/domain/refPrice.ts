// 기준 금액: 행정 확정 단가 → 지난 주문 단가 → 신청자 견적 → 승인자 입력 → 미정
import type { OrderItem, RefSource } from '../types';

export type LastPriceMap = Map<string, { price: number; at: string; vendor: string }>;

/** 같은 Cat#(정규화)의 가장 최근 주문 단가 (연구실 전체, 주문·입고 완료 기준) */
export function buildLastPriceMap(items: OrderItem[]): LastPriceMap {
  const m: LastPriceMap = new Map();
  for (const it of items) {
    if (it.status !== 'ordered' && it.status !== 'received') continue;
    if (!it.cat_no_norm || it.unit_price === null || it.unit_price === undefined) continue;
    const prev = m.get(it.cat_no_norm);
    if (!prev || (it.ordered_at || '') > prev.at) m.set(it.cat_no_norm, { price: it.unit_price, at: it.ordered_at || '', vendor: it.vendor_name });
  }
  return m;
}

export function refPriceOf(it: OrderItem, last: LastPriceMap): { price: number | null; source: RefSource } {
  if (it.unit_price !== null && it.unit_price !== undefined) return { price: it.unit_price, source: 'admin' };
  const l = it.cat_no_norm ? last.get(it.cat_no_norm) : undefined;
  if (l) return { price: l.price, source: 'last_order' };
  if (it.requester_quote_price !== null && it.requester_quote_price !== undefined) return { price: it.requester_quote_price, source: 'requester' };
  if (it.approver_price !== null && it.approver_price !== undefined) return { price: it.approver_price, source: 'approver' };
  return { price: null, source: 'none' };
}

/** 행에 기준 금액을 계산해 붙인다 (읽기 응답용) */
export function withRef(items: OrderItem[], last: LastPriceMap): OrderItem[] {
  return items.map((it) => {
    const r = refPriceOf(it, last);
    return { ...it, ref_price: r.price, ref_source: r.source };
  });
}
