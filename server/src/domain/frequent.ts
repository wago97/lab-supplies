// 자주 주문: 같은 사이트 + 같은 Cat#가 최근 N개월 안에 M회 이상 주문(주문·입고 완료)
import type { OrderItem } from '../types';
import { addMonths } from '../util';

export function frequentKeys(items: OrderItem[], now: Date, months: number, minOrders: number): Set<string> {
  const since = addMonths(now, -months).getTime();
  const count = new Map<string, number>();
  for (const it of items) {
    if (it.status !== 'ordered' && it.status !== 'received') continue;
    if (!it.cat_no_norm || !it.ordered_at) continue;
    if (new Date(it.ordered_at).getTime() < since) continue;
    const k = `${it.site_id}|${it.cat_no_norm}`;
    count.set(k, (count.get(k) || 0) + 1);
  }
  const out = new Set<string>();
  count.forEach((n, k) => n >= minOrders && out.add(k));
  return out;
}
