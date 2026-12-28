// Page 3 편의 기능: 할 일 · 메뉴 배지, 통합 검색, 차수 요약, 승인 대리, 사유 빠른 문구, 엑셀 받기 기록
import { expectedOf } from './finalOrder';
import type { Ctx } from '../ctx';
import type { ApprovalDelegate, OrderItem, ReasonScope } from '../types';
import { fail, kstDate, kstIso, newId } from '../util';
import { audit } from '../domain/audit';
import { approvalRole, canReceive } from '../domain/routing';
import { hasOwnApproval, isAdminish } from '../domain/scope';
import { deliver } from '../domain/notify';
import { catNorm } from '../domain/catNorm';
import { currentRound } from '../domain/rounds';
import { itemsWithRef, requireAdmin } from './common';

const isBounced = (it: OrderItem) => it.status === 'revision_requested' && it.revision_to === 'approver';

/** 재고 줄이 주문이 필요한가: 재고 소진(0) 또는 '거의 떨어짐' 신고 */
export function needsOrder(inv: { quantity: number; low_at?: string }) {
  return inv.quantity <= 0 || !!inv.low_at;
}

/** 같은 사이트 · Cat#의 진행 중 주문 (승인 대기 ~ 입고 대기) */
export function onOrderMap(items: OrderItem[]) {
  const m: Record<string, { qty: number; pending: number; ordered: number; expected_on: string; lines: { round_id: string; requester_id: string; vendor_name: string; status: string; quantity: number; expected_on: string }[] }> = {};
  for (const it of items) {
    if (!['pending', 'revision_requested', 'quote_wait', 'quoting', 'ordered'].includes(it.status) || !it.cat_no_norm) continue;
    const k = `${it.site_id}|${it.cat_no_norm}`;
    const e = (m[k] ||= { qty: 0, pending: 0, ordered: 0, expected_on: '', lines: [] });
    const left = it.quantity - (it.received_qty || 0);
    e.qty += left;
    const exp = expectedOf(it);
    if (it.status === 'ordered') { e.ordered += left; if (exp && (!e.expected_on || exp < e.expected_on)) e.expected_on = exp; }
    else e.pending += left;
    e.lines.push({ round_id: it.round_id, requester_id: it.requester_id, vendor_name: it.vendor_name, status: it.status, quantity: left, expected_on: expectedOf(it) });
  }
  return m;
}

export const isDelayed = (it: OrderItem, today: string) => it.status === 'ordered' && !!expectedOf(it) && expectedOf(it) < today;

