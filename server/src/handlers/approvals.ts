// 승인함: 팀장 · 공용물품 관리자 · 동장
import type { Ctx } from '../ctx';
import type { OrderItem } from '../types';
import { fail, kstIso, num } from '../util';
import { actedFor, approvalRole, headCanEdit } from '../domain/routing';
import { assertMove } from '../domain/transitions';
import { audit } from '../domain/audit';
import { itemsWithRef, loadItem, loadItems, nextItemNo, patchItem, reasonOf, stockMap } from './common';
import { notifyItems } from './notices';

/** 행정이 승인자에게 반송한 품목 */
const isBounced = (it: OrderItem) => it.status === 'revision_requested' && it.revision_from === 'admin_officer' && it.revision_to === 'approver';

function inScope(ctx: Ctx, it: OrderItem): boolean {
  if (it.status === 'cart') return false;
  return approvalRole(ctx.scope, it) !== null || headCanEdit(ctx.scope, it) || (ctx.scope.headSiteIds.includes(it.site_id) && !!it.head_action);
}

export function list(ctx: Ctx) {
  const items = ctx.db.all('order_items').filter((it) => inScope(ctx, it));
  return { items: itemsWithRef(ctx, items), stock: stockMap(ctx) };
}

function requireRole(ctx: Ctx, it: OrderItem) {
  const role = approvalRole(ctx.scope, it);
  if (!role) fail('forbidden', `${it.product_name}: 승인 범위가 아닙니다.`);
  return role!;
}

export function approve(ctx: Ctx, p: any) {
  const lines: { id: string; quantity?: unknown; approver_price?: unknown; quote_review?: unknown }[] = Array.isArray(p?.lines) ? p.lines : [];
  if (!lines.length) fail('bad_input', '승인할 품목을 고르세요.');
  const at = kstIso(ctx.now);
  const done = lines.map((l) => {
    const it = loadItem(ctx, l.id);
    const role = requireRole(ctx, it);
    if (!(it.status === 'pending' || isBounced(it))) fail('bad_state', `${it.product_name}: 이미 다른 사람이 처리했습니다.`);
    assertMove(it.status, 'quote_wait', it.product_name);
    const patch: Partial<OrderItem> = {
      status: 'quote_wait', approver_id: ctx.user.id, approver_role: role, decided_at: at, decision_reason: '',
      revision_from: '', revision_to: '', admin_return_mode: '', acted_for: actedFor(ctx.scope, it),
      item_no: it.item_no || nextItemNo(ctx, it.round_id),
    };
    const q = num(l.quantity);
    if (q !== null) {
      if (q <= 0) fail('bad_input', '수량은 0보다 커야 합니다.');
      patch.quantity = q;
    }
    const ap = num(l.approver_price);
    if (ap !== null) patch.approver_price = ap;
    // 견적을 받은 뒤 승인자가 다시 확인하겠다고 고른 품목: 행정이 견적 확인 요청을 보내고 승인받기 전에는 주문하지 않는다
    if (l.quote_review === true || p.quote_review === true) Object.assign(patch, { qr_state: 'wanted', qr_note: '', qr_amount: null, qr_at: at, qr_by: '' });
    else if (it.qr_state) Object.assign(patch, { qr_state: '' });
    audit(ctx, 'order_item', it.id, 'approve', it.status, 'quote_wait', q !== null && q !== it.quantity ? `수량 ${it.quantity} → ${q}` : '');
    return patchItem(ctx, it.id, patch);
  });
  const sent = notifyItems(ctx, 'approve', done, !!p.email);
  // 행정담당자에게: 승인한 품목을 견적 요청으로 모아 알림 (이메일은 고를 때만, 한 통으로)
  const toOfficer = notifyItems(ctx, 'quote_request', done, !!p.email_officer);
  return { items: done, ...sent, emailed: (sent.emailed || 0) + (toOfficer.emailed || 0) };
}

/** 수정 요청 (승인 대기 → 신청자) · 반송 건을 신청자에게 전달 */
export function revise(ctx: Ctx, p: any) {
  const reason = reasonOf(p);
  const at = kstIso(ctx.now);
  const items = loadItems(ctx, p.ids);
  const done = items.map((it) => {
    const role = requireRole(ctx, it);
    if (!(it.status === 'pending' || isBounced(it))) fail('bad_state', `${it.product_name}: 지금은 수정 요청할 수 없습니다.`);
    audit(ctx, 'order_item', it.id, isBounced(it) ? 'forward' : 'revise', it.status, 'revision_requested', reason);
    return patchItem(ctx, it.id, {
      status: 'revision_requested', revision_from: 'approver', revision_to: 'requester', decision_reason: reason,
      approver_id: ctx.user.id, approver_role: role, decided_at: at, acted_for: actedFor(ctx.scope, it),
    });
  });
  const sent = notifyItems(ctx, 'revise', done, !!p.email, reason);
  return { items: done, ...sent };
}

