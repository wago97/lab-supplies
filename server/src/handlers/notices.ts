// 이벤트별 받는 사람 (확인 창의 '이메일로도 알리기' 인원 미리보기와 실제 발송에 함께 쓴다)
import type { Ctx } from '../ctx';
import type { OrderItem } from '../types';
import { approverIdsOf } from '../domain/routing';
import { deliver, emailQuota, ItemNotice, itemLine } from '../domain/notify';
import { uniq } from '../util';

export type NoticeEvent =
  | 'submit' | 'approve' | 'revise' | 'reject' | 'forward' | 'admin_revise' | 'admin_reject'
  | 'head_edit' | 'head_reject' | 'ordered' | 'received' | 'quote_review' | 'quote_ok' | 'quote_reject' | 'quote_request';

const TITLES: Record<NoticeEvent, string> = {
  submit: '승인 요청이 들어왔습니다',
  approve: '주문 요청이 승인되었습니다',
  revise: '주문 요청에 수정 요청이 왔습니다',
  forward: '주문 요청에 수정 요청이 왔습니다',
  reject: '주문 요청이 반려되었습니다',
  admin_revise: '행정에서 반송했습니다 (수정 요청)',
  admin_reject: '행정에서 반려했습니다',
  head_edit: '동장이 품목을 조정했습니다',
  head_reject: '동장이 품목을 반려했습니다',
  ordered: '주문이 완료되었습니다',
  received: '물품이 입고되었습니다',
  quote_review: '견적 금액 확인을 요청했습니다',
  quote_request: '승인된 품목의 견적을 요청합니다',
  quote_ok: '승인자가 견적 금액을 확인했습니다',
  quote_reject: '승인자가 견적을 보고 반려했습니다',
};

const officerIds = (ctx: Ctx) => ctx.db.all('users').filter((u) => u.active && (u.roles || []).includes('admin_officer')).map((u) => u.id);

export function noticesFor(ctx: Ctx, ev: NoticeEvent, items: OrderItem[], reason = ''): ItemNotice[] {
  return items.map((it) => {
    let userIds: string[];
    switch (ev) {
      case 'submit': userIds = approverIdsOf(ctx.db, it); break;
      case 'admin_revise': userIds = it.approver_id ? [it.approver_id] : approverIdsOf(ctx.db, it); break;
      case 'admin_reject':
      case 'head_edit':
      case 'head_reject': userIds = uniq([it.requester_id, it.approver_id].filter(Boolean)); break;
      case 'quote_review': userIds = approverIdsOf(ctx.db, it); break;
      case 'quote_ok':
      case 'quote_request': userIds = officerIds(ctx); break;
      case 'quote_reject': userIds = uniq([it.requester_id, ...officerIds(ctx)]); break;
      default: userIds = [it.requester_id];
    }
    const where = it.kind === 'personal' ? `개인 · ${ctx.db.get('teams', it.team_id)?.name || ''}` : `공용 · ${ctx.db.get('sites', it.site_id)?.name || ''}`;
    const lines = [ev === 'quote_request'
      ? `${itemLine(it)} — ${where} · 신청 ${ctx.db.get('users', it.requester_id)?.name || ''}${it.qr_state === 'wanted' ? ' · 견적 받은 뒤 승인자 재확인' : ''}`
      : itemLine(it) + (reason ? ` — ${reason}` : '')];
    return { userIds, kind: ev, title: TITLES[ev], lines, itemId: it.id };
  });
}

export function notifyItems(ctx: Ctx, ev: NoticeEvent, items: OrderItem[], email: boolean, reason = '') {
  return deliver(ctx, noticesFor(ctx, ev, items, reason), !!email);
}

/** 미리보기: 받는 사람 수(자기 자신 제외)와 오늘 남은 한도 */
export function previewRecipients(ctx: Ctx, ev: NoticeEvent, items: OrderItem[]) {
  const ids = new Set<string>();
  for (const n of noticesFor(ctx, ev, items)) for (const u of n.userIds) if (u && u !== ctx.user.id) ids.add(u);
  const users = ctx.db.all('users').filter((u) => ids.has(u.id) && u.active && u.email);
  return { count: users.length, quota: emailQuota(ctx) };
}