/** 홈 '할 일' 카드와 메뉴 배지 (같은 숫자) */
export function todo(ctx: Ctx) {
  const s = ctx.scope;
  const today = kstDate(ctx.now);
  const items = ctx.db.all('order_items');
  const me = ctx.user.id;
  const mine = items.filter((i) => i.requester_id === me);
  const approvalItems = items.filter((it) => approvalRole(s, it) !== null);
  const qrWaiting = (it: OrderItem) => it.qr_state === 'requested' && (it.status === 'quote_wait' || it.status === 'quoting');
  const recv = items.filter((it) => it.status === 'ordered' && canReceive(s, it));
  const since = kstDate(new Date(ctx.now.getTime() - 14 * 86400_000));
  const myRejectedStorage = ctx.db.all('storage_requests').filter((r) => r.requester_id === me && r.status === 'rejected' && (r.decided_at || '').slice(0, 10) >= since);
  const manageSites = new Set([...s.managerSiteIds, ...s.headSiteIds, ...(isAdminish(s) ? ctx.db.all('sites').map((x) => x.id) : [])]);
  const onOrder = onOrderMap(items);
  const needInv = ctx.db.all('inventory_items').filter((r) => manageSites.has(r.site_id) && needsOrder(r));
  const cur = currentRound(ctx.db.all('order_rounds'), ctx.now);
  const pendingOldest = approvalItems.filter((i) => i.status === 'pending').map((i) => i.requested_at).sort()[0] || '';
  const adminQueue = isAdminish(s) ? items.filter((i) => i.status === 'quote_wait' || i.status === 'quoting') : [];
  const prevRound = ctx.db.all('order_rounds').filter((r) => r.status !== 'open').sort((a, b) => a.deadline_at.localeCompare(b.deadline_at)).pop();
  const viaCount = approvalItems.filter((it) => {
    const key = it.kind === 'personal' ? `lead:${it.team_id}` : s.via[`mgr:${it.site_id}`] ? `mgr:${it.site_id}` : `head:${it.site_id}`;
    return it.status === 'pending' && !!s.via[key];
  }).length;
  return {
    // 일반사용자
    revise: mine.filter((i) => i.status === 'revision_requested' && i.revision_to === 'requester').length,
    reviseReason: mine.find((i) => i.status === 'revision_requested' && i.revision_to === 'requester')?.decision_reason || '',
    cart: mine.filter((i) => i.status === 'cart').length,
    roundDeadline: cur?.deadline_at || '',
    storageRejected: { cell: myRejectedStorage.filter((r) => r.target === 'cell').length, ecoli: myRejectedStorage.filter((r) => r.target === 'ecoli').length },
    // 승인 역할
    approvals: approvalItems.filter((i) => i.status === 'pending').length + approvalItems.filter(isBounced).length + approvalItems.filter(qrWaiting).length,
    approvalsQuote: approvalItems.filter(qrWaiting).length,
    approvalsPending: approvalItems.filter((i) => i.status === 'pending').length,
    approvalsBounced: approvalItems.filter(isBounced).length,
    approvalsOldest: pendingOldest,
    approvalsVia: viaCount,
    receiving: recv.length,
    receivingDelayed: recv.filter((i) => isDelayed(i, today)).length,
    inventoryNeed: needInv.length,
    inventoryNeedOnOrder: needInv.filter((r) => onOrder[`${r.site_id}|${r.cat_no_norm}`]).length,
    // 행정
    finalQueue: adminQueue.length,
    finalNoQuote: adminQueue.filter((i) => i.status === 'quote_wait').length,
    storageApprovals: isAdminish(s) ? ctx.db.all('storage_requests').filter((r) => r.status === 'pending').length : 0,
    storageApprovalsCell: isAdminish(s) ? ctx.db.all('storage_requests').filter((r) => r.status === 'pending' && r.target === 'cell').length : 0,
    delayedAll: isAdminish(s) ? items.filter((i) => isDelayed(i, today)).length : 0,
    prevRound: isAdminish(s) && prevRound ? { id: prevRound.id, name: prevRound.name } : null,
  };
}

/** 통합 검색: 재고 · 주문 이력 · Cell 보관 · E.coli stock */
export function search(ctx: Ctx, p: any) {
  const raw = String(p?.q || '').trim();
  const q = raw.toLowerCase().replace(/\s+/g, '');
  if (q.length < 2) return { q: raw, inventory: [], orders: [], cells: [], ecoli: [] };
  const has = (...xs: string[]) => xs.some((x) => (x || '').toLowerCase().replace(/\s+/g, '').includes(q)) || catNorm(raw) !== '' && xs.some((x) => catNorm(x) === catNorm(raw));
  const s = ctx.scope;
  const admin = isAdminish(s);
  const items = ctx.db.all('order_items');
  const onOrder = onOrderMap(items);
  const inventory = ctx.db.all('inventory_items').filter((r) => has(r.product_name, r.cat_no, r.brand)).slice(0, 100)
    .map((r) => ({ ...r, onOrder: onOrder[`${r.site_id}|${r.cat_no_norm}`]?.qty || 0 }));
  const visible = (it: OrderItem) => admin || it.requester_id === ctx.user.id || approvalRole(s, it) !== null || canReceive(s, it) ||
    (it.kind === 'common' && it.site_id === ctx.user.work_site_id);
  const orders = itemsWithRef(ctx, items.filter((it) => it.status !== 'cart' && visible(it) && has(it.product_name, it.cat_no, it.brand)))
    .sort((a, b) => (b.requested_at || '').localeCompare(a.requested_at || '')).slice(0, 100);
  const vials = ctx.db.all('cell_vials').filter((v) => !v.take_log_id);
  const cells = ctx.db.all('cell_lots').filter((l) => has(l.name, l.insert_gene, l.maker, l.passage)).map((l) => ({ ...l, vials: vials.filter((v) => v.lot_id === l.id) }))
    .filter((l) => l.vials.length > 0).slice(0, 100);
  const ecoli = ctx.db.all('ecoli_stocks').filter((e) => e.quantity > 0 && has(e.name, e.insert_gene, e.maker, e.host)).slice(0, 100);
  return { q: raw, inventory, orders, cells, ecoli };
}