export function reject(ctx: Ctx, p: any) {
  const reason = reasonOf(p);
  const at = kstIso(ctx.now);
  const done = loadItems(ctx, p.ids).map((it) => {
    const role = requireRole(ctx, it);
    if (!(it.status === 'pending' || isBounced(it))) fail('bad_state', `${it.product_name}: 지금은 반려할 수 없습니다.`);
    audit(ctx, 'order_item', it.id, 'reject', it.status, 'rejected', reason);
    return patchItem(ctx, it.id, {
      status: 'rejected', decision_reason: reason, approver_id: ctx.user.id, approver_role: role, decided_at: at, revision_from: '', revision_to: '',
      acted_for: actedFor(ctx.scope, it),
    });
  });
  const sent = notifyItems(ctx, 'reject', done, !!p.email, reason);
  return { items: done, ...sent };
}

/** 동장: 견적 단계 품목의 수량 조정 */
export function headEdit(ctx: Ctx, p: any) {
  const it = loadItem(ctx, p.id);
  if (!headCanEdit(ctx.scope, it)) fail('forbidden', '내 사이트로 배송되는 견적 단계 품목만 조정할 수 있습니다.');
  const q = num(p.quantity);
  if (q === null || q <= 0) fail('bad_input', '수량은 0보다 커야 합니다.');
  const reason = reasonOf(p, false);
  const r = patchItem(ctx, it.id, {
    quantity: q!, head_action: 'edit', head_user_id: ctx.user.id, head_reason: reason, head_at: kstIso(ctx.now),
    head_from_qty: it.head_from_qty ?? it.quantity,
    amount: it.unit_price !== null ? it.unit_price * q! : it.amount,
  });
  audit(ctx, 'order_item', it.id, 'head_edit', String(it.quantity), String(q), reason);
  const sent = notifyItems(ctx, 'head_edit', [r], !!p.email, `수량 ${it.quantity} → ${q}${reason ? ` · ${reason}` : ''}`);
  return { item: r, ...sent };
}

export function headReject(ctx: Ctx, p: any) {
  const it = loadItem(ctx, p.id);
  if (!headCanEdit(ctx.scope, it)) fail('forbidden', '내 사이트로 배송되는 견적 단계 품목만 반려할 수 있습니다.');
  const reason = reasonOf(p);
  assertMove(it.status, 'rejected');
  const r = patchItem(ctx, it.id, {
    status: 'rejected', head_action: 'reject', head_user_id: ctx.user.id, head_reason: reason, head_at: kstIso(ctx.now),
  });
  audit(ctx, 'order_item', it.id, 'head_reject', it.status, 'rejected', reason);
  const sent = notifyItems(ctx, 'head_reject', [r], !!p.email, reason);
  return { item: r, ...sent };
}

/** 견적 확인: 행정이 보낸 견적가를 보고 승인 (수량을 고칠 수 있음) */
export function quoteApprove(ctx: Ctx, p: any) {
  const lines: { id: string; quantity?: unknown }[] = Array.isArray(p?.lines) ? p.lines : [];
  if (!lines.length) fail('bad_input', '확인할 품목을 고르세요.');
  const at = kstIso(ctx.now);
  const done = lines.map((l) => {
    const it = loadItem(ctx, l.id);
    requireRole(ctx, it);
    if (it.qr_state !== 'requested' || !(it.status === 'quoting' || it.status === 'quote_wait')) fail('bad_state', `${it.product_name}: 견적 확인을 기다리는 품목이 아닙니다.`);
    const q = num(l.quantity);
    if (q !== null && q <= 0) fail('bad_input', '수량은 0보다 커야 합니다. 주문하지 않으려면 반려하세요.');
    const qty = q ?? it.quantity;
    const amount = it.unit_price !== null ? it.unit_price * qty : it.amount;
    audit(ctx, 'order_item', it.id, 'quote_approve', String(it.quantity), String(qty), it.vendor_name);
    return patchItem(ctx, it.id, {
      quantity: qty, amount, qr_state: 'approved', qr_amount: amount, qr_at: at, qr_by: ctx.user.id,
      qr_from_qty: qty !== it.quantity ? it.quantity : null,
    });
  });
  const sent = notifyItems(ctx, 'quote_ok', done, !!p.email);
  return { items: done, ...sent };
}

/** 견적 확인: 견적가를 보고 반려 (주문하지 않음) */
export function quoteReject(ctx: Ctx, p: any) {
  const reason = reasonOf(p);
  const at = kstIso(ctx.now);
  const done = loadItems(ctx, p.ids).map((it) => {
    const role = requireRole(ctx, it);
    if (it.qr_state !== 'requested') fail('bad_state', `${it.product_name}: 견적 확인을 기다리는 품목이 아닙니다.`);
    assertMove(it.status, 'rejected', it.product_name);
    audit(ctx, 'order_item', it.id, 'quote_reject', it.status, 'rejected', reason);
    return patchItem(ctx, it.id, {
      status: 'rejected', decision_reason: reason, approver_id: ctx.user.id, approver_role: role, decided_at: at,
      qr_state: '', qr_by: ctx.user.id, qr_at: at, acted_for: actedFor(ctx.scope, it),
    });
  });
  const sent = notifyItems(ctx, 'quote_reject', done, !!p.email, reason);
  return { items: done, ...sent };
}
