// 스펙 3장 상태표
import type { ItemStatus } from '../types';
import { fail } from '../util';

export const STATUS_LABEL: Record<ItemStatus, string> = {
  cart: '담아 둠', pending: '승인 대기', revision_requested: '수정 요청', rejected: '반려', canceled: '취소됨',
  quote_wait: '견적 대기', quoting: '견적 비교 중', ordered: '주문 완료', received: '입고 완료',
};

const ALLOWED: Record<ItemStatus, ItemStatus[]> = {
  cart: ['pending'],
  pending: ['quote_wait', 'revision_requested', 'rejected', 'canceled'],
  revision_requested: ['pending', 'quote_wait', 'revision_requested', 'rejected', 'canceled'],
  quote_wait: ['quoting', 'ordered', 'revision_requested', 'rejected', 'quote_wait'],
  quoting: ['quote_wait', 'ordered', 'revision_requested', 'rejected', 'quoting'],
  ordered: ['received', 'ordered'],
  received: ['ordered'],
  rejected: [],
  canceled: [],
};

export function canMove(from: ItemStatus, to: ItemStatus): boolean {
  return ALLOWED[from]?.includes(to) ?? false;
}
export function assertMove(from: ItemStatus, to: ItemStatus, what = '이 품목'): void {
  if (!canMove(from, to)) fail('bad_state', `${what}은(는) 지금 상태(${STATUS_LABEL[from]})에서 ${STATUS_LABEL[to]}(으)로 바꿀 수 없습니다.`);
}

/** 승인 이후 단계(행정 처리 대상) */
export const ADMIN_STAGE: ItemStatus[] = ['quote_wait', 'quoting', 'ordered', 'received'];
/** 진행 중으로 보는 상태 */
export const IN_PROGRESS: ItemStatus[] = ['pending', 'revision_requested', 'quote_wait', 'quoting', 'ordered'];