/** 차수 요약에 쓸 품목 (각자 볼 수 있는 범위 · 반려 · 취소 제외) */
export function roundSummary(ctx: Ctx, p: any) {
  const s = ctx.scope;
  const admin = isAdminish(s);
  if (!admin && s.leadTeamIds.length + s.managerSiteIds.length + s.headSiteIds.length === 0) fail('forbidden', '차수 요약을 볼 권한이 없습니다.');
  const inScope = (it: OrderItem) => admin || (it.kind === 'personal' && s.leadTeamIds.includes(it.team_id)) ||
    (it.kind === 'common' && (s.managerSiteIds.includes(it.site_id) || s.headSiteIds.includes(it.site_id)));
  const stages = ['quote_wait', 'quoting', 'ordered', 'received'];
  const rounds = ctx.db.all('order_rounds').slice().sort((a, b) => a.deadline_at.localeCompare(b.deadline_at));
  const roundId = String(p?.roundId ?? '');
  const idx = rounds.findIndex((r) => r.id === roundId);
  const prevId = idx > 0 ? rounds[idx - 1].id : null;
  const pick = (rid: string) => itemsWithRef(ctx, ctx.db.all('order_items').filter((it) => it.round_id === rid && stages.includes(it.status) && inScope(it)));
  return { items: pick(roundId), prevItems: prevId ? pick(prevId) : [], prevRoundId: prevId, scope: admin ? 'all' : 'mine' };
}

// ── 승인 대리 지정 ──
export function delegateSave(ctx: Ctx, p: any) {
  const approverId = String(p.approver_id || ctx.user.id);
  const admin = isAdminish(ctx.scope);
  if (approverId !== ctx.user.id && !admin) fail('forbidden', '본인의 승인 대리만 지정할 수 있습니다.');
  if (!hasOwnApproval(ctx.db, approverId)) fail('bad_input', '팀장 · 공용물품 관리자 · 동장만 승인 대리를 둘 수 있습니다.');
  const delegateId = String(p.delegate_id || '');
  const del = ctx.db.get('users', delegateId);
  if (!del || !del.active) fail('bad_input', '대리인을 고르세요.');
  if (delegateId === approverId) fail('bad_input', '본인을 대리인으로 지정할 수 없습니다.');
  const startsOn = String(p.starts_on || '').slice(0, 10);
  const endsOn = String(p.ends_on || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startsOn) || !/^\d{4}-\d{2}-\d{2}$/.test(endsOn) || endsOn < startsOn) fail('bad_input', '기간을 바르게 입력하세요.');
  const overlap = ctx.db.all('approval_delegates').find((d) => !d.revoked_at && d.approver_id === approverId && d.id !== p.id && !(d.ends_on < startsOn || endsOn < d.starts_on));
  if (overlap) fail('bad_input', '같은 기간에 이미 대리인이 있습니다. 먼저 해제하거나 기간을 바꾸세요.');
  const fields = { approver_id: approverId, delegate_id: delegateId, starts_on: startsOn, ends_on: endsOn, note: String(p.note || '').slice(0, 200) };
  let row: ApprovalDelegate;
  if (p.id) {
    ctx.db.get('approval_delegates', p.id) || fail('not_found', '대리 지정을 찾을 수 없습니다.');
    row = ctx.db.update('approval_delegates', p.id, fields);
  } else row = ctx.db.insert('approval_delegates', { id: newId('dlg'), ...fields, created_by: ctx.user.id, created_at: kstIso(ctx.now) });
  audit(ctx, 'delegate', row.id, p.id ? 'update' : 'create', '', `${delegateId} ${startsOn}~${endsOn}`);
  const approverName = ctx.db.get('users', approverId)?.name || '';
  deliver(ctx, [{ userIds: [delegateId], kind: 'delegate', title: `${approverName}님의 승인 대리로 지정되었습니다`, lines: [`${startsOn} ~ ${endsOn}${fields.note ? ` · ${fields.note}` : ''}`] }], !!p.email);
  return { delegate: row };
}

