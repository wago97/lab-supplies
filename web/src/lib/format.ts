import type { ItemStatus, OrderItem, RefSource, Temp } from '../../../server/src/types';

const WD = ['일', '월', '화', '수', '목', '금', '토'];
export const won = (n: number | null | undefined) => (n === null || n === undefined ? '—' : `${Math.round(n).toLocaleString('ko-KR')}원`);
export const numFmt = (n: number | null | undefined) => (n === null || n === undefined ? '—' : n.toLocaleString('ko-KR'));
/** '2026-10-20…' → '10월 20일(화)' */
export function dateKo(iso: string, withWd = true) {
  if (!iso) return '';
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일${withWd ? `(${WD[d.getUTCDay()]})` : ''}`;
}
/** '10.06' */
export const mmdd = (iso: string) => (iso ? `${iso.slice(5, 7)}.${iso.slice(8, 10)}` : '');
/** '10.06 14:20' */
export const mmddhm = (iso: string) => (iso ? `${mmdd(iso)} ${iso.slice(11, 16)}` : '');
export function todayKst(): string {
  return new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
}
export function relTime(iso: string) {
  if (!iso) return '';
  return iso.slice(0, 10) === todayKst() ? `오늘 ${iso.slice(11, 16)}` : mmddhm(iso);
}

export const STATUS: Record<ItemStatus, { label: string; bg: string; fg: string; dot?: string }> = {
  cart: { label: '담아 둠', bg: '#E6E8EE', fg: '#454B5E' },
  pending: { label: '승인 대기', bg: '#FFF1D6', fg: '#7A4D00', dot: '#C98500' },
  revision_requested: { label: '수정 요청', bg: '#F6E4F1', fg: '#82206B', dot: '#B4479A' },
  rejected: { label: '반려', bg: '#FBE3E0', fg: '#9E1F17', dot: '#D2483E' },
  quote_wait: { label: '견적 대기', bg: '#E3EAFB', fg: '#123C9C', dot: '#3A63C9' },
  quoting: { label: '견적 비교 중', bg: '#E9E6F8', fg: '#3F2D8F', dot: '#6C5BC4' },
  ordered: { label: '주문 완료', bg: '#001871', fg: '#FFFFFF', dot: '#C9B48A' },
  received: { label: '입고 완료', bg: '#DDF1E5', fg: '#145C36', dot: '#2E9A5E' },
  canceled: { label: '취소됨', bg: '#F1EEE6', fg: '#5E5646' },
};

export const TEMP: Record<string, { label: string; long: string; bg: string; fg: string }> = {
  RT: { label: '실온', long: '실온', bg: '#F1EEE6', fg: '#5E5646' },
  '4C': { label: '4℃', long: '4℃ 냉장', bg: '#E3EAFB', fg: '#123C9C' },
  '-20C': { label: '−20℃', long: '−20℃ 냉동', bg: '#E9E6F8', fg: '#3F2D8F' },
  '-80C': { label: '−80℃', long: '−80℃', bg: '#001871', fg: '#FFFFFF' },
  '-196C': { label: '−196℃', long: '−196℃', bg: '#0B2B3F', fg: '#FFFFFF' },
  '': { label: '미지정', long: '미지정', bg: '#F1EEE6', fg: '#5E5646' },
};
/** 고를 수 있는 보관 온도 (5가지). 비어 있는 옛 기록은 '미지정'으로만 표시 */
export const TEMP_OPTIONS: Temp[] = ['RT', '4C', '-20C', '-80C', '-196C'];

export const SOURCE: Record<RefSource, { label: string; bg: string; fg: string; note: string }> = {
  admin: { label: '행정 업데이트', bg: '#E9E6F8', fg: '#3F2D8F', note: '행정담당자가 새로 넣은 가격' },
  last_order: { label: '지난 주문', bg: '#E7ECF7', fg: '#001871', note: '같은 Cat#의 가장 최근 주문 단가' },
  requester: { label: '신청자 견적', bg: '#F3EEE3', fg: '#5C4425', note: '신청자가 알아보고 적은 금액' },
  approver: { label: '승인자 입력', bg: '#DDF1E5', fg: '#145C36', note: '승인자가 적은 금액' },
  none: { label: '미정', bg: '#F1EEE6', fg: '#5E5646', note: '행정담당자가 견적을 받아 입력' },
};

export const ISSUE: Record<string, string> = {
  backorder: '백오더', discontinued: '단종', qty_mismatch: '수량 불일치', order_canceled: '주문 취소',
};

export const amountOf = (it: OrderItem) => (it.ref_price === null || it.ref_price === undefined ? null : it.ref_price * it.quantity);
export const sum = (xs: (number | null)[]) => xs.reduce<number>((a, b) => a + (b || 0), 0);
export const initial = (name: string) => (name || '?').trim().slice(0, 1);
