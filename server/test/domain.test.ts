import { describe, it, expect } from 'vitest';
import { catNorm } from '../src/domain/catNorm';
import { assignRound, dday } from '../src/domain/rounds';
import { buildLastPriceMap, refPriceOf } from '../src/domain/refPrice';
import { frequentKeys } from '../src/domain/frequent';
import { normalizeRow } from '../src/db';
import type { OrderItem, Round } from '../src/types';

const item = (p: Partial<OrderItem>) => normalizeRow('order_items', p) as OrderItem;

describe('catNorm', () => {
  it('대소문자 · 공백 · 하이픈 · 끝의 .0을 무시한다', () => {
    expect(catNorm('ab-12 34.0')).toBe('AB1234');
    expect(catNorm(' AB 1234 ')).toBe('AB1234');
    expect(catNorm(11965092.0)).toBe('11965092');
    expect(catNorm('11965-092')).toBe(catNorm('11965092'));
    expect(catNorm(null)).toBe('');
  });
});

describe('차수 배정', () => {
  const rounds: Round[] = [
    { id: 'a', name: '10월 2차', deadline_at: '2026-10-20', status: 'open' },
    { id: 'b', name: '11월 1차', deadline_at: '2026-11-03', status: 'open' },
    { id: 'c', name: '10월 1차', deadline_at: '2026-10-06', status: 'closed' },
  ];
  it('마감일 당일 23:59:59까지는 그 차수', () => {
    expect(assignRound(rounds, new Date('2026-10-20T23:59:59+09:00'))).toBe('a');
  });
  it('마감이 지나면 다음 차수', () => {
    expect(assignRound(rounds, new Date('2026-10-21T00:00:00+09:00'))).toBe('b');
  });
  it('열린 차수가 없으면 빈 값(다음 차수 미정)', () => {
    expect(assignRound(rounds, new Date('2026-11-04T00:00:00+09:00'))).toBe('');
  });
  it('D-day', () => {
    expect(dday('2026-10-20', new Date('2026-10-07T23:00:00+09:00'))).toBe(13);
    expect(dday('2026-10-20', new Date('2026-10-20T01:00:00+09:00'))).toBe(0);
  });
});

describe('기준 금액 순서', () => {
  const past = [
    item({ id: 'p1', status: 'received', cat_no_norm: 'X1', unit_price: 1000, ordered_at: '2026-01-01T00:00:00+09:00' }),
    item({ id: 'p2', status: 'ordered', cat_no_norm: 'X1', unit_price: 1200, ordered_at: '2026-05-01T00:00:00+09:00' }),
    item({ id: 'p3', status: 'quoting', cat_no_norm: 'X1', unit_price: 9999 }),
  ];
  const last = buildLastPriceMap(past);
  it('행정 확정 단가가 가장 먼저', () => {
    expect(refPriceOf(item({ cat_no_norm: 'X1', unit_price: 500, requester_quote_price: 1 }), last)).toEqual({ price: 500, source: 'admin' });
  });
  it('그다음 가장 최근 주문 단가', () => {
    expect(refPriceOf(item({ cat_no_norm: 'X1', requester_quote_price: 1 }), last)).toEqual({ price: 1200, source: 'last_order' });
  });
  it('그다음 신청자 견적 → 승인자 입력 → 미정', () => {
    expect(refPriceOf(item({ cat_no_norm: 'Y', requester_quote_price: 3, approver_price: 4 }), last).source).toBe('requester');
    expect(refPriceOf(item({ cat_no_norm: 'Y', approver_price: 4 }), last).source).toBe('approver');
    expect(refPriceOf(item({ cat_no_norm: 'Y' }), last)).toEqual({ price: null, source: 'none' });
  });
});

describe('자주 주문 (사이트별)', () => {
  const now = new Date('2026-10-07T00:00:00+09:00');
  const mk = (site: string, at: string) => item({ status: 'received', site_id: site, cat_no_norm: 'C1', ordered_at: at });
  it('같은 사이트에서 N개월 안에 M회 이상', () => {
    const xs = [mk('s1', '2026-09-01'), mk('s1', '2026-08-01'), mk('s1', '2026-07-01'), mk('s1', '2026-06-01'), mk('s2', '2026-09-01'), mk('s1', '2025-01-01')];
    const k = frequentKeys(xs, now, 6, 4);
    expect(k.has('s1|C1')).toBe(true);
    expect(k.has('s2|C1')).toBe(false);
    expect(frequentKeys(xs, now, 6, 5).has('s1|C1')).toBe(false);
  });
});