export function delegateRevoke(ctx: Ctx, p: any) {
  const d = ctx.db.get('approval_delegates', String(p.id)) || fail('not_found', '대리 지정을 찾을 수 없습니다.');
  if (d.approver_id !== ctx.user.id && !isAdminish(ctx.scope)) fail('forbidden', '본인의 승인 대리만 해제할 수 있습니다.');
  audit(ctx, 'delegate', d.id, 'revoke', `${d.delegate_id}`, '');
  return { delegate: ctx.db.update('approval_delegates', d.id, { revoked_at: kstIso(ctx.now) }) };
}

export function delegateList(ctx: Ctx) {
  const admin = isAdminish(ctx.scope);
  const today = kstDate(ctx.now);
  return {
    delegates: ctx.db.all('approval_delegates')
      .filter((d) => (admin || d.approver_id === ctx.user.id || d.delegate_id === ctx.user.id) && !d.revoked_at && d.ends_on >= today)
      .sort((a, b) => a.starts_on.localeCompare(b.starts_on)),
  };
}

// ── 사유 빠른 문구 ──
const SCOPES: ReasonScope[] = ['order_approval', 'final_order', 'storage'];
export function reasonSave(ctx: Ctx, p: any) {
  requireAdmin(ctx);
  const label = String(p.label || '').trim().slice(0, 80);
  if (!label) fail('bad_input', '문구를 입력하세요.');
  if (p.id) return { reason: ctx.db.update('quick_reasons', p.id, { label }) };
  if (!SCOPES.includes(p.scope)) fail('bad_input', '화면 종류가 올바르지 않습니다.');
  const order = ctx.db.all('quick_reasons').filter((r) => r.scope === p.scope).length + 1;
  return { reason: ctx.db.insert('quick_reasons', { id: newId('qr'), scope: p.scope, label, sort_order: order, active: true }) };
}
export function reasonRemove(ctx: Ctx, p: any) {
  requireAdmin(ctx);
  ctx.db.remove('quick_reasons', String(p.id));
  return { removed: 1 };
}

/** 엑셀로 받은 사실을 기록 */
export function logExport(ctx: Ctx, p: any) {
  audit(ctx, 'export', String(p.kind || '').slice(0, 40), 'export', '', String(p.rows ?? ''), String(p.file || '').slice(0, 120));
  return { ok: true };
}

/** 팀별 한 달 주문 금액 (개인물품). month = 'YYYY-MM' (기본: 이번 달)
 *  - 주문 완료: 그달에 주문 처리한 품목의 확정 금액
 *  - 진행 중: 승인 뒤 견적 · 주문 전 품목의 예상 금액 (기준 금액 × 수량) — 이번 달 화면에서만
 *  - 승인 대기: 아직 승인 전인 품목의 예상 금액 — 이번 달 화면에서만
 *  공용물품은 팀 합계에서 빼고 따로 더한다 */
/** 한 품목이 그달 금액의 어느 칸(주문 완료 · 진행 중 · 승인 대기)에 얼마로 들어가는가 */
function monthBucket(it: OrderItem, month: string, isNow: boolean): { bucket: 'ordered' | 'planned' | 'pending'; amount: number; estimate: boolean } | null {
  const est = (it.ref_price ?? 0) * it.quantity;
  if ((it.status === 'ordered' || it.status === 'received') && (it.ordered_at || '').slice(0, 7) === month)
    return { bucket: 'ordered', amount: it.amount ?? (it.unit_price ?? 0) * it.quantity, estimate: false };
  if (isNow && (it.status === 'quote_wait' || it.status === 'quoting'))
    return it.unit_price != null ? { bucket: 'planned', amount: it.unit_price * it.quantity, estimate: false } : { bucket: 'planned', amount: est, estimate: true };
  if (isNow && it.status === 'pending') return { bucket: 'pending', amount: est, estimate: true };
  return null;
}

/** 팀 · 사이트 한 달 금액의 품목 목록 (표의 금액을 누르면 보인다) */
export function teamMonthItems(ctx: Ctx, p: any) {
  const thisMonth = kstDate(ctx.now).slice(0, 7);
  const month = /^\d{4}-\d{2}$/.test(String(p?.month || '')) ? String(p.month) : thisMonth;
  const isNow = month === thisMonth;
  const kind = p?.kind === 'site' ? 'site' : 'team';
  const id = String(p?.id || '');
  const items = itemsWithRef(ctx, ctx.db.all('order_items').filter((it) => kind === 'team' ? it.kind === 'personal' && it.team_id === id : it.kind === 'common' && it.site_id === id));
  const rows = items.map((it) => ({ it, b: monthBucket(it, month, isNow) })).filter((x) => x.b)
    .map(({ it, b }) => ({
      id: it.id, product_name: it.product_name, cat_no: it.cat_no, size: it.size, quantity: it.quantity, requester_id: it.requester_id, status: it.status,
      vendor_name: it.vendor_name, unit_price: it.unit_price, ref_price: it.ref_price, ordered_at: it.ordered_at, lead_time: it.lead_time,
      expected_on: expectedOf(it), item_no: it.item_no, round_id: it.round_id, requested_at: it.requested_at, qr_state: it.qr_state,
      bucket: b!.bucket, amount: b!.amount, estimate: b!.estimate,
    }))
    .sort((a, b) => (b.ordered_at || b.requested_at || '').localeCompare(a.ordered_at || a.requested_at || ''));
  return { month, items: rows };
}

export function teamMonth(ctx: Ctx, p: any) {
  const thisMonth = kstDate(ctx.now).slice(0, 7);
  const month = /^\d{4}-\d{2}$/.test(String(p?.month || '')) ? String(p.month) : thisMonth;
  const isNow = month === thisMonth;
  type Sum = { ordered: number; planned: number; pending: number; count: number };
  const zero = (): Sum => ({ ordered: 0, planned: 0, pending: 0, count: 0 });
  const teams = new Map<string, Sum>();
  const sites = new Map<string, Sum>();
  const common = zero();
  const items = itemsWithRef(ctx, ctx.db.all('order_items').filter((it) => ['pending', 'quote_wait', 'quoting', 'ordered', 'received'].includes(it.status)));
  for (const it of items) {
    if (it.kind !== 'common' && !it.team_id) continue;
    const bucket = it.kind === 'common' ? (sites.get(it.site_id) || (sites.set(it.site_id, zero()), sites.get(it.site_id)!)) : (teams.get(it.team_id) || (teams.set(it.team_id, zero()), teams.get(it.team_id)!));
    const b = monthBucket(it, month, isNow);
    if (!b) continue;
    bucket[b.bucket] += b.amount;
    bucket.count++;
  }
  return {
    month, isNow,
    teams: ctx.db.all('teams').filter((t) => t.active).sort((a, b) => a.sort_order - b.sort_order)
      .map((t) => ({ team_id: t.id, name: t.name, budget: t.monthly_budget ?? null, ...(teams.get(t.id) || zero()) })),
    sites: ctx.db.all('sites').filter((x) => x.active).sort((a, b) => a.sort_order - b.sort_order)
      .map((x) => ({ site_id: x.id, name: x.name, budget: x.monthly_budget ?? null, ...(sites.get(x.id) || zero()) })),
    common: Array.from(sites.values()).reduce((a, b) => ({ ordered: a.ordered + b.ordered, planned: a.planned + b.planned, pending: a.pending + b.pending, count: a.count + b.count }), common),
  };
}
